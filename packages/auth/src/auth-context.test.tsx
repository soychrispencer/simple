import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './auth-context';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function Session() {
    const { user, sessionEnded, authLoading } = useAuth();
    return <p>{authLoading ? 'cargando' : user ? user.name : sessionEnded ? 'sesión cerrada' : 'invitado'}</p>;
}

/** El servidor reconoce a Ana la primera vez; después responde lo que diga `later`. */
function mockServer(later: () => Response) {
    let checks = 0;
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
        if (!String(input).includes('/api/auth/me')) return json({ ok: false, error: 'No autenticado' }, 401);
        checks += 1;
        return checks === 1 ? json({ ok: true, user: { id: '1', name: 'Ana' } }) : later();
    }));
    return () => checks;
}

describe('sesión que se cierra sola', () => {
    afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

    it('avisa cuando el servidor ya no reconoce la sesión', async () => {
        mockServer(() => json({ ok: true, user: null }));
        render(<AuthProvider appId="simpleagenda"><Session /></AuthProvider>);
        await screen.findByText('Ana');
        await window.fetch('/api/agenda/clients');
        await screen.findByText('sesión cerrada');
    });

    it('no cierra la sesión por una falla del servidor', async () => {
        const checks = mockServer(() => json({ ok: false }, 503));
        render(<AuthProvider appId="simpleagenda"><Session /></AuthProvider>);
        await screen.findByText('Ana');
        await window.fetch('/api/agenda/clients');
        await waitFor(() => expect(checks()).toBe(2));
        expect(screen.getByText('Ana')).toBeTruthy();
    });
});
