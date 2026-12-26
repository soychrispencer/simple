import { isInsightPeriod } from '@simple/utils';
import { fansInsights } from './insights.js';
import { logger } from '@simple/logger';
import { parsePosition } from '../../lib/query-params.js';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, gt, inArray, lt, ne, or, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import type { DrizzleDb } from '../../db/index.js';
import { users } from '../../db/schema.js';
import { sendFansKycReviewRequestEmail } from '../../lib/fans-kyc-admin-email.js';
import { enqueueKycAutoChecks } from './kyc-auto-checks-runner.js';
import { agendaProfessionalProfiles, agendaServices } from '../../db/schema/agenda.js';
import { fansAgencies, fansAgencyTeam, fansCheckoutOrders } from '../../db/schema/fans.js';
import type { AppUser } from '../../lib/domain-types.js';
import { verifyMercadoPagoWebhookSignature } from '../mercadopago/service.js';
import {
    USDC_NETWORKS,
    buildCreatorPaymentOptions,
    isValidUsdcWalletAddress,
    normalizeUsdcNetwork,
} from './adapters/direct-payments.js';
import { LocalMockKycAdapter } from './adapters/local-kyc.js';
import { LocalFansMediaAdapter } from './adapters/local-media.js';
import { generateFansCopilotSuggestion } from './ai-copilot.js';
import { fetchMercadoPagoSiteCurrency, getLiveUsdFxRates } from './fx-rates.js';
import { verifyCustomDomainDns } from '../agenda/custom-domain.js';
import {
    confirmMercadoPagoOrder,
    getFansPlatformBillingConfig,
    initiateFansCheckoutOrder,
    isFansPaymentProviderId,
    verifyUsdcOrder,
    type FansPaymentProviderId,
} from './checkout-service.js';
import { processFansMercadoPagoPayment } from './mercadopago-webhook.js';
import {
    PREPAID_PERIOD_OPTIONS,
    isManualPaymentProvider,
    listManualPaymentsForCreator,
    normalizeBankTransferData,
    normalizePaymentLinkUrl,
    quotePrepaidSubscription,
    reviewManualPayment,
    serializeManualOrderForFan,
    submitManualPaymentProof,
} from './manual-payments.js';
import {
    FANS_CURRENCY_META,
    FANS_FEATURED_BOOSTS,
    FANS_PREPAID_PACKS,
    FANS_STUDIO_EXTRA_PROFILE_ADDON,
    calculateFansSavingsComparison,
    formatFansMoney,
    getFansSaasPlan,
    normalizeFansSaasPlanId,
    resolveCreatorBillingState,
    type FansAgencyRole,
    type FansContentLane,
    type FansCreatorKind,
    type FansCurrencyCode,
} from './pricing.js';
import {
    appendLiveChatMessage,
    createLiveRoom,
    endLiveRoom,
    getLiveRoomById,
    hasAnyLiveRoomHistory,
    listActiveLiveRooms,
} from './live-rooms.js';
import {
    emitFansRealtime,
    getLiveRoomPresence,
    registerLiveRoomPeer,
    setLiveBroadcasterState,
    subscribeConversationEvents,
    subscribeLiveRoomEvents,
    subscribeUserNotifications,
    type LiveBroadcasterRole,
    type LiveSignalKind,
} from './realtime.js';
import {
    createFansNotification,
    creatorKindLabel,
    fansAbuseReports,
    fansAgencyMemberships,
    fansBookmarks,
    fansCollectionItems,
    fansCollections,
    fansCommentLikes,
    fansContentUnlocks,
    fansConversations,
    fansCreatorProfiles,
    fansCreatorQuickReplies,
    fansCreatorVerifications,
    fansCustomRequests,
    fansFanNotes,
    fansFollows,
    fansLedgerEntries,
    fansMessages,
    fansNotifications,
    fansPostCollaborators,
    fansPostComments,
    fansPostLikes,
    fansPostMedia,
    fansPosts,
    fansPromoLinks,
    fansStoryVotes,
    fansStudioAuditLogs,
    fansSubscriptions,
    fansTiers,
    fansTipMenuItems,
    fansUserBlocks,
    fansUserSettings,
    fansVaultItems,
    fansVipPasses,
    fansVipPassRedemptions,
    formatKycDocumentRefs,
    getChatterSalesAttribution,
    getCreatorAnalyticsSummary,
    getCreatorCrmFans,
    getCreatorProfileAccess,
    getCreatorWalletSummary,
    getFanLibrary,
    getFansUserSettings,
    getStudioConsolidatedSummary,
    isBirthDateAdult,
    listFansFeedPosts,
    listManageableProfilesForUser,
    loadEffectiveFansSaasPlans,
    parseKycDocumentRefs,
    recordStudioAuditLog,
    resolveAccountStudioCoverage,
    sanitizeCreatorProfileRow,
    sanitizeFansHandle,
    validateAntiCatfishingOrThrow,
} from './service.js';

export type FansRouterDeps = {
    db: DrizzleDb;
    authUser: (c: any) => Promise<AppUser | null>;
    requireVerifiedSession: (c: any, next: () => Promise<void>) => Promise<any>;
    setSession?: (c: any, userId: string) => void;
};

const createProfileSchema = z.object({
    handle: z.string().min(3).max(40),
    displayName: z.string().min(2).max(120),
    headline: z.string().max(180).optional().nullable(),
    bio: z.string().max(1200).optional().nullable(),
    category: z.string().min(2).max(60).optional(),
    countryCode: z.string().length(2).optional(),
    currency: z.enum(['CLP', 'USD', 'MXN', 'COP', 'ARS', 'BRL', 'PEN']).optional(),
    creatorKind: z.enum(['human_verified', 'ai_virtual', 'ai_authorized_twin']).default('human_verified'),
    contentLane: z.enum(['sfw', 'adult_verified']).default('sfw'),
    aiDisclosureText: z.string().max(240).optional().nullable(),
    aiAssistantEnabled: z.boolean().optional(),
    kycFullLegalName: z.string().min(2).max(180).optional(),
    kycBirthDate: z.string().max(20).optional(),
    kycDocumentCountry: z.string().length(2).optional(),
    kycDocumentLast4: z.string().max(12).optional(),
    kycLivenessConfirmed: z.boolean().optional(),
    kycLikenessContractAccepted: z.boolean().optional(),
    twinRealPersonEmail: z.string().email().optional().nullable(),
});

const updateProfileSchema = z.object({
    displayName: z.string().min(2).max(120).optional(),
    headline: z.string().max(180).optional().nullable(),
    bio: z.string().max(1200).optional().nullable(),
    category: z.string().min(2).max(60).optional(),
    currency: z.enum(['CLP', 'USD', 'MXN', 'COP', 'ARS', 'BRL', 'PEN']).optional(),
    contentLane: z.enum(['sfw', 'adult_verified']).optional(),
    avatarUrl: z.string().max(500).optional().nullable(),
    coverUrl: z.string().max(500).optional().nullable(),
    customDomain: z.string().max(255).optional().nullable(),
    agendaSlug: z.string().max(255).optional().nullable(),
    aiAssistantEnabled: z.boolean().optional(),
    aiDisclosureText: z.string().max(240).optional().nullable(),
    allowsCollabs: z.boolean().optional(),
    tipMenuEnabled: z.boolean().optional(),
    customRequestsEnabled: z.boolean().optional(),
    customDomainVerified: z.boolean().optional(),
    linkInBioTheme: z.object({
        accentColor: z.string().max(24).optional(),
        layoutStyle: z.enum(['editorial', 'cards', 'minimal']).optional(),
        ctaLabel: z.string().max(60).optional(),
        externalLinks: z.array(z.object({
            label: z.string().min(1).max(60),
            url: z.string().min(4).max(300),
        })).max(8).optional(),
    }).optional(),
});

const kycSubmissionSchema = z.object({
    kind: z.enum(['human_2257', 'ai_operator_kyc', 'ai_twin_consent']),
    fullLegalName: z.string().min(2).max(180),
    birthDate: z.string().min(4).max(20),
    documentCountry: z.string().length(2).default('CL'),
    documentLast4: z.string().max(12).optional(),
    livenessSelfieConfirmed: z.boolean().default(true),
    likenessContractAccepted: z.boolean().default(false),
    twinRealPersonEmail: z.string().email().optional().nullable(),
    evidenceNotes: z.string().max(1000).optional(),
    documentFrontVaultId: z.string().uuid().optional().nullable(),
    selfieVaultId: z.string().uuid().optional().nullable(),
});

const createPostSchema = z.object({
    postType: z.enum(['feed', 'video', 'reel', 'story']).default('feed'),
    caption: z.string().max(2200).default(''),
    tags: z.array(z.string().max(40)).max(12).optional(),
    visibility: z.enum(['public_sfw', 'followers_free', 'subscribers_only', 'ppv']).default('public_sfw'),
    minTierId: z.string().uuid().optional().nullable(),
    ppvPriceAmount: z.number().int().min(0).max(5_000_000).default(0),
    freePreviewCount: z.number().int().min(0).max(3).optional(),
    contentLane: z.enum(['sfw', 'adult_verified']).optional(),
    vaultItemIds: z.array(z.string().uuid()).max(10).default([]),
    isPinned: z.boolean().optional(),
    scheduledFor: z.string().datetime().optional().nullable(),
    goalTitle: z.string().max(160).optional().nullable(),
    goalTargetAmount: z.number().int().min(0).max(50_000_000).optional(),
    storyQuestion: z.string().max(160).optional(),
    storyOptions: z.array(z.string().max(60)).max(4).optional(),
    storyBg: z.string().max(32).optional(),
    collaborators: z.array(z.object({
        handle: z.string().min(2).max(64),
        roleLabel: z.string().min(2).max(80).default('Co-creador'),
        revenueSharePct: z.number().int().min(1).max(80),
    })).max(6).default([]),
});

function resolveAgendaAppUrl(): string {
    return (process.env.AGENDA_APP_URL ?? 'http://localhost:3004').trim().replace(/\/+$/, '');
}

function isPromoUsable(promo: { maxRedemptions: number | null; conversionsCount: number; expiresAt: Date | null; isActive?: boolean | null }): boolean {
    if (promo.isActive === false) return false;
    if (promo.expiresAt && promo.expiresAt <= new Date()) return false;
    if (promo.maxRedemptions !== null && promo.maxRedemptions !== undefined && promo.conversionsCount >= promo.maxRedemptions) {
        return false;
    }
    return true;
}

/** Medio de pago para compras a la plataforma (planes, destacados, perfiles extra). */
function resolvePlatformProvider(raw: unknown): 'mercadopago' | 'usdc_direct' | 'bank_transfer' {
    if (raw === 'usdc_direct' || raw === 'bank_transfer') return raw;
    return 'mercadopago';
}

export function createFansRouter(deps: FansRouterDeps) {
    const { db, authUser, requireVerifiedSession } = deps;
    const router = new Hono();
    const mediaAdapter = new LocalFansMediaAdapter();
    const kycAdapter = new LocalMockKycAdapter();

    // ─── Pricing, Currencies & Savings Simulator (Public) ──────────────────
    router.get('/fx-rates', async (c) => {
        const snapshot = await getLiveUsdFxRates();
        c.header('Cache-Control', 'public, max-age=1800');
        return c.json({
            ok: true,
            base: 'USD',
            source: snapshot.source,
            updatedAt: snapshot.updatedAt,
            rates: snapshot.rates,
        });
    });

    router.get('/pricing', async (c) => {
        const grossSalesUsd = Number(c.req.query('salesUsd') ?? 1500);
        const saasPlanId = normalizeFansSaasPlanId(c.req.query('plan') ?? 'creator');
        const contentLane = (c.req.query('lane') === 'adult_verified' ? 'adult_verified' : 'sfw') as FansContentLane;
        const [effectivePlans, fxSnapshot] = await Promise.all([
            loadEffectiveFansSaasPlans(db),
            getLiveUsdFxRates(),
        ]);

        return c.json({
            ok: true,
            baseCurrency: 'USD',
            fxSource: fxSnapshot.source,
            fxUpdatedAt: fxSnapshot.updatedAt,
            fxRates: fxSnapshot.rates,
            plans: Object.values(effectivePlans),
            packs: FANS_PREPAID_PACKS,
            featuredBoosts: FANS_FEATURED_BOOSTS,
            studioExtraProfileAddon: FANS_STUDIO_EXTRA_PROFILE_ADDON,
            currencies: Object.values(FANS_CURRENCY_META).map((meta) => ({
                ...meta,
                usdRateApprox: fxSnapshot.rates[meta.code] ?? meta.usdRateApprox,
            })),
            platformBilling: getFansPlatformBillingConfig(),
            usdcNetworks: Object.values(USDC_NETWORKS),
            simulation: calculateFansSavingsComparison({
                grossMonthlySalesUsd: Number.isFinite(grossSalesUsd) ? grossSalesUsd : 1500,
                saasPlanId,
                contentLane,
                plansMap: effectivePlans,
            }),
        });
    });

    // ─── Discovery, Vertical Feed & 24h Stories ────────────────────────────
    router.get('/feed', async (c) => {
        const viewer = await authUser(c);
        const rawTab = c.req.query('tab');
        const tab = (
            rawTab === 'following' || rawTab === 'explore' || rawTab === 'stories'
                ? rawTab
                : 'for_you'
        ) as 'for_you' | 'following' | 'explore' | 'stories';

        const rawKind = c.req.query('kind');
        const kindFilter = (rawKind === 'human' || rawKind === 'ai' ? rawKind : 'all') as 'all' | 'human' | 'ai';

        const rawLane = c.req.query('lane');
        const laneFilter = (
            rawLane === 'sfw' || rawLane === 'adult_verified' ? rawLane : 'all'
        ) as 'all' | 'sfw' | 'adult_verified';
        const q = c.req.query('q')?.trim() || undefined;
        const tag = c.req.query('tag')?.trim().replace(/^#/, '') || undefined;
        const category = c.req.query('category')?.trim() || undefined;
        const onlyVideos = c.req.query('media') === 'videos';
        const limit = Math.min(30, Math.max(2, Number.parseInt(c.req.query('limit') ?? '12', 10) || 12));
        const offset = parsePosition(c.req.query('offset'));

        const [rawPagedPosts, stories, creatorRows, liveRooms, viewerPrefs, viewerBlockRows] = await Promise.all([
            listFansFeedPosts({
                db,
                mediaAdapter,
                viewerUserId: viewer?.id ?? null,
                tab: tab === 'stories' ? 'for_you' : tab,
                kindFilter,
                laneFilter,
                onlyVideos,
                query: q,
                tag,
                category,
                limit: limit + 1,
                offset,
            }),
            listFansFeedPosts({
                db,
                mediaAdapter,
                viewerUserId: viewer?.id ?? null,
                tab: 'stories',
                kindFilter,
                laneFilter,
                limit: 15,
            }),
            db.select()
                .from(fansCreatorProfiles)
                .where(eq(fansCreatorProfiles.isPublished, true))
                .orderBy(desc(fansCreatorProfiles.followersCount), desc(fansCreatorProfiles.createdAt))
                .limit(24),
            listActiveLiveRooms(db),
            viewer ? getFansUserSettings(db, viewer.id) : Promise.resolve(null),
            viewer
                ? db.select({ blockedProfileId: fansUserBlocks.blockedProfileId })
                    .from(fansUserBlocks)
                    .where(eq(fansUserBlocks.blockerUserId, viewer.id))
                : Promise.resolve([]),
        ]);

        const hasMore = rawPagedPosts.length > limit;
        const posts = hasMore ? rawPagedPosts.slice(0, limit) : rawPagedPosts;
        const viewerBlockedIds = new Set(viewerBlockRows.map((b) => b.blockedProfileId));
        const hideAdultInDefault = Boolean(viewerPrefs && !viewerPrefs.showAdultContent && laneFilter === 'all');

        const filteredCreators = creatorRows.filter((cr) => {
            if (!resolveCreatorBillingState(cr).canAppearInExplore) return false;
            if (viewerBlockedIds.has(cr.id)) return false;
            if (hideAdultInDefault && cr.contentLane === 'adult_verified') return false;
            if (kindFilter === 'human' && cr.creatorKind !== 'human_verified') return false;
            if (kindFilter === 'ai' && cr.creatorKind === 'human_verified') return false;
            if (laneFilter === 'sfw' && cr.contentLane !== 'sfw') return false;
            if (laneFilter === 'adult_verified' && cr.contentLane !== 'adult_verified') return false;
            if (category && category !== 'all') {
                if (!cr.category.toLowerCase().includes(category.toLowerCase())) return false;
            }
            if (q) {
                const needle = q.toLowerCase();
                const text = `${cr.handle} ${cr.displayName} ${cr.headline ?? ''} ${cr.category}`.toLowerCase();
                if (!text.includes(needle)) return false;
            }
            return true;
        });

        return c.json({
            ok: true,
            tab,
            kindFilter,
            laneFilter,
            q: q ?? null,
            tag: tag ?? null,
            category: category ?? null,
            onlyVideos,
            hasMore,
            nextOffset: offset + posts.length,
            posts,
            stories,
            liveRooms,
            creators: filteredCreators.map((cr) => ({
                id: cr.id,
                handle: cr.handle,
                displayName: cr.displayName,
                headline: cr.headline,
                category: cr.category,
                countryCode: cr.countryCode,
                currency: cr.currency,
                avatarUrl: cr.avatarUrl,
                coverUrl: cr.coverUrl,
                creatorKind: cr.creatorKind as FansCreatorKind,
                creatorKindBadge: creatorKindLabel(cr.creatorKind),
                isAiProfile: cr.creatorKind !== 'human_verified',
                verificationStatus: cr.verificationStatus,
                contentLane: cr.contentLane as FansContentLane,
                followersCount: cr.followersCount,
                subscribersCount: cr.subscribersCount,
            })),
        });
    });

    // ─── Creator Discovery Directory (/explorar) ───────────────────────────
    router.get('/explore', async (c) => {
        const viewer = await authUser(c);
        const rawKind = c.req.query('kind');
        const kindFilter = (rawKind === 'human' || rawKind === 'ai' ? rawKind : 'all') as 'all' | 'human' | 'ai';
        const rawLane = c.req.query('lane');
        const laneFilter = (
            rawLane === 'sfw' || rawLane === 'adult_verified' ? rawLane : 'all'
        ) as 'all' | 'sfw' | 'adult_verified';
        const category = c.req.query('category')?.trim() || undefined;
        const q = c.req.query('q')?.trim().toLowerCase() || undefined;
        const onlyVipPass = c.req.query('vip') === '1';
        const onlyAgenda = c.req.query('agenda') === '1';
        const now = new Date();

        const creatorRows = await db
            .select()
            .from(fansCreatorProfiles)
            .where(eq(fansCreatorProfiles.isPublished, true))
            .orderBy(desc(fansCreatorProfiles.subscribersCount), desc(fansCreatorProfiles.followersCount));

        const profileIds = creatorRows.map((cRow) => cRow.id);
        const [tierRows, passRows, collectionRows, followRows, subRows] = profileIds.length > 0
            ? await Promise.all([
                db.select().from(fansTiers).where(and(
                    inArray(fansTiers.creatorProfileId, profileIds),
                    eq(fansTiers.isActive, true),
                )),
                db.select().from(fansVipPasses).where(and(
                    inArray(fansVipPasses.creatorProfileId, profileIds),
                    eq(fansVipPasses.isActive, true),
                )),
                db.select({
                    id: fansCollections.id,
                    creatorProfileId: fansCollections.creatorProfileId,
                }).from(fansCollections).where(and(
                    inArray(fansCollections.creatorProfileId, profileIds),
                    eq(fansCollections.isActive, true),
                )),
                viewer
                    ? db.select({ creatorProfileId: fansFollows.creatorProfileId }).from(fansFollows).where(eq(fansFollows.fanUserId, viewer.id))
                    : Promise.resolve([]),
                viewer
                    ? db.select({ creatorProfileId: fansSubscriptions.creatorProfileId }).from(fansSubscriptions).where(and(
                        eq(fansSubscriptions.fanUserId, viewer.id),
                        eq(fansSubscriptions.status, 'active'),
                        gt(fansSubscriptions.expiresAt, now),
                    ))
                    : Promise.resolve([]),
            ])
            : [[], [], [], [], []];

        const followingSet = new Set(followRows.map((f) => f.creatorProfileId));
        const subscribedSet = new Set(subRows.map((s) => s.creatorProfileId));

        const enriched = creatorRows
            .filter((cr) => resolveCreatorBillingState(cr, now).canAppearInExplore)
            .map((cr) => {
                const tiersForCreator = tierRows.filter((t) => t.creatorProfileId === cr.id);
                const minPriceAmount = tiersForCreator.length > 0
                    ? Math.min(...tiersForCreator.map((t) => t.priceAmount))
                    : null;
                const maxTrialDays = tiersForCreator.length > 0
                    ? Math.max(...tiersForCreator.map((t) => t.trialDays ?? 0))
                    : 0;
                const validPass = passRows.find((p) => (
                    p.creatorProfileId === cr.id
                    && p.redemptionsCount < p.maxRedemptions
                    && (!p.expiresAt || p.expiresAt > now)
                )) ?? null;
                const collectionsCount = collectionRows.filter((col) => col.creatorProfileId === cr.id).length;

                return {
                    id: cr.id,
                    handle: cr.handle,
                    displayName: cr.displayName,
                    headline: cr.headline,
                    bio: cr.bio,
                    category: cr.category,
                    countryCode: cr.countryCode,
                    currency: cr.currency as FansCurrencyCode,
                    avatarUrl: cr.avatarUrl,
                    coverUrl: cr.coverUrl,
                    creatorKind: cr.creatorKind as FansCreatorKind,
                    creatorKindBadge: creatorKindLabel(cr.creatorKind),
                    isAiProfile: cr.creatorKind !== 'human_verified',
                    verificationStatus: cr.verificationStatus,
                    contentLane: cr.contentLane as FansContentLane,
                    agendaSlug: cr.agendaSlug ?? null,
                    linkInBioTheme: cr.linkInBioTheme ?? {},
                    followersCount: cr.followersCount,
                    subscribersCount: cr.subscribersCount,
                    isFeatured: Boolean(cr.featuredUntil && cr.featuredUntil > now),
                    featuredUntil: cr.featuredUntil ?? null,
                    minPriceAmount,
                    maxTrialDays,
                    collectionsCount,
                    activeVipPass: validPass ? {
                        code: validPass.code,
                        label: validPass.label,
                        durationHours: validPass.durationHours,
                        remainingUses: Math.max(0, validPass.maxRedemptions - validPass.redemptionsCount),
                    } : null,
                    followingByMe: followingSet.has(cr.id),
                    subscribedByMe: subscribedSet.has(cr.id),
                };
            })
            .filter((cr) => {
                if (kindFilter === 'human' && cr.creatorKind !== 'human_verified') return false;
                if (kindFilter === 'ai' && cr.creatorKind === 'human_verified') return false;
                if (laneFilter === 'sfw' && cr.contentLane !== 'sfw') return false;
                if (laneFilter === 'adult_verified' && cr.contentLane !== 'adult_verified') return false;
                if (category && category !== 'all' && !cr.category.toLowerCase().includes(category.toLowerCase())) return false;
                if (onlyVipPass && !cr.activeVipPass && cr.maxTrialDays <= 0) return false;
                if (onlyAgenda && !cr.agendaSlug) return false;
                if (q) {
                    const haystack = `${cr.handle} ${cr.displayName} ${cr.headline ?? ''} ${cr.bio ?? ''} ${cr.category}`.toLowerCase();
                    if (!haystack.includes(q)) return false;
                }
                return true;
            })
            .sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));

        return c.json({ ok: true, creators: enriched });
    });

    // ─── Vault Signed Media Streaming (Supports HTTP 206 Ranges) ────────────
    router.get('/media/:vaultItemId', async (c) => {
        const vaultItemId = c.req.param('vaultItemId');
        const token = c.req.query('token') ?? '';
        const verified = mediaAdapter.verifyMediaToken(token);
        if (!verified || verified.vaultItemId !== vaultItemId) {
            return c.json({ ok: false, error: 'Token multimedia expirado o inválido.' }, 403);
        }

        const [item] = await db
            .select()
            .from(fansVaultItems)
            .where(eq(fansVaultItems.id, vaultItemId))
            .limit(1);

        if (!item) {
            return c.json({ ok: false, error: 'Recurso no encontrado.' }, 404);
        }

        const keyToRead = verified.mode === 'preview' && item.previewKey ? item.previewKey : item.storageKey;
        let mimeType = verified.mode === 'preview' && item.previewKey ? 'image/webp' : item.mimeType;

        const needsImageWatermark = (
            verified.mode === 'full'
            && item.mediaType === 'image'
            && item.folderName !== '__profile_public__'
            && Boolean(verified.viewerUserId)
            && verified.viewerUserId !== item.uploadedByUserId
        );

        const rangeHeader = c.req.header('range');
        if (needsImageWatermark) {
            const stream = await mediaAdapter.readAssetStream(keyToRead);
            if (!stream) {
                return c.json({ ok: false, error: 'Archivo no disponible en almacenamiento.' }, 404);
            }
            const outputBuffer = await mediaAdapter.applyDynamicWatermark(
                stream.buffer,
                `SimpleFans · UID ${verified.viewerUserId!.slice(0, 8)}`,
            );
            const outputSize = outputBuffer.byteLength;
            mimeType = 'image/webp';
            if (rangeHeader && rangeHeader.startsWith('bytes=')) {
                const [startRaw, endRaw] = rangeHeader.replace('bytes=', '').split('-');
                const start = Math.max(0, Number.parseInt(startRaw || '0', 10) || 0);
                const end = endRaw ? Math.min(outputSize - 1, Number.parseInt(endRaw, 10) || (outputSize - 1)) : (outputSize - 1);
                const chunk = outputBuffer.subarray(start, end + 1);
                return new Response(new Uint8Array(chunk), {
                    status: 206,
                    headers: {
                        'Content-Type': mimeType,
                        'Content-Range': `bytes ${start}-${end}/${outputSize}`,
                        'Accept-Ranges': 'bytes',
                        'Content-Length': String(chunk.byteLength),
                        'Cache-Control': 'private, max-age=300',
                    },
                });
            }
            return new Response(new Uint8Array(outputBuffer), {
                status: 200,
                headers: {
                    'Content-Type': mimeType,
                    'Content-Length': String(outputSize),
                    'Accept-Ranges': 'bytes',
                    'Cache-Control': 'private, max-age=300',
                },
            });
        }

        let requestedRange: { start: number; end?: number } | undefined;
        if (rangeHeader && rangeHeader.startsWith('bytes=')) {
            const [startRaw, endRaw] = rangeHeader.replace('bytes=', '').split('-');
            const start = Math.max(0, Number.parseInt(startRaw || '0', 10) || 0);
            const end = endRaw ? Number.parseInt(endRaw, 10) : undefined;
            requestedRange = {
                start,
                end: end !== undefined && !Number.isNaN(end) ? end : undefined,
            };
        }

        const assetRange = await mediaAdapter.readAssetRange(keyToRead, requestedRange);
        if (!assetRange) {
            return c.json({ ok: false, error: 'Archivo no disponible en almacenamiento.' }, 404);
        }

        if (requestedRange && assetRange.sizeBytes > 0) {
            return new Response(assetRange.stream, {
                status: 206,
                headers: {
                    'Content-Type': mimeType,
                    'Content-Range': `bytes ${assetRange.start}-${assetRange.end}/${assetRange.sizeBytes}`,
                    'Accept-Ranges': 'bytes',
                    'Content-Length': String(assetRange.chunkLength),
                    'Cache-Control': 'private, max-age=300',
                },
            });
        }

        return new Response(assetRange.stream, {
            status: 200,
            headers: {
                'Content-Type': mimeType,
                'Content-Length': String(assetRange.sizeBytes),
                'Accept-Ranges': 'bytes',
                'Cache-Control': 'private, max-age=300',
            },
        });
    });

    // Public avatars/covers placed under folder '__profile_public__'
    router.get('/public-avatar/:vaultItemId', async (c) => {
        const vaultItemId = c.req.param('vaultItemId');
        const [item] = await db
            .select()
            .from(fansVaultItems)
            .where(and(
                eq(fansVaultItems.id, vaultItemId),
                eq(fansVaultItems.folderName, '__profile_public__'),
            ))
            .limit(1);
        if (!item) return c.json({ ok: false, error: 'Avatar no encontrado' }, 404);
        const stream = await mediaAdapter.readAssetStream(item.storageKey);
        if (!stream) return c.json({ ok: false, error: 'Archivo no disponible' }, 404);
        return new Response(new Uint8Array(stream.buffer), {
            status: 200,
            headers: {
                'Content-Type': item.mimeType,
                'Content-Length': String(stream.sizeBytes),
                'Cache-Control': 'public, max-age=60',
            },
        });
    });

    // ─── Public Creator Profile / Link-in-Bio ──────────────────────────────
    router.get('/creators/by-domain', async (c) => {
        const rawHost = (c.req.query('host') ?? '')
            .trim()
            .toLowerCase()
            .replace(/^https?:\/\//i, '')
            .replace(/\/.*$/, '')
            .replace(/:\d+$/, '')
            .replace(/\.+$/, '');
        if (!rawHost) {
            return c.json({ ok: false, error: 'Host requerido.' }, 400);
        }

        const [creator] = await db
            .select({
                id: fansCreatorProfiles.id,
                handle: fansCreatorProfiles.handle,
                saasPlan: fansCreatorProfiles.saasPlan,
                saasStatus: fansCreatorProfiles.saasStatus,
                isPublished: fansCreatorProfiles.isPublished,
            })
            .from(fansCreatorProfiles)
            .where(and(
                sql`lower(${fansCreatorProfiles.customDomain}) = ${rawHost}`,
                eq(fansCreatorProfiles.customDomainVerified, true),
            ))
            .limit(1);

        if (!creator || !creator.isPublished || creator.saasStatus === 'suspended') {
            return c.json({ ok: false, error: 'Dominio no encontrado.' }, 404);
        }

        const effectivePlans = await loadEffectiveFansSaasPlans(db);
        const plan = getFansSaasPlan(creator.saasPlan, effectivePlans);
        if (!plan.customDomainAllowed) {
            return c.json({ ok: false, error: 'Dominio no habilitado para el plan actual.' }, 404);
        }

        c.header('Cache-Control', 'public, max-age=60');
        return c.json({ ok: true, handle: creator.handle });
    });

    router.get('/creators/:handle', async (c) => {
        // ?asFan=1: el creador previsualiza su página tal como la ve un visitante (sin sesión).
        const viewer = c.req.query('asFan') === '1' ? null : await authUser(c);
        const handle = sanitizeFansHandle(c.req.param('handle'));
        const promoCode = c.req.query('promo')?.trim();

        const [creator] = await db
            .select()
            .from(fansCreatorProfiles)
            .where(eq(fansCreatorProfiles.handle, handle))
            .limit(1);

        if (!creator) {
            return c.json({ ok: false, error: 'Creador no encontrado.' }, 404);
        }

        let promoOffer: {
            code: string;
            discountPct: number;
            sourceLabel: string;
            remainingUses: number | null;
            expiresAt: Date | null;
        } | null = null;
        if (promoCode) {
            const normalizedCode = promoCode.toUpperCase();
            const [promoRow] = await db
                .select()
                .from(fansPromoLinks)
                .where(and(
                    eq(fansPromoLinks.creatorProfileId, creator.id),
                    eq(fansPromoLinks.code, normalizedCode),
                ))
                .limit(1);
            if (promoRow && isPromoUsable(promoRow)) {
                await db
                    .update(fansPromoLinks)
                    .set({ clicksCount: sql`${fansPromoLinks.clicksCount} + 1` })
                    .where(eq(fansPromoLinks.id, promoRow.id));
                promoOffer = {
                    code: promoRow.code,
                    discountPct: promoRow.discountPct,
                    sourceLabel: promoRow.sourceLabel,
                    remainingUses: promoRow.maxRedemptions != null
                        ? Math.max(0, promoRow.maxRedemptions - promoRow.conversionsCount)
                        : null,
                    expiresAt: promoRow.expiresAt ?? null,
                };
            }
        }

        const [tiers, tipMenu, posts, rawCollections, agendaRows] = await Promise.all([
            db.select().from(fansTiers)
                .where(and(eq(fansTiers.creatorProfileId, creator.id), eq(fansTiers.isActive, true)))
                .orderBy(fansTiers.sortOrder, fansTiers.priceAmount),
            db.select().from(fansTipMenuItems)
                .where(and(eq(fansTipMenuItems.creatorProfileId, creator.id), eq(fansTipMenuItems.isActive, true)))
                .orderBy(fansTipMenuItems.sortOrder),
            listFansFeedPosts({
                db,
                mediaAdapter,
                viewerUserId: viewer?.id ?? null,
                tab: 'for_you',
                kindFilter: 'all',
                creatorProfileId: creator.id,
                // El creador ve sus publicaciones en revisión en su propia página; el público no.
                includeUnpublished: Boolean(viewer && (viewer.id === creator.userId || viewer.id === creator.operatorUserId)),
                limit: 30,
            }),
            db.select().from(fansCollections)
                .where(and(eq(fansCollections.creatorProfileId, creator.id), eq(fansCollections.isActive, true)))
                .orderBy(desc(fansCollections.createdAt)),
            creator.agendaSlug
                ? db.select().from(agendaProfessionalProfiles)
                    .where(and(
                        eq(agendaProfessionalProfiles.slug, creator.agendaSlug),
                        eq(agendaProfessionalProfiles.isPublished, true),
                    ))
                    .limit(1)
                : Promise.resolve([]),
        ]);

        const collectionIds = rawCollections.map((c) => c.id);
        const collectionItemRows = collectionIds.length > 0
            ? await db.select().from(fansCollectionItems)
                .where(inArray(fansCollectionItems.collectionId, collectionIds))
                .orderBy(fansCollectionItems.sortOrder)
            : [];

        const agendaProfile = agendaRows[0] ?? null;
        const agendaServiceRows = agendaProfile
            ? await db.select().from(agendaServices)
                .where(and(eq(agendaServices.professionalId, agendaProfile.id), eq(agendaServices.isActive, true)))
                .orderBy(agendaServices.position)
                .limit(6)
            : [];

        let followingByMe = false;
        let mySubscription: typeof fansSubscriptions.$inferSelect | null = null;
        const unlockedVaultSet = new Set<string>();
        if (viewer) {
            const [follow] = await db.select().from(fansFollows).where(and(
                eq(fansFollows.fanUserId, viewer.id),
                eq(fansFollows.creatorProfileId, creator.id),
            )).limit(1);
            followingByMe = Boolean(follow);

            const [sub] = await db.select().from(fansSubscriptions).where(and(
                eq(fansSubscriptions.fanUserId, viewer.id),
                eq(fansSubscriptions.creatorProfileId, creator.id),
                eq(fansSubscriptions.status, 'active'),
                gt(fansSubscriptions.expiresAt, new Date()),
            )).limit(1);
            mySubscription = sub ?? null;

            if (rawCollections.length > 0) {
                const unlockRows = await db.select({ vaultItemId: fansContentUnlocks.vaultItemId })
                    .from(fansContentUnlocks)
                    .where(and(
                        eq(fansContentUnlocks.fanUserId, viewer.id),
                        eq(fansContentUnlocks.creatorProfileId, creator.id),
                    ));
                for (const u of unlockRows) {
                    if (u.vaultItemId) unlockedVaultSet.add(u.vaultItemId);
                }
            }
        }

        // Prueba social: actividad reciente real del perfil (suscripciones nuevas y publicaciones).
        const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        const [[newSubsRow], [recentPostsRow]] = await Promise.all([
            db.select({ count: sql<number>`count(*)::int` }).from(fansSubscriptions).where(and(
                eq(fansSubscriptions.creatorProfileId, creator.id),
                gt(fansSubscriptions.startedAt, weekAgo),
            )),
            db.select({ count: sql<number>`count(*)::int` }).from(fansPosts).where(and(
                eq(fansPosts.creatorProfileId, creator.id),
                eq(fansPosts.moderationStatus, 'published'),
                gt(fansPosts.createdAt, monthAgo),
            )),
        ]);
        const activity = {
            newSubscribersLast7d: Number(newSubsRow?.count ?? 0),
            postsLast30d: Number(recentPostsRow?.count ?? 0),
        };

        const isCreatorOwner = Boolean(viewer && (creator.userId === viewer.id || creator.operatorUserId === viewer.id));
        const formattedCollections = rawCollections.map((col) => {
            const itemsForCol = collectionItemRows.filter((ci) => ci.collectionId === col.id);
            const coverVaultId = col.coverVaultItemId ?? itemsForCol[0]?.vaultItemId ?? null;
            const unlockedCount = itemsForCol.filter((ci) => unlockedVaultSet.has(ci.vaultItemId)).length;
            const alreadyOwned = isCreatorOwner || (itemsForCol.length > 0 && unlockedCount >= itemsForCol.length);
            const coverToken = coverVaultId
                ? mediaAdapter.signMediaToken({
                    vaultItemId: coverVaultId,
                    viewerUserId: viewer?.id ?? null,
                    mode: alreadyOwned ? 'full' : 'preview',
                    ttlSeconds: 3600,
                })
                : null;
            return {
                id: col.id,
                title: col.title,
                description: col.description,
                priceAmount: col.priceAmount,
                currency: col.currency,
                salesCount: col.salesCount,
                itemsCount: itemsForCol.length,
                unlockedCount,
                alreadyOwned,
                coverUrl: coverVaultId && coverToken
                    ? `/api/fans/media/${coverVaultId}?mode=${alreadyOwned ? 'full' : 'preview'}&token=${encodeURIComponent(coverToken)}`
                    : null,
            };
        });

        const agendaIntegration = agendaProfile
            ? {
                slug: agendaProfile.slug,
                displayName: agendaProfile.displayName || creator.displayName,
                headline: agendaProfile.headline || agendaProfile.profession || null,
                bookingUrl: `${resolveAgendaAppUrl()}/${agendaProfile.slug}`,
                services: agendaServiceRows.map((svc) => ({
                    id: svc.id,
                    name: svc.name,
                    description: svc.description ?? null,
                    durationMinutes: svc.durationMinutes,
                    price: Math.round(Number(svc.price ?? 0)),
                    currency: svc.currency,
                    isOnline: svc.isOnline,
                    isPresential: svc.isPresential,
                })),
            }
            : null;

        const contentLane = (creator.contentLane === 'adult_verified' ? 'adult_verified' : 'sfw') as FansContentLane;
        const mpSiteCurrency = creator.mpAccessToken
            ? await fetchMercadoPagoSiteCurrency(creator.mpAccessToken, creator.countryCode)
            : null;
        const paymentOptions = buildCreatorPaymentOptions({
            contentLane,
            mpAccessToken: creator.mpAccessToken,
            usdcWalletAddress: creator.usdcWalletAddress,
            usdcNetwork: creator.usdcNetwork,
            acceptsTransfer: creator.acceptsTransfer,
            bankTransferData: creator.bankTransferData,
            acceptsPaymentLink: creator.acceptsPaymentLink,
            paymentLinkUrl: creator.paymentLinkUrl,
        });
        return c.json({
            ok: true,
            creator: {
                id: creator.id,
                handle: creator.handle,
                displayName: creator.displayName,
                headline: creator.headline,
                bio: creator.bio,
                category: creator.category,
                countryCode: creator.countryCode,
                currency: creator.currency as FansCurrencyCode,
                avatarUrl: creator.avatarUrl,
                coverUrl: creator.coverUrl,
                creatorKind: creator.creatorKind as FansCreatorKind,
                creatorKindBadge: creatorKindLabel(creator.creatorKind),
                isAiProfile: creator.creatorKind !== 'human_verified',
                aiDisclosureText: creator.aiDisclosureText,
                aiAssistantEnabled: creator.aiAssistantEnabled,
                contentLane,
                verificationStatus: creator.verificationStatus,
                customDomain: creator.customDomain,
                customDomainVerified: creator.customDomainVerified,
                agendaSlug: creator.agendaSlug ?? null,
                linkInBioTheme: creator.linkInBioTheme ?? {},
                allowsCollabs: creator.allowsCollabs,
                tipMenuEnabled: creator.tipMenuEnabled,
                customRequestsEnabled: creator.customRequestsEnabled,
                followersCount: creator.followersCount,
                subscribersCount: creator.subscribersCount,
                activity,
                followingByMe,
                subscribedByMe: Boolean(mySubscription),
                mySubscription,
                isOwner: isCreatorOwner,
                mpConnected: Boolean(creator.mpAccessToken),
                mpUserId: creator.mpUserId ?? null,
                mpSiteCurrency,
                usdcConnected: Boolean(creator.usdcWalletAddress),
                usdcWalletAddress: creator.usdcWalletAddress ?? null,
                usdcNetwork: creator.usdcNetwork ?? null,
                billingState: resolveCreatorBillingState(creator),
                paymentOptions,
                prepaidPlansEnabled: creator.prepaidPlansEnabled,
            },
            tiers,
            tipMenu,
            collections: formattedCollections,
            agendaIntegration,
            posts,
            promoOffer,
            paymentOptions,
        });
    });

    // ─── Estadísticas de un período ────────────────────────────────────────
    router.get('/studio/insights', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const period = c.req.query('period') ?? 'month';
        if (!isInsightPeriod(period)) return c.json({ ok: false, error: 'Elige un período de la lista.' }, 400);
        const profiles = await listManageableProfilesForUser(db, user.id);
        const requested = c.req.query('profileId');
        const profile = requested ? profiles.find((item) => item.id === requested) : profiles[0];
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado.' }, 404);
        if (!['owner', 'manager', 'accounting'].includes(profile.studioRole)) return c.json({ ok: false, error: 'Tu rol no puede ver los ingresos.' }, 403);
        const [entries, subscriptions] = await Promise.all([
            db.select().from(fansLedgerEntries).where(eq(fansLedgerEntries.creatorProfileId, profile.id)),
            db.select().from(fansSubscriptions).where(eq(fansSubscriptions.creatorProfileId, profile.id)),
        ]);
        return c.json({ ok: true, insights: fansInsights(entries, subscriptions, period) });
    });

    // ─── Studio Overview (Creator / Operator / Agency) ─────────────────────
    router.get('/studio/overview', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profiles = await listManageableProfilesForUser(db, user.id);
        const requestedProfileId = c.req.query('profileId');
        const activeProfile = (requestedProfileId && profiles.find((p) => p.id === requestedProfileId)) || profiles[0] || null;
        const platformBilling = getFansPlatformBillingConfig();
        const effectivePlans = await loadEffectiveFansSaasPlans(db);

        if (!activeProfile) {
            return c.json({
                ok: true,
                profiles: [],
                activeProfile: null,
                pendingCollabInvites: [],
                plans: Object.values(effectivePlans),
                packs: FANS_PREPAID_PACKS,
                platformBilling,
                usdcNetworks: Object.values(USDC_NETWORKS),
            });
        }

        const profileIds = profiles.map((p) => p.id);
        const [
            tiers,
            vaultItems,
            tipMenu,
            promoLinks,
            customRequests,
            agencyMembers,
            verifications,
            wallet,
            pendingCollabRows,
            studioPosts,
            crmFans,
            analytics,
            collections,
            vipPasses,
            quickReplies,
            ownerAgendaProfiles,
            studioCoverage,
            chatterSalesReport,
            consolidatedSummary,
            auditLogs,
            approvedPostOrders,
            activeTierSubRows,
            profileConvRows,
        ] = await Promise.all([
            db.select().from(fansTiers).where(eq(fansTiers.creatorProfileId, activeProfile.id)).orderBy(fansTiers.sortOrder),
            db.select()
                .from(fansVaultItems)
                .where(and(
                    eq(fansVaultItems.creatorProfileId, activeProfile.id),
                    ne(fansVaultItems.folderName, '__profile_public__'),
                    ne(fansVaultItems.folderName, '__kyc_private__'),
                ))
                .orderBy(desc(fansVaultItems.createdAt))
                .limit(60),
            db.select().from(fansTipMenuItems).where(eq(fansTipMenuItems.creatorProfileId, activeProfile.id)).orderBy(fansTipMenuItems.sortOrder),
            db.select().from(fansPromoLinks).where(eq(fansPromoLinks.creatorProfileId, activeProfile.id)).orderBy(desc(fansPromoLinks.createdAt)),
            db.select({
                id: fansCustomRequests.id,
                fanUserId: fansCustomRequests.fanUserId,
                prompt: fansCustomRequests.prompt,
                offeredAmount: fansCustomRequests.offeredAmount,
                currency: fansCustomRequests.currency,
                deliveryDays: fansCustomRequests.deliveryDays,
                status: fansCustomRequests.status,
                deliveredVaultItemId: fansCustomRequests.deliveredVaultItemId,
                creatorNote: fansCustomRequests.creatorNote,
                createdAt: fansCustomRequests.createdAt,
                updatedAt: fansCustomRequests.updatedAt,
                fanName: users.name,
            }).from(fansCustomRequests)
                .leftJoin(users, eq(fansCustomRequests.fanUserId, users.id))
                .where(eq(fansCustomRequests.creatorProfileId, activeProfile.id))
                .orderBy(desc(fansCustomRequests.createdAt)),
            db.select({
                id: fansAgencyMemberships.id,
                role: fansAgencyMemberships.role,
                splitPct: fansAgencyMemberships.splitPct,
                status: fansAgencyMemberships.status,
                createdAt: fansAgencyMemberships.createdAt,
                memberEmail: users.email,
                memberName: users.name,
            }).from(fansAgencyMemberships)
                .leftJoin(users, eq(fansAgencyMemberships.memberUserId, users.id))
                .where(eq(fansAgencyMemberships.creatorProfileId, activeProfile.id)),
            db.select().from(fansCreatorVerifications)
                .where(eq(fansCreatorVerifications.profileId, activeProfile.id))
                .orderBy(desc(fansCreatorVerifications.createdAt)),
            getCreatorWalletSummary(db, activeProfile.id),
            db.select({
                id: fansPostCollaborators.id,
                postId: fansPostCollaborators.postId,
                roleLabel: fansPostCollaborators.roleLabel,
                revenueSharePct: fansPostCollaborators.revenueSharePct,
                consentStatus: fansPostCollaborators.consentStatus,
                postCaption: fansPosts.caption,
                authorDisplayName: fansCreatorProfiles.displayName,
                authorHandle: fansCreatorProfiles.handle,
            }).from(fansPostCollaborators)
                .innerJoin(fansPosts, eq(fansPostCollaborators.postId, fansPosts.id))
                .innerJoin(fansCreatorProfiles, eq(fansPostCollaborators.creatorProfileId, fansCreatorProfiles.id))
                .where(and(
                    inArray(fansPostCollaborators.collaboratorProfileId, profileIds),
                    eq(fansPostCollaborators.consentStatus, 'pending'),
                )),
            listFansFeedPosts({
                db,
                mediaAdapter,
                viewerUserId: user.id,
                tab: 'for_you',
                kindFilter: 'all',
                creatorProfileId: activeProfile.id,
                includeUnpublished: true,
                limit: 30,
            }),
            getCreatorCrmFans(db, activeProfile.id),
            getCreatorAnalyticsSummary(db, activeProfile.id),
            db.select().from(fansCollections)
                .where(eq(fansCollections.creatorProfileId, activeProfile.id))
                .orderBy(desc(fansCollections.createdAt)),
            db.select().from(fansVipPasses)
                .where(eq(fansVipPasses.creatorProfileId, activeProfile.id))
                .orderBy(desc(fansVipPasses.createdAt)),
            db.select().from(fansCreatorQuickReplies)
                .where(eq(fansCreatorQuickReplies.creatorProfileId, activeProfile.id))
                .orderBy(fansCreatorQuickReplies.sortOrder, desc(fansCreatorQuickReplies.createdAt)),
            db.select().from(agendaProfessionalProfiles)
                .where(eq(agendaProfessionalProfiles.userId, activeProfile.userId))
                .orderBy(desc(agendaProfessionalProfiles.isPublished))
                .limit(2),
            resolveAccountStudioCoverage(db, activeProfile.userId),
            getChatterSalesAttribution(db, activeProfile.id),
            getStudioConsolidatedSummary(db, user.id),
            db.select().from(fansStudioAuditLogs)
                .where(eq(fansStudioAuditLogs.creatorProfileId, activeProfile.id))
                .orderBy(desc(fansStudioAuditLogs.createdAt))
                .limit(30),
            db.select({
                orderKind: fansCheckoutOrders.orderKind,
                amount: fansCheckoutOrders.amount,
                metadataJson: fansCheckoutOrders.metadataJson,
            }).from(fansCheckoutOrders)
                .where(and(
                    eq(fansCheckoutOrders.creatorProfileId, activeProfile.id),
                    eq(fansCheckoutOrders.status, 'approved'),
                    inArray(fansCheckoutOrders.orderKind, ['ppv_post', 'tip', 'tip_menu']),
                )),
            db.select({
                tierId: fansSubscriptions.tierId,
            }).from(fansSubscriptions)
                .where(and(
                    eq(fansSubscriptions.creatorProfileId, activeProfile.id),
                    eq(fansSubscriptions.status, 'active'),
                    gt(fansSubscriptions.expiresAt, new Date()),
                )),
            db.select({
                id: fansConversations.id,
                fanUserId: fansConversations.fanUserId,
            }).from(fansConversations)
                .where(eq(fansConversations.creatorProfileId, activeProfile.id)),
        ]);

        const studioCollectionIds = collections.map((col) => col.id);
        const studioCollectionItems = studioCollectionIds.length > 0
            ? await db.select().from(fansCollectionItems)
                .where(inArray(fansCollectionItems.collectionId, studioCollectionIds))
                .orderBy(fansCollectionItems.sortOrder)
            : [];

        const signedVault = vaultItems
            .filter((item) => item.folderName !== '__profile_public__' && item.folderName !== '__kyc_private__')
            .map((item) => {
                const token = mediaAdapter.signMediaToken({
                    vaultItemId: item.id,
                    viewerUserId: user.id,
                    mode: 'full',
                    ttlSeconds: 3600,
                });
                return {
                    ...item,
                    url: `/api/fans/media/${item.id}?mode=full&token=${encodeURIComponent(token)}`,
                };
            });

        const vaultUrlMap = new Map(signedVault.map((v) => [v.id, v.url]));
        const vaultItemMap = new Map(signedVault.map((v) => [v.id, v]));
        const convIdByFanId = new Map(profileConvRows.map((row) => [row.fanUserId, row.id]));
        const customRequestsEnriched = customRequests.map((cr) => {
            const deliveredItem = cr.deliveredVaultItemId ? vaultItemMap.get(cr.deliveredVaultItemId) ?? null : null;
            return {
                ...cr,
                conversationId: convIdByFanId.get(cr.fanUserId) ?? null,
                deliveredVaultItemTitle: deliveredItem?.title ?? null,
                deliveredVaultItemMediaType: deliveredItem?.mediaType ?? null,
                deliveredVaultItemUrl: deliveredItem?.url ?? null,
            };
        });
        const subsCountByTierId = new Map<string, number>();
        for (const sub of activeTierSubRows) {
            if (!sub.tierId) continue;
            subsCountByTierId.set(sub.tierId, (subsCountByTierId.get(sub.tierId) ?? 0) + 1);
        }
        const tiersWithMetrics = tiers.map((t) => {
            const subscribersCount = subsCountByTierId.get(t.id) ?? 0;
            return {
                ...t,
                subscribersCount,
                revenueAmount: subscribersCount * t.priceAmount,
            };
        });
        const studioCollections = collections.map((col) => {
            const items = studioCollectionItems.filter((ci) => ci.collectionId === col.id);
            const coverId = col.coverVaultItemId ?? items[0]?.vaultItemId ?? null;
            return {
                ...col,
                itemsCount: items.length,
                vaultItemIds: items.map((ci) => ci.vaultItemId),
                coverUrl: coverId ? vaultUrlMap.get(coverId) ?? null : null,
                revenueAmount: (col.salesCount ?? 0) * col.priceAmount,
            };
        });

        const detectedAgenda = ownerAgendaProfiles[0] ?? null;
        const availableAgendaProfile = detectedAgenda
            ? {
                slug: detectedAgenda.slug,
                displayName: detectedAgenda.displayName,
                profession: detectedAgenda.profession,
                isPublished: detectedAgenda.isPublished,
                bookingUrl: `${resolveAgendaAppUrl()}/${detectedAgenda.slug}`,
            }
            : null;

        const studioRole = (activeProfile.studioRole ?? 'owner') as FansAgencyRole;
        const canViewFinancials = studioRole === 'owner' || studioRole === 'manager' || studioRole === 'accounting';
        const canViewCrmDms = studioRole === 'owner' || studioRole === 'manager' || studioRole === 'chatter';
        const canViewTeam = studioRole === 'owner' || studioRole === 'manager' || studioRole === 'accounting';
        const isLegalOwner = activeProfile.userId === user.id;

        let operatorEmail: string | null = null;
        let operatorName: string | null = null;
        let operatorLogoUrl: string | null = null;
        if (activeProfile.operatorUserId && activeProfile.operatorUserId !== activeProfile.userId) {
            const [[opUser], opAgency] = await Promise.all([
                db.select({ email: users.email, name: users.name })
                    .from(users)
                    .where(eq(users.id, activeProfile.operatorUserId))
                    .limit(1),
                findAgencyByOwner(activeProfile.operatorUserId),
            ]);
            operatorEmail = opUser?.email ?? null;
            operatorName = opAgency?.name ?? opUser?.name ?? null;
            operatorLogoUrl = opAgency?.logoUrl ?? null;
        }

        const sanitizedActiveBase = sanitizeCreatorProfileRow(activeProfile);
        const sanitizedActive = {
            ...sanitizedActiveBase,
            studioRole,
            isLegalOwner,
            operatorEmail,
            operatorName,
            operatorLogoUrl,
            paymentConfigHidden: !canViewFinancials,
            ...(canViewFinancials ? {} : {
                mpConnected: false,
                mpUserId: null,
                mpPublicKey: null,
                usdcConnected: false,
                usdcWalletAddress: null,
            }),
        };
        const postOrderRevenueByPostId = new Map<string, { ppvRevenue: number; tipRevenue: number }>();
        for (const ord of approvedPostOrders) {
            const meta = (ord.metadataJson ?? {}) as Record<string, unknown>;
            const postId = typeof meta.postId === 'string' ? meta.postId : null;
            if (!postId) continue;
            const baseAmt = typeof meta.baseAmount === 'number' && meta.baseAmount > 0 ? Math.round(meta.baseAmount) : ord.amount;
            const prev = postOrderRevenueByPostId.get(postId) ?? { ppvRevenue: 0, tipRevenue: 0 };
            if (ord.orderKind === 'ppv_post') prev.ppvRevenue += baseAmt;
            else prev.tipRevenue += baseAmt;
            postOrderRevenueByPostId.set(postId, prev);
        }

        const studioPostsWithMetrics = studioPosts.map((p) => {
            const orderRev = postOrderRevenueByPostId.get(p.id);
            const ppvFallback = p.visibility === 'ppv' ? (p.unlocksCount ?? 0) * (p.ppvPriceAmount ?? 0) : 0;
            const ppvRevenue = Math.max(orderRev?.ppvRevenue ?? 0, ppvFallback);
            const goalRevenue = Math.max(orderRev?.tipRevenue ?? 0, p.goalRaisedAmount ?? 0);
            const revenueAmount = ppvRevenue + goalRevenue;
            const views = p.viewsCount ?? 0;
            const conversionRatePct = p.visibility === 'ppv' && views > 0
                ? Math.min(100, Math.round(((p.unlocksCount ?? 0) / views) * 1000) / 10)
                : null;
            const pollVotesTotal = Object.values(p.pollVoteCounts ?? {}).reduce((sum, n) => sum + n, 0);
            return {
                ...p,
                revenueAmount,
                revenueCurrency: activeProfile.currency,
                conversionRatePct,
                pollVotesTotal,
            };
        });

        return c.json({
            ok: true,
            studioRole,
            isLegalOwner,
            profiles: profiles.map(sanitizeCreatorProfileRow),
            activeProfile: sanitizedActive,
            tiers: tiersWithMetrics,
            vaultItems: studioRole === 'accounting' ? [] : signedVault,
            tipMenu,
            promoLinks,
            collections: studioCollections,
            vipPasses,
            quickReplies: canViewCrmDms ? quickReplies : [],
            availableAgendaProfile,
            customRequests: studioRole === 'accounting' ? [] : customRequestsEnriched,
            agencyMembers: canViewTeam ? agencyMembers : [],
            verifications: studioRole === 'owner' || studioRole === 'manager'
                ? verifications.map((v) => {
                    const refs = parseKycDocumentRefs(v.documentHash);
                    return {
                        id: v.id,
                        kind: v.kind,
                        fullLegalName: v.fullLegalName,
                        birthDate: v.birthDate,
                        documentCountry: v.documentCountry,
                        documentLast4: v.documentLast4,
                        livenessSelfieConfirmed: v.livenessSelfieConfirmed,
                        likenessContractAccepted: v.likenessContractAccepted,
                        twinRealPersonEmail: v.twinRealPersonEmail,
                        evidenceNotes: v.evidenceNotes,
                        status: v.status,
                        rejectionReason: v.rejectionReason,
                        reviewedAt: v.reviewedAt,
                        createdAt: v.createdAt,
                        hasDocumentFront: Boolean(refs.documentFrontVaultId),
                        hasSelfie: Boolean(refs.selfieVaultId),
                    };
                })
                : [],
            wallet: canViewFinancials ? wallet : null,
            pendingCollabInvites: studioRole === 'owner' || studioRole === 'manager' ? pendingCollabRows : [],
            posts: studioRole === 'accounting' || studioRole === 'chatter' ? [] : studioPostsWithMetrics,
            crmFans: canViewCrmDms ? crmFans : [],
            analytics: canViewFinancials ? analytics : null,
            chatterSalesReport: canViewTeam ? chatterSalesReport : [],
            consolidatedSummary: canViewFinancials ? consolidatedSummary : null,
            auditLogs: canViewTeam ? auditLogs : [],
            studioCoverage,
            studioExtraProfileAddon: FANS_STUDIO_EXTRA_PROFILE_ADDON,
            plans: Object.values(effectivePlans),
            packs: FANS_PREPAID_PACKS,
            featuredBoosts: FANS_FEATURED_BOOSTS,
            paymentOptions: canViewFinancials ? sanitizedActive.paymentOptions : [],
            platformBilling,
            usdcNetworks: Object.values(USDC_NETWORKS),
        });
    });

    // ─── Agencia como entidad propia (nombre, logo y equipo) ───────────────
    type FansAgencyRow = typeof fansAgencies.$inferSelect;
    const AGENCY_TEAM_ROLES = ['manager', 'chatter', 'editor', 'accounting'] as const;
    const AGENCY_ROLE_ES: Record<string, string> = { manager: 'Manager', chatter: 'Mensajes', editor: 'Contenido', accounting: 'Finanzas', owner: 'Titular' };

    async function findAgencyByOwner(ownerUserId: string): Promise<FansAgencyRow | null> {
        const [row] = await db.select().from(fansAgencies).where(eq(fansAgencies.ownerUserId, ownerUserId)).limit(1);
        return row ?? null;
    }

    async function ensureAgencyForOwner(ownerUserId: string): Promise<FansAgencyRow> {
        const existing = await findAgencyByOwner(ownerUserId);
        if (existing) return existing;
        const [owner] = await db.select({ name: users.name }).from(users).where(eq(users.id, ownerUserId)).limit(1);
        const name = (owner?.name ?? '').trim().slice(0, 120) || 'Mi agencia';
        await db.insert(fansAgencies).values({ ownerUserId, name }).onConflictDoNothing();
        return (await findAgencyByOwner(ownerUserId))!;
    }

    /**
     * Agencia desde la que trabaja el usuario: la propia si opera perfiles; si solo es
     * manager en perfiles de otra persona, la agencia de esa persona.
     * `assignable` son los perfiles de esa agencia donde el usuario puede armar equipo.
     */
    async function resolveAgencyContext(userId: string) {
        const manageable = await listManageableProfilesForUser(db, userId);
        const operatesOwn = manageable.some((p) => p.operatorUserId === userId);
        const managerOf = manageable.filter((p) => p.studioRole === 'manager' && p.operatorUserId !== userId);
        const ownerUserId = operatesOwn || managerOf.length === 0 ? userId : managerOf[0].operatorUserId;
        const isOwner = ownerUserId === userId;
        const assignable = manageable.filter((p) => p.operatorUserId === ownerUserId && (isOwner || p.studioRole === 'manager'));
        return { manageable, ownerUserId, isOwner, assignable };
    }

    async function requireAgencyManager(userId: string) {
        const ctx = await resolveAgencyContext(userId);
        if (ctx.assignable.length === 0) return null;
        const agency = await ensureAgencyForOwner(ctx.ownerUserId);
        return { ...ctx, agency };
    }

    async function assignTeamMemberToProfiles(input: {
        ctx: NonNullable<Awaited<ReturnType<typeof requireAgencyManager>>>;
        team: typeof fansAgencyTeam.$inferSelect;
        memberEmail: string;
        profileIds: string[];
        actor: { id: string; name: string | null };
    }) {
        const effectivePlans = await loadEffectiveFansSaasPlans(db);
        const assigned: string[] = [];
        const skipped: Array<{ profileId: string; handle: string; reason: string }> = [];
        for (const profileId of Array.from(new Set(input.profileIds))) {
            const profile = input.ctx.assignable.find((p) => p.id === profileId);
            if (!profile) continue;
            if (normalizeFansSaasPlanId(profile.saasPlan) !== 'studio') {
                skipped.push({ profileId, handle: profile.handle, reason: 'necesita el plan Estudio' });
                continue;
            }
            const plan = getFansSaasPlan(profile.saasPlan, effectivePlans);
            const existing = await db
                .select({ memberUserId: fansAgencyMemberships.memberUserId })
                .from(fansAgencyMemberships)
                .where(eq(fansAgencyMemberships.creatorProfileId, profileId));
            const already = existing.some((m) => m.memberUserId === input.team.memberUserId);
            if (!already && existing.length >= plan.maxAgencyMembers) {
                skipped.push({ profileId, handle: profile.handle, reason: `llegó al límite de ${plan.maxAgencyMembers} personas` });
                continue;
            }
            await db.insert(fansAgencyMemberships).values({
                creatorProfileId: profileId,
                memberUserId: input.team.memberUserId,
                role: input.team.role,
                splitPct: input.team.splitPct,
                status: 'active',
                agencyTeamId: input.team.id,
            }).onConflictDoUpdate({
                target: [fansAgencyMemberships.creatorProfileId, fansAgencyMemberships.memberUserId],
                set: { role: input.team.role, splitPct: input.team.splitPct, status: 'active', agencyTeamId: input.team.id },
            });
            if (!already) {
                await recordStudioAuditLog(db, {
                    creatorProfileId: profileId,
                    actorUserId: input.actor.id,
                    actorName: input.actor.name ?? 'Agencia',
                    actorRole: input.ctx.isOwner ? 'owner' : 'manager',
                    action: 'member_invited',
                    summary: `Sumó a ${input.memberEmail} al equipo (${AGENCY_ROLE_ES[input.team.role] ?? input.team.role}, ${input.team.splitPct}%).`,
                });
            }
            assigned.push(profileId);
        }
        return { assigned, skipped };
    }

    function describeSkipped(skipped: Array<{ handle: string; reason: string }>) {
        return skipped.map((s) => `@${s.handle} (${s.reason})`).join(', ');
    }

    // ─── Agencia: vista consolidada de todos los creadores que gestiona el usuario ───
    router.get('/studio/agency', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const ctx = await resolveAgencyContext(user.id);
        const manageable = ctx.manageable;
        const managed = manageable
            .filter((p) => p.studioRole === 'owner' || p.studioRole === 'manager')
            .slice(0, 40);
        const coverage = await resolveAccountStudioCoverage(db, user.id);
        const ownedCount = manageable.filter((p) => p.userId === user.id).length;
        const isAgency = coverage.active
            || managed.some((p) => normalizeFansSaasPlanId(p.saasPlan) === 'studio')
            || managed.length > 1;

        const agencyRow = ctx.isOwner && isAgency && managed.length > 0
            ? await ensureAgencyForOwner(user.id)
            : await findAgencyByOwner(ctx.ownerUserId);
        const agency = agencyRow
            ? { id: agencyRow.id, name: agencyRow.name, logoUrl: agencyRow.logoUrl, isOwner: ctx.isOwner }
            : null;
        const assignableIds = new Set(ctx.assignable.map((p) => p.id));

        if (managed.length === 0) {
            return c.json({
                ok: true,
                isAgency: false,
                agency,
                agencyUserId: user.id,
                agencyName: agency?.name ?? user.name,
                creators: [],
                team: [],
                performance: [],
                slots: { used: ownedCount, max: coverage.maxProfiles, studioActive: coverage.active },
            });
        }

        const ids = managed.map((p) => p.id);
        const now = new Date();
        const [analyticsList, chatterLists, memberRows, convRows, teamRows] = await Promise.all([
            Promise.all(managed.map((p) => getCreatorAnalyticsSummary(db, p.id))),
            Promise.all(managed.map((p) => getChatterSalesAttribution(db, p.id))),
            db.select({
                id: fansAgencyMemberships.id,
                creatorProfileId: fansAgencyMemberships.creatorProfileId,
                memberUserId: fansAgencyMemberships.memberUserId,
                role: fansAgencyMemberships.role,
                splitPct: fansAgencyMemberships.splitPct,
                status: fansAgencyMemberships.status,
                agencyTeamId: fansAgencyMemberships.agencyTeamId,
                memberEmail: users.email,
                memberName: users.name,
            }).from(fansAgencyMemberships)
                .leftJoin(users, eq(fansAgencyMemberships.memberUserId, users.id))
                .where(inArray(fansAgencyMemberships.creatorProfileId, ids)),
            db.select({
                creatorProfileId: fansConversations.creatorProfileId,
                creatorUnreadCount: fansConversations.creatorUnreadCount,
            }).from(fansConversations)
                .where(inArray(fansConversations.creatorProfileId, ids)),
            agencyRow
                ? db.select({
                    id: fansAgencyTeam.id,
                    memberUserId: fansAgencyTeam.memberUserId,
                    role: fansAgencyTeam.role,
                    splitPct: fansAgencyTeam.splitPct,
                    status: fansAgencyTeam.status,
                    memberEmail: users.email,
                    memberName: users.name,
                }).from(fansAgencyTeam)
                    .leftJoin(users, eq(fansAgencyTeam.memberUserId, users.id))
                    .where(eq(fansAgencyTeam.agencyId, agencyRow.id))
                : Promise.resolve([]),
        ]);

        const unreadByProfile = new Map<string, number>();
        for (const row of convRows) {
            unreadByProfile.set(row.creatorProfileId, (unreadByProfile.get(row.creatorProfileId) ?? 0) + (row.creatorUnreadCount ?? 0));
        }

        const creators = managed.map((p, index) => {
            const analytics = analyticsList[index];
            const isDirect = p.userId === user.id || p.operatorUserId === user.id;
            const billing = resolveCreatorBillingState(
                p,
                now,
                5,
                isDirect && coverage.active ? { active: true, expiresAt: coverage.expiresAt, graceEndsAt: coverage.graceEndsAt } : null,
            );
            return {
                id: p.id,
                handle: p.handle,
                displayName: p.displayName,
                avatarUrl: p.avatarUrl,
                currency: p.currency,
                studioRole: p.studioRole,
                isLegalOwner: p.userId === user.id,
                isDelegated: p.userId !== user.id && p.operatorUserId === user.id,
                saasPlan: normalizeFansSaasPlanId(p.saasPlan),
                canAssignTeam: assignableIds.has(p.id),
                billingStatus: billing.effectiveStatus,
                monthNet: analytics.monthNet ?? 0,
                activeSubscribers: analytics.activeSubscribers,
                newSubscribersThisMonth: analytics.newSubscribersThisMonth ?? 0,
                pendingManualPayments: analytics.pendingManualPayments ?? 0,
                unreadCount: unreadByProfile.get(p.id) ?? 0,
            };
        });

        const profileMeta = new Map(managed.map((p) => [p.id, { handle: p.handle, displayName: p.displayName, currency: p.currency }]));
        const teamMap = new Map<string, {
            userId: string;
            teamId: string | null;
            name: string;
            email: string | null;
            role: string | null;
            splitPct: number;
            assignments: Array<{ membershipId: string; profileId: string; handle: string; displayName: string; role: string; splitPct: number; status: string }>;
        }>();
        for (const t of teamRows) {
            if (t.memberUserId === user.id) continue;
            teamMap.set(t.memberUserId, {
                userId: t.memberUserId,
                teamId: t.id,
                name: t.memberName || t.memberEmail || 'Miembro',
                email: t.memberEmail ?? null,
                role: t.role,
                splitPct: t.splitPct ?? 0,
                assignments: [],
            });
        }
        for (const m of memberRows) {
            if (m.memberUserId === user.id) continue;
            const meta = profileMeta.get(m.creatorProfileId);
            if (!meta) continue;
            const entry = teamMap.get(m.memberUserId) ?? {
                userId: m.memberUserId,
                teamId: m.agencyTeamId ?? null,
                name: m.memberName || m.memberEmail || 'Miembro',
                email: m.memberEmail ?? null,
                role: null,
                splitPct: m.splitPct ?? 0,
                assignments: [],
            };
            entry.assignments.push({
                membershipId: m.id,
                profileId: m.creatorProfileId,
                handle: meta.handle,
                displayName: meta.displayName,
                role: m.role,
                splitPct: m.splitPct ?? 0,
                status: m.status,
            });
            teamMap.set(m.memberUserId, entry);
        }

        const performance = managed.flatMap((p, index) => chatterLists[index]
            .filter((row) => row.messagesSentCount > 0 || row.attributedGrossAmount > 0 || row.role !== 'owner')
            .map((row) => ({
                userId: row.userId,
                name: row.name,
                role: row.role,
                splitPct: row.splitPct,
                profileId: p.id,
                handle: p.handle,
                displayName: p.displayName,
                currency: p.currency,
                messagesSentCount: row.messagesSentCount,
                ppvSentCount: row.ppvSentCount,
                attributedSalesCount: row.attributedSalesCount,
                attributedGrossAmount: row.attributedGrossAmount,
                estimatedCommissionAmount: row.estimatedCommissionAmount,
            })));

        return c.json({
            ok: true,
            isAgency,
            agency,
            agencyUserId: user.id,
            agencyName: agency?.name ?? user.name,
            creators,
            team: Array.from(teamMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
            performance,
            slots: { used: ownedCount, max: coverage.maxProfiles, studioActive: coverage.active },
        });
    });

    // Datos públicos mínimos de una agencia para el link de invitación al creador.
    // Acepta el id de la agencia o, para links antiguos, el id de la persona titular.
    router.get('/studio/agency/invite/:agencyId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const agencyUserId = c.req.param('agencyId');
        if (!/^[0-9a-f-]{36}$/i.test(agencyUserId)) return c.json({ ok: false, error: 'Invitación no válida.' }, 400);
        const [byId] = await db.select().from(fansAgencies).where(eq(fansAgencies.id, agencyUserId)).limit(1);
        const agencyRow = byId ?? await findAgencyByOwner(agencyUserId);
        if (agencyRow) {
            return c.json({
                ok: true,
                agency: {
                    id: agencyRow.ownerUserId,
                    agencyId: agencyRow.id,
                    name: agencyRow.name,
                    logoUrl: agencyRow.logoUrl,
                    isSelf: agencyRow.ownerUserId === user.id,
                },
            });
        }
        const [agencyUser] = await db.select({ id: users.id, name: users.name }).from(users).where(eq(users.id, agencyUserId)).limit(1);
        if (!agencyUser) return c.json({ ok: false, error: 'Invitación no válida.' }, 404);
        return c.json({ ok: true, agency: { id: agencyUser.id, name: agencyUser.name || 'Agencia', isSelf: agencyUser.id === user.id } });
    });

    // Nombre (y quitar logo) de la agencia. Solo la persona titular.
    router.patch('/studio/agency', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const ctx = await requireAgencyManager(user.id);
        if (!ctx || !ctx.isOwner) return c.json({ ok: false, error: 'Solo la persona titular de la agencia puede editarla.' }, 403);
        const body = await c.req.json().catch(() => null) as { name?: string; logoUrl?: null } | null;
        const patch: Partial<typeof fansAgencies.$inferInsert> = { updatedAt: new Date() };
        if (typeof body?.name === 'string') {
            const name = body.name.trim().replace(/\s+/g, ' ');
            if (name.length < 2 || name.length > 80) return c.json({ ok: false, error: 'El nombre debe tener entre 2 y 80 caracteres.' }, 400);
            patch.name = name;
        }
        if (body && 'logoUrl' in body && body.logoUrl === null) patch.logoUrl = null;
        const [updated] = await db.update(fansAgencies).set(patch).where(eq(fansAgencies.id, ctx.agency.id)).returning();
        return c.json({ ok: true, agency: { id: updated.id, name: updated.name, logoUrl: updated.logoUrl, isOwner: true }, message: 'Agencia actualizada.' });
    });

    router.post('/studio/agency/logo', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const ctx = await requireAgencyManager(user.id);
        if (!ctx || !ctx.isOwner) return c.json({ ok: false, error: 'Solo la persona titular de la agencia puede cambiar el logo.' }, 403);
        const form = await c.req.formData().catch(() => null);
        const file = form?.get('file');
        if (!(file instanceof File)) return c.json({ ok: false, error: 'Adjunta una imagen.' }, 400);
        if (!file.type.startsWith('image/')) return c.json({ ok: false, error: 'El logo debe ser una imagen.' }, 400);
        if (file.size > 5 * 1024 * 1024) return c.json({ ok: false, error: 'El logo no puede pesar más de 5 MB.' }, 400);
        // La imagen se guarda en el almacenamiento de uno de los perfiles que opera la agencia.
        const holder = ctx.assignable.find((p) => p.userId === user.id) ?? ctx.assignable[0];
        const buffer = Buffer.from(await file.arrayBuffer());
        const stored = await mediaAdapter.savePrivateAsset({
            creatorProfileId: holder.id,
            fileName: file.name || 'logo.jpg',
            mimeType: file.type,
            mediaType: 'image',
            purpose: 'avatar',
            buffer,
        });
        const [item] = await db.insert(fansVaultItems).values({
            creatorProfileId: holder.id,
            uploadedByUserId: user.id,
            folderName: '__profile_public__',
            title: 'Logo agencia',
            mediaType: 'image',
            storageKey: stored.storageKey,
            previewKey: stored.previewKey,
            mimeType: stored.mimeType ?? file.type,
            sizeBytes: stored.sizeBytes,
            width: stored.width,
            height: stored.height,
        }).returning();
        const [updated] = await db.update(fansAgencies)
            .set({ logoUrl: `/api/fans/public-avatar/${item.id}`, updatedAt: new Date() })
            .where(eq(fansAgencies.id, ctx.agency.id))
            .returning();
        return c.json({ ok: true, agency: { id: updated.id, name: updated.name, logoUrl: updated.logoUrl, isOwner: true }, message: 'Logo actualizado.' }, 201);
    });

    // Suma a una persona al equipo de la agencia una sola vez y le da acceso a los creadores elegidos.
    router.post('/studio/agency/team', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const ctx = await requireAgencyManager(user.id);
        if (!ctx) return c.json({ ok: false, error: 'Necesitas gestionar al menos un creador para armar tu equipo.' }, 403);
        const body = await c.req.json().catch(() => null) as { email?: string; role?: string; splitPct?: number; profileIds?: string[] } | null;
        const email = (body?.email ?? '').trim().toLowerCase();
        const role = body?.role ?? '';
        if (!email) return c.json({ ok: false, error: 'Escribe el correo de la persona.' }, 400);
        if (!(AGENCY_TEAM_ROLES as readonly string[]).includes(role)) return c.json({ ok: false, error: 'Rol de equipo no válido.' }, 400);
        if (role === 'manager' && !ctx.isOwner) return c.json({ ok: false, error: 'Solo la persona titular puede sumar managers.' }, 403);

        const [target] = await db.select().from(users).where(eq(users.email, email)).limit(1);
        if (!target) return c.json({ ok: false, error: 'No encontramos una cuenta de Simple con ese correo. Pídele que se registre primero.' }, 404);
        if (target.id === ctx.ownerUserId || target.id === user.id) return c.json({ ok: false, error: 'Esa cuenta ya es parte de la dirección de la agencia.' }, 400);

        const [current] = await db.select().from(fansAgencyTeam)
            .where(and(eq(fansAgencyTeam.agencyId, ctx.agency.id), eq(fansAgencyTeam.memberUserId, target.id))).limit(1);
        if (current?.role === 'manager' && !ctx.isOwner) return c.json({ ok: false, error: 'Solo la persona titular puede cambiar a un manager.' }, 403);

        const splitPct = Math.max(0, Math.min(50, Math.round(Number(body?.splitPct) || 0)));
        const [team] = await db.insert(fansAgencyTeam).values({
            agencyId: ctx.agency.id,
            memberUserId: target.id,
            role,
            splitPct,
            status: 'active',
        }).onConflictDoUpdate({
            target: [fansAgencyTeam.agencyId, fansAgencyTeam.memberUserId],
            set: { role, splitPct, status: 'active', updatedAt: new Date() },
        }).returning();
        await db.update(fansAgencyMemberships).set({ role, splitPct }).where(eq(fansAgencyMemberships.agencyTeamId, team.id));

        const { assigned, skipped } = await assignTeamMemberToProfiles({
            ctx,
            team,
            memberEmail: target.email,
            profileIds: Array.isArray(body?.profileIds) ? body!.profileIds : [],
            actor: user,
        });
        const who = target.name || target.email;
        const message = skipped.length > 0
            ? `${who} quedó en tu equipo, pero no pudimos darle acceso a ${describeSkipped(skipped)}.`
            : assigned.length > 0
                ? `${who} ya es parte de tu equipo.`
                : `${who} quedó en tu equipo. Aún no tiene creadores asignados.`;
        return c.json({ ok: true, member: team, assignedCount: assigned.length, skipped, message }, 201);
    });

    // Cambia rol, comisión o creadores asignados de una persona del equipo.
    router.patch('/studio/agency/team/:teamId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const ctx = await requireAgencyManager(user.id);
        if (!ctx) return c.json({ ok: false, error: 'No autorizado.' }, 403);
        const [team] = await db.select().from(fansAgencyTeam)
            .where(and(eq(fansAgencyTeam.id, c.req.param('teamId')), eq(fansAgencyTeam.agencyId, ctx.agency.id))).limit(1);
        if (!team) return c.json({ ok: false, error: 'Esa persona no está en tu equipo.' }, 404);
        const body = await c.req.json().catch(() => null) as { role?: string; splitPct?: number; profileIds?: string[] } | null;
        if (team.role === 'manager' && !ctx.isOwner) return c.json({ ok: false, error: 'Solo la persona titular puede cambiar a un manager.' }, 403);
        const role = body?.role ?? team.role;
        if (!(AGENCY_TEAM_ROLES as readonly string[]).includes(role)) return c.json({ ok: false, error: 'Rol de equipo no válido.' }, 400);
        if (role === 'manager' && !ctx.isOwner) return c.json({ ok: false, error: 'Solo la persona titular puede sumar managers.' }, 403);
        const splitPct = body?.splitPct === undefined ? team.splitPct : Math.max(0, Math.min(50, Math.round(Number(body.splitPct) || 0)));

        const [updated] = await db.update(fansAgencyTeam).set({ role, splitPct, updatedAt: new Date() })
            .where(eq(fansAgencyTeam.id, team.id)).returning();
        await db.update(fansAgencyMemberships).set({ role, splitPct }).where(eq(fansAgencyMemberships.agencyTeamId, team.id));

        let skipped: Array<{ profileId: string; handle: string; reason: string }> = [];
        if (Array.isArray(body?.profileIds)) {
            const assignableIds = ctx.assignable.map((p) => p.id);
            const wanted = new Set(body!.profileIds.filter((id) => assignableIds.includes(id)));
            const current = await db.select({ creatorProfileId: fansAgencyMemberships.creatorProfileId }).from(fansAgencyMemberships)
                .where(and(eq(fansAgencyMemberships.memberUserId, team.memberUserId), inArray(fansAgencyMemberships.creatorProfileId, assignableIds)));
            const toRemove = current.map((m) => m.creatorProfileId).filter((id) => !wanted.has(id));
            if (toRemove.length > 0) {
                await db.delete(fansAgencyMemberships).where(and(
                    eq(fansAgencyMemberships.memberUserId, team.memberUserId),
                    inArray(fansAgencyMemberships.creatorProfileId, toRemove),
                ));
                for (const profileId of toRemove) {
                    await recordStudioAuditLog(db, {
                        creatorProfileId: profileId,
                        actorUserId: user.id,
                        actorName: user.name,
                        actorRole: ctx.isOwner ? 'owner' : 'manager',
                        action: 'member_removed',
                        summary: `Quitó el acceso de una persona del equipo (${AGENCY_ROLE_ES[team.role] ?? team.role}).`,
                    });
                }
            }
            const [member] = await db.select({ email: users.email }).from(users).where(eq(users.id, team.memberUserId)).limit(1);
            ({ skipped } = await assignTeamMemberToProfiles({
                ctx,
                team: updated,
                memberEmail: member?.email ?? 'una persona',
                profileIds: Array.from(wanted),
                actor: user,
            }));
        }
        return c.json({
            ok: true,
            member: updated,
            skipped,
            message: skipped.length > 0 ? `Guardado, salvo ${describeSkipped(skipped)}.` : 'Cambios guardados.',
        });
    });

    // Saca a una persona del equipo y de todos los creadores de la agencia.
    router.delete('/studio/agency/team/:teamId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const ctx = await requireAgencyManager(user.id);
        if (!ctx) return c.json({ ok: false, error: 'No autorizado.' }, 403);
        const [team] = await db.select().from(fansAgencyTeam)
            .where(and(eq(fansAgencyTeam.id, c.req.param('teamId')), eq(fansAgencyTeam.agencyId, ctx.agency.id))).limit(1);
        if (!team) return c.json({ ok: false, error: 'Esa persona no está en tu equipo.' }, 404);
        if (team.role === 'manager' && !ctx.isOwner) return c.json({ ok: false, error: 'Solo la persona titular puede quitar a un manager.' }, 403);
        const assignableIds = ctx.assignable.map((p) => p.id);
        const removed = await db.delete(fansAgencyMemberships).where(and(
            eq(fansAgencyMemberships.memberUserId, team.memberUserId),
            or(eq(fansAgencyMemberships.agencyTeamId, team.id), inArray(fansAgencyMemberships.creatorProfileId, assignableIds)),
        )).returning({ creatorProfileId: fansAgencyMemberships.creatorProfileId });
        await db.delete(fansAgencyTeam).where(eq(fansAgencyTeam.id, team.id));
        for (const row of removed) {
            await recordStudioAuditLog(db, {
                creatorProfileId: row.creatorProfileId,
                actorUserId: user.id,
                actorName: user.name,
                actorRole: ctx.isOwner ? 'owner' : 'manager',
                action: 'member_removed',
                summary: `Sacó del equipo a una persona (${AGENCY_ROLE_ES[team.role] ?? team.role}).`,
            });
        }
        return c.json({ ok: true, message: 'Persona quitada del equipo.' });
    });

    // ─── Create Creator / AI Profile ───────────────────────────────────────
    router.post('/studio/profiles', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const body = await c.req.json().catch(() => null);
        const parsed = createProfileSchema.safeParse(body);
        if (!parsed.success) {
            return c.json({ ok: false, error: 'Datos de perfil inválidos.', details: parsed.error.flatten() }, 400);
        }

        const data = parsed.data;
        const handle = sanitizeFansHandle(data.handle);
        if (handle.length < 3) {
            return c.json({ ok: false, error: 'El @usuario debe tener al menos 3 caracteres alfanuméricos.' }, 400);
        }

        const antiFraudCheck = validateAntiCatfishingOrThrow(kycAdapter, data.creatorKind, {
            bio: data.bio,
            headline: data.headline,
        });
        if (!antiFraudCheck.ok) {
            return c.json({ ok: false, error: antiFraudCheck.reason, code: 'AI_CATFISHING_BLOCKED' }, 422);
        }

        const existingHandle = await db
            .select({ id: fansCreatorProfiles.id })
            .from(fansCreatorProfiles)
            .where(eq(fansCreatorProfiles.handle, handle))
            .limit(1);

        if (existingHandle.length > 0) {
            return c.json({ ok: false, error: `El @${handle} ya está ocupado.` }, 409);
        }

        const studioCoverage = await resolveAccountStudioCoverage(db, user.id);
        const effectivePlans = await loadEffectiveFansSaasPlans(db);
        if (studioCoverage.profilesCount > 0 && studioCoverage.profilesCount >= studioCoverage.maxProfiles) {
            return c.json({
                ok: false,
                code: 'PROFILE_LIMIT_REACHED',
                error: studioCoverage.active
                    ? `Tu Estudio llegó al límite de ${studioCoverage.maxProfiles} páginas. Suma otra (+US$15/mes) en Configuración → Plan.`
                    : 'Los planes individuales permiten 1 página. Con Estudio manejas varias.',
            }, 402);
        }

        const currency = 'USD' as FansCurrencyCode;
        const currencyMeta = FANS_CURRENCY_META[currency];
        const inheritsStudio = studioCoverage.active;

        const [created] = await db.insert(fansCreatorProfiles).values({
            userId: user.id,
            accountId: user.primaryAccountId ?? null,
            handle,
            displayName: data.displayName.trim(),
            headline: data.headline?.trim() ?? null,
            bio: data.bio?.trim() ?? null,
            category: data.category ?? 'lifestyle',
            countryCode: (data.countryCode ?? 'CL').toUpperCase(),
            currency,
            creatorKind: data.creatorKind,
            operatorUserId: user.id,
            contentLane: data.contentLane === 'adult_verified' ? 'sfw' : data.contentLane, // +18 lane unlocked after KYC approval
            verificationStatus: 'pending',
            aiAssistantEnabled: data.aiAssistantEnabled ?? (data.creatorKind !== 'human_verified'),
            aiDisclosureText: data.creatorKind !== 'human_verified'
                ? (data.aiDisclosureText?.trim() || 'Personaje digital IA operado con transparencia en SimpleFans.')
                : null,
            saasPlan: inheritsStudio ? 'studio' : 'starter',
            saasStatus: 'pending_verification',
            saasExpiresAt: inheritsStudio ? studioCoverage.expiresAt : null,
            saasGraceEndsAt: inheritsStudio ? studioCoverage.graceEndsAt : null,
            saasTrialConsumed: false,
            storageQuotaBytes: inheritsStudio
                ? effectivePlans.studio.storageQuotaBytes
                : effectivePlans.starter.storageQuotaBytes,
        }).returning();

        // Plan inicial neutro: sirve igual a un entrenador, una fotógrafa o un perfil +18.
        await db.insert(fansTiers).values({
            creatorProfileId: created.id,
            name: 'Suscripción Exclusiva',
            description: 'Acceso a todo mi contenido exclusivo y prioridad en mensajes.',
            priceAmount: currencyMeta.defaultSubPrice,
            currency,
            perksJson: ['Contenido exclusivo para suscriptores', 'Mensajes directos prioritarios', 'Votaciones exclusivas'],
        });

        // Create initial KYC record if provided
        if (data.kycFullLegalName) {
            const kycKind = data.creatorKind === 'ai_virtual'
                ? 'ai_operator_kyc'
                : data.creatorKind === 'ai_authorized_twin'
                    ? 'ai_twin_consent'
                    : 'human_2257';

            await db.insert(fansCreatorVerifications).values({
                profileId: created.id,
                applicantUserId: user.id,
                kind: kycKind,
                fullLegalName: data.kycFullLegalName,
                birthDate: data.kycBirthDate ?? '1995-01-01',
                documentCountry: (data.kycDocumentCountry ?? data.countryCode ?? 'CL').toUpperCase(),
                documentLast4: data.kycDocumentLast4 ?? '0000',
                livenessSelfieConfirmed: data.kycLivenessConfirmed ?? true,
                likenessContractAccepted: data.kycLikenessContractAccepted ?? (data.creatorKind !== 'ai_authorized_twin'),
                twinRealPersonEmail: data.twinRealPersonEmail ?? null,
                status: 'pending',
            });
        }

        return c.json({
            ok: true,
            profile: sanitizeCreatorProfileRow(created),
            message: data.contentLane === 'adult_verified'
                ? 'Perfil creado. Aprueba tu verificación de identidad para activar contenido +18 e iniciar tus 14 días de prueba gratis.'
                : 'Perfil creado. Aprueba tu verificación de identidad para iniciar tus 14 días de prueba gratis y aparecer en Explorar.',
        }, 201);
    });

    router.patch('/studio/profiles/:id', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isOwnerOrOperator) {
            return c.json({ ok: false, error: 'No autorizado para editar este perfil.' }, 403);
        }

        const body = await c.req.json().catch(() => null);
        const parsed = updateProfileSchema.safeParse(body);
        if (!parsed.success) {
            return c.json({ ok: false, error: 'Datos inválidos.' }, 400);
        }

        const data = parsed.data;
        const antiFraud = validateAntiCatfishingOrThrow(kycAdapter, access.profile.creatorKind as FansCreatorKind, {
            bio: data.bio ?? access.profile.bio,
            headline: data.headline ?? access.profile.headline,
        });
        if (!antiFraud.ok) {
            return c.json({ ok: false, error: antiFraud.reason, code: 'AI_CATFISHING_BLOCKED' }, 422);
        }

        if (data.contentLane === 'adult_verified' && access.profile.verificationStatus !== 'verified') {
            return c.json({
                ok: false,
                code: 'KYC_REQUIRED_FOR_ADULT_LANE',
                error: 'Para activar contenido +18 primero debe aprobarse tu verificación de identidad.',
            }, 422);
        }

        const effectivePlans = await loadEffectiveFansSaasPlans(db);
        const plan = getFansSaasPlan(access.profile.saasPlan, effectivePlans);
        if (data.customDomain && !plan.customDomainAllowed) {
            return c.json({
                ok: false,
                error: 'Tu plan actual no incluye dominio propio. Cambia a Creador o Estudio.',
            }, 422);
        }

        const [updated] = await db
            .update(fansCreatorProfiles)
            .set({
                displayName: data.displayName ?? access.profile.displayName,
                headline: data.headline !== undefined ? data.headline : access.profile.headline,
                bio: data.bio !== undefined ? data.bio : access.profile.bio,
                category: data.category ?? access.profile.category,
                currency: data.currency ?? access.profile.currency,
                contentLane: data.contentLane ?? access.profile.contentLane,
                avatarUrl: data.avatarUrl !== undefined ? data.avatarUrl : access.profile.avatarUrl,
                coverUrl: data.coverUrl !== undefined ? data.coverUrl : access.profile.coverUrl,
                customDomain: data.customDomain !== undefined
                    ? (data.customDomain?.trim() ? data.customDomain.trim().toLowerCase() : null)
                    : access.profile.customDomain,
                customDomainVerified: data.customDomainVerified !== undefined
                    ? (Boolean(data.customDomain ?? access.profile.customDomain) && data.customDomainVerified)
                    : access.profile.customDomainVerified,
                agendaSlug: data.agendaSlug !== undefined
                    ? (data.agendaSlug?.trim() ? data.agendaSlug.trim().toLowerCase() : null)
                    : access.profile.agendaSlug,
                linkInBioTheme: data.linkInBioTheme !== undefined ? data.linkInBioTheme : access.profile.linkInBioTheme,
                aiAssistantEnabled: data.aiAssistantEnabled ?? access.profile.aiAssistantEnabled,
                aiDisclosureText: data.aiDisclosureText !== undefined ? data.aiDisclosureText : access.profile.aiDisclosureText,
                allowsCollabs: data.allowsCollabs ?? access.profile.allowsCollabs,
                tipMenuEnabled: data.tipMenuEnabled ?? access.profile.tipMenuEnabled,
                customRequestsEnabled: data.customRequestsEnabled ?? access.profile.customRequestsEnabled,
                updatedAt: new Date(),
            })
            .where(eq(fansCreatorProfiles.id, profileId))
            .returning();

        return c.json({ ok: true, profile: sanitizeCreatorProfileRow(updated) });
    });

    router.post('/studio/profiles/:id/custom-domain/verify', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isOwnerOrOperator) {
            return c.json({ ok: false, error: 'Solo el titular puede verificar el dominio.' }, 403);
        }

        const effectivePlans = await loadEffectiveFansSaasPlans(db);
        const plan = getFansSaasPlan(access.profile.saasPlan, effectivePlans);
        if (!plan.customDomainAllowed) {
            return c.json({ ok: false, error: 'Tu plan actual no incluye dominio propio.' }, 422);
        }

        const domain = access.profile.customDomain?.trim();
        if (!domain) {
            return c.json({ ok: false, error: 'Primero guarda un dominio para verificarlo.' }, 400);
        }

        const targetHost = (process.env.FANS_CUSTOM_DOMAIN_TARGET || 'simplefans.app').trim().toLowerCase();
        const check = await verifyCustomDomainDns(domain, targetHost);
        if (!check.verified) {
            await db.update(fansCreatorProfiles)
                .set({ customDomainVerified: false, updatedAt: new Date() })
                .where(eq(fansCreatorProfiles.id, profileId));
            return c.json({ ok: false, error: check.error || `Aún no detectamos ${domain} apuntando a ${targetHost}.` }, 422);
        }

        const [updated] = await db.update(fansCreatorProfiles)
            .set({ customDomainVerified: true, updatedAt: new Date() })
            .where(eq(fansCreatorProfiles.id, profileId))
            .returning();

        return c.json({ ok: true, profile: updated ? sanitizeCreatorProfileRow(updated) : null, method: check.method });
    });

    router.post('/studio/profiles/:id/media-profile', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isOwnerOrOperator) {
            return c.json({ ok: false, error: 'Solo el titular puede actualizar avatar o portada.' }, 403);
        }

        const contentType = c.req.header('content-type') ?? '';
        let kind: 'avatar' | 'cover';
        let fileName = 'avatar.jpg';
        let mimeType = 'image/jpeg';
        let buffer: Buffer;

        if (contentType.includes('multipart/form-data')) {
            const form = await c.req.formData();
            kind = form.get('kind') === 'cover' ? 'cover' : 'avatar';
            const file = form.get('file');
            if (!(file instanceof File)) {
                return c.json({ ok: false, error: 'Adjunta una imagen en el campo file.' }, 400);
            }
            fileName = file.name || fileName;
            mimeType = file.type || mimeType;
            buffer = Buffer.from(await file.arrayBuffer());
        } else {
            const body = await c.req.json().catch(() => null) as {
                kind?: 'avatar' | 'cover';
                fileName?: string;
                mimeType?: string;
                base64Data?: string;
            } | null;
            if (!body?.base64Data) {
                return c.json({ ok: false, error: 'Imagen requerida.' }, 400);
            }
            kind = body.kind === 'cover' ? 'cover' : 'avatar';
            fileName = body.fileName ?? fileName;
            mimeType = body.mimeType ?? mimeType;
            const rawB64 = body.base64Data.includes(',') ? body.base64Data.split(',')[1] : body.base64Data;
            buffer = Buffer.from(rawB64, 'base64');
        }

        const stored = await mediaAdapter.savePrivateAsset({
            creatorProfileId: profileId,
            fileName,
            mimeType,
            mediaType: 'image',
            purpose: kind,
            buffer,
        });

        const [item] = await db.insert(fansVaultItems).values({
            creatorProfileId: profileId,
            uploadedByUserId: user.id,
            folderName: '__profile_public__',
            title: kind === 'cover' ? 'Portada Perfil' : 'Avatar Perfil',
            mediaType: 'image',
            storageKey: stored.storageKey,
            previewKey: stored.previewKey,
            mimeType: stored.mimeType ?? mimeType,
            sizeBytes: stored.sizeBytes,
            width: stored.width,
            height: stored.height,
        }).returning();

        const publicUrl = `/api/fans/public-avatar/${item.id}`;
        const [updated] = await db.update(fansCreatorProfiles).set({
            ...(kind === 'cover' ? { coverUrl: publicUrl } : { avatarUrl: publicUrl }),
            updatedAt: new Date(),
        }).where(eq(fansCreatorProfiles.id, profileId)).returning();

        return c.json({ ok: true, url: publicUrl, profile: updated ? sanitizeCreatorProfileRow(updated) : null }, 201);
    });

    router.delete('/studio/profiles/:id/media-profile', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isOwnerOrOperator) {
            return c.json({ ok: false, error: 'Solo el titular puede quitar avatar o portada.' }, 403);
        }
        const kind = c.req.query('kind') === 'cover' ? 'cover' : 'avatar';
        const [updated] = await db.update(fansCreatorProfiles).set({
            ...(kind === 'cover' ? { coverUrl: null } : { avatarUrl: null }),
            updatedAt: new Date(),
        }).where(eq(fansCreatorProfiles.id, profileId)).returning();
        return c.json({ ok: true, profile: updated ? sanitizeCreatorProfileRow(updated) : null });
    });

    router.post('/studio/profiles/:id/kyc', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isOwnerOrOperator) {
            return c.json({ ok: false, error: 'Solo el titular puede enviar su verificación de identidad.' }, 403);
        }

        const body = await c.req.json().catch(() => null);
        const parsed = kycSubmissionSchema.safeParse(body);
        if (!parsed.success) {
            return c.json({ ok: false, error: 'Completa tu nombre legal, país y fecha de nacimiento.' }, 400);
        }

        if (!isBirthDateAdult(parsed.data.birthDate)) {
            return c.json({ ok: false, error: 'Debes ser mayor de 18 años para verificarte como creador.' }, 400);
        }
        if (parsed.data.kind === 'ai_twin_consent' && !parsed.data.twinRealPersonEmail) {
            return c.json({ ok: false, error: 'Ingresa el correo de la persona que autoriza el uso de su imagen.' }, 400);
        }

        const candidateVaultIds = [parsed.data.documentFrontVaultId, parsed.data.selfieVaultId].filter(Boolean) as string[];
        if (candidateVaultIds.length > 0) {
            const ownedVaults = await db
                .select({ id: fansVaultItems.id })
                .from(fansVaultItems)
                .where(and(
                    eq(fansVaultItems.creatorProfileId, profileId),
                    inArray(fansVaultItems.id, candidateVaultIds),
                ));
            if (ownedVaults.length !== new Set(candidateVaultIds).size) {
                return c.json({ ok: false, error: 'Alguno de los archivos adjuntos no pertenece a este perfil.' }, 400);
            }
        }

        const packedRefs = formatKycDocumentRefs({
            documentFrontVaultId: parsed.data.documentFrontVaultId,
            selfieVaultId: parsed.data.selfieVaultId,
        });

        const [existingPending] = await db
            .select()
            .from(fansCreatorVerifications)
            .where(and(
                eq(fansCreatorVerifications.profileId, profileId),
                eq(fansCreatorVerifications.status, 'pending'),
            ))
            .orderBy(desc(fansCreatorVerifications.createdAt))
            .limit(1);

        // Sin foto del documento y selfie no se puede comprobar la edad: ambas son obligatorias.
        const prevPendingRefs = existingPending ? parseKycDocumentRefs(existingPending.documentHash) : null;
        const effectiveDocId = parsed.data.documentFrontVaultId ?? prevPendingRefs?.documentFrontVaultId ?? null;
        const effectiveSelfieId = parsed.data.selfieVaultId ?? prevPendingRefs?.selfieVaultId ?? null;
        if (!effectiveDocId || !effectiveSelfieId) {
            return c.json({ ok: false, error: 'Adjunta la foto de tu documento y una selfie sosteniéndolo.' }, 400);
        }

        if (existingPending) {
            const prevRefs = parseKycDocumentRefs(existingPending.documentHash);
            const mergedRefs = formatKycDocumentRefs({
                documentFrontVaultId: parsed.data.documentFrontVaultId ?? prevRefs.documentFrontVaultId,
                selfieVaultId: parsed.data.selfieVaultId ?? prevRefs.selfieVaultId,
            });
            const [updated] = await db.update(fansCreatorVerifications).set({
                kind: parsed.data.kind,
                fullLegalName: parsed.data.fullLegalName,
                birthDate: parsed.data.birthDate,
                documentCountry: parsed.data.documentCountry.toUpperCase(),
                documentLast4: parsed.data.documentLast4 ?? existingPending.documentLast4,
                documentHash: mergedRefs,
                livenessSelfieConfirmed: parsed.data.livenessSelfieConfirmed,
                likenessContractAccepted: parsed.data.likenessContractAccepted,
                twinRealPersonEmail: parsed.data.twinRealPersonEmail ?? null,
                evidenceNotes: parsed.data.evidenceNotes ?? existingPending.evidenceNotes,
            }).where(eq(fansCreatorVerifications.id, existingPending.id)).returning();

            void enqueueKycAutoChecks(db, existingPending.id)
                .catch((err) => logger.error('[kyc-auto] no se pudo analizar la verificación', err));
            return c.json({ ok: true, verification: updated, updated: true }, 200);
        }

        const [submission] = await db.insert(fansCreatorVerifications).values({
            profileId,
            applicantUserId: user.id,
            kind: parsed.data.kind,
            fullLegalName: parsed.data.fullLegalName,
            birthDate: parsed.data.birthDate,
            documentCountry: parsed.data.documentCountry.toUpperCase(),
            documentLast4: parsed.data.documentLast4 ?? null,
            documentHash: packedRefs,
            livenessSelfieConfirmed: parsed.data.livenessSelfieConfirmed,
            likenessContractAccepted: parsed.data.likenessContractAccepted,
            twinRealPersonEmail: parsed.data.twinRealPersonEmail ?? null,
            evidenceNotes: parsed.data.evidenceNotes ?? null,
            status: 'pending',
        }).returning();

        // Ayudas automáticas para el revisor (en segundo plano, no bloquea la respuesta).
        void enqueueKycAutoChecks(db, submission.id)
            .catch((err) => logger.error('[kyc-auto] no se pudo analizar la verificación', err));

        // Aviso al equipo revisor; si el correo falla, la solicitud igual queda registrada.
        void sendFansKycReviewRequestEmail(db, {
            handle: access.profile.handle,
            displayName: access.profile.displayName,
            kind: parsed.data.kind,
            documentCountry: parsed.data.documentCountry.toUpperCase(),
        }).catch((err) => logger.error('[fans-kyc-email] no se pudo enviar el aviso', err));

        return c.json({ ok: true, verification: submission }, 201);
    });

    // ─── Vault Private Upload ──────────────────────────────────────────────
    router.post('/studio/profiles/:id/vault/upload', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || (!access.isManagerOrOwner && access.role !== 'editor')) {
            return c.json({ ok: false, error: 'Sin permiso para subir archivos a la bóveda.' }, 403);
        }

        const contentType = c.req.header('content-type') ?? '';
        let fileName = 'archivo.jpg';
        let mimeType = 'image/jpeg';
        let mediaType: 'image' | 'video' | 'audio';
        let folderName: string;
        let title: string;
        let buffer: Buffer;
        let posterBuffer: Buffer | null = null;

        if (contentType.includes('multipart/form-data')) {
            const form = await c.req.formData();
            const file = form.get('file');
            const poster = form.get('poster');
            folderName = String(form.get('folderName') || 'General').slice(0, 80);
            title = String(form.get('title') || (file instanceof File ? file.name : 'Media')).slice(0, 160);
            if (!(file instanceof File)) {
                return c.json({ ok: false, error: 'Adjunta un archivo válido en el campo file.' }, 400);
            }
            fileName = file.name || fileName;
            mimeType = file.type || mimeType;
            mediaType = mimeType.startsWith('video/') ? 'video' : mimeType.startsWith('audio/') ? 'audio' : 'image';
            buffer = Buffer.from(await file.arrayBuffer());
            if (poster instanceof File) {
                posterBuffer = Buffer.from(await poster.arrayBuffer());
            }
        } else {
            const body = await c.req.json().catch(() => null) as {
                title?: string;
                folderName?: string;
                fileName?: string;
                mimeType?: string;
                mediaType?: 'image' | 'video' | 'audio';
                base64Data?: string;
                posterBase64?: string;
            } | null;
            if (!body?.base64Data) {
                return c.json({ ok: false, error: 'Envía multipart formData o JSON con base64Data.' }, 400);
            }
            fileName = body.fileName ?? fileName;
            mimeType = body.mimeType ?? mimeType;
            mediaType = body.mediaType ?? 'image';
            folderName = body.folderName ?? 'General';
            title = body.title ?? fileName;
            const rawB64 = body.base64Data.includes(',') ? body.base64Data.split(',')[1] : body.base64Data;
            buffer = Buffer.from(rawB64, 'base64');
            if (body.posterBase64) {
                const rawPoster = body.posterBase64.includes(',') ? body.posterBase64.split(',')[1] : body.posterBase64;
                posterBuffer = Buffer.from(rawPoster, 'base64');
            }
        }

        if (buffer.byteLength === 0) {
            return c.json({ ok: false, error: 'Archivo vacío.' }, 400);
        }
        const effectivePlans = await loadEffectiveFansSaasPlans(db);
        const uploadPlan = getFansSaasPlan(access.profile.saasPlan, effectivePlans);
        const uploadBilling = resolveCreatorBillingState(access.profile);
        if (uploadBilling.effectiveStatus === 'paused' || uploadBilling.effectiveStatus === 'suspended') {
            return c.json({
                ok: false,
                code: 'CREATOR_PLAN_PAUSED',
                error: 'Tu perfil está pausado por vencimiento de prueba o plan. Renueva en Configuración → Plan para subir nuevos archivos.',
            }, 402);
        }
        if (buffer.byteLength > uploadPlan.maxFileSizeBytes) {
            const maxMb = Math.round(uploadPlan.maxFileSizeBytes / (1024 * 1024));
            return c.json({
                ok: false,
                error: `El archivo supera el límite por subida de tu plan (${maxMb} MB).`,
            }, 413);
        }
        const graceBytes = Math.min(250 * 1024 * 1024, Math.round(access.profile.storageQuotaBytes * 0.1));
        if (access.profile.vaultUsedBytes + buffer.byteLength > access.profile.storageQuotaBytes + graceBytes) {
            return c.json({ ok: false, error: 'Alcanzaste la capacidad de tu plan. Libera archivos o mejora a Creador / Estudio.' }, 422);
        }

        const stored = await mediaAdapter.savePrivateAsset({
            creatorProfileId: profileId,
            fileName,
            mimeType,
            mediaType,
            buffer,
            posterBuffer,
        });
        const finalMimeType = stored.mimeType ?? mimeType;

        const [item] = await db.insert(fansVaultItems).values({
            creatorProfileId: profileId,
            uploadedByUserId: user.id,
            folderName,
            title,
            mediaType,
            storageKey: stored.storageKey,
            previewKey: stored.previewKey,
            mimeType: finalMimeType,
            sizeBytes: stored.sizeBytes,
            durationSeconds: stored.durationSeconds,
            width: stored.width,
            height: stored.height,
        }).returning();

        await db
            .update(fansCreatorProfiles)
            .set({ vaultUsedBytes: sql`${fansCreatorProfiles.vaultUsedBytes} + ${stored.sizeBytes}` })
            .where(eq(fansCreatorProfiles.id, profileId));

        const signedToken = mediaAdapter.signMediaToken({
            vaultItemId: item.id,
            viewerUserId: user.id,
            mode: 'full',
            ttlSeconds: 3600,
        });

        return c.json({
            ok: true,
            item: {
                ...item,
                url: `/api/fans/media/${item.id}?mode=full&token=${encodeURIComponent(signedToken)}`,
            },
        }, 201);
    });

    router.delete('/studio/profiles/:id/vault/:vaultItemId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const vaultItemId = c.req.param('vaultItemId');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || (!access.isOwnerOrOperator && access.role !== 'editor')) {
            return c.json({ ok: false, error: 'Sin permiso para eliminar archivos.' }, 403);
        }

        const [item] = await db.select().from(fansVaultItems).where(and(
            eq(fansVaultItems.id, vaultItemId),
            eq(fansVaultItems.creatorProfileId, profileId),
        )).limit(1);
        if (!item) return c.json({ ok: false, error: 'Archivo no encontrado en Bóveda.' }, 404);

        await db.delete(fansVaultItems).where(eq(fansVaultItems.id, item.id));
        await db.update(fansCreatorProfiles)
            .set({ vaultUsedBytes: sql`GREATEST(0, ${fansCreatorProfiles.vaultUsedBytes} - ${item.sizeBytes})` })
            .where(eq(fansCreatorProfiles.id, profileId));
        await mediaAdapter.deleteStoredFiles([item.storageKey, item.previewKey]);

        return c.json({ ok: true, deletedId: item.id });
    });

    // ─── Publish Post / Reel / Story + Collaboration Engine ────────────────
    router.post('/studio/profiles/:id/posts', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || (!access.isManagerOrOwner && access.role !== 'editor')) {
            return c.json({ ok: false, error: 'Sin permiso para publicar en este perfil.' }, 403);
        }

        const body = await c.req.json().catch(() => null);
        const parsed = createPostSchema.safeParse(body);
        if (!parsed.success) {
            return c.json({ ok: false, error: 'Datos de publicación inválidos.', details: parsed.error.flatten() }, 400);
        }

        const data = parsed.data;
        const antiFraud = validateAntiCatfishingOrThrow(kycAdapter, access.profile.creatorKind as FansCreatorKind, {
            caption: data.caption,
        });
        if (!antiFraud.ok) {
            return c.json({ ok: false, error: antiFraud.reason, code: 'AI_CATFISHING_BLOCKED' }, 422);
        }

        const effectiveLane = (data.contentLane ?? access.profile.contentLane ?? 'sfw') as FansContentLane;
        if (effectiveLane === 'adult_verified' && access.profile.verificationStatus !== 'verified') {
            return c.json({
                ok: false,
                code: 'KYC_REQUIRED_FOR_ADULT_LANE',
                error: 'Debes tener verificación KYC aprobada para publicar contenido en carril +18.',
            }, 422);
        }

        const effectivePlans = await loadEffectiveFansSaasPlans(db);
        const plan = getFansSaasPlan(access.profile.saasPlan, effectivePlans);
        const postBilling = resolveCreatorBillingState(access.profile);
        if (!postBilling.canPublishAndSell) {
            return c.json({
                ok: false,
                code: postBilling.effectiveStatus === 'pending_verification' ? 'KYC_VERIFICATION_REQUIRED' : 'CREATOR_PLAN_PAUSED',
                error: postBilling.effectiveStatus === 'pending_verification'
                    ? 'Completa y aprueba tu verificación de identidad para iniciar tus 14 días de prueba y publicar.'
                    : 'Tu perfil está pausado. Activa o renueva un plan en Configuración → Plan para volver a publicar.',
            }, postBilling.effectiveStatus === 'pending_verification' ? 422 : 402);
        }
        if (data.collaborators.length > plan.maxCollabsPerPost) {
            return c.json({
                ok: false,
                error: `Tu plan permite hasta ${plan.maxCollabsPerPost} co-creadores por publicación.`,
            }, 422);
        }

        const totalSplit = data.collaborators.reduce((sum, item) => sum + item.revenueSharePct, 0);
        if (totalSplit > 90) {
            return c.json({ ok: false, error: 'El reparto total a colaboradores no puede superar el 90%.' }, 400);
        }

        const resolvedCollabs: Array<{ profileId: string; userId: string; roleLabel: string; revenueSharePct: number }> = [];
        for (const col of data.collaborators) {
            const cleanHandle = sanitizeFansHandle(col.handle);
            const [cp] = await db
                .select()
                .from(fansCreatorProfiles)
                .where(eq(fansCreatorProfiles.handle, cleanHandle))
                .limit(1);
            if (!cp || cp.id === profileId) {
                return c.json({ ok: false, error: `Colaborador @${cleanHandle} no válido.` }, 404);
            }
            resolvedCollabs.push({
                profileId: cp.id,
                userId: cp.userId,
                roleLabel: col.roleLabel,
                revenueSharePct: col.revenueSharePct,
            });
        }

        const moderationStatus = kycAdapter.evaluateInitialModeration({
            contentLane: effectiveLane,
            hasPendingCollaborators: resolvedCollabs.length > 0,
        });

        const cleanQuestion = data.storyQuestion?.trim();
        const cleanOptions = (data.storyOptions ?? [])
            .map((o) => o.trim())
            .filter(Boolean)
            .slice(0, 4);

        const interactiveJson = cleanQuestion && cleanOptions.length >= 2
            ? {
                question: cleanQuestion,
                options: cleanOptions.map((label, idx) => ({
                    key: `opt_${idx + 1}`,
                    label,
                })),
                ...(data.postType === 'story' && data.storyBg ? { bgGradient: data.storyBg } : {}),
            }
            : data.postType === 'story' && data.storyBg
                ? { bgGradient: data.storyBg }
                : null;

        const parsedScheduled = data.scheduledFor ? new Date(data.scheduledFor) : null;
        const validScheduled = parsedScheduled && !Number.isNaN(parsedScheduled.getTime()) ? parsedScheduled : null;

        const [post] = await db.insert(fansPosts).values({
            creatorProfileId: profileId,
            authorUserId: user.id,
            postType: data.postType,
            caption: data.caption.trim(),
            tagsJson: data.tags ?? [],
            visibility: data.visibility,
            minTierId: data.minTierId ?? null,
            ppvPriceAmount: data.visibility === 'ppv' ? data.ppvPriceAmount : 0,
            freePreviewCount: (data.visibility === 'ppv' || data.visibility === 'subscribers_only')
                ? Math.max(0, Math.min(3, data.freePreviewCount ?? 0))
                : 0,
            currency: access.profile.currency,
            contentLane: effectiveLane,
            moderationStatus,
            isPinned: data.isPinned ?? false,
            scheduledFor: validScheduled,
            goalTitle: data.goalTitle?.trim() || null,
            goalTargetAmount: data.goalTitle?.trim() ? Math.max(0, Math.round(data.goalTargetAmount ?? 0)) : 0,
            goalRaisedAmount: 0,
            expiresAt: data.postType === 'story' ? new Date(Date.now() + 24 * 3600 * 1000) : null,
            interactiveJson,
        }).returning();

        if (data.vaultItemIds.length > 0) {
            await db.insert(fansPostMedia).values(
                data.vaultItemIds.map((vaultItemId, idx) => ({
                    postId: post.id,
                    vaultItemId,
                    sortOrder: idx,
                })),
            );
        }

        if (resolvedCollabs.length > 0) {
            await db.insert(fansPostCollaborators).values(
                resolvedCollabs.map((c) => ({
                    postId: post.id,
                    creatorProfileId: profileId,
                    collaboratorProfileId: c.profileId,
                    roleLabel: c.roleLabel,
                    revenueSharePct: c.revenueSharePct,
                    consentStatus: 'pending',
                })),
            );
            for (const c of resolvedCollabs) {
                await createFansNotification(db, {
                    userId: c.userId,
                    actorHandle: access.profile.handle,
                    kind: 'collab_invite',
                    title: `@${access.profile.handle} te invitó a colaborar (${c.revenueSharePct}%)`,
                    body: data.caption.slice(0, 120) || 'Firma el consentimiento en Studio para publicar.',
                    href: '/studio',
                });
            }
        }

        return c.json({ ok: true, post }, 201);
    });

    router.patch('/studio/profiles/:id/posts/:postId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const postId = c.req.param('postId');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || (!access.isManagerOrOwner && access.role !== 'editor')) {
            return c.json({ ok: false, error: 'Sin permiso para editar publicaciones.' }, 403);
        }

        const [existing] = await db.select().from(fansPosts).where(and(
            eq(fansPosts.id, postId),
            eq(fansPosts.creatorProfileId, profileId),
        )).limit(1);
        if (!existing) return c.json({ ok: false, error: 'Publicación no encontrada.' }, 404);

        const body = await c.req.json().catch(() => null) as {
            caption?: string;
            visibility?: 'public_sfw' | 'followers_free' | 'subscribers_only' | 'ppv';
            ppvPriceAmount?: number;
            isPinned?: boolean;
            scheduledFor?: string | null;
            goalTitle?: string | null;
            goalTargetAmount?: number;
        } | null;

        if (body?.caption !== undefined) {
            const antiFraud = validateAntiCatfishingOrThrow(kycAdapter, access.profile.creatorKind as FansCreatorKind, {
                caption: body.caption,
            });
            if (!antiFraud.ok) {
                return c.json({ ok: false, error: antiFraud.reason, code: 'AI_CATFISHING_BLOCKED' }, 422);
            }
        }

        const nextVis = body?.visibility ?? existing.visibility;
        const parsedScheduled = body?.scheduledFor ? new Date(body.scheduledFor) : null;
        const [updated] = await db.update(fansPosts).set({
            caption: body?.caption !== undefined ? body.caption.trim() : existing.caption,
            visibility: nextVis,
            ppvPriceAmount: body?.ppvPriceAmount !== undefined
                ? (nextVis === 'ppv' ? Math.max(0, Math.round(body.ppvPriceAmount)) : 0)
                : existing.ppvPriceAmount,
            isPinned: body?.isPinned !== undefined ? Boolean(body.isPinned) : existing.isPinned,
            scheduledFor: body?.scheduledFor !== undefined
                ? (parsedScheduled && !Number.isNaN(parsedScheduled.getTime()) ? parsedScheduled : null)
                : existing.scheduledFor,
            goalTitle: body?.goalTitle !== undefined ? (body.goalTitle?.trim() || null) : existing.goalTitle,
            goalTargetAmount: body?.goalTargetAmount !== undefined ? Math.max(0, Math.round(body.goalTargetAmount)) : existing.goalTargetAmount,
            updatedAt: new Date(),
        }).where(eq(fansPosts.id, postId)).returning();

        return c.json({ ok: true, post: updated });
    });

    router.delete('/studio/profiles/:id/posts/:postId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const postId = c.req.param('postId');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || (!access.isManagerOrOwner && access.role !== 'editor')) {
            return c.json({ ok: false, error: 'Sin permiso para eliminar publicaciones.' }, 403);
        }

        const [postRow] = await db.select({ id: fansPosts.id })
            .from(fansPosts)
            .where(and(eq(fansPosts.id, postId), eq(fansPosts.creatorProfileId, profileId)))
            .limit(1);
        if (!postRow) {
            return c.json({ ok: false, error: 'Publicación no encontrada.' }, 404);
        }

        const [unlockHit] = await db.select({ id: fansContentUnlocks.id })
            .from(fansContentUnlocks)
            .where(eq(fansContentUnlocks.postId, postId))
            .limit(1);
        if (unlockHit) {
            return c.json({
                ok: false,
                code: 'POST_ALREADY_PURCHASED',
                error: 'Esta publicación ya tiene compras de fans. Para proteger el acceso de quienes ya pagaron no puede eliminarse; puedes editarla si deseas cambiar su visibilidad.',
            }, 409);
        }

        const attachedRows = await db.select({ vaultItemId: fansPostMedia.vaultItemId })
            .from(fansPostMedia)
            .where(eq(fansPostMedia.postId, postId));
        const candidateIds = Array.from(new Set(attachedRows.map((r) => r.vaultItemId)));

        await db.delete(fansPosts).where(and(eq(fansPosts.id, postId), eq(fansPosts.creatorProfileId, profileId)));

        let freedBytes = 0;
        if (candidateIds.length > 0) {
            const [otherPostRefs, unlockRefs, msgRefs, colRefs, crRefs] = await Promise.all([
                db.select({ id: fansPostMedia.vaultItemId }).from(fansPostMedia).where(inArray(fansPostMedia.vaultItemId, candidateIds)),
                db.select({ id: fansContentUnlocks.vaultItemId }).from(fansContentUnlocks).where(inArray(fansContentUnlocks.vaultItemId, candidateIds)),
                db.select({ id: fansMessages.vaultItemId }).from(fansMessages).where(inArray(fansMessages.vaultItemId, candidateIds)),
                db.select({ id: fansCollectionItems.vaultItemId }).from(fansCollectionItems).where(inArray(fansCollectionItems.vaultItemId, candidateIds)),
                db.select({ id: fansCustomRequests.deliveredVaultItemId }).from(fansCustomRequests).where(inArray(fansCustomRequests.deliveredVaultItemId, candidateIds)),
            ]);
            const stillUsed = new Set<string>([
                ...otherPostRefs.map((r) => r.id).filter(Boolean) as string[],
                ...unlockRefs.map((r) => r.id).filter(Boolean) as string[],
                ...msgRefs.map((r) => r.id).filter(Boolean) as string[],
                ...colRefs.map((r) => r.id).filter(Boolean) as string[],
                ...crRefs.map((r) => r.id).filter(Boolean) as string[],
            ]);
            const deletableIds = candidateIds.filter((id) => !stillUsed.has(id));
            if (deletableIds.length > 0) {
                const itemsToDelete = await db.select().from(fansVaultItems).where(and(
                    eq(fansVaultItems.creatorProfileId, profileId),
                    inArray(fansVaultItems.id, deletableIds),
                ));
                if (itemsToDelete.length > 0) {
                    freedBytes = itemsToDelete.reduce((sum, it) => sum + Number(it.sizeBytes || 0), 0);
                    await db.delete(fansVaultItems).where(inArray(fansVaultItems.id, itemsToDelete.map((it) => it.id)));
                    if (freedBytes > 0) {
                        await db.update(fansCreatorProfiles)
                            .set({ vaultUsedBytes: sql`GREATEST(0, ${fansCreatorProfiles.vaultUsedBytes} - ${freedBytes})` })
                            .where(eq(fansCreatorProfiles.id, profileId));
                    }
                    const keys = itemsToDelete.flatMap((it) => [it.storageKey, it.previewKey]);
                    await mediaAdapter.deleteStoredFiles(keys);
                }
            }
        }

        return c.json({ ok: true, deletedId: postId, freedBytes });
    });

    router.post('/studio/collabs/:collabId/respond', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const collabId = c.req.param('collabId');
        const body = await c.req.json().catch(() => null) as { decision?: 'accepted' | 'rejected' } | null;
        if (!body?.decision || !['accepted', 'rejected'].includes(body.decision)) {
            return c.json({ ok: false, error: 'Indica decision: accepted | rejected.' }, 400);
        }

        const [collab] = await db
            .select()
            .from(fansPostCollaborators)
            .where(eq(fansPostCollaborators.id, collabId))
            .limit(1);
        if (!collab) return c.json({ ok: false, error: 'Invitación no encontrada.' }, 404);

        const access = await getCreatorProfileAccess(db, collab.collaboratorProfileId, user.id);
        if (!access || !access.isOwnerOrOperator) {
            return c.json({ ok: false, error: 'Solo el creador invitado puede firmar el consentimiento.' }, 403);
        }

        await db
            .update(fansPostCollaborators)
            .set({ consentStatus: body.decision, consentedAt: new Date() })
            .where(eq(fansPostCollaborators.id, collabId));

        const [post] = await db.select().from(fansPosts).where(eq(fansPosts.id, collab.postId)).limit(1);
        if (post) {
            if (body.decision === 'rejected') {
                await db.update(fansPosts)
                    .set({ moderationStatus: 'rejected', moderationReason: 'Colaborador rechazó consentimiento.' })
                    .where(eq(fansPosts.id, post.id));
            } else {
                const pendingRemaining = await db
                    .select({ id: fansPostCollaborators.id })
                    .from(fansPostCollaborators)
                    .where(and(
                        eq(fansPostCollaborators.postId, post.id),
                        eq(fansPostCollaborators.consentStatus, 'pending'),
                    ));
                if (pendingRemaining.length === 0) {
                    const nextStatus = post.contentLane === 'adult_verified' ? 'in_review' : 'published';
                    await db.update(fansPosts)
                        .set({ moderationStatus: nextStatus, updatedAt: new Date() })
                        .where(eq(fansPosts.id, post.id));
                }
                if (post.authorUserId) {
                    await createFansNotification(db, {
                        userId: post.authorUserId,
                        actorHandle: access.profile.handle,
                        kind: 'collab_accepted',
                        title: `@${access.profile.handle} firmó tu colaboración (${collab.revenueSharePct}%)`,
                        body: 'El reparto automático 0% comisión quedó activo.',
                        href: '/studio',
                    });
                }
            }
        }

        return c.json({ ok: true, decision: body.decision });
    });

    // ─── Tiers, Tip Menu, Promo Links, Agency Team, SaaS & Wallet ──────────
    router.post('/studio/profiles/:id/tiers', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isOwnerOrOperator) return c.json({ ok: false, error: 'No autorizado.' }, 403);

        const body = await c.req.json().catch(() => null) as {
            name?: string;
            description?: string;
            priceAmount?: number;
            billingPeriodDays?: number;
            trialDays?: number;
            perks?: string[];
        } | null;
        if (!body?.name || !body.priceAmount || body.priceAmount < 1) {
            return c.json({ ok: false, error: 'Nombre y precio válidos requeridos.' }, 400);
        }

        const billingPeriodDays = [30, 90, 180, 365].includes(Number(body.billingPeriodDays))
            ? Number(body.billingPeriodDays)
            : 30;
        const trialDays = Math.max(0, Math.min(30, Math.round(body.trialDays ?? 0)));

        const [tier] = await db.insert(fansTiers).values({
            creatorProfileId: profileId,
            name: body.name.trim().slice(0, 80),
            description: body.description?.trim() ?? null,
            priceAmount: Math.round(body.priceAmount),
            currency: access.profile.currency,
            billingPeriodDays,
            trialDays,
            perksJson: (body.perks ?? []).slice(0, 8),
        }).returning();

        return c.json({ ok: true, tier }, 201);
    });

    router.patch('/studio/profiles/:id/tiers/:tierId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const tierId = c.req.param('tierId');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isOwnerOrOperator) return c.json({ ok: false, error: 'No autorizado.' }, 403);

        const body = await c.req.json().catch(() => null) as {
            name?: string;
            description?: string | null;
            priceAmount?: number;
            billingPeriodDays?: number;
            trialDays?: number;
            perks?: string[];
            isActive?: boolean;
        } | null;

        const [existing] = await db.select().from(fansTiers)
            .where(and(eq(fansTiers.id, tierId), eq(fansTiers.creatorProfileId, profileId)))
            .limit(1);
        if (!existing) return c.json({ ok: false, error: 'Plan no encontrado.' }, 404);

        const nextPrice = body?.priceAmount !== undefined ? Math.round(body.priceAmount) : existing.priceAmount;
        if (nextPrice < 1) return c.json({ ok: false, error: 'Precio inválido.' }, 400);

        const billingPeriodDays = body?.billingPeriodDays !== undefined && [30, 90, 180, 365].includes(Number(body.billingPeriodDays))
            ? Number(body.billingPeriodDays)
            : existing.billingPeriodDays;
        const trialDays = body?.trialDays !== undefined
            ? Math.max(0, Math.min(30, Math.round(body.trialDays)))
            : existing.trialDays;

        const [updated] = await db.update(fansTiers).set({
            name: body?.name?.trim() ? body.name.trim().slice(0, 80) : existing.name,
            description: body?.description !== undefined ? (body.description?.trim() || null) : existing.description,
            priceAmount: nextPrice,
            billingPeriodDays,
            trialDays,
            isActive: body?.isActive !== undefined ? Boolean(body.isActive) : existing.isActive,
            ...(Array.isArray(body?.perks) ? { perksJson: body.perks.slice(0, 8) } : {}),
        }).where(and(eq(fansTiers.id, tierId), eq(fansTiers.creatorProfileId, profileId))).returning();

        return c.json({ ok: true, tier: updated });
    });

    router.delete('/studio/profiles/:id/tiers/:tierId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const tierId = c.req.param('tierId');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isOwnerOrOperator) return c.json({ ok: false, error: 'No autorizado.' }, 403);
        await db.delete(fansTiers).where(and(eq(fansTiers.id, tierId), eq(fansTiers.creatorProfileId, profileId)));
        return c.json({ ok: true });
    });

    router.post('/studio/profiles/:id/tip-menu', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isOwnerOrOperator) return c.json({ ok: false, error: 'No autorizado.' }, 403);
        const body = await c.req.json().catch(() => null) as { title?: string; description?: string; priceAmount?: number } | null;
        if (!body?.title || !body.priceAmount || body.priceAmount < 1) {
            return c.json({ ok: false, error: 'Título y precio requeridos.' }, 400);
        }
        const [item] = await db.insert(fansTipMenuItems).values({
            creatorProfileId: profileId,
            title: body.title.trim().slice(0, 100),
            description: body.description?.trim() ?? null,
            priceAmount: Math.round(body.priceAmount),
            currency: access.profile.currency,
        }).returning();
        return c.json({ ok: true, item }, 201);
    });

    router.patch('/studio/profiles/:id/tip-menu/:itemId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const itemId = c.req.param('itemId');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isOwnerOrOperator) return c.json({ ok: false, error: 'No autorizado.' }, 403);

        const body = await c.req.json().catch(() => null) as {
            title?: string;
            description?: string | null;
            priceAmount?: number;
        } | null;

        const [existing] = await db.select().from(fansTipMenuItems)
            .where(and(eq(fansTipMenuItems.id, itemId), eq(fansTipMenuItems.creatorProfileId, profileId)))
            .limit(1);
        if (!existing) return c.json({ ok: false, error: 'Opción de aporte no encontrada.' }, 404);

        const nextPrice = body?.priceAmount !== undefined ? Math.round(body.priceAmount) : existing.priceAmount;
        if (nextPrice < 1) return c.json({ ok: false, error: 'Precio inválido.' }, 400);

        const [updated] = await db.update(fansTipMenuItems).set({
            title: body?.title?.trim() ? body.title.trim().slice(0, 100) : existing.title,
            description: body?.description !== undefined ? (body.description?.trim() || null) : existing.description,
            priceAmount: nextPrice,
        }).where(and(eq(fansTipMenuItems.id, itemId), eq(fansTipMenuItems.creatorProfileId, profileId))).returning();

        return c.json({ ok: true, item: updated });
    });

    router.delete('/studio/profiles/:id/tip-menu/:itemId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const itemId = c.req.param('itemId');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isOwnerOrOperator) return c.json({ ok: false, error: 'No autorizado.' }, 403);
        await db.delete(fansTipMenuItems).where(and(eq(fansTipMenuItems.id, itemId), eq(fansTipMenuItems.creatorProfileId, profileId)));
        return c.json({ ok: true });
    });

    router.post('/studio/profiles/:id/promo-links', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isManagerOrOwner) return c.json({ ok: false, error: 'No autorizado.' }, 403);
        const body = await c.req.json().catch(() => null) as {
            code?: string;
            sourceLabel?: string;
            discountPct?: number;
            maxRedemptions?: number | null;
            expiresInHours?: number | null;
        } | null;
        const cleanCode = sanitizeFansHandle(body?.code ?? '').toUpperCase() || `SF-${randomUUID().slice(0, 5).toUpperCase()}`;
        const maxRedemptions = body?.maxRedemptions && body.maxRedemptions > 0
            ? Math.min(10000, Math.round(body.maxRedemptions))
            : null;
        const expiresAt = body?.expiresInHours && body.expiresInHours > 0
            ? new Date(Date.now() + Math.min(720, body.expiresInHours) * 3_600_000)
            : null;
        const [promo] = await db.insert(fansPromoLinks).values({
            creatorProfileId: profileId,
            code: cleanCode,
            sourceLabel: body?.sourceLabel?.trim() || 'Instagram Bio',
            discountPct: Math.max(0, Math.min(80, Math.round(body?.discountPct ?? 0))),
            maxRedemptions,
            expiresAt,
        }).returning();
        return c.json({ ok: true, promo }, 201);
    });

    router.patch('/studio/profiles/:id/promo-links/:linkId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const linkId = c.req.param('linkId');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isManagerOrOwner) return c.json({ ok: false, error: 'No autorizado.' }, 403);
        const body = await c.req.json().catch(() => null) as { isActive?: boolean } | null;
        if (typeof body?.isActive !== 'boolean') {
            return c.json({ ok: false, error: 'isActive requerido.' }, 400);
        }
        const [updated] = await db.update(fansPromoLinks)
            .set({ isActive: body.isActive })
            .where(and(eq(fansPromoLinks.id, linkId), eq(fansPromoLinks.creatorProfileId, profileId)))
            .returning();
        if (!updated) return c.json({ ok: false, error: 'Campaña no encontrada.' }, 404);
        return c.json({ ok: true, promo: updated });
    });

    router.delete('/studio/profiles/:id/promo-links/:linkId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const linkId = c.req.param('linkId');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isOwnerOrOperator) return c.json({ ok: false, error: 'No autorizado.' }, 403);
        await db.delete(fansPromoLinks).where(and(eq(fansPromoLinks.id, linkId), eq(fansPromoLinks.creatorProfileId, profileId)));
        return c.json({ ok: true });
    });

    // ─── Collections / Bundles ─────────────────────────────────────────────
    router.post('/studio/profiles/:id/collections', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isManagerOrOwner) return c.json({ ok: false, error: 'No autorizado.' }, 403);

        const body = await c.req.json().catch(() => null) as {
            title?: string;
            description?: string;
            priceAmount?: number;
            vaultItemIds?: string[];
        } | null;
        const title = body?.title?.trim();
        const itemIds = Array.from(new Set((body?.vaultItemIds ?? []).filter(Boolean))).slice(0, 20);
        if (!title || !body?.priceAmount || body.priceAmount < 1 || itemIds.length === 0) {
            return c.json({ ok: false, error: 'Título, precio y al menos un archivo de tu galería privada son requeridos.' }, 400);
        }

        const ownedItems = await db.select().from(fansVaultItems).where(and(
            eq(fansVaultItems.creatorProfileId, profileId),
            inArray(fansVaultItems.id, itemIds),
        ));
        if (ownedItems.length === 0) {
            return c.json({ ok: false, error: 'Archivos no válidos para esta colección.' }, 400);
        }

        const [created] = await db.insert(fansCollections).values({
            creatorProfileId: profileId,
            title: title.slice(0, 120),
            description: body.description?.trim().slice(0, 600) ?? '',
            priceAmount: Math.round(body.priceAmount),
            currency: access.profile.currency,
            coverVaultItemId: ownedItems[0].id,
            isActive: true,
        }).returning();

        await db.insert(fansCollectionItems).values(
            ownedItems.map((item, idx) => ({
                collectionId: created.id,
                vaultItemId: item.id,
                sortOrder: idx,
            })),
        );

        return c.json({ ok: true, collection: created, itemsCount: ownedItems.length }, 201);
    });

    router.patch('/studio/profiles/:id/collections/:collectionId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const collectionId = c.req.param('collectionId');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isOwnerOrOperator) return c.json({ ok: false, error: 'No autorizado.' }, 403);
        const body = await c.req.json().catch(() => null) as {
            title?: string;
            description?: string;
            priceAmount?: number;
            isActive?: boolean;
        } | null;

        const [existing] = await db.select().from(fansCollections)
            .where(and(eq(fansCollections.id, collectionId), eq(fansCollections.creatorProfileId, profileId)))
            .limit(1);
        if (!existing) return c.json({ ok: false, error: 'Pack no encontrado.' }, 404);

        const nextPrice = body?.priceAmount !== undefined ? Math.round(body.priceAmount) : existing.priceAmount;
        if (nextPrice < 1) return c.json({ ok: false, error: 'Precio inválido.' }, 400);

        const [updated] = await db.update(fansCollections).set({
            title: body?.title?.trim() ? body.title.trim().slice(0, 120) : existing.title,
            description: body?.description !== undefined ? body.description.trim().slice(0, 600) : existing.description,
            priceAmount: nextPrice,
            isActive: body?.isActive !== undefined ? Boolean(body.isActive) : existing.isActive,
        }).where(and(eq(fansCollections.id, collectionId), eq(fansCollections.creatorProfileId, profileId))).returning();
        return c.json({ ok: true, collection: updated });
    });

    router.delete('/studio/profiles/:id/collections/:collectionId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const collectionId = c.req.param('collectionId');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isOwnerOrOperator) return c.json({ ok: false, error: 'No autorizado.' }, 403);
        await db.delete(fansCollections).where(and(eq(fansCollections.id, collectionId), eq(fansCollections.creatorProfileId, profileId)));
        return c.json({ ok: true });
    });

    // ─── Free VIP Trial Passes (24h / 48h) ─────────────────────────────────
    router.post('/studio/profiles/:id/vip-passes', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isManagerOrOwner) return c.json({ ok: false, error: 'No autorizado.' }, 403);

        const body = await c.req.json().catch(() => null) as {
            code?: string;
            label?: string;
            durationHours?: number;
            maxRedemptions?: number;
            expiresInDays?: number | null;
        } | null;

        const cleanCode = sanitizeFansHandle(body?.code ?? '').toUpperCase() || `EXCL-${randomUUID().slice(0, 5).toUpperCase()}`;
        const durationHours = body?.durationHours === 48 || body?.durationHours === 72 ? body.durationHours : 24;
        const maxRedemptions = Math.max(1, Math.min(500, Math.round(body?.maxRedemptions ?? 20)));
        const expiresAt = body?.expiresInDays && body.expiresInDays > 0
            ? new Date(Date.now() + Math.min(90, body.expiresInDays) * 86_400_000)
            : null;

        const [pass] = await db.insert(fansVipPasses).values({
            creatorProfileId: profileId,
            code: cleanCode,
            label: body?.label?.trim().slice(0, 80) || `Acceso exclusivo ${durationHours}h`,
            durationHours,
            maxRedemptions,
            expiresAt,
            isActive: true,
        }).returning();

        return c.json({ ok: true, pass }, 201);
    });

    router.patch('/studio/profiles/:id/vip-passes/:passId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const passId = c.req.param('passId');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isManagerOrOwner) return c.json({ ok: false, error: 'No autorizado.' }, 403);
        const body = await c.req.json().catch(() => null) as { isActive?: boolean } | null;
        if (typeof body?.isActive !== 'boolean') {
            return c.json({ ok: false, error: 'isActive requerido.' }, 400);
        }
        const [updated] = await db.update(fansVipPasses)
            .set({ isActive: body.isActive })
            .where(and(eq(fansVipPasses.id, passId), eq(fansVipPasses.creatorProfileId, profileId)))
            .returning();
        if (!updated) return c.json({ ok: false, error: 'Pase no encontrado.' }, 404);
        return c.json({ ok: true, pass: updated });
    });

    router.delete('/studio/profiles/:id/vip-passes/:passId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const passId = c.req.param('passId');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isOwnerOrOperator) return c.json({ ok: false, error: 'No autorizado.' }, 403);
        await db.delete(fansVipPasses).where(and(eq(fansVipPasses.id, passId), eq(fansVipPasses.creatorProfileId, profileId)));
        return c.json({ ok: true });
    });

    // ─── Creator Quick Replies & Fan Notes (Messages CRM) ──────────────────
    router.post('/studio/profiles/:id/quick-replies', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.role) return c.json({ ok: false, error: 'No autorizado.' }, 403);
        const body = await c.req.json().catch(() => null) as { title?: string; body?: string } | null;
        if (!body?.title?.trim() || !body?.body?.trim()) {
            return c.json({ ok: false, error: 'Título y mensaje son requeridos.' }, 400);
        }
        const [reply] = await db.insert(fansCreatorQuickReplies).values({
            creatorProfileId: profileId,
            title: body.title.trim().slice(0, 60),
            body: body.body.trim().slice(0, 1200),
        }).returning();
        return c.json({ ok: true, reply }, 201);
    });

    router.delete('/studio/profiles/:id/quick-replies/:replyId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const replyId = c.req.param('replyId');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.role) return c.json({ ok: false, error: 'No autorizado.' }, 403);
        await db.delete(fansCreatorQuickReplies).where(and(
            eq(fansCreatorQuickReplies.id, replyId),
            eq(fansCreatorQuickReplies.creatorProfileId, profileId),
        ));
        return c.json({ ok: true });
    });

    router.put('/studio/profiles/:id/fans/:fanUserId/note', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const fanUserId = c.req.param('fanUserId');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.role) return c.json({ ok: false, error: 'No autorizado.' }, 403);
        const body = await c.req.json().catch(() => null) as { note?: string; tags?: string[] } | null;
        const noteText = (body?.note ?? '').trim().slice(0, 1500);
        const tags = Array.isArray(body?.tags) ? body.tags.slice(0, 8) : [];
        const [saved] = await db.insert(fansFanNotes).values({
            creatorProfileId: profileId,
            fanUserId,
            note: noteText,
            tagsJson: tags,
            updatedAt: new Date(),
        }).onConflictDoUpdate({
            target: [fansFanNotes.creatorProfileId, fansFanNotes.fanUserId],
            set: { note: noteText, tagsJson: tags, updatedAt: new Date() },
        }).returning();
        return c.json({ ok: true, fanNote: saved });
    });

    router.post('/studio/profiles/:id/custom-requests/:requestId/respond', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const requestId = c.req.param('requestId');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || (!access.isManagerOrOwner && access.role !== 'chatter')) {
            return c.json({ ok: false, error: 'Sin permiso para gestionar pedidos.' }, 403);
        }

        const body = await c.req.json().catch(() => null) as {
            action?: 'deliver' | 'reject';
            deliveredVaultItemId?: string;
            creatorNote?: string;
        } | null;
        if (!body?.action || !['deliver', 'reject'].includes(body.action)) {
            return c.json({ ok: false, error: 'Acción inválida (deliver | reject).' }, 400);
        }

        const [reqRow] = await db.select().from(fansCustomRequests).where(and(
            eq(fansCustomRequests.id, requestId),
            eq(fansCustomRequests.creatorProfileId, profileId),
        )).limit(1);
        if (!reqRow) return c.json({ ok: false, error: 'Pedido personalizado no encontrado.' }, 404);

        if (body.action === 'deliver') {
            if (!body.deliveredVaultItemId) {
                return c.json({ ok: false, error: 'Selecciona el archivo de Bóveda que entrega este pedido.' }, 400);
            }
            const [vaultItem] = await db.select().from(fansVaultItems).where(and(
                eq(fansVaultItems.id, body.deliveredVaultItemId),
                eq(fansVaultItems.creatorProfileId, profileId),
            )).limit(1);
            if (!vaultItem) return c.json({ ok: false, error: 'Archivo Vault no encontrado.' }, 404);

            await db.update(fansCustomRequests).set({
                status: 'delivered',
                deliveredVaultItemId: vaultItem.id,
                creatorNote: body.creatorNote?.trim() || 'Pedido entregado desde Bóveda privada.',
                updatedAt: new Date(),
            }).where(eq(fansCustomRequests.id, reqRow.id));

            // Release Escrow held funds to creator's available balance
            await db.update(fansLedgerEntries).set({
                status: 'available',
                availableAt: new Date(),
            }).where(and(
                eq(fansLedgerEntries.creatorProfileId, profileId),
                eq(fansLedgerEntries.payerUserId, reqRow.fanUserId),
                eq(fansLedgerEntries.entryType, 'custom_request'),
                eq(fansLedgerEntries.status, 'held'),
            ));

            // Grant permanent content unlock & deliver straight in DM
            await db.insert(fansContentUnlocks).values({
                fanUserId: reqRow.fanUserId,
                creatorProfileId: profileId,
                vaultItemId: vaultItem.id,
                priceAmount: 0,
                currency: reqRow.currency,
            });

            let [conv] = await db.select().from(fansConversations).where(and(
                eq(fansConversations.creatorProfileId, profileId),
                eq(fansConversations.fanUserId, reqRow.fanUserId),
            )).limit(1);
            if (!conv) {
                [conv] = await db.insert(fansConversations).values({
                    creatorProfileId: profileId,
                    fanUserId: reqRow.fanUserId,
                    lastMessagePreview: '🎁 Entrega de pedido personalizado',
                }).returning();
            }

            const [dmMsg] = await db.insert(fansMessages).values({
                conversationId: conv.id,
                senderUserId: user.id,
                senderKind: 'creator',
                body: body.creatorNote?.trim()
                    ? `🎁 Pedido personalizado entregado: ${body.creatorNote.trim()}`
                    : `🎁 ¡Tu pedido personalizado "${reqRow.prompt.slice(0, 40)}" ya está desbloqueado!`,
                vaultItemId: vaultItem.id,
                ppvPriceAmount: 0,
                currency: reqRow.currency,
                unlockedAt: new Date(),
            }).returning();

            await db.update(fansConversations).set({
                lastMessagePreview: dmMsg.body.slice(0, 120),
                lastMessageAt: new Date(),
                fanUnreadCount: conv.fanUnreadCount + 1,
            }).where(eq(fansConversations.id, conv.id));

            emitFansRealtime({ type: 'dm_message', conversationId: conv.id, messageId: dmMsg.id, senderKind: 'creator' });
            await createFansNotification(db, {
                userId: reqRow.fanUserId,
                actorHandle: access.profile.handle,
                kind: 'broadcast',
                title: `@${access.profile.handle} entregó tu pedido personalizado`,
                body: vaultItem.title,
                href: `/mensajes?conv=${conv.id}`,
            });

            return c.json({ ok: true, status: 'delivered' });
        }

        // Reject & refund escrow
        await db.update(fansCustomRequests).set({
            status: 'rejected',
            creatorNote: body.creatorNote?.trim() || 'Pedido rechazado; escrow reembolsado.',
            updatedAt: new Date(),
        }).where(eq(fansCustomRequests.id, reqRow.id));

        await db.update(fansLedgerEntries).set({
            status: 'refunded',
        }).where(and(
            eq(fansLedgerEntries.creatorProfileId, profileId),
            eq(fansLedgerEntries.payerUserId, reqRow.fanUserId),
            eq(fansLedgerEntries.entryType, 'custom_request'),
            eq(fansLedgerEntries.status, 'held'),
        ));

        await createFansNotification(db, {
            userId: reqRow.fanUserId,
            actorHandle: access.profile.handle,
            kind: 'broadcast',
            title: `Pedido rechazado por @${access.profile.handle}`,
            body: 'El monto retenido en escrow fue liberado / reembolsado.',
            href: '/actividad?section=requests',
        });

        return c.json({ ok: true, status: 'rejected' });
    });

    router.post('/studio/profiles/:id/agency/members', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isManagerOrOwner) return c.json({ ok: false, error: 'No autorizado.' }, 403);
        if (normalizeFansSaasPlanId(access.profile.saasPlan) !== 'studio') {
            return c.json({
                ok: false,
                code: 'STUDIO_PLAN_REQUIRED',
                error: 'La gestión de equipos, roles y operadores está disponible únicamente en el plan Estudio.',
            }, 402);
        }

        const body = await c.req.json().catch(() => null) as {
            email?: string;
            role?: 'owner' | 'manager' | 'chatter' | 'editor' | 'accounting';
            splitPct?: number;
        } | null;
        if (!body?.email || !body.role) return c.json({ ok: false, error: 'Email y rol requeridos.' }, 400);
        if (!['owner', 'manager', 'chatter', 'editor', 'accounting'].includes(body.role)) {
            return c.json({ ok: false, error: 'Rol de equipo no válido.' }, 400);
        }
        if ((body.role === 'owner' || body.role === 'manager') && !access.isOwnerOrOperator) {
            return c.json({ ok: false, error: 'Solo el titular u operador puede asignar roles de Titular o Manager.' }, 403);
        }

        const [targetUser] = await db.select().from(users).where(eq(users.email, body.email.trim().toLowerCase())).limit(1);
        if (!targetUser) return c.json({ ok: false, error: 'Usuario no encontrado en Simple.' }, 404);

        const effectivePlans = await loadEffectiveFansSaasPlans(db);
        const plan = getFansSaasPlan(access.profile.saasPlan, effectivePlans);
        const existingCount = await db
            .select({ id: fansAgencyMemberships.id })
            .from(fansAgencyMemberships)
            .where(eq(fansAgencyMemberships.creatorProfileId, profileId));

        if (existingCount.length >= plan.maxAgencyMembers) {
            return c.json({ ok: false, error: `Límite de equipo (${plan.maxAgencyMembers}) alcanzado en plan ${plan.name}.` }, 422);
        }

        const splitPct = Math.max(0, Math.min(50, Math.round(body.splitPct ?? 0)));
        const [member] = await db.insert(fansAgencyMemberships).values({
            creatorProfileId: profileId,
            memberUserId: targetUser.id,
            role: body.role,
            splitPct,
            status: 'active',
        }).onConflictDoUpdate({
            target: [fansAgencyMemberships.creatorProfileId, fansAgencyMemberships.memberUserId],
            set: { role: body.role, splitPct, status: 'active' },
        }).returning();

        await recordStudioAuditLog(db, {
            creatorProfileId: profileId,
            actorUserId: user.id,
            actorName: user.name,
            actorRole: access.role ?? 'owner',
            action: 'member_invited',
            summary: `Agregó/actualizó a ${targetUser.email} como ${body.role} (${splitPct}%).`,
        });

        return c.json({ ok: true, member }, 201);
    });

    router.delete('/studio/profiles/:id/agency/members/:memberId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const memberId = c.req.param('memberId');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isManagerOrOwner) return c.json({ ok: false, error: 'No autorizado.' }, 403);
        if (normalizeFansSaasPlanId(access.profile.saasPlan) !== 'studio') {
            return c.json({
                ok: false,
                code: 'STUDIO_PLAN_REQUIRED',
                error: 'La gestión de equipos, roles y operadores está disponible únicamente en el plan Estudio.',
            }, 402);
        }

        const [target] = await db
            .select()
            .from(fansAgencyMemberships)
            .where(and(
                eq(fansAgencyMemberships.id, memberId),
                eq(fansAgencyMemberships.creatorProfileId, profileId),
            ))
            .limit(1);
        if (!target) return c.json({ ok: false, error: 'Miembro no encontrado.' }, 404);
        if ((target.role === 'owner' || target.role === 'manager') && !access.isOwnerOrOperator) {
            return c.json({ ok: false, error: 'Solo el titular u operador puede remover a un Titular o Manager.' }, 403);
        }

        await db.delete(fansAgencyMemberships).where(eq(fansAgencyMemberships.id, memberId));
        await recordStudioAuditLog(db, {
            creatorProfileId: profileId,
            actorUserId: user.id,
            actorName: user.name,
            actorRole: access.role ?? 'owner',
            action: 'member_removed',
            summary: `Revocó acceso del miembro (${target.role}).`,
        });

        return c.json({ ok: true });
    });

    router.patch('/studio/profiles/:id/operator', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isLegalOwner) {
            return c.json({ ok: false, error: 'Solo la persona titular del perfil puede asignar o revocar una agencia operadora.' }, 403);
        }

        const body = await c.req.json().catch(() => null) as { operatorEmail?: string | null; operatorUserId?: string | null } | null;
        const email = (body?.operatorEmail ?? '').trim().toLowerCase();
        const operatorUserId = (body?.operatorUserId ?? '').trim();
        if (operatorUserId && !/^[0-9a-f-]{36}$/i.test(operatorUserId)) {
            return c.json({ ok: false, error: 'Invitación de agencia no válida.' }, 400);
        }

        if (!email && !operatorUserId) {
            const [updated] = await db.update(fansCreatorProfiles).set({
                operatorUserId: access.profile.userId,
                updatedAt: new Date(),
            }).where(eq(fansCreatorProfiles.id, profileId)).returning();
            await recordStudioAuditLog(db, {
                creatorProfileId: profileId,
                actorUserId: user.id,
                actorName: user.name,
                actorRole: 'owner',
                action: 'operator_revoked',
                summary: 'Revocó la delegación de agencia operadora.',
            });
            return c.json({ ok: true, profile: updated ? sanitizeCreatorProfileRow(updated) : null, message: 'Delegación de agencia revocada.' });
        }

        const [opUser] = operatorUserId
            ? await db.select().from(users).where(eq(users.id, operatorUserId)).limit(1)
            : await db.select().from(users).where(eq(users.email, email)).limit(1);
        if (!opUser) {
            return c.json({ ok: false, error: 'Usuario operador no encontrado en Simple.' }, 404);
        }

        const [updated] = await db.update(fansCreatorProfiles).set({
            operatorUserId: opUser.id,
            updatedAt: new Date(),
        }).where(eq(fansCreatorProfiles.id, profileId)).returning();

        await recordStudioAuditLog(db, {
            creatorProfileId: profileId,
            actorUserId: user.id,
            actorName: user.name,
            actorRole: 'owner',
            action: 'operator_assigned',
            summary: `Asignó agencia operadora a ${opUser.email}.`,
        });

        const opAgency = await findAgencyByOwner(opUser.id);
        return c.json({
            ok: true,
            profile: updated ? sanitizeCreatorProfileRow(updated) : null,
            message: `Listo: ${opAgency?.name || opUser.name || opUser.email} ya puede gestionar tu perfil. Sigues viendo todo lo que se vende.`,
        });
    });

    router.post('/studio/profiles/:id/studio/extra-slot', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isOwnerOrOperator) return c.json({ ok: false, error: 'No autorizado.' }, 403);
        if (normalizeFansSaasPlanId(access.profile.saasPlan) !== 'studio') {
            return c.json({ ok: false, error: 'Los perfiles adicionales requieren el plan Estudio activo.' }, 422);
        }
        const body = await c.req.json().catch(() => null) as { paymentMethodId?: string; returnPath?: string } | null;
        const provider = resolvePlatformProvider(body?.paymentMethodId);
        const init = await initiateFansCheckoutOrder({
            db,
            payerUserId: user.id,
            payerEmail: user.email,
            payerName: user.name,
            creatorProfileId: profileId,
            orderKind: 'capacity_pack',
            provider,
            amount: FANS_STUDIO_EXTRA_PROFILE_ADDON.priceUsd,
            currency: 'USD',
            title: FANS_STUDIO_EXTRA_PROFILE_ADDON.name,
            description: FANS_STUDIO_EXTRA_PROFILE_ADDON.description,
            originHeader: c.req.header('origin'),
            returnPath: body?.returnPath ?? '/studio?tab=wallet',
            metadata: { addonId: FANS_STUDIO_EXTRA_PROFILE_ADDON.id, addonName: FANS_STUDIO_EXTRA_PROFILE_ADDON.name },
        });
        if (!init.ok) {
            return c.json({ ok: false, error: init.error, code: (init as any).code }, init.status as 400 | 404 | 422 | 502 | 503);
        }
        return c.json(init, 201);
    });

    router.patch('/studio/profiles/:id/payments/usdc', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || (!access.isOwnerOrOperator && access.role !== 'accounting')) {
            return c.json({ ok: false, error: 'Solo el titular o contabilidad puede configurar cobros.' }, 403);
        }

        const body = await c.req.json().catch(() => null) as {
            usdcWalletAddress?: string | null;
            usdcNetwork?: string | null;
        } | null;

        const address = (body?.usdcWalletAddress ?? '').trim();
        const network = normalizeUsdcNetwork(body?.usdcNetwork);

        if (address && !isValidUsdcWalletAddress(address, network)) {
            return c.json({
                ok: false,
                error: network === 'solana'
                    ? 'Ingresa una dirección Solana válida (32-44 caracteres Base58).'
                    : 'Ingresa una dirección EVM válida (comienza con 0x y tiene 42 caracteres).',
            }, 400);
        }

        const [updated] = await db.update(fansCreatorProfiles).set({
            usdcWalletAddress: address || null,
            usdcNetwork: network,
            usdcConnectedAt: address ? new Date() : null,
            updatedAt: new Date(),
        }).where(eq(fansCreatorProfiles.id, profileId)).returning();

        return c.json({
            ok: true,
            profile: updated ? sanitizeCreatorProfileRow(updated) : null,
            message: address
                ? `Billetera USDC guardada (${USDC_NETWORKS[network].label}).`
                : 'Billetera USDC desconectada.',
        });
    });

    // ─── Cobros manuales (transferencia / link de pago) ────────────────────
    router.patch('/studio/profiles/:id/payments/manual', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || (!access.isOwnerOrOperator && access.role !== 'accounting')) {
            return c.json({ ok: false, error: 'Solo el titular o contabilidad puede configurar cobros.' }, 403);
        }

        const body = await c.req.json().catch(() => null) as {
            acceptsTransfer?: boolean;
            bankTransferData?: unknown;
            acceptsPaymentLink?: boolean;
            paymentLinkUrl?: string | null;
            prepaidPlansEnabled?: boolean;
            manualInstantAccess?: boolean;
        } | null;
        if (!body) return c.json({ ok: false, error: 'Datos de cobro inválidos.' }, 400);

        const patch: Partial<typeof fansCreatorProfiles.$inferInsert> = { updatedAt: new Date() };

        if (typeof body.acceptsTransfer === 'boolean') {
            patch.acceptsTransfer = body.acceptsTransfer;
            if (body.acceptsTransfer || body.bankTransferData) {
                const bank = normalizeBankTransferData(body.bankTransferData);
                if (!bank.ok) return c.json({ ok: false, error: bank.error }, 400);
                patch.bankTransferData = bank.data;
            }
        }
        if (typeof body.acceptsPaymentLink === 'boolean') {
            patch.acceptsPaymentLink = body.acceptsPaymentLink;
            if (body.acceptsPaymentLink || body.paymentLinkUrl) {
                const link = normalizePaymentLinkUrl(body.paymentLinkUrl);
                if (!link.ok) return c.json({ ok: false, error: link.error }, 400);
                patch.paymentLinkUrl = link.url;
            }
        }
        if (typeof body.prepaidPlansEnabled === 'boolean') {
            patch.prepaidPlansEnabled = body.prepaidPlansEnabled;
        }
        if (typeof body.manualInstantAccess === 'boolean') {
            patch.manualInstantAccess = body.manualInstantAccess;
        }

        const [updated] = await db.update(fansCreatorProfiles).set(patch)
            .where(eq(fansCreatorProfiles.id, profileId)).returning();

        return c.json({
            ok: true,
            profile: updated ? sanitizeCreatorProfileRow(updated) : null,
            prepaidOptions: PREPAID_PERIOD_OPTIONS,
            message: 'Medios de cobro guardados.',
        });
    });

    router.get('/studio/profiles/:id/payments/manual-orders', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || (!access.isManagerOrOwner && access.role !== 'accounting')) {
            return c.json({ ok: false, error: 'Sin permiso para ver los pagos de este perfil.' }, 403);
        }
        const orders = await listManualPaymentsForCreator(db, profileId);
        return c.json({ ok: true, orders });
    });

    router.get('/studio/profiles/:id/payments/manual-orders/:orderId/proof', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || (!access.isManagerOrOwner && access.role !== 'accounting')) {
            return c.json({ ok: false, error: 'Sin permiso para ver este comprobante.' }, 403);
        }
        const [order] = await db.select().from(fansCheckoutOrders).where(and(
            eq(fansCheckoutOrders.id, c.req.param('orderId')),
            eq(fansCheckoutOrders.creatorProfileId, profileId),
        )).limit(1);
        if (!order || !isManualPaymentProvider(order.provider) || !order.proofStorageKey) {
            return c.json({ ok: false, error: 'Comprobante no encontrado.' }, 404);
        }
        const asset = await mediaAdapter.readAssetStream(order.proofStorageKey);
        if (!asset) return c.json({ ok: false, error: 'Comprobante no disponible.' }, 404);
        return new Response(new Uint8Array(asset.buffer), {
            headers: {
                'Content-Type': order.proofMimeType || 'image/jpeg',
                'Content-Length': String(asset.sizeBytes),
                'Cache-Control': 'private, no-store',
            },
        });
    });

    router.post('/studio/profiles/:id/payments/manual-orders/:orderId/review', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || (!access.isManagerOrOwner && access.role !== 'accounting')) {
            return c.json({ ok: false, error: 'Sin permiso para confirmar pagos de este perfil.' }, 403);
        }
        const body = await c.req.json().catch(() => null) as { decision?: string; reason?: string } | null;
        if (body?.decision !== 'approve' && body?.decision !== 'reject') {
            return c.json({ ok: false, error: 'Indica si confirmas o rechazas el pago.' }, 400);
        }
        const res = await reviewManualPayment({
            db,
            creatorProfileId: profileId,
            orderId: c.req.param('orderId'),
            reviewerUserId: user.id,
            decision: body.decision,
            reason: body.reason ?? null,
        });
        if (!res.ok) return c.json({ ok: false, error: res.error }, res.status as 400 | 404 | 409);
        return c.json(res);
    });

    // Confirmar varios pagos de una vez (solo confirmar: rechazar siempre es uno a uno, con motivo).
    router.post('/studio/profiles/:id/payments/manual-orders/approve-bulk', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || (!access.isManagerOrOwner && access.role !== 'accounting')) {
            return c.json({ ok: false, error: 'Sin permiso para confirmar pagos de este perfil.' }, 403);
        }
        const body = await c.req.json().catch(() => null) as { orderIds?: unknown } | null;
        const orderIds = Array.isArray(body?.orderIds)
            ? [...new Set(body.orderIds.filter((id): id is string => typeof id === 'string'))].slice(0, 50)
            : [];
        if (orderIds.length === 0) {
            return c.json({ ok: false, error: 'Selecciona al menos un pago.' }, 400);
        }
        let approved = 0;
        const failed: Array<{ orderId: string; error: string }> = [];
        for (const orderId of orderIds) {
            const res = await reviewManualPayment({
                db,
                creatorProfileId: profileId,
                orderId,
                reviewerUserId: user.id,
                decision: 'approve',
            });
            if (res.ok) approved += 1;
            else failed.push({ orderId, error: res.error });
        }
        return c.json({ ok: true, approved, failed });
    });

    router.post('/studio/profiles/:id/saas/upgrade', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isOwnerOrOperator) return c.json({ ok: false, error: 'No autorizado.' }, 403);
        const body = await c.req.json().catch(() => null) as {
            planId?: string;
            paymentMethodId?: string;
            returnPath?: string;
        } | null;
        if (!body?.planId) return c.json({ ok: false, error: 'Plan inválido.' }, 400);
        const normalizedPlanId = normalizeFansSaasPlanId(body.planId);
        const effectivePlans = await loadEffectiveFansSaasPlans(db);
        const plan = effectivePlans[normalizedPlanId];

        const provider = resolvePlatformProvider(body?.paymentMethodId);
        const init = await initiateFansCheckoutOrder({
            db,
            payerUserId: user.id,
            payerEmail: user.email,
            payerName: user.name,
            creatorProfileId: profileId,
            orderKind: 'saas_plan',
            provider,
            amount: plan.priceMonthlyUsd,
            currency: 'USD',
            title: `Plan SimpleFans ${plan.name}`,
            description: `Suscripción mensual de software para @${access.profile.handle} · 0% comisión.`,
            originHeader: c.req.header('origin'),
            returnPath: body?.returnPath ?? '/studio?tab=wallet',
            metadata: { planId: plan.id, planName: plan.name },
        });
        if (!init.ok) {
            return c.json({ ok: false, error: init.error, code: (init as any).code }, init.status as 400 | 404 | 422 | 502 | 503);
        }
        return c.json(init, 201);
    });

    router.post('/studio/profiles/:id/boost', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || !access.isOwnerOrOperator) return c.json({ ok: false, error: 'No autorizado.' }, 403);
        const body = await c.req.json().catch(() => null) as {
            boostId?: string;
            paymentMethodId?: string;
            returnPath?: string;
        } | null;
        const boost = FANS_FEATURED_BOOSTS.find((b) => b.id === body?.boostId);
        if (!boost) return c.json({ ok: false, error: 'Opción de destacado inválida.' }, 400);

        const provider = resolvePlatformProvider(body?.paymentMethodId);
        const init = await initiateFansCheckoutOrder({
            db,
            payerUserId: user.id,
            payerEmail: user.email,
            payerName: user.name,
            creatorProfileId: profileId,
            orderKind: 'featured_boost',
            provider,
            amount: boost.priceUsd,
            currency: 'USD',
            title: `SimpleFans · ${boost.name}`,
            description: `Perfil destacado @${access.profile.handle} en Creadores destacados de Explorar.`,
            originHeader: c.req.header('origin'),
            returnPath: body?.returnPath ?? '/studio?tab=wallet',
            metadata: { boostId: boost.id, boostName: boost.name, days: boost.days },
        });
        if (!init.ok) {
            return c.json({ ok: false, error: init.error, code: (init as any).code }, init.status as 400 | 404 | 422 | 502 | 503);
        }
        return c.json(init, 201);
    });

    router.post('/studio/profiles/:id/packs/buy', requireVerifiedSession, async (c) => {
        return c.json({
            ok: false,
            error: 'Los packs permanentes de espacio fueron reemplazados por los planes Gratis, Creador y Estudio con capacidad incluida.',
        }, 410);
    });

    // ─── AI Marketing / CRM Copilot ────────────────────────────────────────
    router.post('/studio/ai-copilot', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const body = await c.req.json().catch(() => null) as {
            profileId?: string;
            mode?: 'post_caption' | 'ppv_pitch' | 'retention_dm' | 'fan_summary';
            topic?: string;
            fanName?: string;
            fanLtvFormatted?: string;
        } | null;
        if (!body?.profileId || !body.mode) return c.json({ ok: false, error: 'profileId y mode requeridos.' }, 400);

        const access = await getCreatorProfileAccess(db, body.profileId, user.id);
        if (!access || !access.role) return c.json({ ok: false, error: 'Sin acceso al estudio.' }, 403);

        const suggestion = await generateFansCopilotSuggestion({
            mode: body.mode,
            creatorName: access.profile.displayName,
            creatorKind: access.profile.creatorKind as FansCreatorKind,
            topic: body.topic,
            fanName: body.fanName,
            fanLtvFormatted: body.fanLtvFormatted,
        });

        return c.json({ ok: true, ...suggestion });
    });

    // ─── Social Interactions (Follow, Like, Comment, Story Vote) ───────────
    router.post('/follow/:creatorId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const creatorId = c.req.param('creatorId');
        const promoCode = c.req.query('promo') ?? null;

        const [existing] = await db.select().from(fansFollows).where(and(
            eq(fansFollows.fanUserId, user.id),
            eq(fansFollows.creatorProfileId, creatorId),
        )).limit(1);

        if (existing) {
            const removed = await db.delete(fansFollows).where(eq(fansFollows.id, existing.id)).returning({ id: fansFollows.id });
            if (removed.length > 0) await db.update(fansCreatorProfiles)
                .set({ followersCount: sql`GREATEST(0, ${fansCreatorProfiles.followersCount} - 1)` })
                .where(eq(fansCreatorProfiles.id, creatorId));
            return c.json({ ok: true, following: false });
        }

        // Un doble toque no debe fallar ni sumar dos veces.
        const added = await db.insert(fansFollows).values({
            fanUserId: user.id,
            creatorProfileId: creatorId,
            promoCode,
        }).onConflictDoNothing().returning({ id: fansFollows.id });
        if (added.length > 0) await db.update(fansCreatorProfiles)
            .set({ followersCount: sql`${fansCreatorProfiles.followersCount} + 1` })
            .where(eq(fansCreatorProfiles.id, creatorId));
        return c.json({ ok: true, following: true });
    });

    router.post('/posts/:postId/view', async (c) => {
        const viewer = await authUser(c);
        const postId = c.req.param('postId');
        const [row] = await db
            .select({
                id: fansPosts.id,
                userId: fansCreatorProfiles.userId,
                operatorUserId: fansCreatorProfiles.operatorUserId,
            })
            .from(fansPosts)
            .innerJoin(fansCreatorProfiles, eq(fansPosts.creatorProfileId, fansCreatorProfiles.id))
            .where(eq(fansPosts.id, postId))
            .limit(1);
        if (!row) return c.json({ ok: false, error: 'Publicación no encontrada.' }, 404);
        if (viewer && (viewer.id === row.userId || viewer.id === row.operatorUserId)) {
            return c.json({ ok: true, counted: false });
        }
        await db.update(fansPosts)
            .set({ viewsCount: sql`${fansPosts.viewsCount} + 1` })
            .where(eq(fansPosts.id, postId));
        return c.json({ ok: true, counted: true });
    });

    router.post('/posts/:postId/like', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const postId = c.req.param('postId');
        const [existing] = await db.select().from(fansPostLikes).where(and(
            eq(fansPostLikes.postId, postId),
            eq(fansPostLikes.userId, user.id),
        )).limit(1);

        if (existing) {
            const removed = await db.delete(fansPostLikes).where(eq(fansPostLikes.id, existing.id)).returning({ id: fansPostLikes.id });
            if (removed.length > 0) await db.update(fansPosts)
                .set({ likesCount: sql`GREATEST(0, ${fansPosts.likesCount} - 1)` })
                .where(eq(fansPosts.id, postId));
            return c.json({ ok: true, liked: false });
        }

        const added = await db.insert(fansPostLikes).values({ postId, userId: user.id }).onConflictDoNothing().returning({ id: fansPostLikes.id });
        if (added.length > 0) await db.update(fansPosts)
            .set({ likesCount: sql`${fansPosts.likesCount} + 1` })
            .where(eq(fansPosts.id, postId));
        return c.json({ ok: true, liked: true });
    });

    router.post('/posts/:postId/comments', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const postId = c.req.param('postId');
        const body = await c.req.json().catch(() => null) as { body?: string; parentCommentId?: string | null } | null;
        const text = body?.body?.trim();
        if (!text || text.length > 600) return c.json({ ok: false, error: 'Comentario inválido.' }, 400);

        const [comment] = await db.insert(fansPostComments).values({
            postId,
            userId: user.id,
            parentCommentId: body?.parentCommentId || null,
            body: text,
        }).returning();

        await db.update(fansPosts)
            .set({ commentsCount: sql`${fansPosts.commentsCount} + 1` })
            .where(eq(fansPosts.id, postId));

        const [postRow] = await db.select().from(fansPosts).where(eq(fansPosts.id, postId)).limit(1);
        if (postRow?.authorUserId && postRow.authorUserId !== user.id) {
            await createFansNotification(db, {
                userId: postRow.authorUserId,
                kind: 'comment',
                title: `${user.name} comentó tu publicación`,
                body: text.slice(0, 120),
                href: '/',
            });
        }

        return c.json({
            ok: true,
            comment: {
                id: comment.id,
                parentCommentId: comment.parentCommentId ?? null,
                authorName: user.name,
                body: comment.body,
                likesCount: 0,
                likedByMe: false,
                createdAt: comment.createdAt,
            },
        }, 201);
    });

    router.post('/comments/:commentId/like', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const commentId = c.req.param('commentId');
        const [existing] = await db.select().from(fansCommentLikes).where(and(
            eq(fansCommentLikes.commentId, commentId),
            eq(fansCommentLikes.userId, user.id),
        )).limit(1);

        if (existing) {
            const removed = await db.delete(fansCommentLikes).where(eq(fansCommentLikes.id, existing.id)).returning({ id: fansCommentLikes.id });
            if (removed.length > 0) await db.update(fansPostComments)
                .set({ likesCount: sql`GREATEST(0, ${fansPostComments.likesCount} - 1)` })
                .where(eq(fansPostComments.id, commentId));
            return c.json({ ok: true, liked: false });
        }

        const added = await db.insert(fansCommentLikes).values({ commentId, userId: user.id }).onConflictDoNothing().returning({ id: fansCommentLikes.id });
        if (added.length > 0) await db.update(fansPostComments)
            .set({ likesCount: sql`${fansPostComments.likesCount} + 1` })
            .where(eq(fansPostComments.id, commentId));
        return c.json({ ok: true, liked: true });
    });

    router.get('/promo/validate', async (c) => {
        const creatorProfileId = c.req.query('creatorProfileId')?.trim();
        const code = c.req.query('code')?.trim().toUpperCase();
        if (!creatorProfileId || !code) {
            return c.json({ ok: true, valid: false, discountPct: 0 });
        }
        const [promo] = await db.select().from(fansPromoLinks).where(and(
            eq(fansPromoLinks.creatorProfileId, creatorProfileId),
            eq(fansPromoLinks.code, code),
        )).limit(1);
        if (!promo || !isPromoUsable(promo)) {
            return c.json({
                ok: true,
                valid: false,
                expiredOrExhausted: Boolean(promo),
                discountPct: 0,
            });
        }
        return c.json({
            ok: true,
            valid: true,
            promoCode: promo.code,
            discountPct: promo.discountPct,
            sourceLabel: promo.sourceLabel,
            remainingUses: promo.maxRedemptions != null
                ? Math.max(0, promo.maxRedemptions - promo.conversionsCount)
                : null,
            expiresAt: promo.expiresAt ?? null,
        });
    });

    router.post('/vip-pass/redeem', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const body = await c.req.json().catch(() => null) as { code?: string; creatorProfileId?: string } | null;
        const cleanCode = body?.code?.trim().toUpperCase();
        if (!cleanCode) return c.json({ ok: false, error: 'Código de acceso exclusivo requerido.' }, 400);

        const [pass] = await db.select().from(fansVipPasses).where(and(
            eq(fansVipPasses.code, cleanCode),
            body?.creatorProfileId ? eq(fansVipPasses.creatorProfileId, body.creatorProfileId) : undefined,
        )).limit(1);

        const now = new Date();
        if (!pass || !pass.isActive) {
            return c.json({ ok: false, error: 'Pase exclusivo no encontrado o desactivado.' }, 404);
        }
        if (pass.expiresAt && pass.expiresAt <= now) {
            return c.json({ ok: false, error: 'Este pase exclusivo ya venció.' }, 410);
        }
        if (pass.redemptionsCount >= pass.maxRedemptions) {
            return c.json({ ok: false, error: 'Se agotaron los cupos de este pase exclusivo.' }, 410);
        }

        const [creator] = await db.select().from(fansCreatorProfiles).where(eq(fansCreatorProfiles.id, pass.creatorProfileId)).limit(1);
        if (!creator) return c.json({ ok: false, error: 'Creador no encontrado.' }, 404);

        const [existingSub] = await db.select().from(fansSubscriptions).where(and(
            eq(fansSubscriptions.fanUserId, user.id),
            eq(fansSubscriptions.creatorProfileId, creator.id),
        )).limit(1);

        if (existingSub && existingSub.status === 'active' && existingSub.expiresAt > now) {
            return c.json({
                ok: true,
                alreadyActive: true,
                creatorHandle: creator.handle,
                expiresAt: existingSub.expiresAt,
                durationHours: pass.durationHours,
                label: pass.label,
                message: `Ya tienes acceso exclusivo activo en @${creator.handle}.`,
            });
        }

        const passEndsAt = new Date(now.getTime() + pass.durationHours * 3_600_000);
        const [firstTier] = await db.select().from(fansTiers)
            .where(and(eq(fansTiers.creatorProfileId, creator.id), eq(fansTiers.isActive, true)))
            .orderBy(fansTiers.sortOrder, fansTiers.priceAmount)
            .limit(1);

        // Primero se toma el cupo: si dos personas canjean el último, solo entra una.
        // El registro por persona impide volver a canjear el mismo pase cuando vence.
        const claim = await db.transaction(async (tx) => {
            const [redemption] = await tx.insert(fansVipPassRedemptions)
                .values({ passId: pass.id, userId: user.id })
                .onConflictDoNothing()
                .returning({ id: fansVipPassRedemptions.id });
            if (!redemption) return 'used' as const;
            const [claimed] = await tx.update(fansVipPasses).set({
                redemptionsCount: sql`${fansVipPasses.redemptionsCount} + 1`,
            }).where(and(
                eq(fansVipPasses.id, pass.id),
                lt(fansVipPasses.redemptionsCount, fansVipPasses.maxRedemptions),
            )).returning({ id: fansVipPasses.id });
            if (claimed) return 'ok' as const;
            await tx.delete(fansVipPassRedemptions).where(eq(fansVipPassRedemptions.id, redemption.id));
            return 'full' as const;
        });
        if (claim === 'used') return c.json({ ok: false, error: 'Ya usaste este pase. Suscríbete para seguir viendo el contenido.' }, 409);
        if (claim === 'full') return c.json({ ok: false, error: 'Se agotaron los cupos de este pase exclusivo.' }, 410);

        if (existingSub) {
            await db.update(fansSubscriptions).set({
                tierId: firstTier?.id ?? existingSub.tierId,
                status: 'active',
                priceAmount: 0,
                currency: creator.currency,
                paymentLane: 'vip_pass',
                autoRenew: false,
                expiresAt: passEndsAt,
                updatedAt: now,
            }).where(eq(fansSubscriptions.id, existingSub.id));
        } else {
            await db.insert(fansSubscriptions).values({
                fanUserId: user.id,
                creatorProfileId: creator.id,
                tierId: firstTier?.id ?? null,
                status: 'active',
                priceAmount: 0,
                currency: creator.currency,
                paymentLane: 'vip_pass',
                autoRenew: false,
                expiresAt: passEndsAt,
            });
        }

        const activeSubs = await db.select({ id: fansSubscriptions.id }).from(fansSubscriptions).where(and(
            eq(fansSubscriptions.creatorProfileId, creator.id),
            eq(fansSubscriptions.status, 'active'),
            gt(fansSubscriptions.expiresAt, now),
        ));
        await db.update(fansCreatorProfiles)
            .set({ subscribersCount: activeSubs.length, updatedAt: now })
            .where(eq(fansCreatorProfiles.id, creator.id));

        await createFansNotification(db, {
            userId: creator.userId,
            kind: 'new_sub',
            title: `Acceso exclusivo canjeado (${pass.label})`,
            body: `${user.name} activó tu pase exclusivo de ${pass.durationHours} horas.`,
            href: '/studio?tab=growth',
        });

        return c.json({
            ok: true,
            creatorHandle: creator.handle,
            expiresAt: passEndsAt,
            durationHours: pass.durationHours,
            label: pass.label,
            message: `Activaste "${pass.label}" por ${pass.durationHours}h gratis en @${creator.handle}.`,
        });
    });

    router.post('/posts/:postId/bookmark', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const postId = c.req.param('postId');
        const [existing] = await db.select().from(fansBookmarks).where(and(
            eq(fansBookmarks.fanUserId, user.id),
            eq(fansBookmarks.postId, postId),
        )).limit(1);

        if (existing) {
            await db.delete(fansBookmarks).where(eq(fansBookmarks.id, existing.id));
            return c.json({ ok: true, bookmarked: false });
        }

        await db.insert(fansBookmarks).values({ fanUserId: user.id, postId }).onConflictDoNothing();
        return c.json({ ok: true, bookmarked: true });
    });

    // ─── Notification Center & Live Shell Badges ────────────────────────────
    router.get('/notifications', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const studioProfiles = await listManageableProfilesForUser(db, user.id);
        const studioIds = studioProfiles.map((p) => p.id);

        const [rows, convs, pendingCollabs] = await Promise.all([
            db.select().from(fansNotifications)
                .where(eq(fansNotifications.userId, user.id))
                .orderBy(desc(fansNotifications.createdAt))
                .limit(30),
            db.select({
                creatorProfileId: fansConversations.creatorProfileId,
                fanUserId: fansConversations.fanUserId,
                creatorUnreadCount: fansConversations.creatorUnreadCount,
                fanUnreadCount: fansConversations.fanUnreadCount,
            }).from(fansConversations).where(
                studioIds.length > 0
                    ? or(eq(fansConversations.fanUserId, user.id), inArray(fansConversations.creatorProfileId, studioIds))
                    : eq(fansConversations.fanUserId, user.id),
            ),
            studioIds.length > 0
                ? db.select({ id: fansPostCollaborators.id }).from(fansPostCollaborators).where(and(
                    inArray(fansPostCollaborators.collaboratorProfileId, studioIds),
                    eq(fansPostCollaborators.consentStatus, 'pending'),
                ))
                : [],
        ]);

        const studioSet = new Set(studioIds);
        const unreadMessages = convs.reduce((sum, conv) => {
            const isCreator = studioSet.has(conv.creatorProfileId);
            return sum + (isCreator ? conv.creatorUnreadCount : conv.fanUnreadCount);
        }, 0);

        return c.json({
            ok: true,
            notifications: rows,
            unreadNotifications: rows.filter((n) => !n.isRead).length,
            unreadMessages,
            pendingCollabs: pendingCollabs.length,
        });
    });

    router.post('/notifications/read-all', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        await db.update(fansNotifications)
            .set({ isRead: true })
            .where(and(eq(fansNotifications.userId, user.id), eq(fansNotifications.isRead, false)));
        return c.json({ ok: true });
    });

    // ─── Account Preferences, Granular Notifications & Blocked Profiles ────
    router.get('/account/preferences', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const [settings, blocks] = await Promise.all([
            getFansUserSettings(db, user.id),
            db.select({
                id: fansUserBlocks.id,
                profileId: fansUserBlocks.blockedProfileId,
                createdAt: fansUserBlocks.createdAt,
                handle: fansCreatorProfiles.handle,
                displayName: fansCreatorProfiles.displayName,
                avatarUrl: fansCreatorProfiles.avatarUrl,
            })
                .from(fansUserBlocks)
                .innerJoin(fansCreatorProfiles, eq(fansUserBlocks.blockedProfileId, fansCreatorProfiles.id))
                .where(eq(fansUserBlocks.blockerUserId, user.id))
                .orderBy(desc(fansUserBlocks.createdAt)),
        ]);
        return c.json({ ok: true, settings, blockedProfiles: blocks });
    });

    router.patch('/account/preferences', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const body = await c.req.json().catch(() => null) as Partial<{
            showAdultContent: boolean;
            showInRankings: boolean;
            notifyMessages: boolean;
            notifyOrders: boolean;
            notifyBilling: boolean;
            notifyCreators: boolean;
        }> | null;
        if (!body) return c.json({ ok: false, error: 'Datos inválidos.' }, 400);

        const current = await getFansUserSettings(db, user.id);
        const next = {
            showAdultContent: typeof body.showAdultContent === 'boolean' ? body.showAdultContent : current.showAdultContent,
            showInRankings: typeof body.showInRankings === 'boolean' ? body.showInRankings : current.showInRankings,
            notifyMessages: typeof body.notifyMessages === 'boolean' ? body.notifyMessages : current.notifyMessages,
            notifyOrders: typeof body.notifyOrders === 'boolean' ? body.notifyOrders : current.notifyOrders,
            notifyBilling: typeof body.notifyBilling === 'boolean' ? body.notifyBilling : current.notifyBilling,
            notifyCreators: typeof body.notifyCreators === 'boolean' ? body.notifyCreators : current.notifyCreators,
        };

        await db.insert(fansUserSettings).values({
            userId: user.id,
            ...next,
            updatedAt: new Date(),
        }).onConflictDoUpdate({
            target: fansUserSettings.userId,
            set: { ...next, updatedAt: new Date() },
        });

        return c.json({ ok: true, settings: next });
    });

    router.post('/profiles/:id/block', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const [profile] = await db.select().from(fansCreatorProfiles).where(eq(fansCreatorProfiles.id, profileId)).limit(1);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado.' }, 404);
        if (profile.userId === user.id || profile.operatorUserId === user.id) {
            return c.json({ ok: false, error: 'No puedes bloquear tu propio perfil.' }, 400);
        }

        await db.insert(fansUserBlocks).values({
            blockerUserId: user.id,
            blockedProfileId: profileId,
        }).onConflictDoNothing();
        await db.delete(fansFollows).where(and(
            eq(fansFollows.fanUserId, user.id),
            eq(fansFollows.creatorProfileId, profileId),
        ));

        return c.json({ ok: true, blocked: true });
    });

    router.delete('/account/blocks/:profileId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('profileId');
        await db.delete(fansUserBlocks).where(and(
            eq(fansUserBlocks.blockerUserId, user.id),
            eq(fansUserBlocks.blockedProfileId, profileId),
        ));
        return c.json({ ok: true, blocked: false });
    });

    router.get('/stream/notifications', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const encoder = new TextEncoder();
        let cleanup: (() => void) | null = null;
        let timer: ReturnType<typeof setInterval> | null = null;

        const stream = new ReadableStream({
            start(controller) {
                const send = (data: unknown) => {
                    try {
                        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
                    } catch {
                        // Stream closed
                    }
                };
                send({ type: 'connected', ts: Date.now() });
                cleanup = subscribeUserNotifications(user.id, () => send({ type: 'notification', ts: Date.now() }));
                timer = setInterval(() => send({ type: 'ping', ts: Date.now() }), 20_000);
            },
            cancel() {
                cleanup?.();
                if (timer) clearInterval(timer);
            },
        });

        return new Response(stream, {
            headers: {
                'Content-Type': 'text/event-stream; charset=utf-8',
                'Cache-Control': 'no-cache, no-transform',
                Connection: 'keep-alive',
            },
        });
    });

    router.post('/posts/:postId/story-vote', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const postId = c.req.param('postId');
        const body = await c.req.json().catch(() => null) as { optionKey?: string } | null;
        if (!body?.optionKey) return c.json({ ok: false, error: 'optionKey requerido.' }, 400);

        await db.insert(fansStoryVotes).values({
            postId,
            userId: user.id,
            optionKey: body.optionKey,
        }).onConflictDoUpdate({
            target: [fansStoryVotes.postId, fansStoryVotes.userId],
            set: { optionKey: body.optionKey },
        });

        return c.json({ ok: true, optionKey: body.optionKey });
    });

    // ─── Fan Checkout (Subs, PPV, Tip, Tip Menu, Custom Requests) ──────────
    router.post('/checkout/subscribe', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const body = await c.req.json().catch(() => null) as {
            creatorProfileId?: string;
            tierId?: string;
            paymentMethodId?: string;
            aiAcknowledged?: boolean;
            promoCode?: string;
            upgradeFromPostId?: string;
            returnPath?: string;
            prepaidMonths?: number;
        } | null;

        if (!body?.creatorProfileId || !body.tierId || !body.paymentMethodId) {
            return c.json({ ok: false, error: 'creatorProfileId, tierId y paymentMethodId son requeridos.' }, 400);
        }
        if (!isFansPaymentProviderId(body.paymentMethodId)) {
            return c.json({ ok: false, error: 'Método de pago no admitido.' }, 400);
        }
        const provider: FansPaymentProviderId = body.paymentMethodId;

        const [creator] = await db.select().from(fansCreatorProfiles).where(eq(fansCreatorProfiles.id, body.creatorProfileId)).limit(1);
        if (!creator) return c.json({ ok: false, error: 'Perfil creador no encontrado.' }, 404);

        const [tier] = await db.select().from(fansTiers).where(and(
            eq(fansTiers.id, body.tierId),
            eq(fansTiers.creatorProfileId, body.creatorProfileId),
        )).limit(1);
        if (!tier) return c.json({ ok: false, error: 'Plan de suscripción no encontrado.' }, 404);

        let effectivePrice = tier.priceAmount;
        let ppvCreditApplied = 0;
        let promoDiscountPct = 0;
        const cleanPromo = body.promoCode?.trim().toUpperCase();
        if (cleanPromo) {
            const [promoRow] = await db.select().from(fansPromoLinks).where(and(
                eq(fansPromoLinks.creatorProfileId, body.creatorProfileId),
                eq(fansPromoLinks.code, cleanPromo),
            )).limit(1);
            if (promoRow && promoRow.discountPct > 0 && isPromoUsable(promoRow)) {
                promoDiscountPct = Math.min(80, promoRow.discountPct);
                effectivePrice = Math.max(1, Math.round(effectivePrice * (1 - promoDiscountPct / 100)));
            }
        }
        if (body.upgradeFromPostId) {
            const [recentUnlock] = await db.select().from(fansContentUnlocks).where(and(
                eq(fansContentUnlocks.fanUserId, user.id),
                eq(fansContentUnlocks.postId, body.upgradeFromPostId),
                eq(fansContentUnlocks.creatorProfileId, body.creatorProfileId),
            )).limit(1);
            if (recentUnlock && recentUnlock.priceAmount > 0) {
                ppvCreditApplied = Math.min(Math.round(effectivePrice * 0.5), recentUnlock.priceAmount);
                effectivePrice = Math.max(1, effectivePrice - ppvCreditApplied);
            }
        }

        // Prepago: el descuento se aplica sobre el precio mensual (con promo); el crédito PPV se descuenta una sola vez.
        const monthlyPrice = effectivePrice + ppvCreditApplied;
        const prepaid = quotePrepaidSubscription({
            monthlyPrice,
            billingPeriodDays: tier.billingPeriodDays,
            months: body.prepaidMonths ?? 1,
            prepaidEnabled: creator.prepaidPlansEnabled,
        });
        if (!prepaid) {
            return c.json({ ok: false, error: 'Este creador no ofrece ese período de prepago.' }, 400);
        }
        const totalAmount = Math.max(1, prepaid.totalAmount - ppvCreditApplied);
        const periodLabel = prepaid.months === 1 ? 'mensual' : `por ${prepaid.months} meses`;

        const init = await initiateFansCheckoutOrder({
            db,
            payerUserId: user.id,
            payerEmail: user.email,
            payerName: user.name,
            creatorProfileId: body.creatorProfileId,
            orderKind: 'subscription',
            provider,
            amount: totalAmount,
            currency: tier.currency as FansCurrencyCode,
            title: `Suscripción ${tier.name} · @${creator.handle}`,
            description: `Suscripción ${periodLabel} en SimpleFans (cobro directo al creador).`,
            originHeader: c.req.header('origin'),
            returnPath: body.returnPath ?? `/creador/${creator.handle}`,
            aiAcknowledged: body.aiAcknowledged,
            metadata: {
                tierId: tier.id,
                tierName: tier.name,
                billingPeriodDays: prepaid.billingPeriodDays,
                trialDays: tier.trialDays ?? 0,
                monthlyPrice,
                prepaidMonths: prepaid.months,
                prepaidDiscountPct: prepaid.discountPct,
                ppvCreditApplied,
                promoDiscountPct,
                promoCode: cleanPromo ?? null,
                upgradeFromPostId: body.upgradeFromPostId ?? null,
            },
        });

        if (!init.ok) {
            return c.json({ ok: false, error: init.error, code: (init as any).code }, init.status as 400 | 404 | 422 | 502 | 503);
        }

        return c.json({ ...init, ppvCreditApplied, prepaidMonths: prepaid.months, prepaidDiscountPct: prepaid.discountPct }, 201);
    });

    // ─── Cobros manuales: comprobante del fan ──────────────────────────────
    router.post('/checkout/orders/:orderId/proof', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const orderId = c.req.param('orderId');
        const contentType = c.req.header('content-type') ?? '';
        if (!contentType.includes('multipart/form-data')) {
            return c.json({ ok: false, error: 'Adjunta el comprobante como archivo.' }, 400);
        }
        const form = await c.req.formData();
        const file = form.get('file');
        if (!(file instanceof File)) {
            return c.json({ ok: false, error: 'Adjunta una imagen del comprobante en el campo file.' }, 400);
        }
        const res = await submitManualPaymentProof({
            db,
            media: mediaAdapter,
            orderId,
            payerUserId: user.id,
            fileName: file.name,
            mimeType: file.type,
            buffer: Buffer.from(await file.arrayBuffer()),
        });
        if (!res.ok) return c.json({ ok: false, error: res.error }, res.status as 400 | 403 | 404 | 409);
        return c.json(res);
    });

    router.get('/checkout/orders/:orderId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const [order] = await db.select().from(fansCheckoutOrders).where(and(
            eq(fansCheckoutOrders.id, c.req.param('orderId')),
            eq(fansCheckoutOrders.payerUserId, user.id),
        )).limit(1);
        if (!order) return c.json({ ok: false, error: 'Orden de pago no encontrada.' }, 404);
        return c.json({ ok: true, order: serializeManualOrderForFan(order) });
    });

    router.post('/checkout/unlock-post', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const body = await c.req.json().catch(() => null) as {
            postId?: string;
            paymentMethodId?: string;
            aiAcknowledged?: boolean;
            promoCode?: string;
            returnPath?: string;
        } | null;
        if (!body?.postId || !body.paymentMethodId) {
            return c.json({ ok: false, error: 'postId y paymentMethodId requeridos.' }, 400);
        }
        if (!isFansPaymentProviderId(body.paymentMethodId)) {
            return c.json({ ok: false, error: 'Método de pago no admitido.' }, 400);
        }
        const provider: FansPaymentProviderId = body.paymentMethodId;

        const [post] = await db.select().from(fansPosts).where(eq(fansPosts.id, body.postId)).limit(1);
        if (!post || post.visibility !== 'ppv' || post.ppvPriceAmount <= 0) {
            return c.json({ ok: false, error: 'Publicación no elegible para desbloqueo de pago.' }, 404);
        }

        const alreadyUnlocked = await db.select().from(fansContentUnlocks).where(and(
            eq(fansContentUnlocks.fanUserId, user.id),
            eq(fansContentUnlocks.postId, post.id),
        )).limit(1);
        if (alreadyUnlocked.length > 0) {
            return c.json({ ok: true, alreadyUnlocked: true });
        }

        const [creator] = await db.select().from(fansCreatorProfiles).where(eq(fansCreatorProfiles.id, post.creatorProfileId)).limit(1);
        if (!creator) return c.json({ ok: false, error: 'Creador no encontrado.' }, 404);

        let effectivePpvPrice = post.ppvPriceAmount;
        let promoDiscountPct = 0;
        const cleanPromo = body.promoCode?.trim().toUpperCase();
        if (cleanPromo) {
            const [promoRow] = await db.select().from(fansPromoLinks).where(and(
                eq(fansPromoLinks.creatorProfileId, post.creatorProfileId),
                eq(fansPromoLinks.code, cleanPromo),
            )).limit(1);
            if (promoRow && promoRow.discountPct > 0 && isPromoUsable(promoRow)) {
                promoDiscountPct = Math.min(80, promoRow.discountPct);
                effectivePpvPrice = Math.max(1, Math.round(effectivePpvPrice * (1 - promoDiscountPct / 100)));
            }
        }

        const init = await initiateFansCheckoutOrder({
            db,
            payerUserId: user.id,
            payerEmail: user.email,
            payerName: user.name,
            creatorProfileId: post.creatorProfileId,
            orderKind: 'ppv_post',
            provider,
            amount: effectivePpvPrice,
            currency: post.currency as FansCurrencyCode,
            title: `Desbloqueo de publicación · @${creator.handle}`,
            description: 'Acceso permanente a publicación de pago en SimpleFans.',
            originHeader: c.req.header('origin'),
            returnPath: body.returnPath ?? '/',
            aiAcknowledged: body.aiAcknowledged,
            metadata: { postId: post.id, promoDiscountPct, promoCode: cleanPromo ?? null },
        });
        if (!init.ok) {
            return c.json({ ok: false, error: init.error, code: (init as any).code }, init.status as 400 | 404 | 422 | 502 | 503);
        }

        return c.json(init, 201);
    });

    router.post('/checkout/collection', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const body = await c.req.json().catch(() => null) as {
            collectionId?: string;
            paymentMethodId?: string;
            aiAcknowledged?: boolean;
            promoCode?: string;
            returnPath?: string;
        } | null;
        if (!body?.collectionId || !body.paymentMethodId) {
            return c.json({ ok: false, error: 'collectionId y paymentMethodId requeridos.' }, 400);
        }
        if (!isFansPaymentProviderId(body.paymentMethodId)) {
            return c.json({ ok: false, error: 'Método de pago no admitido.' }, 400);
        }
        const provider: FansPaymentProviderId = body.paymentMethodId;

        const [collection] = await db.select().from(fansCollections)
            .where(and(eq(fansCollections.id, body.collectionId), eq(fansCollections.isActive, true)))
            .limit(1);
        if (!collection || collection.priceAmount <= 0) {
            return c.json({ ok: false, error: 'Colección no disponible.' }, 404);
        }

        const [creator] = await db.select().from(fansCreatorProfiles)
            .where(eq(fansCreatorProfiles.id, collection.creatorProfileId))
            .limit(1);
        if (!creator) return c.json({ ok: false, error: 'Creador no encontrado.' }, 404);

        const colItems = await db.select().from(fansCollectionItems)
            .where(eq(fansCollectionItems.collectionId, collection.id));
        const existingUnlocks = await db.select({ vaultItemId: fansContentUnlocks.vaultItemId })
            .from(fansContentUnlocks)
            .where(and(
                eq(fansContentUnlocks.fanUserId, user.id),
                eq(fansContentUnlocks.creatorProfileId, creator.id),
            ));
        const unlockedSet = new Set(existingUnlocks.map((u) => u.vaultItemId).filter(Boolean) as string[]);
        if (colItems.length > 0 && colItems.every((ci) => unlockedSet.has(ci.vaultItemId))) {
            return c.json({ ok: true, alreadyUnlocked: true });
        }

        let effectivePrice = collection.priceAmount;
        let promoDiscountPct = 0;
        const cleanPromo = body.promoCode?.trim().toUpperCase();
        if (cleanPromo) {
            const [promoRow] = await db.select().from(fansPromoLinks).where(and(
                eq(fansPromoLinks.creatorProfileId, creator.id),
                eq(fansPromoLinks.code, cleanPromo),
            )).limit(1);
            if (promoRow && promoRow.discountPct > 0 && isPromoUsable(promoRow)) {
                promoDiscountPct = Math.min(80, promoRow.discountPct);
                effectivePrice = Math.max(1, Math.round(effectivePrice * (1 - promoDiscountPct / 100)));
            }
        }

        const init = await initiateFansCheckoutOrder({
            db,
            payerUserId: user.id,
            payerEmail: user.email,
            payerName: user.name,
            creatorProfileId: creator.id,
            orderKind: 'collection',
            provider,
            amount: effectivePrice,
            currency: collection.currency as FansCurrencyCode,
            title: `Pack "${collection.title}" · @${creator.handle}`,
            description: `Acceso permanente a ${colItems.length} archivos en Mi actividad de SimpleFans.`,
            originHeader: c.req.header('origin'),
            returnPath: body.returnPath ?? `/creador/${creator.handle}`,
            aiAcknowledged: body.aiAcknowledged,
            metadata: { collectionId: collection.id, promoDiscountPct, promoCode: cleanPromo ?? null },
        });
        if (!init.ok) {
            return c.json({ ok: false, error: init.error, code: (init as any).code }, init.status as 400 | 404 | 422 | 502 | 503);
        }

        return c.json(init, 201);
    });

    router.post('/checkout/tip', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const body = await c.req.json().catch(() => null) as {
            creatorProfileId?: string;
            amount?: number;
            tipMenuItemId?: string;
            postId?: string;
            conversationId?: string;
            paymentMethodId?: string;
            aiAcknowledged?: boolean;
            note?: string;
            returnPath?: string;
        } | null;

        if (!body?.creatorProfileId || !body.paymentMethodId) {
            return c.json({ ok: false, error: 'creatorProfileId y paymentMethodId requeridos.' }, 400);
        }
        if (!isFansPaymentProviderId(body.paymentMethodId)) {
            return c.json({ ok: false, error: 'Método de pago no admitido.' }, 400);
        }
        const provider: FansPaymentProviderId = body.paymentMethodId;

        let amount = Math.round(body.amount ?? 0);
        let entryType: 'tip' | 'tip_menu' = 'tip';
        let menuTitle: string | null = null;

        const [creator] = await db.select().from(fansCreatorProfiles).where(eq(fansCreatorProfiles.id, body.creatorProfileId)).limit(1);
        if (!creator) return c.json({ ok: false, error: 'Creador no encontrado.' }, 404);
        const currency = creator.currency as FansCurrencyCode;

        if (body.tipMenuItemId) {
            const [item] = await db.select().from(fansTipMenuItems).where(and(
                eq(fansTipMenuItems.id, body.tipMenuItemId),
                eq(fansTipMenuItems.creatorProfileId, creator.id),
            )).limit(1);
            if (!item) return c.json({ ok: false, error: 'Elemento del menú de aportes no encontrado.' }, 404);
            amount = item.priceAmount;
            entryType = 'tip_menu';
            menuTitle = item.title;
        }

        if (amount <= 0) return c.json({ ok: false, error: 'Monto inválido.' }, 400);

        const init = await initiateFansCheckoutOrder({
            db,
            payerUserId: user.id,
            payerEmail: user.email,
            payerName: user.name,
            creatorProfileId: creator.id,
            orderKind: entryType,
            provider,
            amount,
            currency,
            title: menuTitle ? `${menuTitle} · @${creator.handle}` : `Aporte directo · @${creator.handle}`,
            description: body.note?.trim() || 'Aporte directo en SimpleFans.',
            originHeader: c.req.header('origin'),
            returnPath: body.returnPath ?? (body.conversationId ? '/mensajes' : `/creador/${creator.handle}`),
            aiAcknowledged: body.aiAcknowledged,
            metadata: {
                menuTitle,
                note: body.note ?? null,
                postId: body.postId ?? null,
                conversationId: body.conversationId ?? null,
            },
        });
        if (!init.ok) {
            return c.json({ ok: false, error: init.error, code: (init as any).code }, init.status as 400 | 404 | 422 | 502 | 503);
        }

        return c.json(init, 201);
    });

    router.post('/custom-requests', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const body = await c.req.json().catch(() => null) as {
            creatorProfileId?: string;
            prompt?: string;
            offeredAmount?: number;
            paymentMethodId?: string;
            aiAcknowledged?: boolean;
            returnPath?: string;
        } | null;

        if (!body?.creatorProfileId || !body.prompt || !body.offeredAmount || !body.paymentMethodId) {
            return c.json({ ok: false, error: 'Completa descripción, monto y método de pago.' }, 400);
        }
        if (!isFansPaymentProviderId(body.paymentMethodId)) {
            return c.json({ ok: false, error: 'Método de pago no admitido.' }, 400);
        }
        const provider: FansPaymentProviderId = body.paymentMethodId;

        const [creator] = await db.select().from(fansCreatorProfiles).where(eq(fansCreatorProfiles.id, body.creatorProfileId)).limit(1);
        if (!creator) return c.json({ ok: false, error: 'Creador no encontrado.' }, 404);

        const init = await initiateFansCheckoutOrder({
            db,
            payerUserId: user.id,
            payerEmail: user.email,
            payerName: user.name,
            creatorProfileId: creator.id,
            orderKind: 'custom_request',
            provider,
            amount: Math.round(body.offeredAmount),
            currency: creator.currency as FansCurrencyCode,
            title: `Pedido personalizado · @${creator.handle}`,
            description: body.prompt.trim().slice(0, 120),
            originHeader: c.req.header('origin'),
            returnPath: body.returnPath ?? `/creador/${creator.handle}`,
            aiAcknowledged: body.aiAcknowledged,
            metadata: { prompt: body.prompt.trim() },
        });
        if (!init.ok) {
            return c.json({ ok: false, error: init.error, code: (init as any).code }, init.status as 400 | 404 | 422 | 502 | 503);
        }

        return c.json(init, 201);
    });

    router.post('/reports', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const body = await c.req.json().catch(() => null) as {
            targetProfileId?: string;
            targetPostId?: string;
            reason?: 'undisclosed_ai' | 'impersonation' | 'non_consensual' | 'minor_safety' | 'fraud_catfishing' | 'copyright';
            details?: string;
        } | null;

        if (!body?.targetProfileId || !body.reason) {
            return c.json({ ok: false, error: 'targetProfileId y reason requeridos.' }, 400);
        }

        const [report] = await db.insert(fansAbuseReports).values({
            reporterUserId: user.id,
            targetProfileId: body.targetProfileId,
            targetPostId: body.targetPostId ?? null,
            reason: body.reason,
            details: body.details?.trim() ?? null,
        }).returning();

        // Posible menor o contenido sin consentimiento: la publicación se oculta de inmediato
        // y vuelve a la cola de revisión hasta que un admin decida.
        if (body.targetPostId && (body.reason === 'minor_safety' || body.reason === 'non_consensual')) {
            await db.update(fansPosts).set({
                moderationStatus: 'in_review',
                moderationReason: body.reason === 'minor_safety'
                    ? 'Oculta por reporte de posible menor de edad.'
                    : 'Oculta por reporte de falta de consentimiento.',
            }).where(and(
                eq(fansPosts.id, body.targetPostId),
                eq(fansPosts.creatorProfileId, body.targetProfileId),
            ));
        }

        return c.json({ ok: true, report }, 201);
    });

    // ─── Super-Chat DM & CRM Broadcast ─────────────────────────────────────
    router.get('/messages/conversations', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const studioProfiles = await listManageableProfilesForUser(db, user.id);
        const studioIds = studioProfiles.map((p) => p.id);

        const convs = await db
            .select()
            .from(fansConversations)
            .where(
                studioIds.length > 0
                    ? or(eq(fansConversations.fanUserId, user.id), inArray(fansConversations.creatorProfileId, studioIds))
                    : eq(fansConversations.fanUserId, user.id),
            )
            .orderBy(desc(fansConversations.lastMessageAt))
            .limit(50);

        if (convs.length === 0) {
            return c.json({ ok: true, conversations: [] });
        }

        const profileIds = Array.from(new Set(convs.map((v) => v.creatorProfileId)));
        const fanUserIds = Array.from(new Set(convs.map((v) => v.fanUserId)));

        const [profiles, fanUsers, unlocks, ledgerTotals] = await Promise.all([
            db.select().from(fansCreatorProfiles).where(inArray(fansCreatorProfiles.id, profileIds)),
            db.select({ id: users.id, name: users.name, email: users.email, avatarUrl: users.avatarUrl })
                .from(users)
                .where(inArray(users.id, fanUserIds)),
            db.select().from(fansContentUnlocks).where(inArray(fansContentUnlocks.creatorProfileId, profileIds)),
            db.select({
                payerUserId: fansLedgerEntries.payerUserId,
                creatorProfileId: fansLedgerEntries.creatorProfileId,
                totalGross: sql<number>`coalesce(sum(${fansLedgerEntries.grossAmount}), 0)::int`,
            })
                .from(fansLedgerEntries)
                .where(inArray(fansLedgerEntries.creatorProfileId, profileIds))
                .groupBy(fansLedgerEntries.payerUserId, fansLedgerEntries.creatorProfileId),
        ]);

        const profileMap = new Map(profiles.map((p) => [p.id, p]));
        const userMap = new Map(fanUsers.map((u) => [u.id, u]));
        const studioIdSet = new Set(studioIds);

        return c.json({
            ok: true,
            conversations: convs.map((conv) => {
                const creator = profileMap.get(conv.creatorProfileId);
                const fan = userMap.get(conv.fanUserId);
                const isCreatorView = studioIdSet.has(conv.creatorProfileId);
                const ltvRow = ledgerTotals.find(
                    (l) => l.payerUserId === conv.fanUserId && l.creatorProfileId === conv.creatorProfileId,
                );
                const unlockedVaultIds = unlocks
                    .filter((u) => u.fanUserId === conv.fanUserId && u.creatorProfileId === conv.creatorProfileId && u.vaultItemId)
                    .map((u) => u.vaultItemId!);

                return {
                    id: conv.id,
                    creatorProfileId: conv.creatorProfileId,
                    fanUserId: conv.fanUserId,
                    isCreatorView,
                    lastMessagePreview: conv.lastMessagePreview,
                    lastMessageAt: conv.lastMessageAt,
                    unreadCount: isCreatorView ? conv.creatorUnreadCount : conv.fanUnreadCount,
                    fanLtvAmount: ltvRow?.totalGross ?? 0,
                    unlockedVaultIds,
                    creator: creator ? {
                        id: creator.id,
                        handle: creator.handle,
                        displayName: creator.displayName,
                        avatarUrl: creator.avatarUrl,
                        currency: creator.currency,
                        creatorKind: creator.creatorKind,
                        isAiProfile: creator.creatorKind !== 'human_verified',
                        aiAssistantEnabled: creator.aiAssistantEnabled,
                        contentLane: creator.contentLane,
                        mpConnected: Boolean(creator.mpAccessToken),
                        mpUserId: creator.mpUserId ?? null,
                        usdcConnected: Boolean(creator.usdcWalletAddress),
                        usdcWalletAddress: creator.usdcWalletAddress ?? null,
                        usdcNetwork: creator.usdcNetwork ?? null,
                        paymentOptions: buildCreatorPaymentOptions({
                            contentLane: creator.contentLane,
                            mpAccessToken: creator.mpAccessToken,
                            usdcWalletAddress: creator.usdcWalletAddress,
                            usdcNetwork: creator.usdcNetwork,
                            acceptsTransfer: creator.acceptsTransfer,
                            bankTransferData: creator.bankTransferData,
                            acceptsPaymentLink: creator.acceptsPaymentLink,
                            paymentLinkUrl: creator.paymentLinkUrl,
                        }),
                    } : null,
                    fan: fan ?? { id: conv.fanUserId, name: 'Fan', email: '', avatarUrl: null },
                };
            }),
        });
    });

    router.post('/messages/conversations', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const body = await c.req.json().catch(() => null) as { creatorProfileId?: string; fanUserId?: string } | null;
        if (!body?.creatorProfileId) return c.json({ ok: false, error: 'creatorProfileId requerido.' }, 400);

        const [creator] = await db.select().from(fansCreatorProfiles).where(eq(fansCreatorProfiles.id, body.creatorProfileId)).limit(1);
        if (!creator) return c.json({ ok: false, error: 'Creador no encontrado.' }, 404);

        let targetFanUserId = user.id;
        if (body.fanUserId && body.fanUserId !== user.id) {
            const access = await getCreatorProfileAccess(db, creator.id, user.id);
            if (!access || (!access.isManagerOrOwner && access.role !== 'chatter')) {
                return c.json({ ok: false, error: 'Sin permiso para iniciar chat con este fan.' }, 403);
            }
            targetFanUserId = body.fanUserId;
        }

        const [existing] = await db.select().from(fansConversations).where(and(
            eq(fansConversations.creatorProfileId, creator.id),
            eq(fansConversations.fanUserId, targetFanUserId),
        )).limit(1);
        if (existing) return c.json({ ok: true, conversation: existing });

        const [created] = await db.insert(fansConversations).values({
            creatorProfileId: creator.id,
            fanUserId: targetFanUserId,
            lastMessagePreview: targetFanUserId === user.id ? `Chat iniciado con @${creator.handle}` : 'Chat iniciado desde tu página',
        }).returning();

        return c.json({ ok: true, conversation: created }, 201);
    });

    router.get('/messages/conversations/:conversationId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const convId = c.req.param('conversationId');
        const [conv] = await db.select().from(fansConversations).where(eq(fansConversations.id, convId)).limit(1);
        if (!conv) return c.json({ ok: false, error: 'Conversación no encontrada.' }, 404);

        const access = await getCreatorProfileAccess(db, conv.creatorProfileId, user.id);
        const isCreatorMember = Boolean(access && access.role);
        if (conv.fanUserId !== user.id && !isCreatorMember) {
            return c.json({ ok: false, error: 'No autorizado.' }, 403);
        }

        const msgs = await db
            .select()
            .from(fansMessages)
            .where(eq(fansMessages.conversationId, convId))
            .orderBy(fansMessages.createdAt)
            .limit(100);

        const vaultIds = Array.from(new Set(msgs.map((m) => m.vaultItemId).filter(Boolean) as string[]));
        const vaultItems = vaultIds.length > 0
            ? await db.select().from(fansVaultItems).where(inArray(fansVaultItems.id, vaultIds))
            : [];
        const vaultMap = new Map(vaultItems.map((v) => [v.id, v]));

        await db.update(fansConversations).set(
            isCreatorMember ? { creatorUnreadCount: 0 } : { fanUnreadCount: 0 },
        ).where(eq(fansConversations.id, convId));

        let quickReplies: Array<typeof fansCreatorQuickReplies.$inferSelect> = [];
        let fanNote = '';
        let fanCrm: {
            ltvAmount: number;
            isActiveSub: boolean;
            daysLeft: number | null;
            expiresAt: Date | null;
            unlocksCount: number;
            tierName: string | null;
        } | null = null;

        if (isCreatorMember) {
            const now = new Date();
            const [repliesRows, noteRows, subRows, unlockRows, ltvRows] = await Promise.all([
                db.select().from(fansCreatorQuickReplies)
                    .where(eq(fansCreatorQuickReplies.creatorProfileId, conv.creatorProfileId))
                    .orderBy(fansCreatorQuickReplies.sortOrder, desc(fansCreatorQuickReplies.createdAt)),
                db.select().from(fansFanNotes)
                    .where(and(
                        eq(fansFanNotes.creatorProfileId, conv.creatorProfileId),
                        eq(fansFanNotes.fanUserId, conv.fanUserId),
                    ))
                    .limit(1),
                db.select().from(fansSubscriptions)
                    .where(and(
                        eq(fansSubscriptions.creatorProfileId, conv.creatorProfileId),
                        eq(fansSubscriptions.fanUserId, conv.fanUserId),
                    ))
                    .limit(1),
                db.select({ id: fansContentUnlocks.id }).from(fansContentUnlocks)
                    .where(and(
                        eq(fansContentUnlocks.creatorProfileId, conv.creatorProfileId),
                        eq(fansContentUnlocks.fanUserId, conv.fanUserId),
                    )),
                db.select({
                    totalGross: sql<number>`coalesce(sum(${fansLedgerEntries.grossAmount}), 0)::int`,
                }).from(fansLedgerEntries).where(and(
                    eq(fansLedgerEntries.creatorProfileId, conv.creatorProfileId),
                    eq(fansLedgerEntries.payerUserId, conv.fanUserId),
                )),
            ]);
            quickReplies = repliesRows;
            fanNote = noteRows[0]?.note ?? '';
            const sub = subRows[0];
            const isActiveSub = Boolean(sub && sub.status === 'active' && sub.expiresAt > now);
            const daysLeft = sub ? Math.ceil((sub.expiresAt.getTime() - now.getTime()) / 86_400_000) : null;
            let tierName: string | null = null;
            if (sub?.tierId) {
                const [tRow] = await db.select({ name: fansTiers.name }).from(fansTiers).where(eq(fansTiers.id, sub.tierId)).limit(1);
                tierName = tRow?.name ?? null;
            }
            fanCrm = {
                ltvAmount: ltvRows[0]?.totalGross ?? 0,
                isActiveSub,
                daysLeft,
                expiresAt: sub?.expiresAt ?? null,
                unlocksCount: unlockRows.length,
                tierName: sub?.paymentLane === 'vip_pass' ? 'Acceso exclusivo gratis' : (tierName ?? (isActiveSub ? 'Suscripción activa' : null)),
            };
        }

        return c.json({
            ok: true,
            conversation: conv,
            isCreatorView: isCreatorMember,
            quickReplies,
            fanNote,
            fanCrm,
            messages: msgs.map((m) => {
                const vItem = m.vaultItemId ? vaultMap.get(m.vaultItemId) : null;
                const unlocked = isCreatorMember || m.ppvPriceAmount <= 0 || Boolean(m.unlockedAt);
                let media: any = null;
                if (vItem) {
                    const previewToken = mediaAdapter.signMediaToken({
                        vaultItemId: vItem.id,
                        viewerUserId: user.id,
                        mode: 'preview',
                    });
                    const fullToken = unlocked
                        ? mediaAdapter.signMediaToken({
                            vaultItemId: vItem.id,
                            viewerUserId: user.id,
                            mode: 'full',
                        })
                        : null;
                    media = {
                        id: vItem.id,
                        title: vItem.title,
                        mediaType: vItem.mediaType,
                        previewUrl: `/api/fans/media/${vItem.id}?mode=preview&token=${encodeURIComponent(previewToken)}`,
                        url: fullToken ? `/api/fans/media/${vItem.id}?mode=full&token=${encodeURIComponent(fullToken)}` : null,
                    };
                }
                return {
                    ...m,
                    sentByName: isCreatorMember ? (m.sentByName ?? null) : null,
                    isUnlocked: unlocked,
                    media,
                };
            }),
        });
    });

    router.post('/messages/conversations/:conversationId/send', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const convId = c.req.param('conversationId');
        const [conv] = await db.select().from(fansConversations).where(eq(fansConversations.id, convId)).limit(1);
        if (!conv) return c.json({ ok: false, error: 'Conversación no encontrada.' }, 404);

        const access = await getCreatorProfileAccess(db, conv.creatorProfileId, user.id);
        const isCreatorMember = Boolean(access && access.role);
        if (conv.fanUserId !== user.id && !isCreatorMember) {
            return c.json({ ok: false, error: 'No autorizado.' }, 403);
        }

        const body = await c.req.json().catch(() => null) as {
            body?: string;
            vaultItemId?: string;
            ppvPriceAmount?: number;
            tipAmount?: number;
            paymentMethodId?: string;
            aiAcknowledged?: boolean;
            isAiGenerated?: boolean;
        } | null;

        const text = (body?.body ?? '').trim();
        if (!text && !body?.vaultItemId && !body?.tipAmount) {
            return c.json({ ok: false, error: 'Escribe un mensaje, propina o adjunta media.' }, 400);
        }

        const [creator] = await db.select().from(fansCreatorProfiles).where(eq(fansCreatorProfiles.id, conv.creatorProfileId)).limit(1);
        if (!creator) return c.json({ ok: false, error: 'Creador no encontrado.' }, 404);

        // Anti-duplicate protection when creator sends PPV Vault item to fan
        if (isCreatorMember && body?.vaultItemId) {
            const dup = await db.select({ id: fansContentUnlocks.id }).from(fansContentUnlocks).where(and(
                eq(fansContentUnlocks.fanUserId, conv.fanUserId),
                eq(fansContentUnlocks.vaultItemId, body.vaultItemId),
            )).limit(1);
            if (dup.length > 0) {
                return c.json({
                    ok: false,
                    code: 'DUPLICATE_VAULT_ASSET',
                    error: 'Este fan ya compró o desbloqueó este archivo anteriormente (protección anti-duplicado).',
                }, 409);
            }
        }

        // Tips inside DM must go through direct payment confirmation (/checkout/tip)
        if (!isCreatorMember && body?.tipAmount && body.tipAmount > 0) {
            return c.json({
                ok: false,
                code: 'USE_DIRECT_CHECKOUT',
                error: 'Los aportes deben confirmarse directamente mediante Mercado Pago o USDC.',
            }, 400);
        }

        const senderKind = isCreatorMember
            ? (body?.isAiGenerated ? 'ai_assistant' : access?.role === 'chatter' ? 'agency_chatter' : 'creator')
            : 'fan';

        const [msg] = await db.insert(fansMessages).values({
            conversationId: convId,
            senderUserId: user.id,
            sentByUserId: isCreatorMember ? user.id : null,
            sentByName: isCreatorMember ? user.name : null,
            senderKind,
            body: text || (body?.tipAmount ? `Propina enviada (${formatFansMoney(body.tipAmount, creator.currency as FansCurrencyCode)})` : 'Media exclusiva'),
            vaultItemId: isCreatorMember ? (body?.vaultItemId ?? null) : null,
            ppvPriceAmount: isCreatorMember && body?.vaultItemId ? Math.max(0, Math.round(body.ppvPriceAmount ?? 0)) : 0,
            currency: creator.currency,
            tipAmount: !isCreatorMember ? Math.max(0, Math.round(body?.tipAmount ?? 0)) : 0,
            isAiGenerated: Boolean(body?.isAiGenerated),
        }).returning();

        await db.update(fansConversations).set({
            lastMessagePreview: msg.body.slice(0, 120),
            lastMessageAt: new Date(),
            creatorUnreadCount: isCreatorMember ? conv.creatorUnreadCount : conv.creatorUnreadCount + 1,
            fanUnreadCount: isCreatorMember ? conv.fanUnreadCount + 1 : conv.fanUnreadCount,
        }).where(eq(fansConversations.id, convId));

        emitFansRealtime({
            type: 'dm_message',
            conversationId: convId,
            messageId: msg.id,
            senderKind,
        });

        const notifyTargetUserId = isCreatorMember ? conv.fanUserId : creator.userId;
        if (notifyTargetUserId && notifyTargetUserId !== user.id) {
            emitFansRealtime({ type: 'notification', userId: notifyTargetUserId });
        }

        // Transparent AI auto-reply when fan writes to creator with aiAssistantEnabled === true
        let autoReply: typeof msg | null = null;
        if (!isCreatorMember && creator.aiAssistantEnabled && text) {
            try {
                const ltvRows = await db.select({
                    totalGross: sql<number>`coalesce(sum(${fansLedgerEntries.grossAmount}), 0)::int`,
                }).from(fansLedgerEntries).where(and(
                    eq(fansLedgerEntries.creatorProfileId, creator.id),
                    eq(fansLedgerEntries.payerUserId, user.id),
                ));
                const suggestion = await generateFansCopilotSuggestion({
                    mode: 'retention_dm',
                    creatorName: creator.displayName,
                    creatorKind: creator.creatorKind as FansCreatorKind,
                    fanName: user.name,
                    fanLtvFormatted: formatFansMoney(ltvRows[0]?.totalGross ?? 0, creator.currency as FansCurrencyCode),
                    topic: text.slice(0, 140),
                });
                const [aiMsg] = await db.insert(fansMessages).values({
                    conversationId: convId,
                    senderUserId: creator.operatorUserId,
                    senderKind: 'ai_assistant',
                    body: suggestion.text,
                    currency: creator.currency,
                    isAiGenerated: true,
                }).returning();
                autoReply = aiMsg;
                await db.update(fansConversations).set({
                    lastMessagePreview: aiMsg.body.slice(0, 120),
                    lastMessageAt: new Date(),
                    fanUnreadCount: 0,
                }).where(eq(fansConversations.id, convId));
                emitFansRealtime({
                    type: 'dm_message',
                    conversationId: convId,
                    messageId: aiMsg.id,
                    senderKind: 'ai_assistant',
                });
            } catch {
                // Non-blocking AI reply
            }
        }

        return c.json({ ok: true, message: msg, autoReply }, 201);
    });

    router.post('/messages/conversations/:conversationId/typing', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const convId = c.req.param('conversationId');
        const [conv] = await db.select().from(fansConversations).where(eq(fansConversations.id, convId)).limit(1);
        if (!conv) return c.json({ ok: false }, 404);
        const access = await getCreatorProfileAccess(db, conv.creatorProfileId, user.id);
        const isCreatorMember = Boolean(access && access.role);
        if (conv.fanUserId !== user.id && !isCreatorMember) {
            return c.json({ ok: false }, 403);
        }
        emitFansRealtime({
            type: 'dm_typing',
            conversationId: convId,
            senderName: isCreatorMember ? access!.profile.displayName : user.name,
            senderKind: isCreatorMember ? 'creator' : 'fan',
        });
        return c.json({ ok: true });
    });

    router.get('/stream/messages', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const convId = c.req.query('conversationId') ?? '';
        if (!convId) return c.json({ ok: false, error: 'conversationId requerido.' }, 400);
        const [conv] = await db.select().from(fansConversations).where(eq(fansConversations.id, convId)).limit(1);
        if (!conv) return c.json({ ok: false, error: 'Conversación no encontrada.' }, 404);
        const access = await getCreatorProfileAccess(db, conv.creatorProfileId, user.id);
        if (conv.fanUserId !== user.id && !(access && access.role)) {
            return c.json({ ok: false, error: 'No autorizado.' }, 403);
        }

        const encoder = new TextEncoder();
        let cleanup: (() => void) | null = null;
        let timer: ReturnType<typeof setInterval> | null = null;

        const stream = new ReadableStream({
            start(controller) {
                const send = (data: unknown) => {
                    try {
                        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
                    } catch {
                        // Stream closed
                    }
                };
                send({ type: 'connected', conversationId: convId });
                cleanup = subscribeConversationEvents(convId, (ev) => send(ev));
                timer = setInterval(() => send({ type: 'ping', ts: Date.now() }), 20_000);
            },
            cancel() {
                cleanup?.();
                if (timer) clearInterval(timer);
            },
        });

        return new Response(stream, {
            headers: {
                'Content-Type': 'text/event-stream; charset=utf-8',
                'Cache-Control': 'no-cache, no-transform',
                Connection: 'keep-alive',
            },
        });
    });

    router.post('/messages/conversations/:conversationId/unlock-ppv/:messageId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const convId = c.req.param('conversationId');
        const messageId = c.req.param('messageId');
        const body = await c.req.json().catch(() => null) as {
            paymentMethodId?: string;
            aiAcknowledged?: boolean;
            returnPath?: string;
        } | null;
        if (!body?.paymentMethodId) return c.json({ ok: false, error: 'paymentMethodId requerido.' }, 400);
        if (!isFansPaymentProviderId(body.paymentMethodId)) {
            return c.json({ ok: false, error: 'Método de pago no admitido.' }, 400);
        }

        const [conv] = await db.select().from(fansConversations).where(eq(fansConversations.id, convId)).limit(1);
        const [msg] = await db.select().from(fansMessages).where(and(
            eq(fansMessages.id, messageId),
            eq(fansMessages.conversationId, convId),
        )).limit(1);

        if (!conv || !msg || msg.ppvPriceAmount <= 0) {
            return c.json({ ok: false, error: 'Mensaje de pago no encontrado.' }, 404);
        }
        if (conv.fanUserId !== user.id) {
            return c.json({ ok: false, error: 'Solo el comprador puede desbloquear este mensaje.' }, 403);
        }
        if (msg.unlockedAt) {
            return c.json({ ok: true, alreadyUnlocked: true });
        }

        const init = await initiateFansCheckoutOrder({
            db,
            payerUserId: user.id,
            payerEmail: user.email,
            payerName: user.name,
            creatorProfileId: conv.creatorProfileId,
            orderKind: 'ppv_dm',
            provider: body.paymentMethodId,
            amount: msg.ppvPriceAmount,
            currency: msg.currency as FansCurrencyCode,
            title: 'Contenido privado por mensaje · SimpleFans',
            description: 'Desbloqueo directo de archivo adjunto en mensajes.',
            originHeader: c.req.header('origin'),
            returnPath: body.returnPath ?? '/mensajes',
            aiAcknowledged: body.aiAcknowledged,
            metadata: { conversationId: convId, messageId, attributedUserId: msg.sentByUserId ?? null },
        });
        if (!init.ok) {
            return c.json({ ok: false, error: init.error, code: (init as any).code }, init.status as 400 | 404 | 422 | 502 | 503);
        }

        return c.json(init, 201);
    });

    router.post('/studio/profiles/:id/broadcast', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const profileId = c.req.param('id');
        const access = await getCreatorProfileAccess(db, profileId, user.id);
        if (!access || (!access.isManagerOrOwner && access.role !== 'chatter')) {
            return c.json({ ok: false, error: 'No autorizado para enviar broadcasts.' }, 403);
        }

        const body = await c.req.json().catch(() => null) as {
            segment?: 'all_followers' | 'active_subs' | 'vip_ltv' | 'free_followers' | 'expiring_subs';
            body?: string;
            vaultItemId?: string | null;
            ppvPriceAmount?: number;
        } | null;

        if (!body?.body?.trim()) return c.json({ ok: false, error: 'Mensaje de broadcast requerido.' }, 400);

        const now = new Date();
        const [subs, follows, crmFans] = await Promise.all([
            db.select().from(fansSubscriptions).where(and(
                eq(fansSubscriptions.creatorProfileId, profileId),
                eq(fansSubscriptions.status, 'active'),
            )),
            db.select().from(fansFollows).where(eq(fansFollows.creatorProfileId, profileId)),
            getCreatorCrmFans(db, profileId),
        ]);

        const activeSubSet = new Set(subs.filter((s) => s.expiresAt > now).map((s) => s.fanUserId));
        let targetUserIds: string[];
        if (body.segment === 'active_subs') {
            targetUserIds = Array.from(activeSubSet);
        } else if (body.segment === 'free_followers') {
            targetUserIds = follows.map((f) => f.fanUserId).filter((uid) => !activeSubSet.has(uid));
        } else if (body.segment === 'expiring_subs') {
            targetUserIds = crmFans.filter((f) => f.isExpiringSoon).map((f) => f.userId);
        } else if (body.segment === 'vip_ltv') {
            targetUserIds = crmFans.filter((f) => f.ltvAmount > 0).slice(0, 50).map((f) => f.userId);
            if (targetUserIds.length === 0) targetUserIds = Array.from(activeSubSet);
        } else {
            targetUserIds = Array.from(new Set([...subs.map((s) => s.fanUserId), ...follows.map((f) => f.fanUserId)]));
        }

        let sentCount = 0;
        let skippedDuplicates = 0;

        for (const fanUserId of targetUserIds) {
            if (body.vaultItemId) {
                const already = await db.select({ id: fansContentUnlocks.id }).from(fansContentUnlocks).where(and(
                    eq(fansContentUnlocks.fanUserId, fanUserId),
                    eq(fansContentUnlocks.vaultItemId, body.vaultItemId),
                )).limit(1);
                if (already.length > 0) {
                    skippedDuplicates += 1;
                    continue;
                }
            }

            let [conv] = await db.select().from(fansConversations).where(and(
                eq(fansConversations.creatorProfileId, profileId),
                eq(fansConversations.fanUserId, fanUserId),
            )).limit(1);

            if (!conv) {
                [conv] = await db.insert(fansConversations).values({
                    creatorProfileId: profileId,
                    fanUserId,
                    lastMessagePreview: body.body.trim().slice(0, 120),
                }).returning();
            }

            const [msg] = await db.insert(fansMessages).values({
                conversationId: conv.id,
                senderUserId: user.id,
                sentByUserId: user.id,
                sentByName: user.name,
                senderKind: access.role === 'chatter' ? 'agency_chatter' : 'creator',
                body: body.body.trim(),
                vaultItemId: body.vaultItemId ?? null,
                ppvPriceAmount: body.vaultItemId ? Math.max(0, Math.round(body.ppvPriceAmount ?? 0)) : 0,
                currency: access.profile.currency,
            }).returning();

            await db.update(fansConversations).set({
                lastMessagePreview: body.body.trim().slice(0, 120),
                lastMessageAt: new Date(),
                fanUnreadCount: conv.fanUnreadCount + 1,
            }).where(eq(fansConversations.id, conv.id));

            emitFansRealtime({ type: 'dm_message', conversationId: conv.id, messageId: msg.id, senderKind: 'creator' });
            await createFansNotification(db, {
                userId: fanUserId,
                actorHandle: access.profile.handle,
                kind: 'broadcast',
                title: `Nuevo mensaje de @${access.profile.handle}`,
                body: body.body.trim().slice(0, 110),
                href: `/mensajes?conv=${conv.id}`,
            });

            sentCount += 1;
        }

        return c.json({
            ok: true,
            segment: body.segment ?? 'all_followers',
            sentCount,
            skippedDuplicates,
            totalMatched: targetUserIds.length,
        });
    });

    // ─── Fan Library ("Mis Compras, Suscripciones y Recibos") ──────────────
    router.get('/library', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const library = await getFanLibrary(db, mediaAdapter, user.id);
        return c.json({ ok: true, ...library });
    });

    router.patch('/subscriptions/:subId', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const subId = c.req.param('subId');
        const body = await c.req.json().catch(() => null) as { autoRenew?: boolean } | null;
        if (typeof body?.autoRenew !== 'boolean') {
            return c.json({ ok: false, error: 'Indica autoRenew (boolean).' }, 400);
        }
        const [sub] = await db.select().from(fansSubscriptions).where(and(
            eq(fansSubscriptions.id, subId),
            eq(fansSubscriptions.fanUserId, user.id),
        )).limit(1);
        if (!sub) return c.json({ ok: false, error: 'Suscripción no encontrada.' }, 404);

        const [updated] = await db.update(fansSubscriptions).set({
            autoRenew: body.autoRenew,
            updatedAt: new Date(),
        }).where(eq(fansSubscriptions.id, sub.id)).returning();

        return c.json({ ok: true, subscription: updated });
    });

    // ─── Real Payment Confirmation (Mercado Pago + USDC On-Chain RPC) ─────
    router.post('/checkout/orders/:orderId/confirm-mp', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const orderId = c.req.param('orderId');
        const body = await c.req.json().catch(() => null) as { paymentId?: string } | null;
        const paymentId = (body?.paymentId || c.req.query('payment_id') || c.req.query('collection_id') || '').trim();
        if (!paymentId) {
            return c.json({ ok: false, error: 'paymentId de Mercado Pago requerido.' }, 400);
        }

        const res = await confirmMercadoPagoOrder({
            db,
            orderId,
            paymentId,
            actingUserId: user.id,
        });
        if (!res.ok) {
            return c.json({ ok: false, error: res.error, code: (res as any).code }, res.status as 400 | 403 | 404 | 409 | 422 | 502 | 503);
        }
        return c.json(res);
    });

    router.post('/checkout/orders/:orderId/verify-usdc', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const orderId = c.req.param('orderId');
        const body = await c.req.json().catch(() => null) as { txHash?: string } | null;
        const txHash = (body?.txHash ?? '').trim();
        if (!txHash) {
            return c.json({ ok: false, error: 'Ingresa el código de transacción (TX Hash).' }, 400);
        }

        const res = await verifyUsdcOrder({
            db,
            orderId,
            txHash,
            actingUserId: user.id,
        });
        if (!res.ok) {
            return c.json({ ok: false, error: res.error }, res.status as 400 | 403 | 404 | 409 | 422);
        }
        return c.json(res);
    });

    router.post('/payments/mercadopago/webhook', async (c) => {
        const body = await c.req.json().catch(() => null) as {
            type?: string;
            topic?: string;
            user_id?: string | number;
            data?: { id?: string | number };
        } | null;

        const dataId = String(body?.data?.id ?? c.req.query('data.id') ?? c.req.query('id') ?? '').trim();
        const topic = String(body?.type ?? body?.topic ?? c.req.query('type') ?? c.req.query('topic') ?? '').trim();
        const signatureCheck = verifyMercadoPagoWebhookSignature({
            xSignature: c.req.header('x-signature'),
            xRequestId: c.req.header('x-request-id'),
            dataId: dataId || null,
        });
        if (signatureCheck === false) {
            return c.json({ ok: false, error: 'Firma webhook inválida.' }, 401);
        }
        if ((topic !== 'payment' && topic !== 'payment.created' && topic !== 'payment.updated') || !dataId) {
            return c.json({ ok: true, ignored: true });
        }

        const result = await processFansMercadoPagoPayment({
            db,
            paymentId: dataId,
            collectorId: body?.user_id !== undefined ? String(body.user_id).trim() : '',
        });
        return c.json(result.body, result.status);
    });

    // ─── Live Co-Streaming Rooms & Goal Split Boosts (DB + SSE) ─────────────
    const buildFansIceServers = () => {
        const servers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
            { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
        ];
        const turnUrl = process.env.FANS_TURN_URL?.trim();
        if (turnUrl) {
            servers.push({
                urls: turnUrl,
                ...(process.env.FANS_TURN_USERNAME ? { username: process.env.FANS_TURN_USERNAME } : {}),
                ...(process.env.FANS_TURN_CREDENTIAL ? { credential: process.env.FANS_TURN_CREDENTIAL } : {}),
            });
        }
        return servers;
    };

    router.get('/live', async (c) => {
        let rooms = await listActiveLiveRooms(db);
        if (rooms.length === 0 && process.env.NODE_ENV !== 'production' && !(await hasAnyLiveRoomHistory(db))) {
            const [val] = await db.select().from(fansCreatorProfiles).where(eq(fansCreatorProfiles.handle, 'valentina_fit')).limit(1);
            const [cam] = await db.select().from(fansCreatorProfiles).where(eq(fansCreatorProfiles.handle, 'camila_twin')).limit(1);
            if (val) {
                await createLiveRoom(db, {
                    title: 'Co-Stream exclusivo: Movilidad + Q&A en vivo',
                    hostProfileId: val.id,
                    hostHandle: val.handle,
                    hostDisplayName: val.displayName,
                    hostAvatarUrl: val.avatarUrl,
                    hostUserId: val.userId,
                    coHostProfileId: cam?.id ?? null,
                    coHostHandle: cam?.handle ?? null,
                    coHostDisplayName: cam?.displayName ?? null,
                    coHostUserId: cam?.userId ?? null,
                    coHostSharePct: cam ? 30 : 0,
                    contentLane: 'sfw',
                    isAiProfile: false,
                    currency: val.currency as FansCurrencyCode,
                    goalTitle: 'Meta: Liberar cámara detrás de escena',
                    goalAmount: 50,
                    initialViewers: 0,
                });
                rooms = await listActiveLiveRooms(db);
            }
        }
        return c.json({ ok: true, rooms, iceServers: buildFansIceServers() });
    });

    router.get('/stream/live/:roomId', async (c) => {
        const roomId = c.req.param('roomId');
        const peerId = c.req.query('peerId')?.trim().slice(0, 80) || '';
        const encoder = new TextEncoder();
        let cleanupEvents: (() => void) | null = null;
        let cleanupPeer: (() => void) | null = null;
        let timer: ReturnType<typeof setInterval> | null = null;
        let closed = false;

        const teardown = () => {
            if (closed) return;
            closed = true;
            cleanupEvents?.();
            cleanupPeer?.();
            if (timer) clearInterval(timer);
        };

        c.req.raw.signal?.addEventListener('abort', teardown, { once: true });

        const stream = new ReadableStream({
            start(controller) {
                const send = (data: unknown) => {
                    if (closed) return;
                    try {
                        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
                    } catch {
                        teardown();
                    }
                };
                if (peerId) {
                    cleanupPeer = registerLiveRoomPeer(roomId, peerId);
                }
                const presence = getLiveRoomPresence(roomId);
                send({ type: 'connected', roomId, ...presence });
                cleanupEvents = subscribeLiveRoomEvents(roomId, (ev) => {
                    if (ev.type === 'live_signal' && ev.targetId && ev.targetId !== peerId) {
                        return;
                    }
                    send(ev);
                });
                timer = setInterval(() => send({ type: 'ping', ts: Date.now() }), 20_000);
            },
            cancel() {
                teardown();
            },
        });

        return new Response(stream, {
            headers: {
                'Content-Type': 'text/event-stream; charset=utf-8',
                'Cache-Control': 'no-cache, no-transform',
                Connection: 'keep-alive',
            },
        });
    });

    router.post('/live/:roomId/signal', async (c) => {
        const roomId = c.req.param('roomId');
        const room = await getLiveRoomById(db, roomId);
        if (!room || room.status !== 'live') {
            return c.json({ ok: false, error: 'Sala no activa.' }, 404);
        }

        const body = await c.req.json().catch(() => null) as {
            peerId?: string;
            kind?: LiveSignalKind;
            targetId?: string;
            role?: LiveBroadcasterRole | 'viewer';
            payload?: Record<string, unknown>;
        } | null;

        const peerId = body?.peerId?.trim().slice(0, 80);
        const kind = body?.kind;
        if (!peerId || !kind || !['viewer_join', 'broadcaster_ready', 'broadcaster_stopped', 'offer', 'answer', 'ice'].includes(kind)) {
            return c.json({ ok: false, error: 'Señal WebRTC inválida.' }, 400);
        }

        const user = await authUser(c);
        const isHost = Boolean(user && user.id === room.hostUserId);
        const isCoHost = Boolean(user && room.coHostUserId && user.id === room.coHostUserId);

        let senderRole: LiveBroadcasterRole | 'viewer' = 'viewer';
        if (kind === 'broadcaster_ready' || kind === 'broadcaster_stopped' || kind === 'offer') {
            if (!user) return c.json({ ok: false, error: 'Inicia sesión para transmitir en vivo.' }, 401);
            if (body?.role === 'cohost' && isCoHost) {
                senderRole = 'cohost';
            } else if (isHost) {
                senderRole = 'host';
            } else if (isCoHost) {
                senderRole = 'cohost';
            } else {
                return c.json({ ok: false, error: 'Solo el anfitrión o co-anfitrión pueden emitir video.' }, 403);
            }
        } else if (body?.role === 'host' && isHost) {
            senderRole = 'host';
        } else if (body?.role === 'cohost' && isCoHost) {
            senderRole = 'cohost';
        }

        if (kind === 'broadcaster_ready' && (senderRole === 'host' || senderRole === 'cohost')) {
            setLiveBroadcasterState(roomId, {
                peerId,
                role: senderRole,
                hasVideo: Boolean(body?.payload?.hasVideo ?? true),
                hasAudio: Boolean(body?.payload?.hasAudio ?? true),
                screenShare: Boolean(body?.payload?.screenShare),
            }, peerId);
        } else if (kind === 'broadcaster_stopped' && (senderRole === 'host' || senderRole === 'cohost')) {
            setLiveBroadcasterState(roomId, null, peerId);
        }

        emitFansRealtime({
            type: 'live_signal',
            roomId,
            senderId: peerId,
            senderRole,
            ...(body?.targetId?.trim() ? { targetId: body.targetId.trim().slice(0, 80) } : {}),
            kind,
            ...(body?.payload ? { payload: body.payload } : {}),
        });

        return c.json({ ok: true });
    });

    router.post('/live/start', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const body = await c.req.json().catch(() => null) as {
            profileId?: string;
            title?: string;
            goalTitle?: string;
            goalAmount?: number;
            coHostHandle?: string;
            coHostSharePct?: number;
        } | null;
        if (!body?.profileId || !body.title?.trim()) {
            return c.json({ ok: false, error: 'profileId y title requeridos.' }, 400);
        }

        const access = await getCreatorProfileAccess(db, body.profileId, user.id);
        if (!access || !access.isOwnerOrOperator) {
            return c.json({ ok: false, error: 'No autorizado.' }, 403);
        }
        const liveBilling = resolveCreatorBillingState(access.profile);
        if (!liveBilling.canPublishAndSell) {
            return c.json({
                ok: false,
                code: liveBilling.effectiveStatus === 'pending_verification' ? 'KYC_VERIFICATION_REQUIRED' : 'CREATOR_PLAN_PAUSED',
                error: liveBilling.effectiveStatus === 'pending_verification'
                    ? 'Aprueba tu verificación de identidad para iniciar tus 14 días de prueba y transmitir en vivo.'
                    : 'Tu plan está pausado. Renuévalo en Configuración → Plan para volver a transmitir en vivo.',
            }, 402);
        }
        const effectivePlans = await loadEffectiveFansSaasPlans(db);
        const livePlan = getFansSaasPlan(access.profile.saasPlan, effectivePlans);
        if (body.coHostHandle?.trim() && !livePlan.coStreamingAllowed) {
            return c.json({
                ok: false,
                error: 'El co-streaming con invitados está disponible desde el plan Creador (US$19/mes).',
            }, 402);
        }

        let coHostProfile: typeof fansCreatorProfiles.$inferSelect | null = null;
        if (body.coHostHandle?.trim()) {
            const clean = sanitizeFansHandle(body.coHostHandle);
            const [found] = await db.select().from(fansCreatorProfiles).where(eq(fansCreatorProfiles.handle, clean)).limit(1);
            if (!found || found.id === access.profile.id) {
                return c.json({ ok: false, error: `Co-anfitrión @${clean} no encontrado.` }, 404);
            }
            coHostProfile = found;
        }

        const sharePct = coHostProfile ? Math.max(5, Math.min(70, Math.round(body.coHostSharePct ?? 30))) : 0;
        const room = await createLiveRoom(db, {
            title: body.title.trim().slice(0, 120),
            hostProfileId: access.profile.id,
            hostHandle: access.profile.handle,
            hostDisplayName: access.profile.displayName,
            hostAvatarUrl: access.profile.avatarUrl,
            hostUserId: access.profile.userId,
            coHostProfileId: coHostProfile?.id ?? null,
            coHostHandle: coHostProfile?.handle ?? null,
            coHostDisplayName: coHostProfile?.displayName ?? null,
            coHostUserId: coHostProfile?.userId ?? null,
            coHostSharePct: sharePct,
            contentLane: access.profile.contentLane === 'adult_verified' ? 'adult_verified' : 'sfw',
            isAiProfile: access.profile.creatorKind !== 'human_verified',
            currency: 'USD' as FansCurrencyCode,
            goalTitle: body.goalTitle?.trim() || 'Meta comunitaria del stream',
            goalAmount: Math.max(5, Math.round(body.goalAmount ?? 40)),
            initialViewers: 0,
        });

        return c.json({ ok: true, room }, 201);
    });

    router.post('/live/:roomId/chat', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const roomId = c.req.param('roomId');
        const body = await c.req.json().catch(() => null) as { body?: string } | null;
        const text = body?.body?.trim();
        if (!text) return c.json({ ok: false, error: 'Escribe un mensaje.' }, 400);
        const msg = await appendLiveChatMessage(db, roomId, { senderUserId: user.id, senderName: user.name, body: text });
        if (!msg) return c.json({ ok: false, error: 'Sala no activa.' }, 404);
        emitFansRealtime({ type: 'live_update', roomId, event: 'chat' });
        return c.json({ ok: true, message: msg });
    });

    router.post('/live/:roomId/tip', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const roomId = c.req.param('roomId');
        const room = await getLiveRoomById(db, roomId);
        if (!room || room.status !== 'live') return c.json({ ok: false, error: 'Sala no activa.' }, 404);

        const body = await c.req.json().catch(() => null) as {
            amount?: number;
            paymentMethodId?: string;
            note?: string;
            returnPath?: string;
        } | null;
        const amount = Math.round(body?.amount ?? 0);
        if (amount <= 0) return c.json({ ok: false, error: 'Monto inválido.' }, 400);
        if (body?.paymentMethodId !== 'mercadopago' && body?.paymentMethodId !== 'usdc_direct') {
            return c.json({ ok: false, error: 'Método de pago requerido (mercadopago o usdc_direct).' }, 400);
        }

        const init = await initiateFansCheckoutOrder({
            db,
            payerUserId: user.id,
            payerEmail: user.email,
            payerName: user.name,
            creatorProfileId: room.hostProfileId,
            orderKind: 'tip',
            provider: body.paymentMethodId,
            amount,
            currency: room.currency,
            title: `Aporte en vivo · ${room.title}`,
            description: body.note?.trim() || 'Aporte directo a la meta de transmisión.',
            originHeader: c.req.header('origin'),
            returnPath: body.returnPath ?? '/live',
            aiAcknowledged: true,
            metadata: {
                liveRoomId: room.id,
                note: body.note?.trim() ?? null,
                senderName: user.name,
                coHostProfileId: room.coHostProfileId,
                coHostUserId: room.coHostUserId,
                coHostSharePct: room.coHostSharePct,
            },
        });
        if (!init.ok) {
            return c.json({ ok: false, error: init.error, code: (init as any).code }, init.status as 400 | 404 | 422 | 502 | 503);
        }
        return c.json(init, 201);
    });

    router.post('/live/:roomId/end', requireVerifiedSession, async (c) => {
        const user = (await authUser(c))!;
        const roomId = c.req.param('roomId');
        const room = await getLiveRoomById(db, roomId);
        if (!room) return c.json({ ok: false, error: 'Sala no encontrada.' }, 404);
        if (room.hostUserId !== user.id) return c.json({ ok: false, error: 'Solo el anfitrión puede cerrar el Live.' }, 403);
        await endLiveRoom(db, roomId);
        emitFansRealtime({ type: 'live_update', roomId, event: 'ended' });
        return c.json({ ok: true });
    });

    // ─── Local Dev Quick Demo Account Switcher (Disabled in Production) ────
    router.get('/dev/accounts', async (c) => {
        if (process.env.NODE_ENV === 'production' || !deps.setSession) {
            return c.json({ ok: true, enabled: false, accounts: [] });
        }
        const demoEmails = [
            'fan.demo@simplefans.local',
            'valentina.demo@simplefans.local',
            'operador.nova@simplefans.local',
            'camila.twin@simplefans.local',
            'sofi.studio@simplefans.local',
            'admin@simple.cl',
        ];
        const rows = await db
            .select({ id: users.id, name: users.name, email: users.email, role: users.role })
            .from(users)
            .where(inArray(users.email, demoEmails));

        const profiles = await db
            .select({ userId: fansCreatorProfiles.userId, handle: fansCreatorProfiles.handle, creatorKind: fansCreatorProfiles.creatorKind })
            .from(fansCreatorProfiles);
        const profileMap = new Map(profiles.map((p) => [p.userId, p]));

        return c.json({
            ok: true,
            enabled: true,
            accounts: rows.map((r) => {
                const prof = profileMap.get(r.id);
                return {
                    id: r.id,
                    name: r.name,
                    email: r.email,
                    role: r.role,
                    handle: prof?.handle ?? null,
                    creatorKind: prof?.creatorKind ?? (r.role === 'user' ? 'fan' : r.role),
                };
            }),
        });
    });

    router.post('/dev/switch', async (c) => {
        if (process.env.NODE_ENV === 'production' || !deps.setSession) {
            return c.json({ ok: false, error: 'No disponible en producción.' }, 403);
        }
        const body = await c.req.json().catch(() => null) as { userId?: string } | null;
        if (!body?.userId) return c.json({ ok: false, error: 'userId requerido.' }, 400);
        const [target] = await db.select().from(users).where(eq(users.id, body.userId)).limit(1);
        if (!target) return c.json({ ok: false, error: 'Usuario demo no encontrado.' }, 404);
        deps.setSession(c, target.id);
        return c.json({ ok: true, user: { id: target.id, name: target.name, email: target.email, role: target.role } });
    });

    return router;
}
