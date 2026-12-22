'use client';

import { useState } from 'react';
import { IconVideo } from '@tabler/icons-react';
import { PanelButton } from '@simple/ui/panel';
import { createAppointmentMeetingLink } from '@/lib/agenda-api';

/** Cita online sin enlace: lo crea con Google Meet y, si Google falla, permite pegar uno propio. */
export function AppointmentMeetingLink({ appointmentId, onSaved }: {
    appointmentId: string;
    onSaved: (meetingUrl: string) => void;
}) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [ownUrl, setOwnUrl] = useState('');

    const save = async (meetingUrl?: string) => {
        setBusy(true);
        try {
            const result = await createAppointmentMeetingLink(appointmentId, meetingUrl);
            if (result.ok && result.meetingUrl) onSaved(result.meetingUrl);
            else setError(result.error ?? 'No se pudo crear el enlace.');
        } catch {
            setError('No se pudo crear el enlace. Intenta de nuevo o pega aquí el tuyo.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <>
            <PanelButton variant="secondary" size="sm" disabled={busy} onClick={() => void save()}>
                <IconVideo size={14} /> {busy ? 'Creando…' : 'Crear enlace de Meet'}
            </PanelButton>
            {error ? (
                <form
                    className="grid w-full gap-2"
                    onSubmit={(event) => { event.preventDefault(); if (ownUrl.trim()) void save(ownUrl.trim()); }}
                >
                    <p role="alert" className="text-sm text-(--fg-secondary)">{error}</p>
                    <div className="flex gap-2">
                        <input
                            type="url"
                            className="form-input min-w-0 flex-1"
                            value={ownUrl}
                            onChange={(event) => setOwnUrl(event.target.value)}
                            placeholder="https://meet.google.com/…"
                            aria-label="Enlace de la videollamada"
                        />
                        <PanelButton type="submit" size="sm" disabled={busy || !ownUrl.trim()}>Guardar</PanelButton>
                    </div>
                </form>
            ) : null}
        </>
    );
}
