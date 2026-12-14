'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { PanelCard, PanelSwitch } from '@simple/ui/panel';
import { fetchAgendaProfile, saveAgendaProfile } from '@/lib/agenda-api';

/** Un solo interruptor para dejar de recibir reservas sin despublicar la página. */
export function AgendaOpenSwitch() {
    const [open, setOpen] = useState<boolean | null>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        void fetchAgendaProfile()
            .then((profile) => setOpen(profile ? profile.acceptingBookings !== false : null))
            .catch(() => setOpen(null));
    }, []);

    if (open === null) return null;

    const change = async (next: boolean) => {
        setOpen(next);
        setSaving(true);
        setError('');
        const result = await saveAgendaProfile({ acceptingBookings: next });
        setSaving(false);
        if (!result.ok) {
            setOpen(!next);
            setError(result.error ?? 'No pudimos guardar el cambio.');
        }
    };

    return (
        <PanelCard size="lg">
            <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                    <p className="text-sm font-semibold text-fg">{open ? 'Agenda abierta' : 'Agenda cerrada'}</p>
                    <p className="mt-0.5 text-xs text-fg-muted">
                        {open
                            ? 'Tu página recibe reservas en tus horarios libres.'
                            : 'Nadie puede reservar desde tu página; se anotan en la lista de espera. Tú puedes seguir agendando desde el panel.'}
                    </p>
                    {!open ? <Link href="/panel/agenda" className="mt-1 inline-block text-xs underline">Ver la lista de espera en Agenda</Link> : null}
                    {error ? <p role="alert" className="mt-1 text-xs" style={{ color: 'var(--color-error)' }}>{error}</p> : null}
                </div>
                <PanelSwitch checked={open} disabled={saving} onChange={(next) => void change(next)} ariaLabel={open ? 'Cerrar la agenda' : 'Abrir la agenda'} />
            </div>
        </PanelCard>
    );
}
