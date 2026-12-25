import { ensureEmailLogoCache } from '../../../lib/email-brand-logo.js';
import { getEmailBrandProfile } from '../../../lib/email-brand.js';
import { buildActionEmailPackage, buildActionEmailText, escapeHtml } from '../../../lib/email-template.js';
import { getMercadoPagoOperatorAppOrigin } from '../../mercadopago/operator-oauth.js';
import type { SendReceiptMail } from '../fiscal/public.js';
import type { PublicReservationDto } from './reservations.js';

/** Confirmación de la reserva. Es una cortesía: si falla, la reserva sigue en pie. */
export async function emailReservation(send: SendReceiptMail, reservation: PublicReservationDto, email: string): Promise<void> {
    const { location, status } = reservation;
    const brand = getEmailBrandProfile('https://simpleresto.app');
    await ensureEmailLogoCache();
    const when = new Intl.DateTimeFormat('es-CL', { dateStyle: 'full', timeStyle: 'short', timeZone: location.timezone }).format(new Date(reservation.startsAt));
    const headline = status === 'pending' ? `Recibimos tu solicitud en ${location.name}` : `Tu reserva en ${location.name}`;
    const body = `${when}, ${reservation.partySize} ${reservation.partySize === 1 ? 'persona' : 'personas'}.${status === 'pending' ? ' El local la confirmará pronto.' : ' Si cambian tus planes, cancélala desde el enlace.'}`;
    const actionUrl = `${getMercadoPagoOperatorAppOrigin('resto').replace(/\/$/, '')}/${location.slug}/reserva/${reservation.token}`;
    const footnote = `La envió ${location.name} con SimpleResto.`;
    const mail = buildActionEmailPackage({ brand, preheader: body, eyebrow: 'Reserva', headline, bodyHtml: `<p style="margin:0 0 12px 0;">${escapeHtml(body)}</p>`, buttonLabel: 'Ver reserva', actionUrl, footnote });
    await send({ to: email, subject: headline, html: mail.html, text: buildActionEmailText({ appName: brand.appName, headline, body, buttonLabel: 'Ver reserva', actionUrl, footnote, supportEmail: brand.supportEmail }), attachments: mail.attachments });
}
