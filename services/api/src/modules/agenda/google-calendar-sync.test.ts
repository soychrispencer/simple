import { beforeEach, describe, expect, it, vi } from 'vitest';

const events = vi.hoisted(() => ({ insert: vi.fn(), update: vi.fn(), get: vi.fn(), delete: vi.fn() }));
vi.mock('googleapis', () => ({ google: { calendar: () => ({ events }) } }));
vi.mock('../../lib/google-auth.js', () => ({ getGoogleOAuth2Client: () => ({ setCredentials: vi.fn() }) }));

import { createAgendaGoogleCalendarSync } from './runtime-support.js';

const MEET = 'https://meet.google.com/abc-defg-hij';
const withMeet = (id: string) => ({ data: { id, conferenceData: { entryPoints: [{ entryPointType: 'phone', uri: 'tel:+1' }, { entryPointType: 'video', uri: MEET }] } } });
const profile = { id: 'perfil-1', userId: 'user-1', googleAccessToken: 'a', googleRefreshToken: 'r', googleTokenExpiry: null, googleCalendarId: 'primary' };
const appointment = {
    id: 'cita-1', startsAt: new Date('2026-12-22T12:45:00Z'), endsAt: new Date('2026-12-22T13:35:00Z'),
    clientName: 'Cliente', clientEmail: null, internalNotes: null, googleEventId: null as string | null, modality: 'online',
};

const saved = vi.fn();
const db = { update: () => ({ set: (patch: unknown) => { saved(patch); return { where: async () => undefined }; } }) };
const reportGoogleError = vi.fn();
const sync = createAgendaGoogleCalendarSync({ db, agendaAppointments: { id: 'id' }, reportGoogleError });

describe('enlace de Meet de una cita', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    it('al reintentar una cita sin evento guarda el evento y el enlace', async () => {
        events.insert.mockResolvedValue(withMeet('ev-1'));
        await expect(sync(profile, appointment, 'update')).resolves.toEqual({ eventId: 'ev-1', meetingUrl: MEET });
        expect(saved).toHaveBeenCalledWith({ googleEventId: 'ev-1', meetingUrl: MEET });
    });

    it('espera el enlace si Google lo crea después del evento', async () => {
        events.insert.mockResolvedValue({ data: { id: 'ev-1', conferenceData: {} } });
        events.get.mockResolvedValue(withMeet('ev-1'));
        await expect(sync(profile, appointment, 'create')).resolves.toMatchObject({ meetingUrl: MEET });
    });

    it('vuelve a crear el evento si lo borraron en Google', async () => {
        events.update.mockRejectedValue({ response: { status: 410 } });
        events.insert.mockResolvedValue(withMeet('ev-2'));
        await expect(sync(profile, { ...appointment, googleEventId: 'ev-1' }, 'update')).resolves.toEqual({ eventId: 'ev-2', meetingUrl: MEET });
    });

    it('no pide un enlace para una cita presencial', async () => {
        events.insert.mockResolvedValue({ data: { id: 'ev-1' } });
        await expect(sync(profile, { ...appointment, modality: 'presential' }, 'create')).resolves.toEqual({ eventId: 'ev-1', meetingUrl: null });
        expect(events.get).not.toHaveBeenCalled();
    });

    it('informa la falla solo cuando se pide', async () => {
        const expired = new Error('invalid_grant');
        events.insert.mockRejectedValue(expired);
        await expect(sync(profile, appointment, 'create')).resolves.toBeNull();
        await expect(sync(profile, appointment, 'create', { throwOnError: true })).rejects.toBe(expired);
        expect(reportGoogleError).toHaveBeenCalledTimes(2);
        expect(reportGoogleError).toHaveBeenCalledWith(profile, expired);
    });
});
