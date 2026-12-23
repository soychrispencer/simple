'use client';

import { useState } from 'react';
import { IconChevronDown, IconLoader2, IconShieldLock } from '@tabler/icons-react';
import { usePanelFormatters } from '@simple/auth';
import { fetchClientAccessLog, type AgendaClientAccessEvent } from '@/lib/agenda-api';

const ACTION_LABEL: Record<string, string> = {
    view: 'Abrió la ficha',
    note_update: 'Editó una nota de sesión',
    certificate: 'Emitió un certificado de atención',
    consent_request: 'Pidió la firma de un consentimiento',
    consent_signed: 'Firmó el consentimiento',
    consent_revoked: 'Revocó un consentimiento',
    export: 'Exportó datos',
};

function who(event: AgendaClientAccessEvent): string {
    if (event.action === 'consent_signed') return 'La persona atendida';
    if (event.isMe) return 'Tú';
    return event.userName || event.userEmail || 'Otra persona del equipo';
}

/** Registro de quién abrió o modificó la ficha (se carga al desplegarlo). */
export function ClientAccessLog({ clientId }: { clientId: string }) {
    const fmt = usePanelFormatters();
    const [open, setOpen] = useState(false);
    const [events, setEvents] = useState<AgendaClientAccessEvent[] | null>(null);
    const [error, setError] = useState('');

    const toggle = () => {
        const next = !open;
        setOpen(next);
        if (next) {
            setError('');
            void fetchClientAccessLog(clientId)
                .then(setEvents)
                .catch(() => setError('No pudimos cargar el registro.'));
        }
    };

    return (
        <div className="mt-4 rounded-2xl border bg-(--surface)" style={{ borderColor: 'var(--border)' }}>
            <button type="button" onClick={toggle} className="flex w-full items-center gap-2 px-5 py-4 text-left" aria-expanded={open}>
                <IconShieldLock size={15} className="text-(--fg-muted)" />
                <span className="flex-1">
                    <span className="block text-sm font-semibold text-(--fg)">Registro de accesos</span>
                    <span className="block text-xs text-(--fg-muted)">Quién abrió o modificó esta ficha y cuándo.</span>
                </span>
                <IconChevronDown size={15} className={`transition-transform ${open ? 'rotate-180' : ''}`} style={{ color: 'var(--fg-muted)' }} />
            </button>
            {open && (
                <div className="border-t px-5 pb-4 pt-3 border-(--border)">
                    {error ? (
                        <p className="text-xs text-(--color-error)">{error}</p>
                    ) : events === null ? (
                        <p className="flex items-center gap-2 text-sm text-(--fg-muted)">
                            <IconLoader2 size={14} className="animate-spin" /> Cargando…
                        </p>
                    ) : events.length === 0 ? (
                        <p className="text-sm text-(--fg-muted)">Todavía no hay accesos registrados.</p>
                    ) : (
                        <ul className="flex flex-col divide-y" style={{ borderColor: 'var(--border)' }}>
                            {events.map((event) => (
                                <li key={event.id} className="flex items-baseline justify-between gap-3 py-2 text-sm border-(--border)">
                                    <span className="min-w-0 text-(--fg)">
                                        {ACTION_LABEL[event.action] ?? event.action}
                                        <span className="text-(--fg-muted)"> · {who(event)}</span>
                                    </span>
                                    <span className="shrink-0 text-xs text-(--fg-muted)">{fmt.dateTimeShort(event.createdAt)}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                    <p className="mt-3 text-[11px] text-(--fg-muted)">
                        Las visitas se registran una vez cada 10 minutos por persona. El registro no se puede editar.
                    </p>
                </div>
            )}
        </div>
    );
}
