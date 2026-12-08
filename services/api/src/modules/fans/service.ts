import { randomUUID } from 'node:crypto';
import { and, desc, eq, gt, inArray, lte, or, sql } from 'drizzle-orm';
import type { DrizzleDb } from '../../db/index.js';
import { users } from '../../db/schema.js';
import {
    fansAbuseReports,
    fansAgencyMemberships,
    fansBookmarks,
    fansCheckoutOrders,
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
    fansLiveMessages,
    fansLiveRooms,
    fansMessages,
    fansNotifications,
    fansPayoutRequests,
    fansPostCollaborators,
    fansPostComments,
    fansPostLikes,
    fansPostMedia,
    fansPosts,
    fansPromoLinks,
    fansSaasPlanConfigs,
    fansStoryVotes,
    fansStudioAuditLogs,
    fansSubscriptions,
    fansTiers,
    fansTipMenuItems,
    fansUserBlocks,
    fansUserSettings,
    fansVaultItems,
    fansVipPasses,
} from '../../db/schema/fans.js';
import { emitFansRealtime } from './realtime.js';
import {
    FANS_CURRENCY_META,
    FANS_FEATURED_BOOSTS,
    FANS_PREPAID_PACKS,
    FANS_SAAS_PLANS,
    FANS_STUDIO_EXTRA_PROFILE_ADDON,
    formatFansMoney,
    getFansSaasPlan,
    mergeFansSaasPlans,
    normalizeFansSaasPlanId,
    resolveCreatorBillingState,
    type FansAgencyRole,
    type FansContentLane,
    type FansCreatorKind,
    type FansCurrencyCode,
    type FansSaasPlanDefinition,
    type FansSaasPlanId,
} from './pricing.js';
import type {
    FansIdentityKycPort,
    FansMediaStoragePort,
} from './ports.js';
import { buildCreatorPaymentOptions } from './adapters/direct-payments.js';
import { getCachedMercadoPagoSiteCurrency } from './fx-rates.js';

export function sanitizeCreatorProfileRow<T extends {
    contentLane: string;
    countryCode?: string | null;
    mpAccessToken?: string | null;
    mpRefreshToken?: string | null;
    mpUserId?: string | null;
    mpPublicKey?: string | null;
    mpConnectedAt?: Date | null;
    usdcWalletAddress?: string | null;
    usdcNetwork?: string | null;
    usdcConnectedAt?: Date | null;
    acceptsTransfer?: boolean | null;
    bankTransferData?: unknown;
    acceptsPaymentLink?: boolean | null;
    paymentLinkUrl?: string | null;
}>(creator: T) {
    const {
        mpAccessToken,
        mpRefreshToken,
        ...rest
    } = creator;
    return {
        ...rest,
        ...('saasPlan' in creator ? { saasPlan: normalizeFansSaasPlanId((creator as { saasPlan?: string | null }).saasPlan) } : {}),
        ...('saasStatus' in creator || 'verificationStatus' in creator
            ? { billingState: resolveCreatorBillingState(creator as Record<string, any>) }
            : {}),
        mpConnected: Boolean(mpAccessToken),
        mpUserId: creator.mpUserId ?? null,
        mpPublicKey: creator.mpPublicKey ?? null,
        mpConnectedAt: creator.mpConnectedAt ?? null,
        mpSiteCurrency: getCachedMercadoPagoSiteCurrency(mpAccessToken, creator.countryCode),
        usdcConnected: Boolean(creator.usdcWalletAddress),
        usdcWalletAddress: creator.usdcWalletAddress ?? null,
        usdcNetwork: creator.usdcNetwork ?? null,
        usdcConnectedAt: creator.usdcConnectedAt ?? null,
        paymentOptions: buildCreatorPaymentOptions({
            contentLane: creator.contentLane,
            mpAccessToken,
            usdcWalletAddress: creator.usdcWalletAddress,
            usdcNetwork: creator.usdcNetwork,
            acceptsTransfer: creator.acceptsTransfer,
            bankTransferData: creator.bankTransferData,
            acceptsPaymentLink: creator.acceptsPaymentLink,
            paymentLinkUrl: creator.paymentLinkUrl,
        }),
    };
}

export type RevenueSplitAllocation = {
    creatorProfileId: string | null;
    beneficiaryUserId: string;
    recipientRole: 'creator' | 'collaborator' | 'agency_member';
    sharePct: number;
    grossAmount: number;
    gatewayFeeAmount: number;
    simpleFeeAmount: 0;
    netAmount: number;
};

/**
 * Computes exact multi-party revenue splits with strict 0% Simple platform commission.
 * Any integer rounding remainder goes to the primary creator so sum(netAmount) === netPool.
 */
export function computeRevenueSplits(input: {
    primaryCreatorProfileId: string;
    primaryOwnerUserId: string;
    grossAmount: number;
    gatewayFeeAmount: number;
    collaborators?: Array<{ profileId: string; userId: string; sharePct: number }>;
    agencyMembers?: Array<{ userId: string; splitPct: number }>;
}): RevenueSplitAllocation[] {
    const gross = Math.max(0, Math.round(input.grossAmount));
    const gatewayFee = Math.max(0, Math.min(gross, Math.round(input.gatewayFeeAmount)));
    const netPool = Math.max(0, gross - gatewayFee);

    const collaborators = (input.collaborators ?? []).filter((c) => c.sharePct > 0);
    const agencyMembers = (input.agencyMembers ?? []).filter((m) => m.splitPct > 0);

    const allocations: RevenueSplitAllocation[] = [];
    let allocatedNet = 0;
    let allocatedGross = 0;
    let allocatedFee = 0;
    let consumedPct = 0;

    for (const collab of collaborators) {
        const cappedPct = Math.max(0, Math.min(100 - consumedPct, Math.round(collab.sharePct)));
        if (cappedPct <= 0) continue;
        consumedPct += cappedPct;
        const shareNet = Math.floor((netPool * cappedPct) / 100);
        const shareGross = Math.floor((gross * cappedPct) / 100);
        const shareFee = Math.floor((gatewayFee * cappedPct) / 100);
        allocatedNet += shareNet;
        allocatedGross += shareGross;
        allocatedFee += shareFee;
        allocations.push({
            creatorProfileId: collab.profileId,
            beneficiaryUserId: collab.userId,
            recipientRole: 'collaborator',
            sharePct: cappedPct,
            grossAmount: shareGross,
            gatewayFeeAmount: shareFee,
            simpleFeeAmount: 0,
            netAmount: shareNet,
        });
    }

    for (const member of agencyMembers) {
        const cappedPct = Math.max(0, Math.min(100 - consumedPct, Math.round(member.splitPct)));
        if (cappedPct <= 0) continue;
        consumedPct += cappedPct;
        const shareNet = Math.floor((netPool * cappedPct) / 100);
        const shareGross = Math.floor((gross * cappedPct) / 100);
        const shareFee = Math.floor((gatewayFee * cappedPct) / 100);
        allocatedNet += shareNet;
        allocatedGross += shareGross;
        allocatedFee += shareFee;
        allocations.push({
            creatorProfileId: input.primaryCreatorProfileId,
            beneficiaryUserId: member.userId,
            recipientRole: 'agency_member',
            sharePct: cappedPct,
            grossAmount: shareGross,
            gatewayFeeAmount: shareFee,
            simpleFeeAmount: 0,
            netAmount: shareNet,
        });
    }

    const ownerPct = Math.max(0, 100 - consumedPct);
    allocations.unshift({
        creatorProfileId: input.primaryCreatorProfileId,
        beneficiaryUserId: input.primaryOwnerUserId,
        recipientRole: 'creator',
        sharePct: ownerPct,
        grossAmount: Math.max(0, gross - allocatedGross),
        gatewayFeeAmount: Math.max(0, gatewayFee - allocatedFee),
        simpleFeeAmount: 0,
        netAmount: Math.max(0, netPool - allocatedNet),
    });

    return allocations;
}

export function sanitizeFansHandle(raw: string): string {
    return raw
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9_]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40);
}

export function creatorKindLabel(kind: string): string {
    if (kind === 'ai_virtual') return 'Perfil IA Verificado';
    if (kind === 'ai_authorized_twin') return 'Gemelo IA Autorizado';
    return 'Creador Real Verificado';
}

export async function createFansNotification(
    db: DrizzleDb,
    input: {
        userId: string;
        actorHandle?: string | null;
        kind:
            | 'new_sub'
            | 'ppv_unlock'
            | 'tip'
            | 'comment'
            | 'collab_invite'
            | 'collab_accepted'
            | 'goal_reached'
            | 'live_started'
            | 'broadcast';
        title: string;
        body?: string;
        href?: string;
    },
) {
    try {
        await db.insert(fansNotifications).values({
            userId: input.userId,
            actorHandle: input.actorHandle ?? null,
            kind: input.kind,
            title: input.title.slice(0, 160),
            body: (input.body ?? '').slice(0, 500),
            href: input.href ?? null,
        });
        emitFansRealtime({ type: 'notification', userId: input.userId });
    } catch {
        // Non-blocking notification insert so primary checkout/chat transactions never fail.
    }
}

export async function getCreatorProfileAccess(
    db: DrizzleDb,
    profileId: string,
    userId: string,
) {
    const [profile] = await db
        .select()
        .from(fansCreatorProfiles)
        .where(eq(fansCreatorProfiles.id, profileId))
        .limit(1);

    if (!profile) return null;

    if (profile.userId === userId || profile.operatorUserId === userId) {
        return {
            profile,
            role: 'owner' as FansAgencyRole,
            isLegalOwner: profile.userId === userId,
            isOwnerOrOperator: true,
            isManagerOrOwner: true,
        };
    }

    const [membership] = await db
        .select()
        .from(fansAgencyMemberships)
        .where(and(
            eq(fansAgencyMemberships.creatorProfileId, profileId),
            eq(fansAgencyMemberships.memberUserId, userId),
            eq(fansAgencyMemberships.status, 'active'),
        ))
        .limit(1);

    if (!membership) {
        return {
            profile,
            role: null,
            isLegalOwner: false,
            isOwnerOrOperator: false,
            isManagerOrOwner: false,
        };
    }

    const role = (['owner', 'manager', 'chatter', 'editor', 'accounting'].includes(membership.role)
        ? membership.role
        : 'chatter') as FansAgencyRole;

    return {
        profile,
        role,
        isLegalOwner: false,
        isOwnerOrOperator: role === 'owner',
        isManagerOrOwner: role === 'owner' || role === 'manager',
    };
}

export async function listManageableProfilesForUser(db: DrizzleDb, userId: string) {
    const direct = await db
        .select()
        .from(fansCreatorProfiles)
        .where(or(
            eq(fansCreatorProfiles.userId, userId),
            eq(fansCreatorProfiles.operatorUserId, userId),
        ))
        .orderBy(desc(fansCreatorProfiles.createdAt));

    const memberships = await db
        .select()
        .from(fansAgencyMemberships)
        .where(and(
            eq(fansAgencyMemberships.memberUserId, userId),
            eq(fansAgencyMemberships.status, 'active'),
        ));

    const memberProfileIds = memberships
        .map((m) => m.creatorProfileId)
        .filter((id) => !direct.some((p) => p.id === id));

    const agencyProfiles = memberProfileIds.length > 0
        ? await db
            .select()
            .from(fansCreatorProfiles)
            .where(inArray(fansCreatorProfiles.id, memberProfileIds))
        : [];

    const memberRoleMap = new Map(memberships.map((m) => [m.creatorProfileId, m.role]));
    return [
        ...direct.map((p) => ({ ...p, studioRole: 'owner' })),
        ...agencyProfiles.map((p) => ({ ...p, studioRole: memberRoleMap.get(p.id) ?? 'chatter' })),
    ];
}

export async function listFansFeedPosts(input: {
    db: DrizzleDb;
    mediaAdapter: FansMediaStoragePort;
    viewerUserId: string | null;
    tab: 'for_you' | 'following' | 'explore' | 'stories';
    kindFilter: 'all' | 'human' | 'ai';
    laneFilter?: 'all' | 'sfw' | 'adult_verified';
    creatorProfileId?: string;
    /** Incluye publicaciones en revisión o rechazadas. Solo para el propio creador (Studio). */
    includeUnpublished?: boolean;
    onlyVideos?: boolean;
    query?: string;
    tag?: string;
    category?: string;
    limit?: number;
    offset?: number;
}) {
    const { db, mediaAdapter, viewerUserId } = input;
    const limit = Math.min(40, Math.max(1, input.limit ?? 20));
    const now = new Date();

    const rawPosts = await db
        .select()
        .from(fansPosts)
        .where(and(
            input.creatorProfileId ? eq(fansPosts.creatorProfileId, input.creatorProfileId) : undefined,
            // El público solo ve lo publicado; lo que está en revisión o rechazado solo lo ve su creador.
            input.creatorProfileId && input.includeUnpublished
                ? undefined
                : eq(fansPosts.moderationStatus, 'published'),
            input.tab === 'stories'
                ? eq(fansPosts.postType, 'story')
                : undefined,
        ))
        .orderBy(desc(fansPosts.isPinned), desc(fansPosts.createdAt))
        .limit(80);

    const activePosts = rawPosts.filter((post) => {
        if (post.postType === 'story' && post.expiresAt && post.expiresAt < now) {
            return false;
        }
        if (input.tab !== 'stories' && post.postType === 'story') {
            return false;
        }
        return true;
    });

    if (activePosts.length === 0) return [];

    const creatorIds = Array.from(new Set(activePosts.map((p) => p.creatorProfileId)));
    const postIds = activePosts.map((p) => p.id);

    const creators = await db
        .select()
        .from(fansCreatorProfiles)
        .where(inArray(fansCreatorProfiles.id, creatorIds));
    const creatorMap = new Map(creators.map((c) => [c.id, c]));

    let followingSet = new Set<string>();
    const activeSubsByCreator = new Map<string, typeof fansSubscriptions.$inferSelect>();
    const unlockedPostIds = new Set<string>();
    const likedPostIds = new Set<string>();
    const bookmarkedPostIds = new Set<string>();
    const userStoryVotes = new Map<string, string>();
    let collabCreatorSet = new Set<string>();
    let blockedCreatorSet = new Set<string>();
    let viewerShowAdultContent = true;

    if (viewerUserId) {
        const [follows, subs, unlocks, likes, bookmarks, votes, viewerProfiles, blocks, settingsRows] = await Promise.all([
            db.select().from(fansFollows).where(and(
                eq(fansFollows.fanUserId, viewerUserId),
                inArray(fansFollows.creatorProfileId, creatorIds),
            )),
            db.select().from(fansSubscriptions).where(and(
                eq(fansSubscriptions.fanUserId, viewerUserId),
                inArray(fansSubscriptions.creatorProfileId, creatorIds),
                eq(fansSubscriptions.status, 'active'),
                gt(fansSubscriptions.expiresAt, now),
            )),
            db.select().from(fansContentUnlocks).where(and(
                eq(fansContentUnlocks.fanUserId, viewerUserId),
                inArray(fansContentUnlocks.postId, postIds),
            )),
            db.select().from(fansPostLikes).where(and(
                eq(fansPostLikes.userId, viewerUserId),
                inArray(fansPostLikes.postId, postIds),
            )),
            db.select().from(fansBookmarks).where(and(
                eq(fansBookmarks.fanUserId, viewerUserId),
                inArray(fansBookmarks.postId, postIds),
            )),
            db.select().from(fansStoryVotes).where(and(
                eq(fansStoryVotes.userId, viewerUserId),
                inArray(fansStoryVotes.postId, postIds),
            )),
            db.select().from(fansCreatorProfiles).where(or(
                eq(fansCreatorProfiles.userId, viewerUserId),
                eq(fansCreatorProfiles.operatorUserId, viewerUserId),
            )),
            db.select({ blockedProfileId: fansUserBlocks.blockedProfileId })
                .from(fansUserBlocks)
                .where(eq(fansUserBlocks.blockerUserId, viewerUserId)),
            db.select({ showAdultContent: fansUserSettings.showAdultContent })
                .from(fansUserSettings)
                .where(eq(fansUserSettings.userId, viewerUserId))
                .limit(1),
        ]);
        followingSet = new Set(follows.map((f) => f.creatorProfileId));
        for (const s of subs) activeSubsByCreator.set(s.creatorProfileId, s);
        for (const u of unlocks) if (u.postId) unlockedPostIds.add(u.postId);
        for (const l of likes) likedPostIds.add(l.postId);
        for (const b of bookmarks) bookmarkedPostIds.add(b.postId);
        for (const v of votes) userStoryVotes.set(v.postId, v.optionKey);
        collabCreatorSet = new Set(viewerProfiles.map((vp) => vp.id));
        blockedCreatorSet = new Set(blocks.map((b) => b.blockedProfileId));
        if (settingsRows[0]) {
            viewerShowAdultContent = settingsRows[0].showAdultContent;
        }
    }

    const filteredPosts = activePosts.filter((post) => {
        const creator = creatorMap.get(post.creatorProfileId);
        if (!creator || !creator.isPublished) return false;
        if (!input.creatorProfileId && blockedCreatorSet.has(creator.id)) return false;
        if (!input.creatorProfileId && post.moderationStatus !== 'published') return false;
        const isViewerCreatorOwner = Boolean(
            viewerUserId && (creator.userId === viewerUserId || creator.operatorUserId === viewerUserId),
        );
        if (
            !input.creatorProfileId
            && (!input.laneFilter || input.laneFilter === 'all')
            && !viewerShowAdultContent
            && post.contentLane === 'adult_verified'
            && !isViewerCreatorOwner
            && !activeSubsByCreator.has(creator.id)
            && !unlockedPostIds.has(post.id)
        ) {
            return false;
        }
        const billingState = resolveCreatorBillingState(creator, now);
        if (!billingState.canAppearInExplore && !isViewerCreatorOwner && !activeSubsByCreator.has(creator.id) && !unlockedPostIds.has(post.id)) {
            return false;
        }
        if (post.scheduledFor && post.scheduledFor > now && !isViewerCreatorOwner) {
            return false;
        }
        if (input.onlyVideos && post.postType !== 'video' && post.postType !== 'reel') {
            return false;
        }
        if (input.kindFilter === 'human' && creator.creatorKind !== 'human_verified') return false;
        if (input.kindFilter === 'ai' && creator.creatorKind === 'human_verified') return false;
        if (input.laneFilter === 'sfw' && post.contentLane !== 'sfw') return false;
        if (input.laneFilter === 'adult_verified' && post.contentLane !== 'adult_verified') return false;
        if (input.tab === 'following' && viewerUserId) {
            if (!isViewerCreatorOwner && !followingSet.has(creator.id) && !activeSubsByCreator.has(creator.id)) {
                return false;
            }
        }
        if (input.tag) {
            const wantedTag = input.tag.replace(/^#/, '').toLowerCase();
            const postTags = (post.tagsJson ?? []).map((t) => t.toLowerCase());
            if (!postTags.includes(wantedTag)) return false;
        }
        if (input.category && input.category !== 'all') {
            const wantedCategory = input.category.trim().toLowerCase();
            if (!creator.category.toLowerCase().includes(wantedCategory)) return false;
        }
        if (input.query) {
            const q = input.query.toLowerCase();
            const haystack = [
                post.caption,
                creator.handle,
                creator.displayName,
                creator.category,
                ...(post.tagsJson ?? []),
            ].join(' ').toLowerCase();
            if (!haystack.includes(q)) return false;
        }
        return true;
    });

    const startOffset = Math.max(0, input.offset ?? 0);
    const pagedPosts = filteredPosts.slice(startOffset, startOffset + limit);

    if (pagedPosts.length === 0) return [];
    const filteredPostIds = pagedPosts.map((p) => p.id);

    const [mediaLinks, collabRows, commentRows, allStoryVotes, creatorTiers] = await Promise.all([
        db.select().from(fansPostMedia).where(inArray(fansPostMedia.postId, filteredPostIds)),
        db.select().from(fansPostCollaborators).where(inArray(fansPostCollaborators.postId, filteredPostIds)),
        db.select({
            id: fansPostComments.id,
            postId: fansPostComments.postId,
            parentCommentId: fansPostComments.parentCommentId,
            likesCount: fansPostComments.likesCount,
            body: fansPostComments.body,
            createdAt: fansPostComments.createdAt,
            userName: users.name,
        })
            .from(fansPostComments)
            .leftJoin(users, eq(fansPostComments.userId, users.id))
            .where(inArray(fansPostComments.postId, filteredPostIds))
            .orderBy(desc(fansPostComments.createdAt)),
        db.select().from(fansStoryVotes).where(inArray(fansStoryVotes.postId, filteredPostIds)),
        db.select().from(fansTiers).where(inArray(fansTiers.creatorProfileId, creatorIds)),
    ]);

    const commentIds = commentRows.map((c) => c.id);
    const userCommentLikes = viewerUserId && commentIds.length > 0
        ? await db.select().from(fansCommentLikes).where(and(
            eq(fansCommentLikes.userId, viewerUserId),
            inArray(fansCommentLikes.commentId, commentIds),
        ))
        : [];
    const likedCommentIds = new Set(userCommentLikes.map((l) => l.commentId));

    const vaultItemIds = Array.from(new Set(mediaLinks.map((m) => m.vaultItemId)));
    const vaultRows = vaultItemIds.length > 0
        ? await db.select().from(fansVaultItems).where(inArray(fansVaultItems.id, vaultItemIds))
        : [];
    const vaultMap = new Map(vaultRows.map((v) => [v.id, v]));

    const collabIds = Array.from(new Set(collabRows.map((c) => c.collaboratorProfileId)));
    const collabProfiles = collabIds.length > 0
        ? await db.select().from(fansCreatorProfiles).where(inArray(fansCreatorProfiles.id, collabIds))
        : [];
    const collabProfileMap = new Map(collabProfiles.map((p) => [p.id, p]));
    const tierMap = new Map(creatorTiers.map((t) => [t.id, t]));

    return pagedPosts.map((post) => {
        const creator = creatorMap.get(post.creatorProfileId)!;
        const collabsForPost = collabRows.filter((c) => c.postId === post.id);
        const isCreatorOrCollab = Boolean(
            viewerUserId && (
                creator.userId === viewerUserId
                || creator.operatorUserId === viewerUserId
                || collabsForPost.some((c) => collabCreatorSet.has(c.collaboratorProfileId))
            ),
        );

        const activeSub = activeSubsByCreator.get(creator.id);
        const requiredTier = post.minTierId ? tierMap.get(post.minTierId) : null;
        const subTier = activeSub?.tierId ? tierMap.get(activeSub.tierId) : null;
        // Precio de entrada para mostrar sobre el contenido bloqueado: el plan exigido o el más barato activo.
        const entryTier = requiredTier ?? creatorTiers
            .filter((t) => t.creatorProfileId === post.creatorProfileId && t.isActive)
            .sort((x, y) => x.priceAmount - y.priceAmount)[0] ?? null;
        const subCoversPost = Boolean(
            activeSub && (!requiredTier || (subTier && subTier.priceAmount >= requiredTier.priceAmount)),
        );

        const isFreePublic = post.visibility === 'public_sfw' || post.visibility === 'followers_free';
        const isUnlocked = Boolean(
            isCreatorOrCollab
            || isFreePublic
            || (post.visibility === 'subscribers_only' && subCoversPost)
            || unlockedPostIds.has(post.id),
        );

        const freePreviewCount = Math.max(0, post.freePreviewCount ?? 0);
        const postMediaItems = mediaLinks
            .filter((m) => m.postId === post.id)
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((link, idx) => {
                const item = vaultMap.get(link.vaultItemId);
                if (!item) return null;
                const isFreePreview = !isUnlocked && idx < freePreviewCount && item.mediaType === 'image';
                const canViewFull = isUnlocked || isFreePreview;
                const previewToken = mediaAdapter.signMediaToken({
                    vaultItemId: item.id,
                    viewerUserId,
                    mode: 'preview',
                    ttlSeconds: 3600,
                });
                const fullToken = canViewFull
                    ? mediaAdapter.signMediaToken({
                        vaultItemId: item.id,
                        viewerUserId,
                        mode: 'full',
                        ttlSeconds: 3600,
                    })
                    : null;

                return {
                    id: item.id,
                    mediaType: item.mediaType,
                    mimeType: item.mimeType,
                    width: item.width,
                    height: item.height,
                    durationSeconds: item.durationSeconds,
                    isFreePreview,
                    previewUrl: `/api/fans/media/${item.id}?mode=preview&token=${encodeURIComponent(previewToken)}`,
                    url: fullToken ? `/api/fans/media/${item.id}?mode=full&token=${encodeURIComponent(fullToken)}` : null,
                };
            })
            .filter(Boolean);

        const pollVoteCounts: Record<string, number> = {};
        for (const v of allStoryVotes) {
            if (v.postId !== post.id) continue;
            pollVoteCounts[v.optionKey] = (pollVoteCounts[v.optionKey] ?? 0) + 1;
        }

        const recentComments = commentRows
            .filter((c) => c.postId === post.id)
            .slice(0, 15)
            .map((c) => ({
                id: c.id,
                parentCommentId: c.parentCommentId ?? null,
                authorName: c.userName ?? 'Fan',
                body: c.body,
                likesCount: c.likesCount ?? 0,
                likedByMe: likedCommentIds.has(c.id),
                createdAt: c.createdAt,
            }));

        return {
            id: post.id,
            postType: post.postType,
            caption: post.caption,
            tags: post.tagsJson ?? [],
            visibility: post.visibility,
            minTierId: post.minTierId,
            minTierName: requiredTier?.name ?? null,
            entryTierPriceAmount: entryTier?.priceAmount ?? null,
            entryTierCurrency: entryTier?.currency ?? null,
            ppvPriceAmount: post.ppvPriceAmount,
            freePreviewCount,
            currency: post.currency,
            contentLane: post.contentLane,
            moderationStatus: post.moderationStatus,
            isPinned: post.isPinned,
            scheduledFor: post.scheduledFor,
            goalTitle: post.goalTitle ?? null,
            goalTargetAmount: post.goalTargetAmount ?? 0,
            goalRaisedAmount: post.goalRaisedAmount ?? 0,
            expiresAt: post.expiresAt,
            interactive: post.interactiveJson,
            pollVoteCounts,
            myStoryVote: userStoryVotes.get(post.id) ?? null,
            likesCount: post.likesCount,
            commentsCount: post.commentsCount,
            unlocksCount: post.unlocksCount,
            viewsCount: post.viewsCount ?? 0,
            likedByMe: likedPostIds.has(post.id),
            bookmarkedByMe: bookmarkedPostIds.has(post.id),
            isUnlocked,
            createdAt: post.createdAt,
            creator: {
                id: creator.id,
                handle: creator.handle,
                displayName: creator.displayName,
                avatarUrl: creator.avatarUrl,
                creatorKind: creator.creatorKind as FansCreatorKind,
                creatorKindBadge: creatorKindLabel(creator.creatorKind),
                isAiProfile: creator.creatorKind !== 'human_verified',
                verificationStatus: creator.verificationStatus,
                contentLane: creator.contentLane as FansContentLane,
                currency: creator.currency as FansCurrencyCode,
                aiDisclosureText: creator.aiDisclosureText,
                aiAssistantEnabled: creator.aiAssistantEnabled,
                customDomain: creator.customDomain,
                customDomainVerified: creator.customDomainVerified,
                followersCount: creator.followersCount,
                subscribersCount: creator.subscribersCount,
                followingByMe: followingSet.has(creator.id),
                subscribedByMe: Boolean(activeSub),
                mpConnected: Boolean(creator.mpAccessToken),
                mpUserId: creator.mpUserId ?? null,
                mpSiteCurrency: getCachedMercadoPagoSiteCurrency(creator.mpAccessToken, creator.countryCode),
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
                prepaidPlansEnabled: creator.prepaidPlansEnabled,
            },
            collaborators: collabsForPost.map((c) => {
                const cp = collabProfileMap.get(c.collaboratorProfileId);
                return {
                    id: c.id,
                    profileId: c.collaboratorProfileId,
                    handle: cp?.handle ?? 'colaborador',
                    displayName: cp?.displayName ?? 'Colaborador',
                    avatarUrl: cp?.avatarUrl ?? null,
                    creatorKind: (cp?.creatorKind ?? 'human_verified') as FansCreatorKind,
                    roleLabel: c.roleLabel,
                    revenueSharePct: c.revenueSharePct,
                    consentStatus: c.consentStatus,
                };
            }),
            media: postMediaItems,
            recentComments,
        };
    });
}

export async function fulfillFansCheckoutOrder(
    db: DrizzleDb,
    orderId: string,
    paymentDetails: {
        providerReference: string;
        paymentMethodLabel: string;
        txHash?: string | null;
        mpPaymentId?: string | null;
        network?: string | null;
        usdAmount?: number | null;
    },
) {
    const normalizedTxHash = paymentDetails.txHash ? paymentDetails.txHash.trim().toLowerCase() : null;
    const now = new Date();

    try {
        return await db.transaction(async (tx) => {
            const [claimed] = await tx
                .update(fansCheckoutOrders)
                .set({
                    status: 'approved',
                    providerPaymentId: paymentDetails.mpPaymentId ?? paymentDetails.providerReference,
                    txHash: normalizedTxHash,
                    paidAt: now,
                    updatedAt: now,
                })
                .where(and(
                    eq(fansCheckoutOrders.id, orderId),
                    eq(fansCheckoutOrders.status, 'pending'),
                ))
                .returning();

            if (!claimed) {
                const [existing] = await tx
                    .select()
                    .from(fansCheckoutOrders)
                    .where(eq(fansCheckoutOrders.id, orderId))
                    .limit(1);

                if (!existing) {
                    return { ok: false as const, status: 404, error: 'Orden de pago no encontrada.' };
                }
                if (existing.status === 'approved') {
                    return { ok: true as const, alreadyApproved: true, order: existing };
                }
                return { ok: false as const, status: 409, error: 'La orden ya no está pendiente de confirmación.' };
            }

            if (!claimed.creatorProfileId) {
                return { ok: false as const, status: 400, error: 'La orden no tiene perfil creador asociado.' };
            }

            const [creator] = await tx
                .select()
                .from(fansCreatorProfiles)
                .where(eq(fansCreatorProfiles.id, claimed.creatorProfileId))
                .limit(1);

            if (!creator) {
                return { ok: false as const, status: 404, error: 'Perfil creador no encontrado.' };
            }

            const meta = (claimed.metadataJson ?? {}) as Record<string, unknown>;
            const chargedCurrency = claimed.currency as FansCurrencyCode;
            const amount = typeof meta.baseAmount === 'number' && meta.baseAmount > 0
                ? Math.round(meta.baseAmount)
                : claimed.amount;
            const currency = (
                typeof meta.baseCurrency === 'string' && meta.baseCurrency in FANS_CURRENCY_META
                    ? meta.baseCurrency
                    : chargedCurrency
            ) as FansCurrencyCode;

            if (claimed.orderKind === 'saas_plan') {
                const planId = typeof meta.planId === 'string' ? meta.planId : 'starter';
                const effectivePlans = await loadEffectiveFansSaasPlans(db);
                const plan = getFansSaasPlan(planId, effectivePlans);
                const renewBase = creator.saasStatus === 'active' && creator.saasExpiresAt && creator.saasExpiresAt > now
                    ? creator.saasExpiresAt
                    : now;
                const nextExpiresAt = new Date(renewBase.getTime() + 30 * 86_400_000);
                const nextGraceEndsAt = new Date(nextExpiresAt.getTime() + plan.graceDays * 86_400_000);
                await tx
                    .update(fansCreatorProfiles)
                    .set({
                        saasPlan: plan.id,
                        saasStatus: 'active',
                        saasExpiresAt: nextExpiresAt,
                        saasGraceEndsAt: nextGraceEndsAt,
                        storageQuotaBytes: Math.max(creator.storageQuotaBytes, plan.storageQuotaBytes),
                        updatedAt: now,
                    })
                    .where(eq(fansCreatorProfiles.id, creator.id));

                // Account-level Estudio / Agencia coverage: sync all verified profiles under this owner/operator
                if (plan.id === 'studio') {
                    await tx
                        .update(fansCreatorProfiles)
                        .set({
                            saasPlan: 'studio',
                            saasStatus: 'active',
                            saasExpiresAt: nextExpiresAt,
                            saasGraceEndsAt: nextGraceEndsAt,
                            storageQuotaBytes: sql`GREATEST(${fansCreatorProfiles.storageQuotaBytes}, ${plan.storageQuotaBytes})`,
                            updatedAt: now,
                        })
                        .where(and(
                            or(
                                eq(fansCreatorProfiles.userId, creator.userId),
                                eq(fansCreatorProfiles.operatorUserId, creator.operatorUserId),
                            ),
                            eq(fansCreatorProfiles.verificationStatus, 'verified'),
                        ));
                }

                await tx.insert(fansLedgerEntries).values({
                    transactionGroupId: randomUUID(),
                    creatorProfileId: creator.id,
                    beneficiaryUserId: creator.userId,
                    payerUserId: claimed.payerUserId,
                    entryType: 'saas_plan',
                    recipientRole: 'platform',
                    grossAmount: claimed.amount,
                    gatewayFeeAmount: 0,
                    simpleFeeAmount: claimed.amount,
                    netAmount: 0,
                    currency,
                    paymentLane: 'sfw',
                    paymentMethod: claimed.provider,
                    referenceId: paymentDetails.providerReference,
                    status: 'available',
                    availableAt: now,
                    metadataJson: {
                        orderId: claimed.id,
                        planId: plan.id,
                        planName: plan.name,
                        paymentMethodLabel: paymentDetails.paymentMethodLabel,
                        txHash: normalizedTxHash,
                        mpPaymentId: paymentDetails.mpPaymentId ?? null,
                    },
                });

                return { ok: true as const, alreadyApproved: false, order: claimed };
            }

            if (claimed.orderKind === 'featured_boost') {
                const boostId = typeof meta.boostId === 'string' ? meta.boostId : '';
                const boost = FANS_FEATURED_BOOSTS.find((b) => b.id === boostId);
                if (!boost) {
                    return { ok: false as const, status: 400, error: 'Destacado no válido.' };
                }
                const currentFeatured = creator.featuredUntil && creator.featuredUntil > now ? creator.featuredUntil : now;
                const nextFeaturedUntil = new Date(currentFeatured.getTime() + boost.days * 86_400_000);
                await tx
                    .update(fansCreatorProfiles)
                    .set({
                        featuredUntil: nextFeaturedUntil,
                        updatedAt: now,
                    })
                    .where(eq(fansCreatorProfiles.id, creator.id));

                await tx.insert(fansLedgerEntries).values({
                    transactionGroupId: randomUUID(),
                    creatorProfileId: creator.id,
                    beneficiaryUserId: creator.userId,
                    payerUserId: claimed.payerUserId,
                    entryType: 'featured_boost',
                    recipientRole: 'platform',
                    grossAmount: claimed.amount,
                    gatewayFeeAmount: 0,
                    simpleFeeAmount: claimed.amount,
                    netAmount: 0,
                    currency,
                    paymentLane: 'sfw',
                    paymentMethod: claimed.provider,
                    referenceId: paymentDetails.providerReference,
                    status: 'available',
                    availableAt: now,
                    metadataJson: {
                        orderId: claimed.id,
                        boostId: boost.id,
                        boostName: boost.name,
                        days: boost.days,
                        paymentMethodLabel: paymentDetails.paymentMethodLabel,
                        txHash: normalizedTxHash,
                        mpPaymentId: paymentDetails.mpPaymentId ?? null,
                    },
                });

                await tx.insert(fansNotifications).values({
                    userId: creator.userId,
                    kind: 'featured_boost',
                    title: 'Perfil destacado activado',
                    body: `@${creator.handle} ahora aparece en Creadores destacados en Explorar.`,
                    href: '/explorar',
                });

                return { ok: true as const, alreadyApproved: false, order: claimed };
            }

            if (claimed.orderKind === 'capacity_pack') {
                if (meta.addonId === FANS_STUDIO_EXTRA_PROFILE_ADDON.id) {
                    await tx
                        .update(fansCreatorProfiles)
                        .set({
                            extraProfileSlots: creator.extraProfileSlots + FANS_STUDIO_EXTRA_PROFILE_ADDON.extraProfiles,
                            storageQuotaBytes: creator.storageQuotaBytes + FANS_STUDIO_EXTRA_PROFILE_ADDON.extraStorageBytes,
                            updatedAt: now,
                        })
                        .where(eq(fansCreatorProfiles.id, creator.id));

                    await tx.insert(fansLedgerEntries).values({
                        transactionGroupId: randomUUID(),
                        creatorProfileId: creator.id,
                        beneficiaryUserId: creator.userId,
                        payerUserId: claimed.payerUserId,
                        entryType: 'capacity_pack',
                        recipientRole: 'platform',
                        grossAmount: claimed.amount,
                        gatewayFeeAmount: 0,
                        simpleFeeAmount: claimed.amount,
                        netAmount: 0,
                        currency,
                        paymentLane: 'sfw',
                        paymentMethod: claimed.provider,
                        referenceId: paymentDetails.providerReference,
                        status: 'available',
                        availableAt: now,
                        metadataJson: {
                            orderId: claimed.id,
                            addonId: FANS_STUDIO_EXTRA_PROFILE_ADDON.id,
                            addonName: FANS_STUDIO_EXTRA_PROFILE_ADDON.name,
                            paymentMethodLabel: paymentDetails.paymentMethodLabel,
                            txHash: normalizedTxHash,
                            mpPaymentId: paymentDetails.mpPaymentId ?? null,
                        },
                    });

                    return { ok: true as const, alreadyApproved: false, order: claimed };
                }

                const packId = typeof meta.packId === 'string' ? meta.packId : '';
                const pack = FANS_PREPAID_PACKS.find((p) => p.id === packId);
                if (!pack) {
                    return { ok: false as const, status: 400, error: 'Pack de capacidad no válido.' };
                }
                await tx
                    .update(fansCreatorProfiles)
                    .set({
                        storageQuotaBytes: creator.storageQuotaBytes + pack.storageBytesAdded,
                        extraStreamingMinutes: creator.extraStreamingMinutes + pack.streamingMinutesAdded,
                        extraBroadcastCredits: creator.extraBroadcastCredits + pack.broadcastCreditsAdded,
                        updatedAt: now,
                    })
                    .where(eq(fansCreatorProfiles.id, creator.id));

                await tx.insert(fansLedgerEntries).values({
                    transactionGroupId: randomUUID(),
                    creatorProfileId: creator.id,
                    beneficiaryUserId: creator.userId,
                    payerUserId: claimed.payerUserId,
                    entryType: 'capacity_pack',
                    recipientRole: 'platform',
                    grossAmount: claimed.amount,
                    gatewayFeeAmount: 0,
                    simpleFeeAmount: claimed.amount,
                    netAmount: 0,
                    currency,
                    paymentLane: 'sfw',
                    paymentMethod: claimed.provider,
                    referenceId: paymentDetails.providerReference,
                    status: 'available',
                    availableAt: now,
                    metadataJson: {
                        orderId: claimed.id,
                        packId: pack.id,
                        packName: pack.name,
                        paymentMethodLabel: paymentDetails.paymentMethodLabel,
                        txHash: normalizedTxHash,
                        mpPaymentId: paymentDetails.mpPaymentId ?? null,
                    },
                });

                return { ok: true as const, alreadyApproved: false, order: claimed };
            }

            const postIdForSplit = typeof meta.postId === 'string' ? meta.postId : null;

            if (claimed.orderKind === 'subscription') {
                const tierId = typeof meta.tierId === 'string' ? meta.tierId : null;
                const billingDays = typeof meta.billingPeriodDays === 'number' ? meta.billingPeriodDays : 30;
                const trialDays = typeof meta.trialDays === 'number' ? meta.trialDays : 0;
                const [existingSub] = await tx
                    .select()
                    .from(fansSubscriptions)
                    .where(and(
                        eq(fansSubscriptions.fanUserId, claimed.payerUserId),
                        eq(fansSubscriptions.creatorProfileId, creator.id),
                    ))
                    .limit(1);

                const baseDate = existingSub && existingSub.expiresAt > now ? existingSub.expiresAt : now;
                const newExpiresAt = new Date(baseDate.getTime() + (billingDays + trialDays) * 86_400_000);

                // Precio mensual de referencia (en prepagos, `amount` es el total de varios meses).
                const monthlyPrice = typeof meta.monthlyPrice === 'number' && meta.monthlyPrice > 0
                    ? Math.round(meta.monthlyPrice)
                    : amount;

                // autoRenew = el fan recibe recordatorios de renovación (los cobros no son automáticos).
                if (existingSub) {
                    await tx
                        .update(fansSubscriptions)
                        .set({
                            tierId,
                            status: 'active',
                            priceAmount: monthlyPrice,
                            currency,
                            paymentLane: claimed.provider,
                            autoRenew: existingSub.autoRenew,
                            expiresAt: newExpiresAt,
                            lastReminderSentAt: null,
                            updatedAt: now,
                        })
                        .where(eq(fansSubscriptions.id, existingSub.id));
                } else {
                    await tx.insert(fansSubscriptions).values({
                        fanUserId: claimed.payerUserId,
                        creatorProfileId: creator.id,
                        tierId,
                        status: 'active',
                        priceAmount: monthlyPrice,
                        currency,
                        paymentLane: claimed.provider,
                        autoRenew: true,
                        expiresAt: newExpiresAt,
                    });
                }

                const activeSubs = await tx
                    .select({ id: fansSubscriptions.id })
                    .from(fansSubscriptions)
                    .where(and(
                        eq(fansSubscriptions.creatorProfileId, creator.id),
                        eq(fansSubscriptions.status, 'active'),
                        gt(fansSubscriptions.expiresAt, now),
                    ));
                await tx
                    .update(fansCreatorProfiles)
                    .set({ subscribersCount: activeSubs.length, updatedAt: now })
                    .where(eq(fansCreatorProfiles.id, creator.id));

                await tx.insert(fansNotifications).values({
                    userId: creator.userId,
                    kind: 'new_sub',
                    title: 'Nueva suscripción confirmada',
                    body: `Un fan activó su suscripción en @${creator.handle} (${paymentDetails.paymentMethodLabel}).`,
                    href: '/studio?tab=wallet',
                });
            } else if (claimed.orderKind === 'ppv_post') {
                const postId = typeof meta.postId === 'string' ? meta.postId : null;
                if (postId) {
                    const [post] = await tx.select().from(fansPosts).where(eq(fansPosts.id, postId)).limit(1);
                    const [firstMedia] = await tx.select().from(fansPostMedia).where(eq(fansPostMedia.postId, postId)).limit(1);
                    const [existingUnlock] = await tx
                        .select()
                        .from(fansContentUnlocks)
                        .where(and(
                            eq(fansContentUnlocks.fanUserId, claimed.payerUserId),
                            eq(fansContentUnlocks.postId, postId),
                        ))
                        .limit(1);

                    if (!existingUnlock) {
                        await tx.insert(fansContentUnlocks).values({
                            fanUserId: claimed.payerUserId,
                            creatorProfileId: creator.id,
                            postId,
                            vaultItemId: firstMedia?.vaultItemId ?? null,
                            priceAmount: amount,
                            currency,
                        });
                        if (post) {
                            await tx
                                .update(fansPosts)
                                .set({
                                    unlocksCount: post.unlocksCount + 1,
                                    goalRaisedAmount: post.goalTargetAmount > 0
                                        ? post.goalRaisedAmount + amount
                                        : post.goalRaisedAmount,
                                })
                                .where(eq(fansPosts.id, post.id));
                        }
                    }
                    await tx.insert(fansNotifications).values({
                        userId: creator.userId,
                        kind: 'unlock',
                        title: 'Desbloqueo confirmado',
                        body: `Un fan desbloqueó tu publicación (${paymentDetails.paymentMethodLabel}).`,
                        href: '/studio?tab=wallet',
                    });
                }
            } else if (claimed.orderKind === 'collection') {
                const collectionId = typeof meta.collectionId === 'string' ? meta.collectionId : null;
                if (collectionId) {
                    const [collection] = await tx
                        .select()
                        .from(fansCollections)
                        .where(eq(fansCollections.id, collectionId))
                        .limit(1);
                    const collectionItems = await tx
                        .select()
                        .from(fansCollectionItems)
                        .where(eq(fansCollectionItems.collectionId, collectionId))
                        .orderBy(fansCollectionItems.sortOrder);
                    const existingUnlocks = await tx
                        .select({ vaultItemId: fansContentUnlocks.vaultItemId })
                        .from(fansContentUnlocks)
                        .where(and(
                            eq(fansContentUnlocks.fanUserId, claimed.payerUserId),
                            eq(fansContentUnlocks.creatorProfileId, creator.id),
                        ));
                    const unlockedVaultSet = new Set(
                        existingUnlocks.map((u) => u.vaultItemId).filter(Boolean) as string[],
                    );
                    const itemsToUnlock = collectionItems.filter((ci) => !unlockedVaultSet.has(ci.vaultItemId));
                    if (itemsToUnlock.length > 0) {
                        await tx.insert(fansContentUnlocks).values(
                            itemsToUnlock.map((ci, idx) => ({
                                fanUserId: claimed.payerUserId,
                                creatorProfileId: creator.id,
                                vaultItemId: ci.vaultItemId,
                                priceAmount: idx === 0 ? amount : 0,
                                currency,
                            })),
                        );
                    }
                    if (collection) {
                        await tx
                            .update(fansCollections)
                            .set({ salesCount: collection.salesCount + 1 })
                            .where(eq(fansCollections.id, collection.id));
                    }
                    await tx.insert(fansNotifications).values({
                        userId: creator.userId,
                        kind: 'unlock',
                        title: 'Colección desbloqueada',
                        body: `Un fan compró "${collection?.title || 'tu colección'}" (${paymentDetails.paymentMethodLabel}).`,
                        href: '/studio?tab=wallet',
                    });
                }
            } else if (claimed.orderKind === 'ppv_dm') {
                const messageId = typeof meta.messageId === 'string' ? meta.messageId : null;
                if (messageId) {
                    const [msg] = await tx
                        .select()
                        .from(fansMessages)
                        .where(eq(fansMessages.id, messageId))
                        .limit(1);
                    await tx
                        .update(fansMessages)
                        .set({ unlockedAt: now })
                        .where(eq(fansMessages.id, messageId));
                    if (msg) {
                        const [existingUnlock] = await tx
                            .select({ id: fansContentUnlocks.id })
                            .from(fansContentUnlocks)
                            .where(and(
                                eq(fansContentUnlocks.fanUserId, claimed.payerUserId),
                                eq(fansContentUnlocks.messageId, msg.id),
                            ))
                            .limit(1);
                        if (!existingUnlock) {
                            await tx.insert(fansContentUnlocks).values({
                                fanUserId: claimed.payerUserId,
                                creatorProfileId: creator.id,
                                vaultItemId: msg.vaultItemId,
                                messageId: msg.id,
                                priceAmount: amount,
                                currency,
                            });
                        }
                    }
                }
                await tx.insert(fansNotifications).values({
                    userId: creator.userId,
                    kind: 'unlock',
                    title: 'Contenido por mensaje desbloqueado',
                    body: `Pago directo confirmado (${paymentDetails.paymentMethodLabel}).`,
                    href: '/mensajes',
                });
            } else if (claimed.orderKind === 'custom_request') {
                const promptText = typeof meta.prompt === 'string' && meta.prompt.trim()
                    ? meta.prompt.trim()
                    : 'Pedido personalizado pagado';
                await tx.insert(fansCustomRequests).values({
                    fanUserId: claimed.payerUserId,
                    creatorProfileId: creator.id,
                    prompt: promptText,
                    offeredAmount: amount,
                    currency,
                    status: 'in_progress',
                });
                await tx.insert(fansNotifications).values({
                    userId: creator.userId,
                    kind: 'custom_request',
                    title: 'Nuevo pedido personalizado pagado',
                    body: `Recibiste una solicitud de contenido personalizado en @${creator.handle}.`,
                    href: '/studio?tab=crm',
                });
            } else if (claimed.orderKind === 'tip' || claimed.orderKind === 'tip_menu') {
                const postId = typeof meta.postId === 'string' ? meta.postId : null;
                if (postId) {
                    const [updatedPost] = await tx
                        .update(fansPosts)
                        .set({ goalRaisedAmount: sql`${fansPosts.goalRaisedAmount} + ${amount}` })
                        .where(eq(fansPosts.id, postId))
                        .returning();
                    if (updatedPost && updatedPost.goalTargetAmount > 0 && updatedPost.goalRaisedAmount >= updatedPost.goalTargetAmount) {
                        await tx.insert(fansNotifications).values({
                            userId: creator.userId,
                            kind: 'goal_reached',
                            title: `¡Meta alcanzada en "${updatedPost.goalTitle || 'Publicación'}"!`,
                            body: 'Tu comunidad superó el 100% de la meta colectiva.',
                            href: '/',
                        });
                    }
                }
                const conversationId = typeof meta.conversationId === 'string' ? meta.conversationId : null;
                if (conversationId) {
                    const note = typeof meta.note === 'string' && meta.note.trim() ? ` · "${meta.note.trim()}"` : '';
                    const [msg] = await tx.insert(fansMessages).values({
                        conversationId,
                        senderUserId: claimed.payerUserId,
                        senderKind: 'fan',
                        body: `Aporte directo confirmado (${paymentDetails.paymentMethodLabel})${note}`,
                        isAiGenerated: false,
                        ppvPriceAmount: 0,
                        tipAmount: amount,
                        currency,
                    }).returning();
                    await tx
                        .update(fansConversations)
                        .set({
                            lastMessagePreview: `Aporte directo (${formatFansMoney(amount, currency)})`,
                            lastMessageAt: now,
                        })
                        .where(eq(fansConversations.id, conversationId));
                    if (msg) {
                        emitFansRealtime({
                            type: 'dm_message',
                            conversationId,
                            messageId: msg.id,
                            senderKind: 'fan',
                        });
                    }
                }
                const liveRoomId = typeof meta.liveRoomId === 'string' ? meta.liveRoomId : null;
                if (liveRoomId) {
                    const [room] = await tx.select().from(fansLiveRooms).where(eq(fansLiveRooms.id, liveRoomId)).limit(1);
                    if (room) {
                        await tx
                            .update(fansLiveRooms)
                            .set({ goalRaisedAmount: room.goalRaisedAmount + amount })
                            .where(eq(fansLiveRooms.id, room.id));
                    }
                    const note = typeof meta.note === 'string' && meta.note.trim()
                        ? meta.note.trim()
                        : `Aportó ${formatFansMoney(amount, currency)} a la meta`;
                    await tx.insert(fansLiveMessages).values({
                        roomId: liveRoomId,
                        senderUserId: claimed.payerUserId,
                        senderName: typeof meta.senderName === 'string' ? meta.senderName : 'Fan',
                        body: note,
                        tipAmount: amount,
                        currency,
                    });
                    emitFansRealtime({ type: 'live_update', roomId: liveRoomId, event: 'tip' });
                }
                await tx.insert(fansNotifications).values({
                    userId: creator.userId,
                    kind: 'tip',
                    title: 'Aporte directo confirmado',
                    body: `Un fan envió un aporte a @${creator.handle} (${paymentDetails.paymentMethodLabel}).`,
                    href: '/studio?tab=wallet',
                });
            }

            const collabs: Array<{ profileId: string; userId: string; sharePct: number }> = [];
            if (postIdForSplit) {
                const acceptedCollabs = await tx
                    .select()
                    .from(fansPostCollaborators)
                    .where(and(
                        eq(fansPostCollaborators.postId, postIdForSplit),
                        eq(fansPostCollaborators.consentStatus, 'accepted'),
                    ));
                if (acceptedCollabs.length > 0) {
                    const cProfiles = await tx
                        .select()
                        .from(fansCreatorProfiles)
                        .where(inArray(fansCreatorProfiles.id, acceptedCollabs.map((c) => c.collaboratorProfileId)));
                    const cpMap = new Map(cProfiles.map((p) => [p.id, p]));
                    for (const c of acceptedCollabs) {
                        const cp = cpMap.get(c.collaboratorProfileId);
                        if (cp) {
                            collabs.push({ profileId: cp.id, userId: cp.userId, sharePct: c.revenueSharePct });
                        }
                    }
                }
            } else if (typeof meta.coHostProfileId === 'string' && typeof meta.coHostUserId === 'string' && typeof meta.coHostSharePct === 'number' && meta.coHostSharePct > 0) {
                collabs.push({
                    profileId: meta.coHostProfileId,
                    userId: meta.coHostUserId,
                    sharePct: meta.coHostSharePct,
                });
            }

            const activeAgencyMembers = await tx
                .select()
                .from(fansAgencyMemberships)
                .where(and(
                    eq(fansAgencyMemberships.creatorProfileId, creator.id),
                    eq(fansAgencyMemberships.status, 'active'),
                ));

            const allocations = computeRevenueSplits({
                primaryCreatorProfileId: creator.id,
                primaryOwnerUserId: creator.userId,
                grossAmount: amount,
                gatewayFeeAmount: 0,
                collaborators: collabs,
                agencyMembers: activeAgencyMembers
                    .filter((m) => m.splitPct > 0)
                    .map((m) => ({ userId: m.memberUserId, splitPct: m.splitPct })),
            });

            const attributedUserId = typeof meta.attributedUserId === 'string' ? meta.attributedUserId : null;
            const transactionGroupId = randomUUID();
            await tx.insert(fansLedgerEntries).values(
                allocations.map((alloc) => ({
                    transactionGroupId,
                    creatorProfileId: alloc.creatorProfileId,
                    beneficiaryUserId: alloc.beneficiaryUserId,
                    payerUserId: claimed.payerUserId,
                    attributedUserId,
                    entryType: claimed.orderKind,
                    recipientRole: alloc.recipientRole,
                    grossAmount: alloc.grossAmount,
                    gatewayFeeAmount: 0,
                    simpleFeeAmount: 0,
                    netAmount: alloc.netAmount,
                    currency,
                    paymentLane: creator.contentLane,
                    paymentMethod: claimed.provider,
                    referenceId: paymentDetails.providerReference,
                    status: 'available',
                    availableAt: now,
                    metadataJson: {
                        orderId: claimed.id,
                        paymentMethod: claimed.provider,
                        paymentMethodLabel: paymentDetails.paymentMethodLabel,
                        txHash: normalizedTxHash,
                        network: paymentDetails.network ?? null,
                        usdAmount: paymentDetails.usdAmount ?? (currency === 'USD' ? amount : null),
                        chargedAmount: claimed.amount,
                        chargedCurrency,
                        fxRateApplied: typeof meta.fxRateApplied === 'number' ? meta.fxRateApplied : null,
                        mpPaymentId: paymentDetails.mpPaymentId ?? null,
                        sharePct: alloc.sharePct,
                    },
                })),
            );

            const promoCode = typeof meta.promoCode === 'string' ? meta.promoCode.trim().toUpperCase() : '';
            if (promoCode) {
                await tx
                    .update(fansPromoLinks)
                    .set({ conversionsCount: sql`${fansPromoLinks.conversionsCount} + 1` })
                    .where(and(
                        eq(fansPromoLinks.creatorProfileId, creator.id),
                        eq(fansPromoLinks.code, promoCode),
                    ));
            }

            return { ok: true as const, alreadyApproved: false, order: claimed };
        });
    } catch (error) {
        const pgCode = (error as { code?: string; cause?: { code?: string } })?.code
            ?? (error as { cause?: { code?: string } })?.cause?.code;
        if (pgCode === '23505') {
            return {
                ok: false as const,
                status: 409,
                error: 'Esta transferencia ya fue utilizada para confirmar otra orden.',
            };
        }
        throw error;
    }
}

export async function loadEffectiveFansSaasPlans(
    db: DrizzleDb,
): Promise<Record<FansSaasPlanId, FansSaasPlanDefinition>> {
    try {
        const rows = await db.select().from(fansSaasPlanConfigs);
        return mergeFansSaasPlans(rows);
    } catch {
        return mergeFansSaasPlans([]);
    }
}

export async function getDefaultSaasQuota(planId: FansSaasPlanId | string, db?: DrizzleDb) {
    if (db) {
        const plans = await loadEffectiveFansSaasPlans(db);
        return getFansSaasPlan(planId, plans).storageQuotaBytes;
    }
    return getFansSaasPlan(planId).storageQuotaBytes;
}

export async function getCreatorWalletSummary(db: DrizzleDb, profileId: string) {
    const entries = await db
        .select()
        .from(fansLedgerEntries)
        .where(eq(fansLedgerEntries.creatorProfileId, profileId))
        .orderBy(desc(fansLedgerEntries.createdAt))
        .limit(100);

    let grossTotal = 0;
    let simpleFeesTotal = 0;
    let mercadoPagoTotal = 0;
    let usdcTotal = 0;
    let directEntriesCount = 0;

    for (const e of entries) {
        if (e.entryType === 'saas_plan' || e.entryType === 'capacity_pack' || e.entryType === 'featured_boost') continue;
        if (e.status === 'refunded' || e.status === 'chargeback') continue;
        directEntriesCount += 1;
        grossTotal += e.grossAmount;
        simpleFeesTotal += e.simpleFeeAmount;
        if (e.paymentMethod === 'mercado_pago') mercadoPagoTotal += e.grossAmount;
        else if (e.paymentMethod === 'usdc_direct') usdcTotal += e.grossAmount;
    }

    return {
        grossTotal,
        simpleFeesTotal,
        competitorFeeSaved: Math.round(grossTotal * 0.2),
        mercadoPagoTotal,
        usdcTotal,
        directEntriesCount,
        entries,
    };
}

export function validateAntiCatfishingOrThrow(
    kycAdapter: FansIdentityKycPort,
    creatorKind: FansCreatorKind,
    fields: { bio?: string | null; headline?: string | null; caption?: string | null },
) {
    return kycAdapter.validateProfileDisclosure({
        creatorKind,
        bio: fields.bio,
        headline: fields.headline,
        caption: fields.caption,
    });
}

export function resolveFansCurrencyMeta(code: string | undefined) {
    const upper = (code ?? 'CLP').toUpperCase() as FansCurrencyCode;
    return FANS_CURRENCY_META[upper] ?? FANS_CURRENCY_META.CLP;
}

export async function getFanLibrary(
    db: DrizzleDb,
    mediaAdapter: FansMediaStoragePort,
    fanUserId: string,
) {
    const [subs, unlocks, customRequests, receipts, bookmarkRows, fanConvs] = await Promise.all([
        db.select().from(fansSubscriptions).where(eq(fansSubscriptions.fanUserId, fanUserId)).orderBy(desc(fansSubscriptions.updatedAt)),
        db.select().from(fansContentUnlocks).where(eq(fansContentUnlocks.fanUserId, fanUserId)).orderBy(desc(fansContentUnlocks.createdAt)).limit(50),
        db.select().from(fansCustomRequests).where(eq(fansCustomRequests.fanUserId, fanUserId)).orderBy(desc(fansCustomRequests.createdAt)).limit(30),
        db.select().from(fansLedgerEntries).where(eq(fansLedgerEntries.payerUserId, fanUserId)).orderBy(desc(fansLedgerEntries.createdAt)).limit(40),
        db.select().from(fansBookmarks).where(eq(fansBookmarks.fanUserId, fanUserId)).orderBy(desc(fansBookmarks.createdAt)).limit(40),
        db.select({ id: fansConversations.id, creatorProfileId: fansConversations.creatorProfileId })
            .from(fansConversations)
            .where(eq(fansConversations.fanUserId, fanUserId)),
    ]);

    const bookmarkedPostIds = bookmarkRows.map((b) => b.postId);
    const bookmarkedPosts = bookmarkedPostIds.length > 0
        ? await db.select().from(fansPosts).where(inArray(fansPosts.id, bookmarkedPostIds))
        : [];
    const bookmarkedMediaRows = bookmarkedPostIds.length > 0
        ? await db.select().from(fansPostMedia).where(inArray(fansPostMedia.postId, bookmarkedPostIds))
        : [];

    const profileIds = Array.from(new Set([
        ...subs.map((s) => s.creatorProfileId),
        ...unlocks.map((u) => u.creatorProfileId),
        ...customRequests.map((r) => r.creatorProfileId),
        ...receipts.map((r) => r.creatorProfileId).filter(Boolean) as string[],
        ...bookmarkedPosts.map((p) => p.creatorProfileId),
    ]));
    const vaultIds = Array.from(new Set([
        ...unlocks.map((u) => u.vaultItemId).filter(Boolean) as string[],
        ...bookmarkedMediaRows.map((m) => m.vaultItemId),
        ...customRequests.map((r) => r.deliveredVaultItemId).filter(Boolean) as string[],
    ]));
    const tierIds = Array.from(new Set(subs.map((s) => s.tierId).filter(Boolean) as string[]));

    const [profiles, vaults, tiers] = await Promise.all([
        profileIds.length > 0 ? db.select().from(fansCreatorProfiles).where(inArray(fansCreatorProfiles.id, profileIds)) : [],
        vaultIds.length > 0 ? db.select().from(fansVaultItems).where(inArray(fansVaultItems.id, vaultIds)) : [],
        tierIds.length > 0 ? db.select().from(fansTiers).where(inArray(fansTiers.id, tierIds)) : [],
    ]);

    const profileMap = new Map(profiles.map((p) => [p.id, p]));
    const vaultMap = new Map(vaults.map((v) => [v.id, v]));
    const tierMap = new Map(tiers.map((t) => [t.id, t]));
    const bookmarkedPostMap = new Map(bookmarkedPosts.map((p) => [p.id, p]));
    const convByCreatorId = new Map(fanConvs.map((c) => [c.creatorProfileId, c.id]));

    return {
        subscriptions: subs.map((s) => {
            const creator = profileMap.get(s.creatorProfileId);
            const tier = s.tierId ? tierMap.get(s.tierId) : null;
            return {
                ...s,
                tierName: tier?.name ?? 'Suscripción Exclusiva',
                creator: creator ? {
                    id: creator.id,
                    handle: creator.handle,
                    displayName: creator.displayName,
                    avatarUrl: creator.avatarUrl,
                    creatorKind: creator.creatorKind,
                } : null,
            };
        }),
        unlocks: unlocks.map((u) => {
            const creator = profileMap.get(u.creatorProfileId);
            const vItem = u.vaultItemId ? vaultMap.get(u.vaultItemId) : null;
            const fullToken = vItem
                ? mediaAdapter.signMediaToken({ vaultItemId: vItem.id, viewerUserId: fanUserId, mode: 'full', ttlSeconds: 3600 })
                : null;
            return {
                ...u,
                creator: creator ? {
                    id: creator.id,
                    handle: creator.handle,
                    displayName: creator.displayName,
                    avatarUrl: creator.avatarUrl,
                } : null,
                media: vItem && fullToken ? {
                    id: vItem.id,
                    title: vItem.title,
                    mediaType: vItem.mediaType,
                    url: `/api/fans/media/${vItem.id}?mode=full&token=${encodeURIComponent(fullToken)}`,
                } : null,
            };
        }),
        bookmarks: bookmarkRows.map((bm) => {
            const post = bookmarkedPostMap.get(bm.postId);
            const creator = post ? profileMap.get(post.creatorProfileId) : null;
            const firstMediaLink = bookmarkedMediaRows.find((m) => m.postId === bm.postId);
            const vItem = firstMediaLink ? vaultMap.get(firstMediaLink.vaultItemId) : null;
            const previewToken = vItem
                ? mediaAdapter.signMediaToken({ vaultItemId: vItem.id, viewerUserId: fanUserId, mode: 'preview', ttlSeconds: 3600 })
                : null;
            return {
                id: bm.id,
                postId: bm.postId,
                createdAt: bm.createdAt,
                caption: post?.caption ?? '',
                postType: post?.postType ?? 'feed',
                visibility: post?.visibility ?? 'public_sfw',
                creator: creator ? {
                    id: creator.id,
                    handle: creator.handle,
                    displayName: creator.displayName,
                    avatarUrl: creator.avatarUrl,
                } : null,
                previewUrl: vItem && previewToken ? `/api/fans/media/${vItem.id}?mode=preview&token=${encodeURIComponent(previewToken)}` : null,
                mediaType: vItem?.mediaType ?? null,
            };
        }),
        customRequests: customRequests.map((r) => {
            const creator = profileMap.get(r.creatorProfileId);
            const deliveredItem = r.deliveredVaultItemId ? vaultMap.get(r.deliveredVaultItemId) : null;
            const deliveredToken = deliveredItem
                ? mediaAdapter.signMediaToken({ vaultItemId: deliveredItem.id, viewerUserId: fanUserId, mode: 'full', ttlSeconds: 3600 })
                : null;
            return {
                ...r,
                creatorHandle: creator?.handle ?? '',
                creatorName: creator?.displayName ?? '',
                creator: creator ? {
                    id: creator.id,
                    handle: creator.handle,
                    displayName: creator.displayName,
                    avatarUrl: creator.avatarUrl,
                } : null,
                conversationId: convByCreatorId.get(r.creatorProfileId) ?? null,
                deliveredMediaType: deliveredItem?.mediaType ?? null,
                deliveredMediaTitle: deliveredItem?.title ?? null,
                deliveredMediaUrl: deliveredItem && deliveredToken
                    ? `/api/fans/media/${deliveredItem.id}?mode=full&token=${encodeURIComponent(deliveredToken)}`
                    : null,
            };
        }),
        receipts: receipts.map((r) => {
            const creator = r.creatorProfileId ? profileMap.get(r.creatorProfileId) : null;
            return {
                ...r,
                creatorHandle: creator?.handle ?? '',
                creatorName: creator?.displayName ?? '',
            };
        }),
    };
}

export async function getCreatorCrmFans(db: DrizzleDb, profileId: string) {
    const [subs, follows, unlocks, ledgerRows] = await Promise.all([
        db.select().from(fansSubscriptions).where(eq(fansSubscriptions.creatorProfileId, profileId)),
        db.select().from(fansFollows).where(eq(fansFollows.creatorProfileId, profileId)),
        db.select().from(fansContentUnlocks).where(eq(fansContentUnlocks.creatorProfileId, profileId)),
        db.select({
            payerUserId: fansLedgerEntries.payerUserId,
            totalGross: sql<number>`coalesce(sum(${fansLedgerEntries.grossAmount}), 0)::int`,
            lastPurchaseAt: sql<Date>`max(${fansLedgerEntries.createdAt})`,
        })
            .from(fansLedgerEntries)
            .where(eq(fansLedgerEntries.creatorProfileId, profileId))
            .groupBy(fansLedgerEntries.payerUserId),
    ]);

    const userIds = Array.from(new Set([
        ...subs.map((s) => s.fanUserId),
        ...follows.map((f) => f.fanUserId),
        ...ledgerRows.map((l) => l.payerUserId).filter(Boolean) as string[],
    ]));

    if (userIds.length === 0) return [];

    const [fanUsers, tiers, fanNotes] = await Promise.all([
        db.select({ id: users.id, name: users.name, email: users.email, avatarUrl: users.avatarUrl })
            .from(users)
            .where(inArray(users.id, userIds)),
        db.select().from(fansTiers).where(eq(fansTiers.creatorProfileId, profileId)),
        db.select().from(fansFanNotes).where(eq(fansFanNotes.creatorProfileId, profileId)),
    ]);

    const subMap = new Map(subs.map((s) => [s.fanUserId, s]));
    const followSet = new Set(follows.map((f) => f.fanUserId));
    const ledgerMap = new Map(ledgerRows.filter((l) => l.payerUserId).map((l) => [l.payerUserId!, l]));
    const tierMap = new Map(tiers.map((t) => [t.id, t.name]));
    const noteMap = new Map(fanNotes.map((n) => [n.fanUserId, n]));

    const now = new Date();
    return fanUsers.map((u) => {
        const sub = subMap.get(u.id);
        const ledger = ledgerMap.get(u.id);
        const noteRow = noteMap.get(u.id);
        const fanUnlocks = unlocks.filter((ul) => ul.fanUserId === u.id).length;
        const isActiveSub = Boolean(sub && sub.status === 'active' && sub.expiresAt > now);
        const daysLeft = sub ? Math.ceil((sub.expiresAt.getTime() - now.getTime()) / 86_400_000) : null;
        return {
            userId: u.id,
            name: u.name,
            email: u.email,
            avatarUrl: u.avatarUrl ?? null,
            ltvAmount: ledger?.totalGross ?? 0,
            isActiveSub,
            isExpiringSoon: Boolean(isActiveSub && daysLeft !== null && daysLeft <= 7),
            daysLeft,
            tierName: sub?.tierId ? tierMap.get(sub.tierId) ?? 'Suscriptor exclusivo' : null,
            isFollower: followSet.has(u.id),
            unlocksCount: fanUnlocks,
            lastPurchaseAt: ledger?.lastPurchaseAt ?? null,
            note: noteRow?.note ?? '',
        };
    }).sort((a, b) => b.ltvAmount - a.ltvAmount);
}

export async function getCreatorAnalyticsSummary(db: DrizzleDb, profileId: string) {
    const now = new Date();
    const [entries, subs, posts, [pendingProofRow]] = await Promise.all([
        db.select().from(fansLedgerEntries).where(eq(fansLedgerEntries.creatorProfileId, profileId)),
        db.select().from(fansSubscriptions).where(eq(fansSubscriptions.creatorProfileId, profileId)),
        db.select().from(fansPosts).where(eq(fansPosts.creatorProfileId, profileId)),
        // Pagos manuales de fans con comprobante enviado que esperan la confirmación del creador.
        db.select({ count: sql<number>`count(*)::int` }).from(fansCheckoutOrders).where(and(
            eq(fansCheckoutOrders.creatorProfileId, profileId),
            eq(fansCheckoutOrders.status, 'pending'),
            inArray(fansCheckoutOrders.provider, ['bank_transfer', 'payment_link']),
            sql`${fansCheckoutOrders.proofSubmittedAt} IS NOT NULL`,
            sql`coalesce((${fansCheckoutOrders.metadataJson}->>'isPlatformOrder')::boolean, false) = false`,
        )),
    ]);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    let monthNet = 0;

    const byType = { subscription: 0, ppv: 0, tip: 0, custom_request: 0 };
    const dailyMap = new Map<string, { dateIso: string; dayLabel: string; gross: number; net: number }>();
    const dailyMap30d = new Map<string, { dateIso: string; dayLabel: string; gross: number; net: number }>();

    for (let i = 29; i >= 0; i -= 1) {
        const d = new Date(now.getTime() - i * 86_400_000);
        const dateIso = d.toISOString().slice(0, 10);
        const label30 = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
        dailyMap30d.set(dateIso, { dateIso, dayLabel: label30, gross: 0, net: 0 });
        if (i <= 6) {
            const dayLabel = d.toLocaleDateString('es-CL', { weekday: 'short' }).replace('.', '');
            dailyMap.set(dateIso, { dateIso, dayLabel, gross: 0, net: 0 });
        }
    }

    for (const e of entries) {
        if (e.entryType === 'saas_plan' || e.entryType === 'capacity_pack' || e.entryType === 'featured_boost') continue;
        if (e.status === 'refunded' || e.status === 'chargeback') continue;
        if (e.entryType === 'subscription') byType.subscription += e.netAmount;
        else if (e.entryType === 'ppv_post' || e.entryType === 'ppv_dm' || e.entryType === 'collection') byType.ppv += e.netAmount;
        else if (e.entryType === 'tip' || e.entryType === 'tip_menu') byType.tip += e.netAmount;
        else if (e.entryType === 'custom_request') byType.custom_request += e.netAmount;
        if (e.createdAt >= monthStart) monthNet += e.netAmount;

        const key = e.createdAt.toISOString().slice(0, 10);
        const bucket = dailyMap.get(key);
        if (bucket) {
            bucket.gross += e.grossAmount;
            bucket.net += e.netAmount;
        }
        const bucket30 = dailyMap30d.get(key);
        if (bucket30) {
            bucket30.gross += e.grossAmount;
            bucket30.net += e.netAmount;
        }
    }

    const activeSubs = subs.filter((s) => s.status === 'active' && s.expiresAt > now);
    const autoRenewCount = activeSubs.filter((s) => s.autoRenew).length;
    const renewalRatePct = activeSubs.length > 0 ? Math.round((autoRenewCount / activeSubs.length) * 100) : 100;

    const topPosts = [...posts]
        .filter((p) => p.postType !== 'story')
        .sort((a, b) => (b.unlocksCount * 5 + b.likesCount) - (a.unlocksCount * 5 + a.likesCount))
        .slice(0, 4)
        .map((p) => ({
            id: p.id,
            caption: p.caption.slice(0, 64) || 'Publicación sin texto',
            postType: p.postType,
            visibility: p.visibility,
            likesCount: p.likesCount,
            unlocksCount: p.unlocksCount,
            goalRaisedAmount: p.goalRaisedAmount ?? 0,
        }));

    return {
        byType,
        dailySeries: Array.from(dailyMap.values()),
        dailySeries30d: Array.from(dailyMap30d.values()),
        activeSubscribers: activeSubs.length,
        monthNet,
        newSubscribersThisMonth: subs.filter((s) => s.startedAt >= monthStart).length,
        pendingManualPayments: Number(pendingProofRow?.count ?? 0),
        renewalRatePct,
        topPosts,
    };
}

export async function recordStudioAuditLog(
    db: DrizzleDb,
    input: {
        creatorProfileId: string;
        actorUserId?: string | null;
        actorName: string;
        actorRole: string;
        action: string;
        summary: string;
    },
) {
    try {
        await db.insert(fansStudioAuditLogs).values({
            creatorProfileId: input.creatorProfileId,
            actorUserId: input.actorUserId ?? null,
            actorName: input.actorName.slice(0, 120),
            actorRole: input.actorRole.slice(0, 25),
            action: input.action.slice(0, 60),
            summary: input.summary.slice(0, 240),
        });
    } catch {
        // Non-blocking audit log so primary actions never fail.
    }
}

export async function resolveAccountStudioCoverage(db: DrizzleDb, userId: string) {
    const owned = await db
        .select()
        .from(fansCreatorProfiles)
        .where(or(
            eq(fansCreatorProfiles.userId, userId),
            eq(fansCreatorProfiles.operatorUserId, userId),
        ));

    const effectivePlans = await loadEffectiveFansSaasPlans(db);
    const studioPlan = effectivePlans.studio;
    const now = new Date();

    const activeStudioProfiles = owned.filter((p) => {
        if (normalizeFansSaasPlanId(p.saasPlan) !== 'studio') return false;
        const st = resolveCreatorBillingState(p, now, studioPlan.graceDays);
        return st.effectiveStatus === 'active' || st.effectiveStatus === 'grace';
    });

    const primaryStudio = activeStudioProfiles[0] ?? null;
    const extraProfileSlots = owned.reduce((acc, p) => acc + Math.max(0, p.extraProfileSlots ?? 0), 0);
    const sharedStorageUsedBytes = owned.reduce((acc, p) => acc + Math.max(0, Number(p.vaultUsedBytes ?? 0)), 0);
    const sharedStorageQuotaBytes = primaryStudio
        ? studioPlan.storageQuotaBytes + extraProfileSlots * FANS_STUDIO_EXTRA_PROFILE_ADDON.extraStorageBytes
        : Math.max(studioPlan.storageQuotaBytes, owned[0]?.storageQuotaBytes ?? effectivePlans.starter.storageQuotaBytes);

    return {
        active: Boolean(primaryStudio),
        studioProfileId: primaryStudio?.id ?? null,
        expiresAt: primaryStudio?.saasExpiresAt ?? null,
        graceEndsAt: primaryStudio?.saasGraceEndsAt ?? null,
        baseMaxProfiles: studioPlan.maxProfiles,
        maxProfiles: primaryStudio ? studioPlan.maxProfiles + extraProfileSlots : Math.max(1, ...owned.map((p) => getFansSaasPlan(p.saasPlan, effectivePlans).maxProfiles)),
        extraProfileSlots,
        profilesCount: owned.length,
        sharedStorageUsedBytes,
        sharedStorageQuotaBytes,
    };
}

export async function getChatterSalesAttribution(db: DrizzleDb, profileId: string) {
    const [memberships, convs, ledgerRows] = await Promise.all([
        db.select({
            memberUserId: fansAgencyMemberships.memberUserId,
            role: fansAgencyMemberships.role,
            splitPct: fansAgencyMemberships.splitPct,
            status: fansAgencyMemberships.status,
            name: users.name,
            email: users.email,
        })
            .from(fansAgencyMemberships)
            .leftJoin(users, eq(fansAgencyMemberships.memberUserId, users.id))
            .where(and(
                eq(fansAgencyMemberships.creatorProfileId, profileId),
                eq(fansAgencyMemberships.status, 'active'),
            )),
        db.select({ id: fansConversations.id })
            .from(fansConversations)
            .where(eq(fansConversations.creatorProfileId, profileId)),
        db.select({
            attributedUserId: fansLedgerEntries.attributedUserId,
            recipientRole: fansLedgerEntries.recipientRole,
            grossAmount: fansLedgerEntries.grossAmount,
            entryType: fansLedgerEntries.entryType,
            status: fansLedgerEntries.status,
        })
            .from(fansLedgerEntries)
            .where(eq(fansLedgerEntries.creatorProfileId, profileId)),
    ]);

    const convIds = convs.map((c) => c.id);
    const msgRows = convIds.length > 0
        ? await db.select({
            sentByUserId: fansMessages.sentByUserId,
            sentByName: fansMessages.sentByName,
            senderKind: fansMessages.senderKind,
            ppvPriceAmount: fansMessages.ppvPriceAmount,
            unlockedAt: fansMessages.unlockedAt,
        })
            .from(fansMessages)
            .where(inArray(fansMessages.conversationId, convIds))
        : [];

    const statsMap = new Map<string, {
        userId: string;
        name: string;
        email: string | null;
        role: string;
        splitPct: number;
        messagesSentCount: number;
        ppvSentCount: number;
        attributedSalesCount: number;
        attributedGrossAmount: number;
    }>();

    for (const m of memberships) {
        statsMap.set(m.memberUserId, {
            userId: m.memberUserId,
            name: m.name || m.email || 'Miembro',
            email: m.email ?? null,
            role: m.role,
            splitPct: m.splitPct ?? 0,
            messagesSentCount: 0,
            ppvSentCount: 0,
            attributedSalesCount: 0,
            attributedGrossAmount: 0,
        });
    }

    for (const msg of msgRows) {
        if (!msg.sentByUserId || msg.senderKind === 'fan') continue;
        const entry = statsMap.get(msg.sentByUserId) ?? {
            userId: msg.sentByUserId,
            name: msg.sentByName || 'Titular / Equipo',
            email: null,
            role: msg.senderKind === 'agency_chatter' ? 'chatter' : 'owner',
            splitPct: 0,
            messagesSentCount: 0,
            ppvSentCount: 0,
            attributedSalesCount: 0,
            attributedGrossAmount: 0,
        };
        entry.messagesSentCount += 1;
        if (msg.ppvPriceAmount > 0) entry.ppvSentCount += 1;
        statsMap.set(msg.sentByUserId, entry);
    }

    for (const le of ledgerRows) {
        if (!le.attributedUserId || le.status === 'refunded' || le.status === 'chargeback') continue;
        if (le.recipientRole !== 'creator' && le.recipientRole !== 'agency_member') continue;
        const existing = statsMap.get(le.attributedUserId);
        if (!existing) continue;
        if (le.recipientRole === 'creator') {
            existing.attributedSalesCount += 1;
        }
        existing.attributedGrossAmount += le.grossAmount;
    }

    return Array.from(statsMap.values())
        .map((row) => ({
            ...row,
            estimatedCommissionAmount: row.splitPct > 0
                ? Math.round((row.attributedGrossAmount * row.splitPct) / 100)
                : 0,
        }))
        .sort((a, b) => b.attributedGrossAmount - a.attributedGrossAmount || b.messagesSentCount - a.messagesSentCount);
}

export async function getStudioConsolidatedSummary(db: DrizzleDb, userId: string) {
    const manageable = await listManageableProfilesForUser(db, userId);
    const visibleProfiles = manageable.filter((p) => ['owner', 'manager', 'accounting'].includes(p.studioRole));
    if (visibleProfiles.length === 0) return null;

    const profileIds = visibleProfiles.map((p) => p.id);
    const [ledgerRows, convRows, coverage] = await Promise.all([
        db.select({
            creatorProfileId: fansLedgerEntries.creatorProfileId,
            grossAmount: fansLedgerEntries.grossAmount,
            entryType: fansLedgerEntries.entryType,
            status: fansLedgerEntries.status,
            recipientRole: fansLedgerEntries.recipientRole,
        })
            .from(fansLedgerEntries)
            .where(inArray(fansLedgerEntries.creatorProfileId, profileIds)),
        db.select({
            creatorProfileId: fansConversations.creatorProfileId,
            creatorUnreadCount: fansConversations.creatorUnreadCount,
        })
            .from(fansConversations)
            .where(inArray(fansConversations.creatorProfileId, profileIds)),
        resolveAccountStudioCoverage(db, userId),
    ]);

    const now = new Date();
    const grossByProfile = new Map<string, number>();
    for (const e of ledgerRows) {
        if (!e.creatorProfileId) continue;
        if (e.entryType === 'saas_plan' || e.entryType === 'capacity_pack' || e.entryType === 'featured_boost') continue;
        if (e.status === 'refunded' || e.status === 'chargeback') continue;
        grossByProfile.set(e.creatorProfileId, (grossByProfile.get(e.creatorProfileId) ?? 0) + e.grossAmount);
    }

    const unreadByProfile = new Map<string, number>();
    for (const c of convRows) {
        unreadByProfile.set(c.creatorProfileId, (unreadByProfile.get(c.creatorProfileId) ?? 0) + (c.creatorUnreadCount ?? 0));
    }

    const perProfile = visibleProfiles.map((p) => {
        const isDirect = p.userId === userId || p.operatorUserId === userId;
        const billingState = resolveCreatorBillingState(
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
            saasPlan: normalizeFansSaasPlanId(p.saasPlan),
            billingStatus: billingState.effectiveStatus,
            daysRemaining: billingState.daysRemaining,
            subscribersCount: p.subscribersCount,
            followersCount: p.followersCount,
            grossRevenue: grossByProfile.get(p.id) ?? 0,
            unreadCount: unreadByProfile.get(p.id) ?? 0,
            vaultUsedBytes: Number(p.vaultUsedBytes ?? 0),
            studioRole: p.studioRole,
        };
    });

    return {
        studioActive: coverage.active,
        totalProfiles: perProfile.length,
        maxProfiles: coverage.maxProfiles,
        extraProfileSlots: coverage.extraProfileSlots,
        sharedStorageUsedBytes: coverage.sharedStorageUsedBytes,
        sharedStorageQuotaBytes: coverage.sharedStorageQuotaBytes,
        totalSubscribers: perProfile.reduce((acc, p) => acc + p.subscribersCount, 0),
        totalUnreadMessages: perProfile.reduce((acc, p) => acc + p.unreadCount, 0),
        totalGrossRevenue: perProfile.reduce((acc, p) => acc + p.grossRevenue, 0),
        perProfile,
    };
}

export function isBirthDateAdult(birthDate: string): boolean {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate.trim());
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const dob = new Date(Date.UTC(year, month - 1, day));
    if (
        dob.getUTCFullYear() !== year
        || dob.getUTCMonth() !== month - 1
        || dob.getUTCDate() !== day
    ) {
        return false;
    }
    const now = new Date();
    let age = now.getUTCFullYear() - year;
    const m = now.getUTCMonth() + 1 - month;
    if (m < 0 || (m === 0 && now.getUTCDate() < day)) {
        age -= 1;
    }
    return age >= 18;
}

export function formatKycDocumentRefs(refs: {
    documentFrontVaultId?: string | null;
    selfieVaultId?: string | null;
}): string | null {
    const parts: string[] = [];
    if (refs.documentFrontVaultId) parts.push(`doc:${refs.documentFrontVaultId}`);
    if (refs.selfieVaultId) parts.push(`selfie:${refs.selfieVaultId}`);
    return parts.length > 0 ? parts.join('|') : null;
}

export function parseKycDocumentRefs(documentHash?: string | null): {
    documentFrontVaultId: string | null;
    selfieVaultId: string | null;
} {
    if (!documentHash) return { documentFrontVaultId: null, selfieVaultId: null };
    const docMatch = /(?:^|\|)doc:([0-9a-f-]{36})(?:\||$)/i.exec(documentHash);
    const selfieMatch = /(?:^|\|)selfie:([0-9a-f-]{36})(?:\||$)/i.exec(documentHash);
    return {
        documentFrontVaultId: docMatch?.[1] ?? null,
        selfieVaultId: selfieMatch?.[1] ?? null,
    };
}

export async function getFansUserSettings(db: DrizzleDb, userId: string) {
    const [row] = await db
        .select()
        .from(fansUserSettings)
        .where(eq(fansUserSettings.userId, userId))
        .limit(1);
    return {
        showAdultContent: row?.showAdultContent ?? true,
        showInRankings: row?.showInRankings ?? true,
        notifyMessages: row?.notifyMessages ?? true,
        notifyOrders: row?.notifyOrders ?? true,
        notifyBilling: row?.notifyBilling ?? true,
        notifyCreators: row?.notifyCreators ?? true,
    };
}

export {
    fansAbuseReports,
    fansAgencyMemberships,
    fansBookmarks,
    fansCheckoutOrders,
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
    fansLiveMessages,
    fansLiveRooms,
    fansMessages,
    fansNotifications,
    fansPayoutRequests,
    fansPostCollaborators,
    fansPostComments,
    fansPostLikes,
    fansPostMedia,
    fansPosts,
    fansPromoLinks,
    fansSaasPlanConfigs,
    fansStoryVotes,
    fansStudioAuditLogs,
    fansSubscriptions,
    fansTiers,
    fansTipMenuItems,
    fansUserBlocks,
    fansUserSettings,
    fansVaultItems,
    fansVipPasses,
};
