import { and, desc, eq, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { agendaAppointments, agendaPromotions, metaAdCampaigns, metaAdCredits } from '../../db/schema.js';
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
import { sendMetaAdsEmail } from './emails.js';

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

export const META_AD_OFFER_OPTIONS = [10, 15, 20] as const;

export function normalizeMetaAdOffer(value: unknown): number | null {
    const percent = Math.round(Number(value));
    return (META_AD_OFFER_OPTIONS as readonly number[]).includes(percent) ? percent : null;
}

/** Línea que se agrega al texto del anuncio cuando hay oferta. */
export function metaAdOfferLine(percent: number): string {
    return `🎁 ${percent}% de descuento reservando desde este anuncio.`;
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
    /** Tarifa de servicio según el plan (la resuelve cada vertical). */
    feePercent: number;
    /** Servicio puntual a promocionar (validado por la vertical). */
    service?: { id: string; name: string } | null;
    /** Descuento para quienes reserven desde el anuncio. */
    offerPercent?: unknown;
}): Promise<{ ok: true; campaign: MetaAdCampaignRow } | { ok: false; error: string }> {
    const budget = validateMetaAdsBudget(input.dailyBudgetClp, input.durationDays);
    if (!budget.ok) return budget;
    const headline = input.headline.trim().slice(0, 80);
    const offerPercent = normalizeMetaAdOffer(input.offerPercent);
    const baseText = input.primaryText.trim().slice(0, 500);
    if (!headline || !baseText) return { ok: false, error: 'El anuncio necesita un título y un texto.' };
    const primaryText = offerPercent ? `${baseText}\n\n${metaAdOfferLine(offerPercent)}` : baseText;
    const quote = quoteMetaAds(budget.daily, budget.days, input.feePercent);
    const destination = new URL(input.target.destinationUrl);
    if (input.service) destination.searchParams.set('servicio', input.service.id);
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
        destinationUrl: destination.toString(),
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
        feePercent: quote.feePercent,
        vatPercent: quote.vatPercent,
        vatClp: quote.vatClp,
        serviceId: input.service?.id ?? null,
        offerPercent,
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

// ── Saldo a favor ───────────────────────────────────────────────────────────

export async function getMetaAdCreditBalance(userId: string): Promise<number> {
    const [row] = await db.select({ total: sql<number>`coalesce(sum(${metaAdCredits.amountClp}), 0)::int` })
        .from(metaAdCredits)
        .where(eq(metaAdCredits.userId, userId));
    return Math.max(0, Number(row?.total ?? 0));
}

/** Una sola vez por campaña y motivo (índice único): reintentos no duplican saldo. */
async function addMetaAdCredit(input: { userId: string; campaignId: string; amountClp: number; reason: 'unspent' | 'rejected' | 'failed' | 'used'; note?: string }): Promise<boolean> {
    if (!input.amountClp) return false;
    const inserted = await db.insert(metaAdCredits).values({
        userId: input.userId,
        campaignId: input.campaignId,
        amountClp: Math.round(input.amountClp),
        reason: input.reason,
        note: input.note?.slice(0, 200) ?? null,
    }).onConflictDoNothing().returning({ id: metaAdCredits.id });
    return inserted.length > 0;
}

/** Saldo que se devuelve al terminar: la parte del presupuesto que Meta no gastó, con su tarifa e IVA proporcionales. */
export function unspentMetaAdCredit(campaign: Pick<MetaAdCampaignRow, 'budgetClp' | 'feeClp' | 'spendClp'> & { vatClp?: number | null }): number {
    const unspent = Math.max(0, campaign.budgetClp - Math.max(0, campaign.spendClp));
    if (campaign.budgetClp <= 0 || unspent < 500) return 0;
    const charged = campaign.budgetClp + campaign.feeClp + (campaign.vatClp ?? 0);
    return Math.min(charged, Math.round((unspent * charged) / campaign.budgetClp / 10) * 10);
}

// ── Cobro (lo usa el módulo de pagos) ───────────────────────────────────────

/** Calcula cuánto saldo se usa y cuánto queda por pagar con Mercado Pago. */
export async function prepareMetaAdCheckout(userId: string, campaignId: string): Promise<
    { ok: true; campaign: MetaAdCampaignRow; creditApplied: number; amountDue: number } | { ok: false; error: string; status: 404 | 409 | 503 }
> {
    if (!isMetaAdsConfigured()) return { ok: false, error: 'La publicidad en Instagram y Facebook estará disponible muy pronto.', status: 503 };
    const campaign = await getMetaAdPaymentTarget(userId, campaignId);
    if (!campaign) return { ok: false, error: 'La campaña no existe o no es tuya.', status: 404 };
    if (campaign.paymentStatus === 'paid') return { ok: false, error: 'Esta campaña ya está pagada.', status: 409 };
    const balance = await getMetaAdCreditBalance(userId);
    const creditApplied = Math.min(balance, campaign.chargeClp);
    const [updated] = await db.update(metaAdCampaigns)
        .set({ creditAppliedClp: creditApplied, updatedAt: new Date() })
        .where(eq(metaAdCampaigns.id, campaign.id))
        .returning();
    return { ok: true, campaign: updated ?? campaign, creditApplied, amountDue: campaign.chargeClp - creditApplied };
}

/** Todo cubierto con saldo: se paga sin pasar por Mercado Pago. */
export async function payMetaAdWithCredit(userId: string, campaignId: string): Promise<MetaAdCampaignRow | null> {
    const prepared = await prepareMetaAdCheckout(userId, campaignId);
    if (!prepared.ok || prepared.amountDue > 0) return null;
    return applyMetaAdPayment(userId, campaignId, 'credit');
}

async function createMetaAdOfferPromotion(campaign: MetaAdCampaignRow): Promise<MetaAdCampaignRow> {
    if (!campaign.offerPercent || campaign.promotionId || campaign.vertical !== 'agenda') return campaign;
    const code = `ANUNCIO${campaign.id.replace(/-/g, '').slice(0, 5).toUpperCase()}`;
    const endsAt = new Date(Date.now() + (campaign.durationDays + 14) * 86_400_000);
    const [promotion] = await db.insert(agendaPromotions).values({
        professionalId: campaign.targetId,
        code,
        label: `${campaign.offerPercent}% desde tu anuncio`,
        description: 'Creado automáticamente para la campaña en Instagram y Facebook.',
        discountType: 'percent',
        discountValue: String(campaign.offerPercent),
        appliesTo: campaign.serviceId ? 'services' : 'all',
        serviceIds: campaign.serviceId ? [campaign.serviceId] : [],
        startsAt: new Date(),
        endsAt,
        isActive: true,
    }).onConflictDoNothing().returning({ id: agendaPromotions.id });
    if (!promotion) return campaign;
    const destination = new URL(campaign.destinationUrl);
    destination.searchParams.set('codigo', code);
    const [updated] = await db.update(metaAdCampaigns)
        .set({ promotionId: promotion.id, destinationUrl: destination.toString(), updatedAt: new Date() })
        .where(eq(metaAdCampaigns.id, campaign.id))
        .returning();
    return updated ?? campaign;
}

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
    if (paid.creditAppliedClp > 0) {
        await addMetaAdCredit({ userId, campaignId: paid.id, amountClp: -paid.creditAppliedClp, reason: 'used', note: 'Saldo usado en esta campaña' });
    }
    await createMetaAdOfferPromotion(paid).catch((error) => console.error('[meta-ads] no se pudo crear el cupón de la oferta', paid.id, error));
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
        console.error(`[meta-ads] ALERTA: falló la publicación de ${campaignId}; se devolvió como saldo: ${message}`);
        if (failed) await settleMetaAdCampaign(failed, 'failed');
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
            or(
                inArray(metaAdCampaigns.status, ['in_review', 'active', 'paused']),
                and(eq(metaAdCampaigns.status, 'completed'), isNull(metaAdCampaigns.settledAt)),
            ),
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
            const fresh = { ...campaign, status: nextStatus, spendClp: snapshot.spendClp, impressions: snapshot.impressions, clicks: snapshot.clicks };
            if (nextStatus === 'rejected' && campaign.status !== 'rejected') {
                console.error(`[meta-ads] Meta rechazó el anuncio de ${campaign.id}; se devuelve como saldo`);
                await settleMetaAdCampaign(fresh, 'rejected');
            } else if (nextStatus === 'active' && !campaign.approvedEmailAt) {
                await db.update(metaAdCampaigns).set({ approvedEmailAt: new Date() }).where(eq(metaAdCampaigns.id, campaign.id));
                void sendMetaAdsEmail(campaign.userId, 'approved', { campaign: fresh }).catch((error) => console.warn('[meta-ads] correo aprobado', error));
            } else if (nextStatus === 'completed' && campaign.endAt && Date.now() - campaign.endAt.getTime() > 24 * 3_600_000) {
                // Meta tarda en cerrar el gasto: se liquida un día después de terminar.
                await settleMetaAdCampaign(fresh, 'completed');
            }
            synced += 1;
        } catch (error) {
            console.warn('[meta-ads] sync error', campaign.id, readableMetaError(error));
        }
    }
    return { synced, launched };
}

/** Cierra la campaña una sola vez: devuelve saldo si corresponde y avisa por correo. */
export async function settleMetaAdCampaign(campaign: MetaAdCampaignRow, outcome: 'completed' | 'rejected' | 'failed'): Promise<void> {
    const [claimed] = await db.update(metaAdCampaigns)
        .set({ settledAt: new Date(), updatedAt: new Date() })
        .where(and(eq(metaAdCampaigns.id, campaign.id), isNull(metaAdCampaigns.settledAt)))
        .returning({ id: metaAdCampaigns.id });
    if (!claimed) return;
    const credit = outcome === 'completed' ? unspentMetaAdCredit(campaign) : campaign.chargeClp;
    if (credit > 0) {
        await addMetaAdCredit({
            userId: campaign.userId,
            campaignId: campaign.id,
            amountClp: credit,
            reason: outcome === 'completed' ? 'unspent' : outcome,
            note: outcome === 'completed' ? 'Presupuesto que Meta no alcanzó a gastar' : outcome === 'rejected' ? 'Anuncio rechazado por Meta' : 'No se pudo publicar el anuncio',
        });
    }
    const results = campaign.vertical === 'agenda' ? (await countAgendaBookingsByCampaign([campaign.id])).get(campaign.id) : undefined;
    void sendMetaAdsEmail(campaign.userId, outcome === 'completed' ? 'results' : outcome, { campaign, creditClp: credit, bookings: results?.bookings ?? 0, bookedAmountClp: results?.amountClp ?? 0 })
        .catch((error) => console.warn('[meta-ads] correo de cierre', error));
}

// ── SimpleAdmin ─────────────────────────────────────────────────────────────

export async function listMetaAdCampaignsForAdmin(): Promise<{
    campaigns: Array<MetaAdCampaignRow & { bookings: number; bookedAmountClp: number }>;
    totals: { chargedClp: number; budgetClp: number; feeClp: number; vatClp: number; spendClp: number; creditOutstandingClp: number };
}> {
    const rows = await db.select().from(metaAdCampaigns)
        .where(sql`${metaAdCampaigns.status} <> 'draft'`)
        .orderBy(desc(metaAdCampaigns.createdAt))
        .limit(300);
    const results = await countAgendaBookingsByCampaign(rows.map((row) => row.id));
    const paid = rows.filter((row) => row.paymentStatus === 'paid');
    const [credit] = await db.select({ total: sql<number>`coalesce(sum(${metaAdCredits.amountClp}), 0)::int` }).from(metaAdCredits);
    return {
        campaigns: rows.map((row) => ({ ...row, bookings: results.get(row.id)?.bookings ?? 0, bookedAmountClp: results.get(row.id)?.amountClp ?? 0 })),
        totals: {
            chargedClp: paid.reduce((sum, row) => sum + row.chargeClp - row.creditAppliedClp, 0),
            budgetClp: paid.reduce((sum, row) => sum + row.budgetClp, 0),
            feeClp: paid.reduce((sum, row) => sum + row.feeClp, 0),
            vatClp: paid.reduce((sum, row) => sum + row.vatClp, 0),
            spendClp: paid.reduce((sum, row) => sum + row.spendClp, 0),
            creditOutstandingClp: Number(credit?.total ?? 0),
        },
    };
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
