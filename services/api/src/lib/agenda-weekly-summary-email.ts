import { isProduction } from '../env.js';
import { getEmailBrandProfile } from './email-brand.js';
import { ensureEmailLogoCache } from './email-brand-logo.js';
import { buildActionEmailPackage, buildActionEmailText, escapeHtml } from './email-template.js';
import { getUserNotificationPrefs, shouldSendAgendaEmail } from './user-notification-prefs.js';
import { logUserNotificationDelivery } from './user-notification-log.js';
import { formatAuthFromAddress, getAuthMailerTransporter } from './auth-email.js';
import type { WeeklySummary } from '../modules/agenda/month-goal.js';

type SummaryProfile = { userId: string | null; timezone: string | null; displayName: string | null };

const clp = (amount: number) => new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(amount);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function weekLabel(summary: WeeklySummary, timezone: string | null): string {
    const fmt = new Intl.DateTimeFormat('es-CL', { timeZone: timezone || 'America/Santiago', day: 'numeric', month: 'short' });
    return `del ${fmt.format(new Date(summary.weekStart))} al ${fmt.format(new Date(summary.weekEnd))}`;
}

/** Líneas del resumen (texto plano); el HTML las arma en una tabla simple. */
export function weeklySummaryLines(summary: WeeklySummary): { lastWeek: [string, string][]; thisWeek: [string, string][]; goal: string | null } {
    const lastWeek: [string, string][] = [
        ['Citas atendidas', String(summary.attended)],
        ['No asistieron', String(summary.noShows)],
        ['Canceladas', String(summary.cancelled)],
        ['Personas nuevas en tu lista', String(summary.newClients)],
    ];
    if (summary.revenue !== null) lastWeek.push(['Cobrado', clp(summary.revenue)]);
    if (summary.reviews.count > 0) {
        lastWeek.push(['Encuestas respondidas', `${summary.reviews.count}${summary.reviews.average !== null ? ` · nota ${summary.reviews.average.toLocaleString('es-CL')} de 10` : ''}`]);
    }
    const thisWeek: [string, string][] = [['Citas agendadas', String(summary.upcoming)]];
    if (summary.toConfirm > 0) thisWeek.push(['Por confirmar', String(summary.toConfirm)]);

    let goal: string | null = null;
    const g = summary.goal;
    if (g && !g.locked) {
        const pct = Math.min(999, Math.round((g.current / g.target) * 100));
        const left = g.daysInMonth - g.day;
        if (g.kind === 'revenue') {
            goal = `Llevas ${clp(g.current)} de ${clp(g.target)} (${pct} %).`;
            if (g.current < g.target && g.scheduled > 0) goal += ` Con las citas agendadas que faltan sumarías ${clp(g.current + g.scheduled)}.`;
        } else {
            goal = `Llevas ${plural(g.current, 'cita', 'citas')} de ${g.target} (${pct} %).`;
        }
        goal += g.current >= g.target ? ' ¡Ya cumpliste tu meta!' : ` Quedan ${plural(left, 'día', 'días')} del mes.`;
    }
    return { lastWeek, thisWeek, goal };
}

function tableHtml(title: string, rows: [string, string][]): string {
    const body = rows.map(([label, value]) => (
        `<tr><td style="padding:6px 0;border-bottom:1px solid #eeeeee;color:#525252;">${escapeHtml(label)}</td>`
        + `<td style="padding:6px 0;border-bottom:1px solid #eeeeee;text-align:right;font-weight:600;color:#171717;">${escapeHtml(value)}</td></tr>`
    )).join('');
    return `<p style="margin:16px 0 4px;font-size:13px;font-weight:700;color:#171717;">${escapeHtml(title)}</p>`
        + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px;">${body}</table>`;
}

/**
 * Resumen semanal al profesional. Respeta su preferencia de correos de agenda;
 * el resumen se apaga en Configuración › Avisos.
 */
export async function sendAgendaWeeklySummaryEmail(
    profile: SummaryProfile,
    summary: WeeklySummary,
): Promise<'sent' | 'skipped'> {
    if (!profile.userId) return 'skipped';
    const prefs = await getUserNotificationPrefs(profile.userId);
    if (!prefs?.email || !shouldSendAgendaEmail(prefs)) return 'skipped';

    const appUrl = (process.env.AGENDA_APP_URL ?? 'http://localhost:3004').replace(/\/$/, '');
    const range = weekLabel(summary, profile.timezone);
    const lines = weeklySummaryLines(summary);
    const subject = `Tu semana ${range}: ${plural(summary.attended, 'cita atendida', 'citas atendidas')}`;
    const headline = `Tu semana ${range}`;
    const firstName = profile.displayName?.split(' ')[0];
    const intro = `${firstName ? `Hola, ${firstName}. ` : ''}Así te fue en los últimos 7 días y lo que viene.`;
    const footnote = 'Te llega cada lunes. Puedes apagarlo en Configuración › Avisos de citas.';
    const actionUrl = `${appUrl}/panel`;

    const textBody = [
        intro,
        '',
        'Últimos 7 días',
        ...lines.lastWeek.map(([label, value]) => `- ${label}: ${value}`),
        '',
        'Próximos 7 días',
        ...lines.thisWeek.map(([label, value]) => `- ${label}: ${value}`),
        ...(lines.goal ? ['', `Meta del mes: ${lines.goal}`] : []),
    ].join('\n');

    const transporter = getAuthMailerTransporter();
    if (!transporter) {
        if (isProduction) throw new Error('Agenda email delivery is not configured');
        console.info(`[agenda-weekly-summary] (dev) ${subject} → ${prefs.email}\n${textBody}`);
        return 'sent';
    }
    const brand = getEmailBrandProfile(appUrl);
    await ensureEmailLogoCache();
    const bodyHtml = `<p style="margin:0;">${escapeHtml(intro)}</p>`
        + tableHtml('Últimos 7 días', lines.lastWeek)
        + tableHtml('Próximos 7 días', lines.thisWeek)
        + (lines.goal ? `<p style="margin:16px 0 0;font-size:14px;"><strong>Meta del mes:</strong> ${escapeHtml(lines.goal)}</p>` : '');
    const mail = buildActionEmailPackage({
        brand,
        preheader: lines.goal ?? intro,
        eyebrow: 'Resumen semanal',
        headline,
        bodyHtml,
        buttonLabel: 'Ver mi panel',
        actionUrl,
        footnote,
    });
    const info = await transporter.sendMail({
        from: formatAuthFromAddress(brand),
        to: prefs.email,
        subject: `SimpleAgenda: ${subject}`,
        text: buildActionEmailText({
            appName: brand.appName,
            headline,
            body: textBody,
            buttonLabel: 'Ver mi panel',
            actionUrl,
            footnote,
            supportEmail: brand.supportEmail,
        }),
        html: mail.html,
        attachments: mail.attachments,
    });
    if (info.rejected?.length) throw new Error(`Correo rechazado por el servidor SMTP: ${info.response ?? 'sin detalle'}`);
    await logUserNotificationDelivery(profile.userId, 'email', 'agenda_weekly_summary', subject);
    return 'sent';
}
