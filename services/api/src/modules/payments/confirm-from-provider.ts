import { logger } from '@simple/logger';
import type { PaymentsRouterDeps } from './router.js';
import type { BoostTargetType } from '../boost/types.js';

function asBoostTargetType(value: string): BoostTargetType {
    if (value === 'serenata_group' || value === 'operator_profile' || value === 'operator_product' || value === 'operator_service') {
        return value;
    }
    return 'listing';
}

export type ConfirmPaymentFromProviderInput = {
    userId: string;
    orderId: string;
    paymentReferenceId: string;
    providerPayload?: Record<string, unknown>;
};

export type ConfirmPaymentFromProviderResult =
    | { ok: true; status: string; order: unknown; extra?: Record<string, unknown> }
    | { ok: false; error: string; status?: number };

/**
 * Aplica el estado de un pago de Mercado Pago a una orden existente (checkout único).
 * Usado por POST /payments/confirm y por el webhook IPN.
 */
async function resolvePaymentOrderForConfirm(
    deps: PaymentsRouterDeps,
    userId: string,
    orderId: string,
): Promise<any | null> {
    const fromMap = [...deps.paymentOrdersByUser.values()]
        .flat()
        .find((item) => item.id === orderId && item.userId === userId);
    if (fromMap) return fromMap;

    if (!deps.loadPaymentOrderFromDb) return null;

    const loaded = await deps.loadPaymentOrderFromDb(orderId);
    if (!loaded || loaded.userId !== userId) return null;

    return deps.upsertPaymentOrder(loaded);
}

export async function confirmPaymentFromProvider(
    deps: PaymentsRouterDeps,
    input: ConfirmPaymentFromProviderInput,
): Promise<ConfirmPaymentFromProviderResult> {
    const order = await resolvePaymentOrderForConfirm(deps, input.userId, input.orderId);

    if (!order) {
        return { ok: false, error: 'Orden no encontrada', status: 404 };
    }

    if (order.kind === 'subscription') {
        return { ok: false, error: 'Use confirmación de preapproval para suscripciones.', status: 409 };
    }

    const paymentReferenceId = input.paymentReferenceId;
    if (!paymentReferenceId) {
        return { ok: false, error: 'Mercado Pago no devolvió un identificador de pago.', status: 400 };
    }

    if (
        order.providerReferenceId === paymentReferenceId
        && order.appliedAt
        && (order.status === 'approved' || order.status === 'authorized')
    ) {
        return { ok: true, status: order.status, order: deps.paymentOrderToResponse(order) };
    }

    const isDevApprovedPayment = paymentReferenceId === 'dev-approved' && process.env.NODE_ENV !== 'production';
    const providerPayload = isDevApprovedPayment
        ? { status: 'approved', external_reference: order.id }
        : (input.providerPayload ?? (await deps.getPaymentById(paymentReferenceId) as Record<string, unknown>));

    const providerStatus = String(providerPayload?.status ?? '');
    const externalReference = String(providerPayload?.external_reference ?? '');
    if (externalReference && externalReference !== order.id) {
        return { ok: false, error: 'La respuesta de Mercado Pago no coincide con esta orden.', status: 409 };
    }

    let nextOrder = await deps.updatePaymentOrder(input.userId, order.id, (current) => ({
        ...current,
        status: deps.parseMercadoPagoPaymentStatus(providerStatus),
        providerStatus,
        providerReferenceId: paymentReferenceId,
        updatedAt: Date.now(),
    })) ?? order;

    if ((nextOrder.status === 'approved' || nextOrder.status === 'authorized') && !nextOrder.appliedAt) {
        if (nextOrder.kind === 'meta_ads') {
            const metaAdsMeta = nextOrder.metadata.kind === 'meta_ads' ? nextOrder.metadata : null;
            if (!metaAdsMeta || !deps.metaAdsPayments) {
                return { ok: false, error: 'La orden no tiene datos de campaña válidos.', status: 409 };
            }
            // El monto pagado debe cubrir lo cobrado (presupuesto + servicio).
            const paidAmount = Number((providerPayload as Record<string, unknown> | null)?.transaction_amount ?? nextOrder.amount);
            if (!isDevApprovedPayment && Number.isFinite(paidAmount) && paidAmount + 1 < Number(nextOrder.amount)) {
                logger.error(`[payments] ALERTA: pago de publicidad ${nextOrder.id} menor al cobrado (${paidAmount} < ${nextOrder.amount})`);
                return { ok: false, error: 'El monto pagado no coincide con la campaña.', status: 409 };
            }
            const applied = await deps.metaAdsPayments.applyPaid(input.userId, metaAdsMeta.campaignId, nextOrder.id);
            if (!applied) {
                return { ok: false, error: 'Pago aprobado, pero no encontramos la campaña.', status: 409 };
            }
            nextOrder = await deps.updatePaymentOrder(input.userId, order.id, (current) => ({
                ...current,
                status: 'approved',
                providerStatus,
                providerReferenceId: paymentReferenceId,
                updatedAt: Date.now(),
                appliedAt: Date.now(),
                appliedResourceId: applied.id,
            })) ?? nextOrder;
            return { ok: true, status: nextOrder.status, order: deps.paymentOrderToResponse(nextOrder), extra: { metaAdCampaignId: applied.id } };
        }

        if (nextOrder.kind === 'serenata_booking') {
            const serenataMeta = nextOrder.metadata.kind === 'serenata_booking' ? nextOrder.metadata : null;
            if (!serenataMeta || !deps.serenataPayments) {
                return { ok: false, error: 'La orden no tiene metadata de serenata válida.', status: 409 };
            }
            const applied = await deps.serenataPayments.applyPaid(input.userId, serenataMeta.serenataId, nextOrder.id);
            if (!applied) {
                return { ok: false, error: 'Pago aprobado, pero no pudimos activar la serenata.', status: 409 };
            }
            nextOrder = await deps.updatePaymentOrder(input.userId, order.id, (current) => ({
                ...current,
                status: 'approved',
                providerStatus,
                providerReferenceId: paymentReferenceId,
                updatedAt: Date.now(),
                appliedAt: Date.now(),
                appliedResourceId: applied.item.id,
            })) ?? nextOrder;

            return {
                ok: true,
                status: nextOrder.status,
                order: deps.paymentOrderToResponse(nextOrder),
                extra: { serenata: applied.item, offersCount: applied.offersCount },
            };
        }

        if (nextOrder.kind === 'boost') {
            const boostMeta = nextOrder.metadata.kind === 'boost' ? nextOrder.metadata : null;
            if (!boostMeta) {
                return { ok: false, error: 'La orden no tiene metadata de impulso válida.', status: 409 };
            }

            const targetType = asBoostTargetType(
                (boostMeta as { targetType?: string }).targetType ?? deps.inferBoostTargetType?.(nextOrder.vertical) ?? 'listing',
            );
            const targetId = (boostMeta as { targetId?: string }).targetId ?? boostMeta.listingId;
            const target = deps.getBoostTargetById
                ? await deps.getBoostTargetById(nextOrder.vertical, targetType, targetId)
                : deps.getBoostListingById(nextOrder.vertical, boostMeta.listingId);
            if (!target) {
                return { ok: false, error: 'Pago aprobado, pero el recurso ya no existe.', status: 409 };
            }
            const plan = deps.getBoostPlans(nextOrder.vertical, boostMeta.section).find(
                (item: { id: string }) => item.id === boostMeta.planId,
            );
            if (!plan) {
                return { ok: false, error: 'Pago aprobado, pero el plan ya no está disponible.', status: 409 };
            }

            const boostAccountId = nextOrder.accountId
                ?? target.accountId
                ?? (deps.getPersonalAccountIdForUser
                    ? await deps.getPersonalAccountIdForUser(input.userId)
                    : await deps.getPrimaryAccountIdForUser(input.userId));
            const legacyPersonalOwnerUserId = boostAccountId
                && deps.isPersonalAccountForUser?.(input.userId, boostAccountId)
                ? input.userId
                : undefined;
            const created = deps.createBoostOrderRecord({
                userId: input.userId,
                accountId: boostAccountId,
                legacyPersonalOwnerUserId,
                vertical: nextOrder.vertical,
                target,
                section: boostMeta.section,
                plan,
            });
            if (!created.ok || !created.order) {
                return { ok: false, error: created.error ?? 'Pago aprobado, pero no pudimos activar el impulso.', status: 409 };
            }

            if (deps.insertBoostOrderRow) {
                await deps.insertBoostOrderRow(
                    created.order,
                    boostAccountId,
                );
            }

            nextOrder = await deps.updatePaymentOrder(input.userId, order.id, (current) => ({
                ...current,
                status: 'approved',
                providerStatus,
                providerReferenceId: paymentReferenceId,
                updatedAt: Date.now(),
                appliedAt: Date.now(),
                appliedResourceId: created.order?.id ?? null,
            })) ?? nextOrder;

            return {
                ok: true,
                status: nextOrder.status,
                order: deps.paymentOrderToResponse(nextOrder),
                extra: {
                    boostOrder: {
                        ...created.order,
                        sectionLabel: deps.sectionLabel(created.order.section),
                        listing: target,
                    },
                },
            };
        }

        if (nextOrder.kind === 'advertising') {
            const advertisingMeta = nextOrder.metadata.kind === 'advertising' ? nextOrder.metadata : null;
            if (!advertisingMeta) {
                return { ok: false, error: 'La orden no tiene metadata de publicidad válida.', status: 409 };
            }

            const accountId = order.accountId ?? null;
            const includeLegacyPersonal = Boolean(
                accountId && deps.isPersonalAccountForUser?.(input.userId, accountId),
            );
            const campaign = await deps.getAdCampaignRecordForUser(
                input.userId,
                advertisingMeta.campaignId,
                accountId,
                includeLegacyPersonal,
            );
            if (!campaign) {
                return { ok: false, error: 'Pago aprobado, pero la campaña ya no existe.', status: 409 };
            }

            const rows = await deps.db.update(deps.tables.adCampaigns).set({
                paymentStatus: 'paid',
                paidAt: new Date(),
                updatedAt: new Date(),
            }).where(deps.dbHelpers.and(
                deps.dbHelpers.eq(deps.tables.adCampaigns.id, campaign.id),
                campaign.accountId
                    ? deps.dbHelpers.eq(deps.tables.adCampaigns.accountId, campaign.accountId)
                    : deps.dbHelpers.and(
                        deps.dbHelpers.eq(deps.tables.adCampaigns.userId, input.userId),
                        deps.dbHelpers.isNull(deps.tables.adCampaigns.accountId),
                    ),
            )).returning();

            const normalizedCampaign = deps.normalizeAdCampaigns([deps.mapAdCampaignRow(rows[0])])[0];
            nextOrder = await deps.updatePaymentOrder(input.userId, order.id, (current) => ({
                ...current,
                status: 'approved',
                providerStatus,
                providerReferenceId: paymentReferenceId,
                updatedAt: Date.now(),
                appliedAt: Date.now(),
                appliedResourceId: normalizedCampaign.id,
            })) ?? nextOrder;

            return {
                ok: true,
                status: nextOrder.status,
                order: deps.paymentOrderToResponse(nextOrder),
                extra: { campaign: deps.adCampaignToResponse(normalizedCampaign) },
            };
        }

        nextOrder = await deps.updatePaymentOrder(input.userId, order.id, (current) => ({
            ...current,
            status: 'approved',
            providerStatus,
            providerReferenceId: paymentReferenceId,
            updatedAt: Date.now(),
            appliedAt: Date.now(),
            appliedResourceId: current.id,
        })) ?? nextOrder;
    }

    if (nextOrder.kind === 'advertising') {
        const advertisingMeta = nextOrder.metadata.kind === 'advertising' ? nextOrder.metadata : null;
        if (advertisingMeta) {
            const accountId = nextOrder.accountId ?? null;
            const includeLegacyPersonal = Boolean(
                accountId && deps.isPersonalAccountForUser?.(input.userId, accountId),
            );
            const campaign = await deps.getAdCampaignRecordForUser(
                input.userId,
                advertisingMeta.campaignId,
                accountId,
                includeLegacyPersonal,
            );
            if (campaign) {
                await deps.db.update(deps.tables.adCampaigns).set({
                    paymentStatus: deps.getAdPaymentStatusFromOrderStatus(nextOrder.status),
                    updatedAt: new Date(),
                }).where(deps.dbHelpers.and(
                    deps.dbHelpers.eq(deps.tables.adCampaigns.id, campaign.id),
                    campaign.accountId
                        ? deps.dbHelpers.eq(deps.tables.adCampaigns.accountId, campaign.accountId)
                        : deps.dbHelpers.and(
                            deps.dbHelpers.eq(deps.tables.adCampaigns.userId, input.userId),
                            deps.dbHelpers.isNull(deps.tables.adCampaigns.accountId),
                        ),
                ));
            }
        }
    }

    if ((nextOrder.status === 'rejected' || nextOrder.status === 'cancelled') && nextOrder.kind === 'serenata_booking') {
        const serenataMeta = nextOrder.metadata.kind === 'serenata_booking' ? nextOrder.metadata : null;
        if (serenataMeta && deps.serenataPayments) {
            await deps.serenataPayments.markFailed(input.userId, serenataMeta.serenataId);
        }
    }

    return { ok: true, status: nextOrder.status, order: deps.paymentOrderToResponse(nextOrder) };
}

export function findPaymentOrderByExternalReference(
    paymentOrdersByUser: Map<string, { id: string; userId: string }[]>,
    orderId: string,
): { userId: string; order: { id: string; userId: string } } | null {
    for (const [userId, orders] of paymentOrdersByUser.entries()) {
        const order = orders.find((item) => item.id === orderId);
        if (order) return { userId, order };
    }
    return null;
}
