// @vitest-environment jsdom
import { StrictMode } from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GoogleCallbackPage } from './google-callback-page';

vi.mock('@simple/config', () => ({ API_BASE: '', getSimpleAppBrand: () => ({ name: 'SimpleSerenatas' }) }));
vi.mock('@simple/ui/brand', () => ({ BrandLogo: () => null }));
vi.mock('@simple/ui/panel', () => ({
    PanelButton: ({ children, ...props }: any) => <button {...props}>{children}</button>,
}));

beforeEach(() => sessionStorage.clear());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('canjea el código una sola vez aunque React repita el efecto', async () => {
    window.history.replaceState({}, '', '/auth/google/callback?code=abc&state=xyz');
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    vi.stubGlobal('fetch', fetchMock);
    render(<StrictMode><GoogleCallbackPage appId="simpleserenatas" /></StrictMode>);
    await waitFor(() => expect(screen.getByText(/Te damos la bienvenida/)).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe('');
});

it('avisa cuando la persona cancela en Google', async () => {
    window.history.replaceState({}, '', '/auth/google/callback?error=access_denied');
    render(<GoogleCallbackPage appId="simpleserenatas" />);
    await waitFor(() => expect(screen.getByText('Cancelaste el acceso con Google.')).toBeTruthy());
});
