/**
 * Avisos automáticos de SimpleAgenda (etapa 4b):
 * - encuesta después de la cita (sale sola X horas después de que termina);
 * - mensajes por segmento: cumpleaños, cliente sin volver y pack por terminar.
 * Hoy salen por correo; WhatsApp se suma cuando la conexión esté aprobada.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { and, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    agendaAppointments,
    agendaAutoMessageSends,
    agendaClientPacks,
    agendaClients,
    agendaNpsResponses,
    agendaProfessionalProfiles,
    type AgendaAutoMessageKind,
    type AgendaAutoMessagesConfig,
} from '../../db/schema.js';
import { env } from '../../env.js';
import { logNotification } from '../../lib/audit.js';
import { sendAppointmentReviewEmail } from '../../lib/auth-email.js';
import { sendAgendaAutoMessageEmail } from '../../lib/agenda-auto-message-email.js';
import { hasAgendaProPlusAccess, isFreePlan } from './plan-limits.js';
import { createEnsureNpsForAppointment } from './runtime-support.js';

export const AUTO_MESSAGE_KINDS: AgendaAutoMessageKind[] = ['birthday', 'winback', 'packEnding'];
export const SURVEY_DELAY_OPTIONS = [1, 2, 4, 24] as const;
export const WINBACK_DAY_OPTIONS = [30, 45, 60, 90, 120, 180] as const;
const AUTO_MESSAGE_TEXT_MAX = 600;
/** Cliente sin volver: se escribe una sola vez, dentro de estos días después del plazo. */
const WINBACK_SEND_WINDOW_DAYS = 14;
/** Hora local en que pueden salir los mensajes por segmento. */
const AUTO_MESSAGE_LOCAL_HOURS = { from: 10, until: 20 };

export const AUTO_MESSAGE_DEFAULT_TEXTS: Record<AgendaAutoMessageKind, string> = {
    birthday: '¡Feliz cumpleaños, {nombre}! Te deseo un gran día. Un abrazo, {profesional}.',
    winback: 'Hola {nombre}, hace un tiempo que no nos vemos. Si quieres retomar, puedes reservar tu próxima hora cuando te acomode. Saludos, {profesional}.',
    packEnding: 'Hola {nombre}, a tu pack «{pack}» le queda {sesiones}. Si quieres seguir, puedes reservar o renovar cuando quieras. Saludos, {profesional}.',
};

export type NormalizedAutoMessages = {
    birthday: { enabled: boolean; text: string };
    winback: { enabled: boolean; days: number; text: string };
    packEnding: { enabled: boolean; text: string };
};

function cleanText(value: unknown, fallback: string): string {
    if (typeof value !== 'string') return fallback;
    const trimmed = value.trim().slice(0, AUTO_MESSAGE_TEXT_MAX);
    return trimmed || fallback;
}

export function normalizeAutoMessages(raw: AgendaAutoMessagesConfig | null | undefined): NormalizedAutoMessages {
    const config = raw ?? {};
    const days = Number(config.winback?.days);
    return {
        birthday: { enabled: config.birthday?.enabled === true, text: cleanText(config.birthday?.text, AUTO_MESSAGE_DEFAULT_TEXTS.birthday) },
        winback: {
            enabled: config.winback?.enabled === true,
            days: (WINBACK_DAY_OPTIONS as readonly number[]).includes(days) ? days : 60,
            text: cleanText(config.winback?.text, AUTO_MESSAGE_DEFAULT_TEXTS.winback),
        },
        packEnding: { enabled: config.packEnding?.enabled === true, text: cleanText(config.packEnding?.text, AUTO_MESSAGE_DEFAULT_TEXTS.packEnding) },
    };
}

/** Valida los ajustes de avisos que llegan en PATCH /profile. Devuelve solo lo que vino. */
export function parseAutoNoticesPatch(body: Record<string, unknown>, current: AgendaAutoMessagesConfig | null | undefined): { updates: Record<string, unknown>; error?: string } {
    const updates: Record<string, unknown> = {};
    for (const key of ['reminder24hEnabled', 'reminder30minEnabled', 'surveyAutoEnabled'] as const) {
        if (key in body) {
            if (typeof body[key] !== 'boolean') return { updates, error: 'Ajuste de avisos inválido.' };
            updates[key] = body[key];
        }
    }
    if ('surveyDelayHours' in body) {
        const hours = Number(body.surveyDelayHours);
        if (!(SURVEY_DELAY_OPTIONS as readonly number[]).includes(hours)) return { updates, error: 'Elige cuándo sale la encuesta.' };
        updates.surveyDelayHours = hours;
    }
    if ('autoMessages' in body) {
        const incoming = body.autoMessages;
        if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return { updates, error: 'Mensajes automáticos inválidos.' };
        const merged = normalizeAutoMessages(current);
        const raw = incoming as Record<string, Record<string, unknown> | undefined>;
        for (const kind of AUTO_MESSAGE_KINDS) {
            const patch = raw[kind];
            if (!patch || typeof patch !== 'object') continue;
            if ('enabled' in patch) merged[kind].enabled = patch.enabled === true;
            if ('text' in patch) {
                if (typeof patch.text !== 'string' || !patch.text.trim()) return { updates, error: 'El mensaje no puede quedar vacío.' };
                if (patch.text.trim().length > AUTO_MESSAGE_TEXT_MAX) return { updates, error: `El mensaje puede tener hasta ${AUTO_MESSAGE_TEXT_MAX} caracteres.` };
                merged[kind].text = patch.text.trim();
            }
            if (kind === 'winback' && 'days' in patch) {
                const days = Number(patch.days);
                if (!(WINBACK_DAY_OPTIONS as readonly number[]).includes(days)) return { updates, error: 'Elige después de cuántos días escribir.' };
                merged.winback.days = days;
            }
        }
        updates.autoMessages = merged;
    }
    return { updates };
}

// ── Baja de mensajes automáticos ─────────────────────────────────────────────

function unsubscribeSecret(): string {
    return env.SESSION_SECRET || 'simple_local_dev_secret_change_me';
}

function signUnsubscribe(clientId: string): string {
    return createHmac('sha256', unsubscribeSecret()).update(`agenda-auto-message-unsubscribe:${clientId}`).digest('base64url').slice(0, 32);
}

export function buildAutoMessageUnsubscribeToken(clientId: string): string {
    return `${Buffer.from(clientId).toString('base64url')}.${signUnsubscribe(clientId)}`;
}

export function verifyAutoMessageUnsubscribeToken(token: string): string | null {
    const [encoded, signature, ...rest] = String(token ?? '').split('.');
    if (!encoded || !signature || rest.length > 0) return null;
    let clientId: string;
    try {
        clientId = Buffer.from(encoded, 'base64url').toString('utf8');
    } catch {
        return null;
    }
    if (!/^[0-9a-f-]{36}$/i.test(clientId)) return null;
    const expected = Buffer.from(signUnsubscribe(clientId));
    const supplied = Buffer.from(signature);
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;
    return clientId;
}

// ── Utilidades ───────────────────────────────────────────────────────────────

function agendaAppUrl(): string {
    return ((typeof process.env.AGENDA_APP_URL === 'string' && process.env.AGENDA_APP_URL.trim()) || 'https://simpleagenda.app').replace(/\/$/, '');
}

function publicUrls(profile: typeof agendaProfessionalProfiles.$inferSelect): { baseUrl: string; bookingUrl: string } {
    const hasDomain = Boolean(profile.customDomain && profile.customDomainStatus === 'verified' && hasAgendaProPlusAccess(profile));
    const baseUrl = hasDomain ? `https://${profile.customDomain}` : agendaAppUrl();
    return { baseUrl, bookingUrl: hasDomain ? baseUrl : `${baseUrl}/${encodeURIComponent(profile.slug)}` };
}

function localParts(date: Date, timezone: string): { year: number; month: number; day: number; hour: number } {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone || 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
    }).formatToParts(date);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour') };
}

export function fillAutoMessageText(text: string, values: Record<string, string>): string {
    return text.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? values[key] : match));
}

const ensureNps = createEnsureNpsForAppointment({ db, agendaNpsResponses });

// ── Encuesta después de la cita ──────────────────────────────────────────────

/** Encuesta de una cita: crea el enlace y manda el correo una sola vez. */
export async function sendAppointmentSurvey(
    profile: typeof agendaProfessionalProfiles.$inferSelect,
    appointment: typeof agendaAppointments.$inferSelect,
): Promise<boolean> {
    if (!appointment.clientEmail) return false;
    // Se marca antes de enviar: si dos procesos compiten, solo uno la manda.
    const [claimed] = await db.update(agendaAppointments)
        .set({ surveySentAt: new Date() })
        .where(and(eq(agendaAppointments.id, appointment.id), isNull(agendaAppointments.surveySentAt)))
        .returning({ id: agendaAppointments.id });
    if (!claimed) return false;
    try {
        const nps = await ensureNps(profile.id, appointment.id, appointment.clientId);
        if (!nps?.token) return false;
        const sent = await sendAppointmentReviewEmail(appointment.clientEmail, {
            clientName: appointment.clientName ?? 'Paciente',
            professionalName: profile.displayName ?? 'tu profesional',
            reviewUrl: `${publicUrls(profile).baseUrl}/nps/${nps.token}`,
        });
        await logNotification({
            professionalId: profile.id,
            appointmentId: appointment.id,
            clientId: appointment.clientId,
            channel: 'email',
            eventType: 'survey',
            recipient: appointment.clientEmail,
            status: sent ? 'sent' : 'skipped',
        });
        return sent;
    } catch (error) {
        await logNotification({
            professionalId: profile.id,
            appointmentId: appointment.id,
            clientId: appointment.clientId,
            channel: 'email',
            eventType: 'survey',
            recipient: appointment.clientEmail,
            status: 'failed',
            errorMessage: error instanceof Error ? error.message : String(error),
        });
        return false;
    }
}

/** Encuestas pendientes: citas que terminaron hace más de X horas (y no más de un día después). */
export async function sendDueAppointmentSurveys(now = new Date()): Promise<number> {
    const maxDelay = Math.max(...SURVEY_DELAY_OPTIONS);
    const rows = await db.select({ appointment: agendaAppointments, profile: agendaProfessionalProfiles })
        .from(agendaAppointments)
        .innerJoin(agendaProfessionalProfiles, eq(agendaAppointments.professionalId, agendaProfessionalProfiles.id))
        .where(and(
            eq(agendaProfessionalProfiles.surveyAutoEnabled, true),
            inArray(agendaAppointments.status, ['confirmed', 'completed']),
            isNull(agendaAppointments.surveySentAt),
            sql`${agendaAppointments.clientEmail} IS NOT NULL AND ${agendaAppointments.clientEmail} <> ''`,
            lte(agendaAppointments.endsAt, new Date(now.getTime() - 60 * 60_000)),
            gte(agendaAppointments.endsAt, new Date(now.getTime() - (maxDelay + 24) * 60 * 60_000)),
        ))
        .limit(200);
    let sent = 0;
    for (const { appointment, profile } of rows) {
        if (isFreePlan(profile)) continue;
        const delayMs = (profile.surveyDelayHours ?? 2) * 60 * 60_000;
        const endedAt = appointment.endsAt.getTime();
        if (now.getTime() - endedAt < delayMs) continue;
        if (now.getTime() - endedAt > delayMs + 24 * 60 * 60_000) continue;
        if (await sendAppointmentSurvey(profile, appointment)) sent += 1;
    }
    return sent;
}

// ── Mensajes por segmento ────────────────────────────────────────────────────

type Candidate = {
    client: typeof agendaClients.$inferSelect;
    kind: AgendaAutoMessageKind;
    refKey: string;
    values: Record<string, string>;
};

async function birthdayCandidates(profile: typeof agendaProfessionalProfiles.$inferSelect, now: Date): Promise<Candidate[]> {
    const local = localParts(now, profile.timezone);
    const monthDay = `${String(local.month).padStart(2, '0')}-${String(local.day).padStart(2, '0')}`;
    const clients = await db.select().from(agendaClients).where(and(
        eq(agendaClients.professionalId, profile.id),
        sql`right(${agendaClients.dateOfBirth}, 5) = ${monthDay}`,
    ));
    return clients.map((client) => ({ client, kind: 'birthday' as const, refKey: String(local.year), values: {} }));
}

/** Fecha como texto para SQL crudo (postgres.js no acepta Date en sql``). */
function ts(date: Date) {
    return sql`${date.toISOString()}::timestamp`;
}

async function winbackCandidates(profile: typeof agendaProfessionalProfiles.$inferSelect, days: number, now: Date): Promise<Candidate[]> {
    const rows = await db.execute(sql`
        SELECT c.id AS client_id, last.id AS appointment_id
        FROM agenda_clients c
        JOIN LATERAL (
            SELECT a.id, a.starts_at FROM agenda_appointments a
            WHERE a.professional_id = c.professional_id AND a.client_id = c.id
              AND a.status IN ('confirmed', 'completed') AND a.starts_at < ${ts(now)}
            ORDER BY a.starts_at DESC LIMIT 1
        ) last ON true
        WHERE c.professional_id = ${profile.id}
          AND last.starts_at <= ${ts(new Date(now.getTime() - days * 86_400_000))}
          AND last.starts_at > ${ts(new Date(now.getTime() - (days + WINBACK_SEND_WINDOW_DAYS) * 86_400_000))}
          AND NOT EXISTS (
            SELECT 1 FROM agenda_appointments f
            WHERE f.professional_id = c.professional_id AND f.client_id = c.id
              AND f.status IN ('pending', 'confirmed') AND f.starts_at >= ${ts(now)}
          )
    `);
    const list = ((rows as unknown as { rows?: unknown[] }).rows ?? rows) as Array<{ client_id: string; appointment_id: string }>;
    if (list.length === 0) return [];
    const clients = await db.select().from(agendaClients).where(inArray(agendaClients.id, list.map((r) => r.client_id)));
    const byId = new Map(clients.map((c) => [c.id, c]));
    return list.flatMap((row) => {
        const client = byId.get(row.client_id);
        return client ? [{ client, kind: 'winback' as const, refKey: row.appointment_id, values: {} }] : [];
    });
}

async function packEndingCandidates(profile: typeof agendaProfessionalProfiles.$inferSelect, now: Date): Promise<Candidate[]> {
    const packs = await db.select({ pack: agendaClientPacks, client: agendaClients })
        .from(agendaClientPacks)
        .innerJoin(agendaClients, eq(agendaClientPacks.clientId, agendaClients.id))
        .where(and(
            eq(agendaClientPacks.professionalId, profile.id),
            eq(agendaClientPacks.status, 'active'),
            sql`(${agendaClientPacks.sessionsTotal} - ${agendaClientPacks.sessionsUsed} = 1
                OR (${agendaClientPacks.expiresAt} IS NOT NULL AND ${agendaClientPacks.expiresAt} > ${ts(now)}
                    AND ${agendaClientPacks.expiresAt} <= ${ts(new Date(now.getTime() + 7 * 86_400_000))}
                    AND ${agendaClientPacks.sessionsTotal} > ${agendaClientPacks.sessionsUsed}))`,
        ));
    return packs.map(({ pack, client }) => {
        const left = Math.max(0, pack.sessionsTotal - pack.sessionsUsed);
        return {
            client,
            kind: 'packEnding' as const,
            refKey: pack.id,
            values: { pack: pack.name ?? 'tu pack', sesiones: left === 1 ? '1 sesión' : `${left} sesiones` },
        };
    });
}

const SUBJECTS: Record<AgendaAutoMessageKind, (pro: string) => string> = {
    birthday: (pro) => `¡Feliz cumpleaños! Un saludo de ${pro}`,
    winback: (pro) => `${pro}: ¿agendamos tu próxima hora?`,
    packEnding: (pro) => `${pro}: tu pack está por terminar`,
};
const HEADLINES: Record<AgendaAutoMessageKind, string> = {
    birthday: '¡Feliz cumpleaños!',
    winback: 'Hace un tiempo que no nos vemos',
    packEnding: 'Tu pack está por terminar',
};
const EYEBROWS: Record<AgendaAutoMessageKind, string> = {
    birthday: 'Saludo',
    winback: 'Te esperamos',
    packEnding: 'Tu pack',
};

/** Envía los mensajes por segmento que tocan hoy a los clientes de un profesional. */
export async function sendDueAutoMessagesForProfile(
    profile: typeof agendaProfessionalProfiles.$inferSelect,
    now = new Date(),
): Promise<Record<AgendaAutoMessageKind, number>> {
    const result: Record<AgendaAutoMessageKind, number> = { birthday: 0, winback: 0, packEnding: 0 };
    if (isFreePlan(profile)) return result;
    const config = normalizeAutoMessages(profile.autoMessages);
    const candidates: Candidate[] = [
        ...(config.birthday.enabled ? await birthdayCandidates(profile, now) : []),
        ...(config.winback.enabled ? await winbackCandidates(profile, config.winback.days, now) : []),
        ...(config.packEnding.enabled ? await packEndingCandidates(profile, now) : []),
    ];
    const professionalName = profile.displayName ?? 'tu profesional';
    const { bookingUrl } = publicUrls(profile);

    for (const candidate of candidates) {
        const { client, kind, refKey } = candidate;
        if (!client.email || client.autoMessagesOptOutAt || client.status === 'archived') continue;
        // Primero se reserva el envío (índice único): nunca sale dos veces el mismo mensaje.
        const [claimed] = await db.insert(agendaAutoMessageSends).values({
            professionalId: profile.id,
            clientId: client.id,
            kind,
            refKey,
            channel: 'email',
            status: 'sending',
            sentAt: new Date(),
        }).onConflictDoNothing().returning({ id: agendaAutoMessageSends.id });
        if (!claimed) continue;

        const body = fillAutoMessageText(config[kind].text, {
            nombre: client.firstName || 'hola',
            profesional: professionalName,
            ...candidate.values,
        });
        let status: 'sent' | 'skipped' | 'failed' = 'failed';
        let errorMessage: string | undefined;
        try {
            status = await sendAgendaAutoMessageEmail({
                to: client.email,
                subject: SUBJECTS[kind](professionalName),
                eyebrow: EYEBROWS[kind],
                headline: HEADLINES[kind],
                body,
                buttonLabel: 'Reservar hora',
                actionUrl: bookingUrl,
                professionalName,
                unsubscribeUrl: `${agendaAppUrl()}/avisos/baja?t=${encodeURIComponent(buildAutoMessageUnsubscribeToken(client.id))}`,
            });
        } catch (error) {
            errorMessage = error instanceof Error ? error.message : String(error);
        }
        await db.update(agendaAutoMessageSends).set({ status }).where(eq(agendaAutoMessageSends.id, claimed.id));
        await logNotification({
            professionalId: profile.id,
            clientId: client.id,
            channel: 'email',
            eventType: `auto_${kind}`,
            recipient: client.email,
            status,
            ...(errorMessage ? { errorMessage } : {}),
        });
        if (status === 'sent') result[kind] += 1;
    }
    return result;
}

/** Recorre a los profesionales con mensajes activos (solo en horario local razonable). */
export async function sendDueAutoMessages(now = new Date()): Promise<number> {
    const profiles = await db.select().from(agendaProfessionalProfiles).where(sql`(
        coalesce((${agendaProfessionalProfiles.autoMessages} -> 'birthday' ->> 'enabled')::boolean, false)
        OR coalesce((${agendaProfessionalProfiles.autoMessages} -> 'winback' ->> 'enabled')::boolean, false)
        OR coalesce((${agendaProfessionalProfiles.autoMessages} -> 'packEnding' ->> 'enabled')::boolean, false)
    )`);
    let total = 0;
    for (const profile of profiles) {
        const hour = localParts(now, profile.timezone).hour;
        if (hour < AUTO_MESSAGE_LOCAL_HOURS.from || hour >= AUTO_MESSAGE_LOCAL_HOURS.until) continue;
        try {
            const sent = await sendDueAutoMessagesForProfile(profile, now);
            total += sent.birthday + sent.winback + sent.packEnding;
        } catch (error) {
            console.error('[agenda] auto messages failed for', profile.id, error);
        }
    }
    return total;
}

/** Resumen para el panel: enviados en los últimos 30 días por tipo. */
export async function autoMessagesSummary(professionalId: string): Promise<Record<AgendaAutoMessageKind | 'survey', number>> {
    const since = new Date(Date.now() - 30 * 86_400_000);
    const rows = await db.select({ kind: agendaAutoMessageSends.kind, n: sql<number>`count(*)::int` })
        .from(agendaAutoMessageSends)
        .where(and(
            eq(agendaAutoMessageSends.professionalId, professionalId),
            eq(agendaAutoMessageSends.status, 'sent'),
            gte(agendaAutoMessageSends.sentAt, since),
        ))
        .groupBy(agendaAutoMessageSends.kind);
    const [surveys] = await db.select({ n: sql<number>`count(*)::int` })
        .from(agendaAppointments)
        .where(and(eq(agendaAppointments.professionalId, professionalId), gte(agendaAppointments.surveySentAt, since)));
    const out: Record<AgendaAutoMessageKind | 'survey', number> = { birthday: 0, winback: 0, packEnding: 0, survey: Number(surveys?.n ?? 0) };
    for (const row of rows) {
        if ((AUTO_MESSAGE_KINDS as string[]).includes(row.kind)) out[row.kind as AgendaAutoMessageKind] = Number(row.n);
    }
    return out;
}
