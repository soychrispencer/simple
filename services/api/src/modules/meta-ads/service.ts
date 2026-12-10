import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { agendaAppointments, metaAdCampaigns } from '../../db/schema.js';
import {
    launchMetaCampaign,
    MetaGraphError,
    readMetaAdsConfig,
    readMetaCampaignSnapshot,
    setMetaCampaignStatus,
    type MetaAdsConfig,
    type MetaAudience,
} from './graph-client.js';
import { quoteMetaAds, validateMetaAdsBudget } from './pricing.js';

export type MetaAdCampaignRow = typeof metaAdCampaigns.$inferSelect;

export type MetaAdsVertical = 'agenda';

/** Lo que se promociona, resuelto por cada vertical con datos reales (nunca del navegador). */
export type MetaAdsTarget = {
    vertical: MetaAdsVertical;
    targetType: 'agenda_profile';
    targetId: string;
    label: string;
    destinationUrl: string;
    imageUrl: string | null;
    callToAction: 'BOOK_NOW' | 'LEARN_MORE' | 'CONTACT_US';
    city: string | null;
    servesPresential: boolean;
};

export function isMetaAdsConfigured(): boolean {
    return readMetaAdsConfig() !== null;
}

function withRef(url: string, campaignId: string): string {
    const parsed = new URL(url);
    parsed.searchParams.set('ref', `sa-${campaignId}`);
    parsed.searchParams.set('utm_source', 'meta');
    parsed.searchParams.set('utm_medium', 'paid_social');
    parsed.searchParams.set('utm_campaign', `simple-${campaignId.slice(0, 8)}`);
    return parsed.toString();
}

export const META_AD_RADIUS_OPTIONS_KM = [17, 25, 40, 80] as const;

/** Valida el público que eligió el profesional. Sin comuna conocida, se muestra en todo Chile. */
export function normalizeMetaAudience(value: unknown, fallbackCity: string | null): MetaAudience {
    const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const city = typeof raw.city === 'string' && raw.city.trim() ? raw.city.trim().slice(0, 80) : fallbackCity;
    const radius = Number(raw.radiusKm);
    const ageMin = Math.min(Math.max(Math.round(Number(raw.ageMin) || 18), 18), 65);
    const ageMax = Math.min(Math.max(Math.round(Number(raw.ageMax) || 65), ageMin), 65);
    if (raw.mode === 'local' && city) {
        return {
            mode: 'local',
            city,
            radiusKm: (META_AD_RADIUS_OPTIONS_KM as readonly number[]).includes(radius) ? radius : 17,
            ageMin,
            ageMax,
        };
    }
    return { mode: 'country', city: null, ageMin, ageMax };
}

/** Solo imágenes guardadas en el almacenamiento de Simple (Meta las descarga desde ahí). */
export function isAllowedMetaAdImageUrl(url: string): boolean {
    try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'https:') return false;
        const host = parsed.hostname.toLowerCase();
        return host === 'media.simpleplataforma.app' || host.endsWith('.r2.dev') || host.endsWith('.simpleplataforma.app');
    } catch {
        return false;
    }
}

/** Lee el id de campaña del parámetro `ref=sa-<uuid>` que traen las visitas desde el anuncio. */
export function parseMetaAdRef(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const match = value.match(/^sa-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
    return match ? match[1]!.toLowerCase() : null;
}

export async function createMetaAdDraft(input: {
    userId: string;
    accountId: string | null;
    target: MetaAdsTarget;
    headline: string;
    primaryText: string;
    dailyBudgetClp: unknown;
    durationDays: unknown;
    audience: unknown;
    /** Imagen propia subida por el profesional; si no viene, se usa su portada. */
    imageUrl?: string | null;
}): Promise<{ ok: true; campaign: MetaAdCampaignRow } | { ok: false; error: string }> {
    const budget = validateMetaAdsBudget(input.dailyBudgetClp, input.durationDays);
    if (!budget.ok) return budget;
    const headline = input.headline.trim().slice(0, 80);
    const primaryText = input.primaryText.trim().slice(0, 600);
    if (!headline || !primaryText) return { ok: false, error: 'El anuncio necesita un título y un texto.' };
    const quote = quoteMetaAds(budget.daily, budget.days);
    const geo = normalizeMetaAudience(input.audience, input.target.city);
    const imageUrl = input.imageUrl === undefined || input.imageUrl === null ? input.target.imageUrl : input.imageUrl;
    if (input.imageUrl && !isAllowedMetaAdImageUrl(input.imageUrl)) return { ok: false, error: 'La imagen debe subirse desde Simple.' };

    const [created] = await db.insert(metaAdCampaigns).values({
        accountId: input.accountId,
        userId: input.userId,
        vertical: input.target.vertical,
        targetType: input.target.targetType,
        targetId: input.target.targetId,
        targetLabel: input.target.label.slice(0, 160),
        destinationUrl: input.target.destinationUrl,
        headline,
        primaryText,
        imageUrl,
        callToAction: input.target.callToAction,
        geo,
        dailyBudgetClp: quote.dailyBudgetClp,
        durationDays: quote.durationDays,
        budgetClp: quote.budgetClp,
        feeClp: quote.feeClp,
        chargeClp: quote.chargeClp,
        status: 'draft',
    }).returning();
    if (!created) return { ok: false, error: 'No pudimos guardar la campaña.' };
    const [withLink] = await db.update(metaAdCampaigns)
        .set({ destinationUrl: withRef(created.destinationUrl, created.id) })
        .where(eq(metaAdCampaigns.id, created.id))
        .returning();
    return { ok: true, campaign: withLink ?? created };
}

export async function listMetaAdCampaigns(scope: { vertical: MetaAdsVertical; targetId: string }): Promise<MetaAdCampaignRow[]> {
    return db.select().from(metaAdCampaigns)
        .where(and(
            eq(metaAdCampaigns.vertical, scope.vertical),
            eq(metaAdCampaigns.targetId, scope.targetId),
        ))
        .orderBy(desc(metaAdCampaigns.createdAt))
        .limit(50);
}

export async function getMetaAdCampaign(id: string, scope: { vertical: MetaAdsVertical; targetId: string }): Promise<MetaAdCampaignRow | null> {
    const [row] = await db.select().from(metaAdCampaigns)
        .where(and(
            eq(metaAdCampaigns.id, id),
            eq(metaAdCampaigns.vertical, scope.vertical),
            eq(metaAdCampaigns.targetId, scope.targetId),
        ))
        .limit(1);
    return row ?? null;
}

/** Reservas que llegaron desde cada campaña de SimpleAgenda. */
export async function countAgendaBookingsByCampaign(campaignIds: string[]): Promise<Map<string, { bookings: number; amountClp: number }>> {
    const result = new Map<string, { bookings: number; amountClp: number }>();
    if (campaignIds.length === 0) return result;
    const rows = await db.select({
        campaignId: agendaAppointments.metaAdCampaignId,
        bookings: sql<number>`count(*)::int`,
        amount: sql<number>`coalesce(sum(${agendaAppointments.price}), 0)::int`,
    })
        .from(agendaAppointments)
        .where(and(
            inArray(agendaAppointments.metaAdCampaignId, campaignIds),
            sql`${agendaAppointments.status} <> 'cancelled'`,
        ))
        .groupBy(agendaAppointments.metaAdCampaignId);
    for (const row of rows) {
        if (row.campaignId) result.set(row.campaignId, { bookings: Number(row.bookings), amountClp: Number(row.amount) });
    }
    return result;
}

// ── Cobro (lo usa el módulo de pagos) ───────────────────────────────────────

export async function getMetaAdPaymentTarget(userId: string, campaignId: string): Promise<MetaAdCampaignRow | null> {
    const [row] = await db.select().from(metaAdCampaigns)
        .where(and(eq(metaAdCampaigns.id, campaignId), eq(metaAdCampaigns.userId, userId)))
        .limit(1);
    return row ?? null;
}

export async function attachMetaAdPaymentOrder(campaignId: string, orderId: string): Promise<void> {
    await db.update(metaAdCampaigns)
        .set({ status: 'pending_payment', paymentOrderId: orderId, updatedAt: new Date() })
        .where(and(eq(metaAdCampaigns.id, campaignId), inArray(metaAdCampaigns.status, ['draft', 'pending_payment'])));
}

/** Pago aprobado: la campaña queda pagada y se intenta publicar en Meta de inmediato. */
export async function applyMetaAdPayment(userId: string, campaignId: string, orderId: string): Promise<MetaAdCampaignRow | null> {
    const [paid] = await db.update(metaAdCampaigns)
        .set({ status: 'paid', paymentStatus: 'paid', paidAt: new Date(), paymentOrderId: orderId, updatedAt: new Date() })
        .where(and(
            eq(metaAdCampaigns.id, campaignId),
            eq(metaAdCampaigns.userId, userId),
            eq(metaAdCampaigns.paymentStatus, 'unpaid'),
        ))
        .returning();
    if (!paid) return getMetaAdPaymentTarget(userId, campaignId);
    void launchPaidMetaAdCampaign(paid.id).catch((error) => {
        console.error('[meta-ads] ALERTA: no se pudo publicar la campaña pagada', paid.id, error);
    });
    return paid;
}

// ── Publicar en Meta ────────────────────────────────────────────────────────

function readableMetaError(error: unknown): string {
    if (error instanceof MetaGraphError) return error.userMessage || error.message;
    return error instanceof Error ? error.message : String(error);
}

export async function launchPaidMetaAdCampaign(campaignId: string, config: MetaAdsConfig | null = readMetaAdsConfig()): Promise<MetaAdCampaignRow | null> {
    // Toma la campaña solo si sigue pagada y sin publicar (evita publicarla dos veces).
    const [claimed] = await db.update(metaAdCampaigns)
        .set({ status: 'launching', updatedAt: new Date() })
        .where(and(eq(metaAdCampaigns.id, campaignId), eq(metaAdCampaigns.status, 'paid')))
        .returning();
    if (!claimed) return null;
    if (!config) {
        // Sin claves de Meta todavía: queda pagada y se publicará cuando se configuren.
        const [waiting] = await db.update(metaAdCampaigns)
            .set({ status: 'paid', lastError: 'Publicidad aún no configurada en Meta.', updatedAt: new Date() })
            .where(eq(metaAdCampaigns.id, campaignId))
            .returning();
        console.warn('[meta-ads] campaña pagada en espera: faltan META_ADS_* en simple-api', campaignId);
        return waiting ?? null;
    }

    const startAt = new Date(Date.now() + 10 * 60_000);
    const endAt = new Date(startAt.getTime() + claimed.durationDays * 86_400_000);
    try {
        const ids = await launchMetaCampaign(config, {
            name: `Simple · ${claimed.vertical} · ${claimed.targetLabel} · ${claimed.id.slice(0, 8)}`,
            dailyBudgetClp: claimed.dailyBudgetClp,
            startAt,
            endAt,
            destinationUrl: claimed.destinationUrl,
            headline: claimed.headline,
            primaryText: claimed.primaryText,
            imageUrl: claimed.imageUrl,
            callToAction: claimed.callToAction,
            geo: claimed.geo,
        });
        const [launched] = await db.update(metaAdCampaigns).set({
            status: 'in_review',
            startAt,
            endAt,
            metaCampaignId: ids.campaignId,
            metaAdSetId: ids.adSetId,
            metaCreativeId: ids.creativeId,
            metaAdId: ids.adId,
            lastError: null,
            updatedAt: new Date(),
        }).where(eq(metaAdCampaigns.id, campaignId)).returning();
        console.info(`[meta-ads] campaña publicada: id=${campaignId} metaCampaign=${ids.campaignId}`);
        return launched ?? null;
    } catch (error) {
        const message = readableMetaError(error);
        const [failed] = await db.update(metaAdCampaigns)
            .set({ status: 'failed', lastError: message.slice(0, 500), updatedAt: new Date() })
            .where(eq(metaAdCampaigns.id, campaignId))
            .returning();
        console.error(`[meta-ads] ALERTA: falló la publicación de ${campaignId} (pagada, revisar devolución): ${message}`);
        return failed ?? null;
    }
}

/** Estado de Meta → nuestro estado. */
export function mapMetaEffectiveStatus(effectiveStatus: string | null, endAt: Date | null, now = new Date()): MetaAdCampaignRow['status'] | null {
    if (endAt && endAt.getTime() <= now.getTime()) return 'completed';
    switch (effectiveStatus) {
        case 'PENDING_REVIEW':
        case 'IN_PROCESS':
            return 'in_review';
        case 'ACTIVE':
            return 'active';
        case 'DISAPPROVED':
            return 'rejected';
        case 'PAUSED':
        case 'CAMPAIGN_PAUSED':
        case 'ADSET_PAUSED':
            return 'paused';
        case 'WITH_ISSUES':
            return 'failed';
        default:
            return null;
    }
}

/** Sincroniza estado y métricas; publica las pagadas que esperaban configuración. */
export async function syncMetaAdCampaigns(): Promise<{ synced: number; launched: number }> {
    const config = readMetaAdsConfig();
    if (!config) return { synced: 0, launched: 0 };

    let launched = 0;
    const waiting = await db.select({ id: metaAdCampaigns.id }).from(metaAdCampaigns)
        .where(eq(metaAdCampaigns.status, 'paid'))
        .limit(20);
    for (const row of waiting) {
        if (await launchPaidMetaAdCampaign(row.id, config)) launched += 1;
    }

    const live = await db.select().from(metaAdCampaigns)
        .where(and(
            inArray(metaAdCampaigns.status, ['in_review', 'active', 'paused']),
            isNotNull(metaAdCampaigns.metaCampaignId),
            isNotNull(metaAdCampaigns.metaAdId),
        ))
        .limit(200);
    let synced = 0;
    for (const campaign of live) {
        try {
            const snapshot = await readMetaCampaignSnapshot(config, { campaignId: campaign.metaCampaignId!, adId: campaign.metaAdId! });
            const nextStatus = mapMetaEffectiveStatus(snapshot.effectiveStatus, campaign.endAt) ?? campaign.status;
            await db.update(metaAdCampaigns).set({
                status: nextStatus,
                metaReviewStatus: snapshot.effectiveStatus,
                spendClp: snapshot.spendClp,
                impressions: snapshot.impressions,
                clicks: snapshot.clicks,
                lastSyncedAt: new Date(),
                updatedAt: new Date(),
            }).where(eq(metaAdCampaigns.id, campaign.id));
            if (nextStatus === 'rejected' && campaign.status !== 'rejected') {
                console.error(`[meta-ads] ALERTA: Meta rechazó el anuncio de ${campaign.id} (pagado, revisar devolución)`);
            }
            synced += 1;
        } catch (error) {
            console.warn('[meta-ads] sync error', campaign.id, readableMetaError(error));
        }
    }
    return { synced, launched };
}

export async function pauseOrResumeMetaAdCampaign(campaign: MetaAdCampaignRow, action: 'pause' | 'resume'): Promise<{ ok: true } | { ok: false; error: string }> {
    const config = readMetaAdsConfig();
    if (!config || !campaign.metaCampaignId) return { ok: false, error: 'Esta campaña todavía no está publicada.' };
    if (!['active', 'paused', 'in_review'].includes(campaign.status)) return { ok: false, error: 'Esta campaña ya terminó.' };
    try {
        await setMetaCampaignStatus(config, campaign.metaCampaignId, action === 'pause' ? 'PAUSED' : 'ACTIVE');
        await db.update(metaAdCampaigns)
            .set({ status: action === 'pause' ? 'paused' : 'active', updatedAt: new Date() })
            .where(eq(metaAdCampaigns.id, campaign.id));
        return { ok: true };
    } catch (error) {
        return { ok: false, error: readableMetaError(error) };
    }
}
