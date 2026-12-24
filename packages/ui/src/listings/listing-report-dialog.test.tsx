import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ListingReportDialog } from './listing-report-dialog';

const listingId = '8b0f4c39-4c0e-4c4e-9d52-0c5b7a0c1a11';
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

function open() {
    const onCard = vi.fn();
    render(<div onClick={onCard}><ListingReportDialog open listingId={listingId} title="Auto de prueba" onClose={() => undefined} /></div>);
    return onCard;
}

describe('ListingReportDialog', () => {
    afterEach(() => { vi.unstubAllGlobals(); });

    it('envía el motivo sin abrir la publicación de fondo', async () => {
        const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => reply(201, { ok: true }));
        vi.stubGlobal('fetch', fetchMock);
        const onCard = open();
        fireEvent.click(screen.getByLabelText('Posible estafa'));
        fireEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }));
        expect(await screen.findByText(/Recibimos tu reporte/)).toBeTruthy();
        expect(JSON.parse(String(fetchMock.mock.calls[0]![1].body))).toMatchObject({ listingId, reason: 'estafa' });
        expect(onCard).not.toHaveBeenCalled();
    });

    it('si falla, avisa y reintenta con la misma clave', async () => {
        const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => reply(503, { ok: false, error: 'No pudimos enviar el reporte.' }));
        vi.stubGlobal('fetch', fetchMock);
        open();
        fireEvent.click(screen.getByLabelText('Ya no está disponible'));
        fireEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }));
        await screen.findByText('No pudimos enviar el reporte.');
        fireEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }));
        await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
        const ids = fetchMock.mock.calls.map((call) => JSON.parse(String(call[1].body)).requestId);
        expect(ids[0]).toBe(ids[1]);
    });
});
