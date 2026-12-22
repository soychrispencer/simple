import { formatClp, formatEventDate } from '@/lib/format';
import { loadPublicEvents, SITE_URL } from '@/lib/public-server';

export const dynamic = 'force-dynamic';

/** Resumen en texto para asistentes de IA que ayudan a encontrar eventos. */
export async function GET() {
    const events = await loadPublicEvents();
    const body = [
        '# SimpleTickets',
        '> Venta de entradas en Chile sin cargo por servicio. Los precios publicados son los finales.',
        '',
        `Conexión MCP de solo lectura (buscar eventos y ver detalles): ${SITE_URL}/api/public/tickets/mcp`,
        '',
        '## Próximos eventos',
        ...events.slice(0, 50).map((e) => {
            const prices = e.ticketTypes.map((t) => t.price);
            const from = prices.length ? Math.min(...prices) : 0;
            return `- [${e.title.replace(/[[\]\n]/g, ' ')}](${SITE_URL}/evento/${e.slug}): ${formatEventDate(e.startsAt, e.timezone)}, ${e.venueName}${e.venueCommune ? `, ${e.venueCommune}` : ''}. ${from ? `Desde ${formatClp(from)}` : 'Gratis'}`;
        }),
    ].join('\n');
    return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
}
