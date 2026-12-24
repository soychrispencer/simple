import { logger } from '@simple/logger';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import type { DrizzleDb } from '../../db/index.js';
import { users } from '../../db/schema.js';
import type { AppUser } from '../../lib/domain-types.js';
import {
    fansAbuseReports,
    fansCheckoutOrders,
    fansCreatorProfiles,
    fansCreatorVerifications,
    fansLedgerEntries,
    fansPosts,
    fansSaasPlanConfigs,
} from '../../db/schema/fans.js';
import { LocalFansMediaAdapter } from './adapters/local-media.js';
import { enqueueKycAutoChecks } from './kyc-auto-checks-runner.js';
import { isPlatformManualOrder, listPlatformManualPayments, reviewManualPayment } from './manual-payments.js';
import { normalizeFansSaasPlanId, resolveCreatorBillingState } from './pricing.js';
import { loadEffectiveFansSaasPlans, parseKycDocumentRefs, resolveAccountStudioCoverage } from './service.js';

export type AdminFansRouterDeps = {
    db: DrizzleDb;
    authUser: (c: any) => Promise<AppUser | null>;
    isAdminRole: (role: any) => boolean;
};

export function createAdminFansRouter(deps: AdminFansRouterDeps) {
    const { db, authUser, isAdminRole } = deps;
    const router = new Hono<{ Variables: { adminUser: AppUser } }>();
    const mediaAdapter = new LocalFansMediaAdapter();

    router.use('*', async (c, next) => {
        const user = await authUser(c);
        if (!user || !isAdminRole(user.role)) {
            return c.json({ ok: false, error: 'Requiere permisos de administrador Simple.' }, 403);
        }
        c.set('adminUser', user);
        await next();
    });

    router.get('/overview', async (c) => {
        const [verifications, postsInReview, reports, profiles, ledgerStats, effectivePlans] = await Promise.all([
            db.select({
                id: fansCreatorVerifications.id,
                profileId: fansCreatorVerifications.profileId,
                kind: fansCreatorVerifications.kind,
                fullLegalName: fansCreatorVerifications.fullLegalName,
                birthDate: fansCreatorVerifications.birthDate,
                documentCountry: fansCreatorVerifications.documentCountry,
                documentLast4: fansCreatorVerifications.documentLast4,
                documentHash: fansCreatorVerifications.documentHash,
                livenessSelfieConfirmed: fansCreatorVerifications.livenessSelfieConfirmed,
                likenessContractAccepted: fansCreatorVerifications.likenessContractAccepted,
                twinRealPersonEmail: fansCreatorVerifications.twinRealPersonEmail,
                evidenceNotes: fansCreatorVerifications.evidenceNotes,
                status: fansCreatorVerifications.status,
                rejectionReason: fansCreatorVerifications.rejectionReason,
                autoChecksJson: fansCreatorVerifications.autoChecksJson,
                reviewedAt: fansCreatorVerifications.reviewedAt,
                createdAt: fansCreatorVerifications.createdAt,
                handle: fansCreatorProfiles.handle,
                displayName: fansCreatorProfiles.displayName,
                creatorKind: fansCreatorProfiles.creatorKind,
                contentLane: fansCreatorProfiles.contentLane,
                applicantEmail: users.email,
            })
                .from(fansCreatorVerifications)
                .innerJoin(fansCreatorProfiles, eq(fansCreatorVerifications.profileId, fansCreatorProfiles.id))
                .leftJoin(users, eq(fansCreatorVerifications.applicantUserId, users.id))
                .orderBy(desc(fansCreatorVerifications.createdAt))
                .limit(50),
            db.select({
                id: fansPosts.id,
                caption: fansPosts.caption,
                postType: fansPosts.postType,
                visibility: fansPosts.visibility,
                contentLane: fansPosts.contentLane,
                moderationStatus: fansPosts.moderationStatus,
                createdAt: fansPosts.createdAt,
                handle: fansCreatorProfiles.handle,
                displayName: fansCreatorProfiles.displayName,
                creatorKind: fansCreatorProfiles.creatorKind,
            })
                .from(fansPosts)
                .innerJoin(fansCreatorProfiles, eq(fansPosts.creatorProfileId, fansCreatorProfiles.id))
                .where(inArray(fansPosts.moderationStatus, ['in_review', 'pending_consent']))
                .orderBy(desc(fansPosts.createdAt))
                .limit(50),
            db.select({
                id: fansAbuseReports.id,
                reason: fansAbuseReports.reason,
                details: fansAbuseReports.details,
                status: fansAbuseReports.status,
                resolutionNote: fansAbuseReports.resolutionNote,
                createdAt: fansAbuseReports.createdAt,
                targetProfileId: fansAbuseReports.targetProfileId,
                targetPostId: fansAbuseReports.targetPostId,
                targetHandle: fansCreatorProfiles.handle,
                targetDisplayName: fansCreatorProfiles.displayName,
                targetCreatorKind: fansCreatorProfiles.creatorKind,
                reporterEmail: users.email,
            })
                .from(fansAbuseReports)
                .innerJoin(fansCreatorProfiles, eq(fansAbuseReports.targetProfileId, fansCreatorProfiles.id))
                .leftJoin(users, eq(fansAbuseReports.reporterUserId, users.id))
                // Reportes abiertos de posible menor primero; luego el resto por fecha.
                .orderBy(
                    sql`CASE WHEN ${fansAbuseReports.status} = 'open' AND ${fansAbuseReports.reason} = 'minor_safety' THEN 0 ELSE 1 END`,
                    desc(fansAbuseReports.createdAt),
                )
                .limit(50),
            db.select({
                id: fansCreatorProfiles.id,
                handle: fansCreatorProfiles.handle,
                displayName: fansCreatorProfiles.displayName,
                creatorKind: fansCreatorProfiles.creatorKind,
                contentLane: fansCreatorProfiles.contentLane,
                verificationStatus: fansCreatorProfiles.verificationStatus,
                saasPlan: fansCreatorProfiles.saasPlan,
                saasStatus: fansCreatorProfiles.saasStatus,
                saasExpiresAt: fansCreatorProfiles.saasExpiresAt,
                saasTrialEndsAt: fansCreatorProfiles.saasTrialEndsAt,
                saasGraceEndsAt: fansCreatorProfiles.saasGraceEndsAt,
                saasTrialConsumed: fansCreatorProfiles.saasTrialConsumed,
                isPublished: fansCreatorProfiles.isPublished,
                followersCount: fansCreatorProfiles.followersCount,
                subscribersCount: fansCreatorProfiles.subscribersCount,
            })
                .from(fansCreatorProfiles)
                .orderBy(desc(fansCreatorProfiles.createdAt))
                .limit(60),
            db.select({
                grossSum: sql<number>`coalesce(sum(${fansLedgerEntries.grossAmount}), 0)::int`,
                simpleFeeSum: sql<number>`coalesce(sum(${fansLedgerEntries.simpleFeeAmount}), 0)::int`,
            }).from(fansLedgerEntries),
            loadEffectiveFansSaasPlans(db),
        ]);

        const enrichedProfiles = profiles.map((p) => {
            const billingState = resolveCreatorBillingState(p);
            return {
                ...p,
                saasPlan: normalizeFansSaasPlanId(p.saasPlan),
                billingState,
            };
        });

        const summary = {
            totalCreators: enrichedProfiles.length,
            humanCreators: enrichedProfiles.filter((p) => p.creatorKind === 'human_verified').length,
            aiCreators: enrichedProfiles.filter((p) => p.creatorKind !== 'human_verified').length,
            pendingKycCount: verifications.filter((v) => v.status === 'pending').length,
            pendingPostsCount: postsInReview.length,
            openReportsCount: reports.filter((r) => r.status === 'open').length,
            totalGrossLedgerUnits: ledgerStats[0]?.grossSum ?? 0,
            totalSimpleCommissionUnits: ledgerStats[0]?.simpleFeeSum ?? 0,
        };

        const adminUser = c.get('adminUser');
        const verificationsWithMedia = verifications.map((v) => {
            const refs = parseKycDocumentRefs(v.documentHash);
            const signUrl = (vaultItemId: string | null) => {
                if (!vaultItemId) return null;
                const token = mediaAdapter.signMediaToken({
                    vaultItemId,
                    viewerUserId: adminUser.id,
                    mode: 'full',
                    ttlSeconds: 3600,
                });
                return `/api/fans/media/${vaultItemId}?mode=full&token=${encodeURIComponent(token)}`;
            };
            return {
                ...v,
                documentFrontUrl: signUrl(refs.documentFrontVaultId),
                selfieUrl: signUrl(refs.selfieVaultId),
            };
        });

        return c.json({
            ok: true,
            summary,
            verifications: verificationsWithMedia,
            postsInReview,
            reports,
            profiles: enrichedProfiles,
            plans: Object.values(effectivePlans),
        });
    });

    // Vuelve a correr las ayudas automáticas (lectura del documento, caras, fotos reutilizadas).
    router.post('/verifications/:id/auto-checks', async (c) => {
        const id = c.req.param('id');
        try {
            const result = await enqueueKycAutoChecks(db, id);
            if (!result) {
                return c.json({ ok: false, error: 'La solicitud no tiene foto del documento y selfie para analizar.' }, 422);
            }
            return c.json({ ok: true, autoChecks: result });
        } catch (err) {
            logger.error('[kyc-auto] análisis manual falló', err);
            return c.json({ ok: false, error: 'No pudimos analizar las imágenes.' }, 500);
        }
    });

    router.post('/verifications/:id/decision', async (c) => {
        const admin = (await authUser(c))!;
        const id = c.req.param('id');
        const body = await c.req.json().catch(() => null) as {
            decision?: 'approve' | 'reject';
            reason?: string;
            unlockAdultLane?: boolean;
        } | null;

        if (!body?.decision || !['approve', 'reject'].includes(body.decision)) {
            return c.json({ ok: false, error: 'decision inválido (approve | reject).' }, 400);
        }

        const [verification] = await db
            .select()
            .from(fansCreatorVerifications)
            .where(eq(fansCreatorVerifications.id, id))
            .limit(1);
        if (!verification) return c.json({ ok: false, error: 'Solicitud de verificación no encontrada.' }, 404);

        const nextStatus = body.decision === 'approve' ? 'verified' : 'rejected';
        const now = new Date();
        await db.update(fansCreatorVerifications).set({
            status: body.decision === 'approve' ? 'approved' : 'rejected',
            reviewedByUserId: admin.id,
            reviewedAt: now,
            rejectionReason: body.decision === 'reject' ? (body.reason ?? 'Documentación rechazada') : null,
        }).where(eq(fansCreatorVerifications.id, id));

        let trialPatch: Record<string, unknown> = {};
        if (body.decision === 'approve') {
            const [profile] = await db
                .select()
                .from(fansCreatorProfiles)
                .where(eq(fansCreatorProfiles.id, verification.profileId))
                .limit(1);

            if (profile && profile.saasStatus === 'pending_verification') {
                const studioCoverage = await resolveAccountStudioCoverage(db, profile.userId);
                const effectivePlans = await loadEffectiveFansSaasPlans(db);
                if (studioCoverage.active) {
                    trialPatch = {
                        saasPlan: 'studio',
                        saasStatus: 'active',
                        saasExpiresAt: studioCoverage.expiresAt,
                        saasGraceEndsAt: studioCoverage.graceEndsAt,
                        storageQuotaBytes: Math.max(profile.storageQuotaBytes, effectivePlans.studio.storageQuotaBytes),
                    };
                } else {
                    const priorUserTrials = await db
                        .select({ id: fansCreatorProfiles.id })
                        .from(fansCreatorProfiles)
                        .where(and(
                            eq(fansCreatorProfiles.userId, profile.userId),
                            eq(fansCreatorProfiles.saasTrialConsumed, true),
                        ))
                        .limit(1);

                    const starter = effectivePlans.starter;
                    const alreadyConsumedTrial = profile.saasTrialConsumed || priorUserTrials.length > 0;

                    if (alreadyConsumedTrial) {
                        trialPatch = {
                            saasPlan: normalizeFansSaasPlanId(profile.saasPlan),
                            saasStatus: 'paused',
                        };
                    } else {
                        const trialDays = Math.max(1, starter.trialDays);
                        const graceDays = Math.max(0, starter.graceDays);
                        const trialEndsAt = new Date(now.getTime() + trialDays * 86_400_000);
                        const graceEndsAt = new Date(trialEndsAt.getTime() + graceDays * 86_400_000);
                        trialPatch = {
                            saasPlan: 'starter',
                            saasStatus: 'trialing',
                            saasTrialStartedAt: now,
                            saasTrialEndsAt: trialEndsAt,
                            saasExpiresAt: trialEndsAt,
                            saasGraceEndsAt: graceEndsAt,
                            saasTrialConsumed: true,
                            storageQuotaBytes: Math.max(profile.storageQuotaBytes, starter.storageQuotaBytes),
                        };
                    }
                }
            }
        }

        await db.update(fansCreatorProfiles).set({
            verificationStatus: nextStatus,
            ...(body.decision === 'approve' && body.unlockAdultLane ? { contentLane: 'adult_verified' } : {}),
            ...trialPatch,
            updatedAt: now,
        }).where(eq(fansCreatorProfiles.id, verification.profileId));

        return c.json({ ok: true, status: nextStatus });
    });

    router.patch('/plans/:id', async (c) => {
        const rawId = c.req.param('id');
        if (!['starter', 'creator', 'studio'].includes(rawId)) {
            return c.json({ ok: false, error: 'Plan inválido (starter | creator | studio).' }, 400);
        }
        const planId = rawId as 'starter' | 'creator' | 'studio';
        const body = await c.req.json().catch(() => null) as {
            name?: string;
            priceMonthlyUsd?: number;
            storageQuotaGb?: number;
            maxFileSizeMb?: number;
            maxProfiles?: number;
            maxCollabsPerPost?: number;
            maxAgencyMembers?: number;
            trialDays?: number;
            graceDays?: number;
            customDomainAllowed?: boolean;
            coStreamingAllowed?: boolean;
        } | null;
        if (!body) return c.json({ ok: false, error: 'Datos inválidos.' }, 400);

        const currentPlans = await loadEffectiveFansSaasPlans(db);
        const cur = currentPlans[planId];
        const nextValues = {
            id: planId,
            name: body.name?.trim().slice(0, 80) || cur.name,
            priceMonthlyUsd: typeof body.priceMonthlyUsd === 'number' ? Math.max(1, Math.round(body.priceMonthlyUsd)) : cur.priceMonthlyUsd,
            storageQuotaGb: typeof body.storageQuotaGb === 'number' ? Math.max(1, Math.round(body.storageQuotaGb)) : Math.round(cur.storageQuotaBytes / 1024 ** 3),
            maxFileSizeMb: typeof body.maxFileSizeMb === 'number' ? Math.max(10, Math.round(body.maxFileSizeMb)) : Math.round(cur.maxFileSizeBytes / 1024 ** 2),
            maxProfiles: typeof body.maxProfiles === 'number' ? Math.max(1, Math.round(body.maxProfiles)) : cur.maxProfiles,
            maxCollabsPerPost: typeof body.maxCollabsPerPost === 'number' ? Math.max(1, Math.round(body.maxCollabsPerPost)) : cur.maxCollabsPerPost,
            maxAgencyMembers: typeof body.maxAgencyMembers === 'number' ? Math.max(1, Math.round(body.maxAgencyMembers)) : cur.maxAgencyMembers,
            trialDays: typeof body.trialDays === 'number' ? Math.max(0, Math.min(60, Math.round(body.trialDays))) : cur.trialDays,
            graceDays: typeof body.graceDays === 'number' ? Math.max(0, Math.min(30, Math.round(body.graceDays))) : cur.graceDays,
            customDomainAllowed: typeof body.customDomainAllowed === 'boolean' ? body.customDomainAllowed : cur.customDomainAllowed,
            coStreamingAllowed: typeof body.coStreamingAllowed === 'boolean' ? body.coStreamingAllowed : cur.coStreamingAllowed,
            updatedAt: new Date(),
        };

        await db
            .insert(fansSaasPlanConfigs)
            .values(nextValues)
            .onConflictDoUpdate({
                target: fansSaasPlanConfigs.id,
                set: {
                    name: nextValues.name,
                    priceMonthlyUsd: nextValues.priceMonthlyUsd,
                    storageQuotaGb: nextValues.storageQuotaGb,
                    maxFileSizeMb: nextValues.maxFileSizeMb,
                    maxProfiles: nextValues.maxProfiles,
                    maxCollabsPerPost: nextValues.maxCollabsPerPost,
                    maxAgencyMembers: nextValues.maxAgencyMembers,
                    trialDays: nextValues.trialDays,
                    graceDays: nextValues.graceDays,
                    customDomainAllowed: nextValues.customDomainAllowed,
                    coStreamingAllowed: nextValues.coStreamingAllowed,
                    updatedAt: nextValues.updatedAt,
                },
            });

        const updatedPlans = await loadEffectiveFansSaasPlans(db);
        return c.json({ ok: true, plan: updatedPlans[planId], plans: Object.values(updatedPlans) });
    });

    router.post('/posts/:id/decision', async (c) => {
        const id = c.req.param('id');
        const body = await c.req.json().catch(() => null) as {
            status?: 'published' | 'rejected';
            reason?: string;
        } | null;
        if (!body?.status || !['published', 'rejected'].includes(body.status)) {
            return c.json({ ok: false, error: 'status inválido (published | rejected).' }, 400);
        }

        await db.update(fansPosts).set({
            moderationStatus: body.status,
            moderationReason: body.status === 'rejected' ? (body.reason ?? 'Rechazado por moderación Simple') : null,
            updatedAt: new Date(),
        }).where(eq(fansPosts.id, id));

        return c.json({ ok: true, status: body.status });
    });

    router.post('/profiles/:id/status', async (c) => {
        const id = c.req.param('id');
        const body = await c.req.json().catch(() => null) as {
            isPublished?: boolean;
            verificationStatus?: 'verified' | 'suspended' | 'pending';
        } | null;
        if (typeof body?.isPublished !== 'boolean') {
            return c.json({ ok: false, error: 'isPublished boolean requerido.' }, 400);
        }
        const [updated] = await db.update(fansCreatorProfiles).set({
            isPublished: body.isPublished,
            ...(body.verificationStatus ? { verificationStatus: body.verificationStatus } : {}),
            updatedAt: new Date(),
        }).where(eq(fansCreatorProfiles.id, id)).returning({
            id: fansCreatorProfiles.id,
            isPublished: fansCreatorProfiles.isPublished,
            verificationStatus: fansCreatorProfiles.verificationStatus,
        });
        if (!updated) return c.json({ ok: false, error: 'Perfil no encontrado.' }, 404);
        return c.json({ ok: true, profile: updated });
    });

    router.post('/reports/:id/resolve', async (c) => {
        const admin = (await authUser(c))!;
        const id = c.req.param('id');
        const body = await c.req.json().catch(() => null) as {
            action?: 'dismiss' | 'warn_hide_post' | 'suspend_and_refund';
            resolutionNote?: string;
        } | null;

        if (!body?.action || !['dismiss', 'warn_hide_post', 'suspend_and_refund'].includes(body.action)) {
            return c.json({ ok: false, error: 'action inválida.' }, 400);
        }

        const [report] = await db.select().from(fansAbuseReports).where(eq(fansAbuseReports.id, id)).limit(1);
        if (!report) return c.json({ ok: false, error: 'Reporte no encontrado.' }, 404);

        if (body.action === 'warn_hide_post' && report.targetPostId) {
            await db.update(fansPosts)
                .set({ moderationStatus: 'rejected', moderationReason: body.resolutionNote ?? 'Ocultado por reporte antifraude.' })
                .where(eq(fansPosts.id, report.targetPostId));
        }

        if (body.action === 'suspend_and_refund') {
            await db.update(fansCreatorProfiles).set({
                isPublished: false,
                verificationStatus: 'suspended',
                updatedAt: new Date(),
            }).where(eq(fansCreatorProfiles.id, report.targetProfileId));

            await db.update(fansLedgerEntries).set({
                status: 'refunded',
            }).where(and(
                eq(fansLedgerEntries.creatorProfileId, report.targetProfileId),
                inArray(fansLedgerEntries.status, ['held', 'available']),
            ));
        }

        const finalStatus = body.action === 'dismiss'
            ? 'dismissed'
            : body.action === 'suspend_and_refund'
                ? 'resolved_refund_suspend'
                : 'resolved_warning';

        await db.update(fansAbuseReports).set({
            status: finalStatus,
            resolutionNote: body.resolutionNote ?? `Acción aplicada: ${body.action}`,
            resolvedByUserId: admin.id,
            resolvedAt: new Date(),
        }).where(eq(fansAbuseReports.id, id));

        return c.json({ ok: true, status: finalStatus });
    });

    // ─── Pagos de planes por transferencia (plan B si Mercado Pago objeta) ──────
    router.get('/platform-payments', async (c) => {
        const orders = await listPlatformManualPayments(db);
        return c.json({ ok: true, orders });
    });

    router.get('/platform-payments/:orderId/proof', async (c) => {
        const [order] = await db.select().from(fansCheckoutOrders)
            .where(eq(fansCheckoutOrders.id, c.req.param('orderId'))).limit(1);
        if (!order || !isPlatformManualOrder(order) || !order.proofStorageKey) {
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

    router.post('/platform-payments/:orderId/review', async (c) => {
        const admin = (await authUser(c))!;
        const body = await c.req.json().catch(() => null) as { decision?: string; reason?: string } | null;
        if (body?.decision !== 'approve' && body?.decision !== 'reject') {
            return c.json({ ok: false, error: 'Indica si confirmas o rechazas el pago.' }, 400);
        }
        const res = await reviewManualPayment({
            db,
            asPlatformAdmin: true,
            orderId: c.req.param('orderId'),
            reviewerUserId: admin.id,
            decision: body.decision,
            reason: body.reason ?? null,
        });
        if (!res.ok) return c.json({ ok: false, error: res.error }, res.status as 400 | 404 | 409);
        return c.json(res);
    });

    return router;
}
