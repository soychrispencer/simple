import type { metaAdCampaigns } from '../../db/schema.js';

type Campaign = typeof metaAdCampaigns.$inferSelect;
export type MetaAdsEmailKind = 'approved' | 'rejected' | 'failed' | 'results';

const clp = (value: number) => new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(value);

/** Arma el correo de cada momento de la campaña. */
export function buildMetaAdsEmail(kind: MetaAdsEmailKind, data: { campaign: Campaign; creditClp?: number; bookings?: number; bookedAmountClp?: number }) {
    const { campaign } = data;
    const credit = data.creditClp ?? 0;
    const creditLine = credit > 0 ? ` Te dejamos ${clp(credit)} de saldo a favor para tu próxima campaña (si prefieres que te lo devolvamos, responde este correo).` : '';
    const repeatPath = `/panel/publicidad?repetir=${campaign.id}`;
    const channels = campaign.channels ?? ['meta'];
    const where = channels.map((channel) => (channel === 'google' ? 'Google' : 'Instagram y Facebook')).join(' y en ');
    switch (kind) {
        case 'approved':
            return {
                subject: 'Tu anuncio ya se está mostrando',
                headline: 'Tu anuncio fue aprobado',
                body: `«${campaign.headline}» ya aparece en ${where}. Te avisaremos cuando termine con el resumen de resultados; mientras tanto puedes verlos en tu panel.`,
                buttonLabel: 'Ver resultados',
                panelPath: '/panel/publicidad',
            };
        case 'rejected':
            return {
                subject: 'Tu anuncio no fue aprobado',
                headline: 'Tu anuncio no fue aprobado',
                body: `Rechazaron «${campaign.headline}». Suele pasar cuando el texto o la imagen hablan de la salud o condición de quien lo lee, o prometen resultados.${creditLine} Puedes ajustar el anuncio y volver a publicarlo.`,
                buttonLabel: 'Ajustar y publicar',
                panelPath: repeatPath,
            };
        case 'failed':
            return {
                subject: 'No pudimos publicar tu anuncio',
                headline: 'Tu anuncio no se publicó',
                body: `Tuvimos un problema al publicar «${campaign.headline}» en ${where}.${creditLine} Ya lo estamos revisando.`,
                buttonLabel: 'Ir a Publicidad',
                panelPath: '/panel/publicidad',
            };
        case 'results': {
            const bookings = data.bookings ?? 0;
            const spend = Math.max(0, campaign.spendClp);
            const resultLine = bookings > 0
                ? `Invertiste ${clp(spend)} y te trajo ${bookings} ${bookings === 1 ? 'reserva' : 'reservas'}${data.bookedAmountClp ? ` por ${clp(data.bookedAmountClp)}` : ''}. Cada reserva te costó ${clp(Math.round(spend / bookings))}.`
                : `Invertiste ${clp(spend)}: ${campaign.clicks.toLocaleString('es-CL')} personas visitaron tu página, aunque esta vez ninguna reservó desde el anuncio.`;
            return {
                subject: 'Terminó tu campaña: estos son los resultados',
                headline: 'Resultados de tu campaña',
                body: `${resultLine} Lo vieron ${campaign.impressions.toLocaleString('es-CL')} veces.${creditLine}`,
                buttonLabel: 'Repetir campaña',
                panelPath: repeatPath,
            };
        }
    }
}

export async function sendMetaAdsEmail(userId: string, kind: MetaAdsEmailKind, data: Parameters<typeof buildMetaAdsEmail>[1]): Promise<void> {
    if (data.campaign.vertical !== 'agenda') return;
    const { sendAgendaAdsEmailForUser } = await import('../../lib/agenda-email.js');
    await sendAgendaAdsEmailForUser(userId, buildMetaAdsEmail(kind, data));
}
