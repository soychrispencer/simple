import { z } from 'zod';
import { defineEvent } from '../../platform/domain/events.js';

/** Clientes y reservas. Sin nombre ni teléfono: los eventos se guardan y los datos personales deben poder borrarse. */
export const customerSavedV1 = defineEvent('customer.saved', 1, 'customer', z.object({ created: z.boolean(), source: z.enum(['guest', 'staff', 'whatsapp']) }));
export const customerDeletedV1 = defineEvent('customer.deleted', 1, 'customer', z.object({}));
export const pointsAdjustedV1 = defineEvent('customer.points_adjusted', 1, 'customer', z.object({ points: z.number().int(), balance: z.number().int(), reason: z.string() }));
export const orderCustomerSetV1 = defineEvent('order.customer_set', 1, 'order', z.object({ customerId: z.string().nullable() }));
export const couponCreatedV1 = defineEvent('coupon.created', 1, 'coupon', z.object({ code: z.string(), kind: z.enum(['percent', 'amount']), value: z.number().int() }));
/** `label`: el asunto. */
export const campaignCreatedV1 = defineEvent('campaign.created', 1, 'campaign', z.object({ label: z.string(), segment: z.string(), recipients: z.number().int().positive() }));
export const campaignCancelledV1 = defineEvent('campaign.cancelled', 1, 'campaign', z.object({ label: z.string(), pending: z.number().int().min(0) }));
export const customerUnsubscribedV1 = defineEvent('customer.unsubscribed', 1, 'customer', z.object({ campaignId: z.string() }));
export const couponToggledV1 = defineEvent('coupon.toggled', 1, 'coupon', z.object({ active: z.boolean() }));
export const giftCardIssuedV1 = defineEvent('gift_card.issued', 1, 'gift_card', z.object({ amountMinor: z.number().int(), currency: z.string().length(3), saleMethod: z.string() }));
export const giftCardVoidedV1 = defineEvent('gift_card.voided', 1, 'gift_card', z.object({ balanceMinor: z.number().int() }));
const status = z.enum(['pending', 'confirmed', 'seated', 'completed', 'cancelled', 'no_show']);
export const reservationCreatedV1 = defineEvent('reservation.created', 1, 'reservation', z.object({ kind: z.enum(['booking', 'waitlist']), partySize: z.number().int(), startsAt: z.string(), status, source: z.string() }));
export const reservationUpdatedV1 = defineEvent('reservation.updated', 1, 'reservation', z.object({ fields: z.array(z.string()) }));
export const reservationStatusChangedV1 = defineEvent('reservation.status_changed', 1, 'reservation', z.object({ from: status, to: status }));
export const reservationNotifiedV1 = defineEvent('reservation.notified', 1, 'reservation', z.object({}));
export const feedbackReceivedV1 = defineEvent('feedback.received', 1, 'order', z.object({ rating: z.number().int().min(1).max(5) }));
