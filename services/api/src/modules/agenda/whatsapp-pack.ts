import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { AGENDA_PRICING } from '@simple/utils';
import { db } from '../../db/index.js';
import { agendaNotificationEvents, agendaProfessionalProfiles } from '../../db/schema.js';

const PREFIX = 'wa-pack';
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const REFERENCE = new RegExp(`^${PREFIX}:(${UUID}):${UUID}$`, 'i');

export function createWhatsappPackReference(profileId: string): string {
    return `${PREFIX}:${profileId}:${randomUUID()}`;
}

/** Perfil dueño de la recarga, o null si la referencia es de otra compra. */
export function parseWhatsappPackReference(reference: unknown): string | null {
    return typeof reference === 'string' ? REFERENCE.exec(reference)?.[1]?.toLowerCase() ?? null : null;
}

/**
 * Suma la recarga una sola vez por pago. La llaman el aviso de Mercado Pago y la vuelta a la pantalla,
 * que pueden llegar a la vez: el bloqueo del perfil evita acreditar dos veces.
 */
export async function creditWhatsappPack(input: { profileId: string; paymentId: string }): Promise<'credited' | 'already' | 'not_found'> {
    return db.transaction(async (tx) => {
        const [profile] = await tx.select({ id: agendaProfessionalProfiles.id })
            .from(agendaProfessionalProfiles)
            .where(eq(agendaProfessionalProfiles.id, input.profileId))
            .for('update');
        if (!profile) return 'not_found';

        const [existing] = await tx.select({ id: agendaNotificationEvents.id })
            .from(agendaNotificationEvents)
            .where(and(
                eq(agendaNotificationEvents.professionalId, profile.id),
                eq(agendaNotificationEvents.eventType, 'whatsapp_pack_purchase'),
                sql`${agendaNotificationEvents.payload}->>'paymentId' = ${input.paymentId}`,
            ))
            .limit(1);
        if (existing) return 'already';

        await tx.update(agendaProfessionalProfiles)
            .set({
                whatsappExtraCredits: sql`${agendaProfessionalProfiles.whatsappExtraCredits} + ${AGENDA_PRICING.whatsappPackSize}`,
                updatedAt: new Date(),
            })
            .where(eq(agendaProfessionalProfiles.id, profile.id));
        // Canal propio: con 'whatsapp' la compra contaría como un mensaje enviado.
        await tx.insert(agendaNotificationEvents).values({
            professionalId: profile.id,
            channel: 'payment',
            eventType: 'whatsapp_pack_purchase',
            status: 'sent',
            payload: { paymentId: input.paymentId, creditsAdded: AGENDA_PRICING.whatsappPackSize },
        });
        return 'credited';
    });
}
