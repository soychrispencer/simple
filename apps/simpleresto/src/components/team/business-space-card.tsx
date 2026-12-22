'use client';

import { useState, type FormEvent } from 'react';
import { IconUsersPlus } from '@tabler/icons-react';
import { createBusinessWorkspace, switchCurrentAccount } from '@simple/utils';
import { PanelButton, PanelField, PanelNotice } from '@simple/ui/panel';
import { branchesApi } from '@/lib/growth-api';

/**
 * Un equipo no entra a una cuenta personal. Se crea el espacio de empresa en el
 * Core y se traen los locales; si el traslado falla, se vuelve a la cuenta personal.
 */
export function BusinessSpaceCard({ personalAccountId, suggestedName }: { personalAccountId: string; suggestedName: string }) {
    const [name, setName] = useState(suggestedName);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    async function submit(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setError(null);
        const created = await createBusinessWorkspace(name.trim()).catch(() => ({ ok: false as const, error: 'No pudimos conectar. Inténtalo de nuevo.' }));
        if (!created.ok) {
            setError(created.error);
            return setBusy(false);
        }
        const moved = await branchesApi.moveBusiness(personalAccountId);
        if (!moved.ok) {
            const back = await switchCurrentAccount(personalAccountId).catch(() => ({ ok: false }));
            setError(`${moved.error.message}${back.ok ? '' : ' Tu espacio nuevo quedó activo: vuelve al anterior desde tu cuenta.'}`);
            return setBusy(false);
        }
        window.location.reload();
    }
    return (
        <form onSubmit={submit} className="rp-surface mt-6 grid max-w-2xl gap-5 p-6 sm:p-8">
            <span className="rp-quick-icon"><IconUsersPlus size={20} stroke={1.8} /></span>
            <div>
                <h2 className="text-lg font-semibold tracking-tight">Crea el espacio de tu negocio</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-fg-secondary">Hoy tus locales están en tu cuenta personal. Los pasamos a un espacio de empresa para que tu equipo entre con su propio correo, sin ver nada más tuyo. Cartas, ventas y ajustes se mantienen.</p>
                <p className="mt-2 text-sm leading-relaxed text-fg-secondary">Mercado Pago se conecta por espacio: después del cambio, revisa esa conexión en Ajustes.</p>
            </div>
            <PanelField label="Nombre del negocio" required><input className="form-input" value={name} maxLength={120} disabled={busy} onChange={(event) => setName(event.target.value)} /></PanelField>
            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            <PanelButton type="submit" variant="primary" className="h-12 justify-self-start px-6" loading={busy} disabled={name.trim().length < 2}>Crear espacio y traer mis locales</PanelButton>
        </form>
    );
}
