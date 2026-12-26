import { beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({ setCredentials: vi.fn(), getAccessToken: vi.fn() }));
vi.mock('../../lib/google-auth.js', () => ({ getGoogleOAuth2Client: () => client }));

import { createAgendaGoogleConnection, isGoogleConnectionLost } from './google-connection.js';

const profile = {
    id: 'perfil-1', userId: 'user-1', googleAccessToken: 'a' as string | null, googleRefreshToken: 'r' as string | null,
    googleTokenExpiry: null, googleCalendarId: 'primary' as string | null,
};
const revoked = Object.assign(new Error('invalid_grant'), { response: { status: 400, data: { error: 'invalid_grant' } } });

const patch = vi.fn();
const returning = vi.fn();
const notifyLost = vi.fn();
const db = { update: () => ({ set: (value: unknown) => { patch(value); return { where: () => ({ returning }) }; } }) };
const agendaProfessionalProfiles = { id: 'id', googleAccessToken: 'at', googleRefreshToken: 'rt' };
const connection = createAgendaGoogleConnection({ db, agendaProfessionalProfiles, notifyLost });

describe('estado de la conexión con Google', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        returning.mockResolvedValue([{ id: 'perfil-1' }]);
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    it('confirma con Google una conexión vigente, sin usar la clave temporal guardada', async () => {
        client.getAccessToken.mockResolvedValue({ token: 'nuevo' });
        await expect(connection.check(profile)).resolves.toEqual({ connected: true, needsReconnect: false });
        expect(client.setCredentials).toHaveBeenCalledWith(expect.objectContaining({ access_token: undefined, refresh_token: 'r' }));
        expect(patch).not.toHaveBeenCalled();
    });

    it('si quitaron el permiso, borra las claves, conserva el calendario y avisa', async () => {
        client.getAccessToken.mockRejectedValue(revoked);
        await expect(connection.check(profile)).resolves.toEqual({ connected: false, needsReconnect: true });
        expect(patch).toHaveBeenCalledWith(expect.objectContaining({ googleAccessToken: null, googleRefreshToken: null }));
        expect(patch.mock.calls[0]?.[0]).not.toHaveProperty('googleCalendarId');
        expect(notifyLost).toHaveBeenCalledExactlyOnceWith('user-1');
    });

    it('no avisa de nuevo si ya estaba marcada o se volvió a conectar', async () => {
        returning.mockResolvedValue([]);
        await expect(connection.reportError(profile, revoked)).resolves.toBe(true);
        expect(notifyLost).not.toHaveBeenCalled();
    });

    it('una falla pasajera de Google no desconecta a nadie', async () => {
        client.getAccessToken.mockRejectedValue(Object.assign(new Error('unavailable'), { response: { status: 503 } }));
        await expect(connection.check(profile)).resolves.toEqual({ connected: true, needsReconnect: false });
        expect(patch).not.toHaveBeenCalled();
    });

    it('si Google no responde, vale lo guardado', async () => {
        vi.useFakeTimers();
        client.getAccessToken.mockReturnValue(new Promise(() => undefined));
        const result = connection.check(profile);
        await vi.advanceTimersByTimeAsync(5000);
        await expect(result).resolves.toEqual({ connected: true, needsReconnect: false });
        vi.useRealTimers();
    });

    it('distingue pedir reconexión de nunca haberse conectado', async () => {
        const closed = { ...profile, googleAccessToken: null, googleRefreshToken: null };
        await expect(connection.check(closed)).resolves.toEqual({ connected: false, needsReconnect: true });
        await expect(connection.check({ ...closed, googleCalendarId: null })).resolves.toEqual({ connected: false, needsReconnect: false });
        expect(client.getAccessToken).not.toHaveBeenCalled();
    });

    it('un error de nuestras claves de Google no cuenta como permiso quitado', () => {
        const ours = Object.assign(new Error('invalid_client'), { response: { status: 401, data: { error: 'invalid_client' } } });
        expect(isGoogleConnectionLost(ours, profile)).toBe(false);
        expect(isGoogleConnectionLost({ response: { status: 401 } }, { googleRefreshToken: null })).toBe(true);
        expect(isGoogleConnectionLost(new Error('No refresh token is set.'), { googleRefreshToken: null })).toBe(true);
    });
});
