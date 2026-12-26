import { logger } from '@simple/logger';
import { and, eq, isNull } from 'drizzle-orm';
import { getGoogleOAuth2Client } from '../../lib/google-auth.js';

export type AgendaGoogleProfile = {
    id: string;
    userId: string;
    googleAccessToken: string | null;
    googleRefreshToken: string | null;
    googleTokenExpiry: Date | null;
    googleCalendarId: string | null;
};

const CHECK_TIMEOUT_MS = 5000;

export function googleErrorStatus(error: unknown): number {
    const { code, response } = (error ?? {}) as { code?: unknown; response?: { status?: unknown } };
    return Number(response?.status ?? code) || 0;
}

/** Google ya no acepta la conexión guardada. Las fallas pasajeras o de nuestra configuración no cuentan. */
export function isGoogleConnectionLost(error: unknown, profile: { googleRefreshToken: string | null }): boolean {
    const message = error instanceof Error ? error.message : '';
    const reason = (error as { response?: { data?: { error?: unknown } } } | null)?.response?.data?.error;
    if (reason === 'invalid_grant' || /invalid_grant|no refresh token/i.test(message)) return true;
    return !profile.googleRefreshToken && googleErrorStatus(error) === 401;
}

/** Hubo una conexión y Google la cerró: queda el calendario, sin permisos. Al desconectar se borra todo. */
export function needsGoogleReconnect(profile: Pick<AgendaGoogleProfile, 'googleAccessToken' | 'googleCalendarId'>): boolean {
    return Boolean(profile.googleCalendarId && !profile.googleAccessToken);
}

export function agendaGoogleClient(profile: AgendaGoogleProfile) {
    const client = getGoogleOAuth2Client('/api/agenda/google-calendar/callback');
    client.setCredentials({
        access_token: profile.googleAccessToken ?? undefined,
        refresh_token: profile.googleRefreshToken ?? undefined,
        expiry_date: profile.googleTokenExpiry?.getTime(),
    });
    return client;
}

export function createAgendaGoogleConnection(deps: {
    db: any;
    agendaProfessionalProfiles: any;
    notifyLost: (userId: string) => Promise<void>;
}) {
    const { db, agendaProfessionalProfiles, notifyLost } = deps;

    /** Si Google cerró la conexión, la marca y avisa una sola vez. Devuelve si estaba cerrada. */
    async function reportError(profile: AgendaGoogleProfile, error: unknown): Promise<boolean> {
        if (!isGoogleConnectionLost(error, profile) || !profile.googleAccessToken) return false;
        try {
            // Solo si sigue siendo la misma conexión: puede que ya la hayan renovado.
            const [marked] = await db.update(agendaProfessionalProfiles)
                .set({ googleAccessToken: null, googleRefreshToken: null, googleTokenExpiry: null, updatedAt: new Date() })
                .where(and(
                    eq(agendaProfessionalProfiles.id, profile.id),
                    eq(agendaProfessionalProfiles.googleAccessToken, profile.googleAccessToken),
                    profile.googleRefreshToken
                        ? eq(agendaProfessionalProfiles.googleRefreshToken, profile.googleRefreshToken)
                        : isNull(agendaProfessionalProfiles.googleRefreshToken),
                ))
                .returning({ id: agendaProfessionalProfiles.id });
            if (marked) await notifyLost(profile.userId);
        } catch (failure) {
            logger.error('[agenda] No se pudo marcar la conexión de Google', failure);
        }
        return true;
    }

    /** Le pregunta a Google si el permiso sigue vigente. Si Google no responde, vale lo guardado. */
    async function check(profile: AgendaGoogleProfile): Promise<{ connected: boolean; needsReconnect: boolean }> {
        if (!profile.googleAccessToken || !profile.googleCalendarId) {
            return { connected: false, needsReconnect: needsGoogleReconnect(profile) };
        }
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
            // Sin la clave temporal, Google está obligado a revisar el permiso ahora.
            const client = agendaGoogleClient(profile.googleRefreshToken
                ? { ...profile, googleAccessToken: null, googleTokenExpiry: null }
                : profile);
            await Promise.race([
                client.getAccessToken(),
                new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), CHECK_TIMEOUT_MS); }),
            ]);
        } catch (error) {
            if (await reportError(profile, error)) return { connected: false, needsReconnect: true };
        } finally {
            clearTimeout(timer);
        }
        return { connected: true, needsReconnect: false };
    }

    return { check, reportError };
}
