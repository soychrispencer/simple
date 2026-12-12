'use client';

import { useEffect, useState } from 'react';
import { IconLoader2, IconMailFast } from '@tabler/icons-react';
import { BusinessOperationalAlertSettingRow, PanelBlockHeader, PanelSwitch } from '@simple/ui/panel';
import { fetchAgendaProfile, saveAgendaProfile, sendAgendaWeeklySummaryNow } from '@/lib/agenda-api';

/** Configuración › Avisos: el resumen semanal que le llega al profesional los lunes. */
export function AgendaWeeklySummarySettings() {
    const [enabled, setEnabled] = useState<boolean | null>(null);
    const [saving, setSaving] = useState(false);
    const [sending, setSending] = useState(false);
    const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

    useEffect(() => {
        let active = true;
        void fetchAgendaProfile().then((profile) => {
            if (active) setEnabled(profile ? profile.weeklySummaryEnabled !== false : null);
        });
        return () => { active = false; };
    }, []);

    if (enabled === null) return null;

    const toggle = async () => {
        const next = !enabled;
        setEnabled(next);
        setSaving(true);
        setMessage(null);
        const result = await saveAgendaProfile({ weeklySummaryEnabled: next })
            .catch((err: unknown) => ({ ok: false as const, error: err instanceof Error ? err.message : undefined }));
        setSaving(false);
        if (!result.ok) {
            setEnabled(!next);
            setMessage({ tone: 'error', text: result.error ?? 'No pudimos guardar el cambio.' });
        }
    };

    const sendNow = async () => {
        setSending(true);
        setMessage(null);
        const result = await sendAgendaWeeklySummaryNow();
        setSending(false);
        setMessage(result.ok
            ? { tone: 'ok', text: 'Listo: revisa tu correo en unos minutos.' }
            : { tone: 'error', text: result.error ?? 'No pudimos enviar el correo.' });
    };

    return (
        <section className="space-y-3">
            <PanelBlockHeader
                title="Resumen para ti"
                description="Cómo te fue la semana pasada, lo que viene y el avance de tu meta del mes."
                className="mb-0"
            />
            <BusinessOperationalAlertSettingRow
                icon={IconMailFast}
                title="Resumen semanal por correo"
                description="Llega los lunes en la mañana. Si no tuviste movimiento esa semana, no te escribimos."
                action={<PanelSwitch checked={enabled} onChange={() => void toggle()} disabled={saving} ariaLabel="Resumen semanal por correo" />}
            />
            <div className="flex flex-wrap items-center gap-3">
                <button
                    type="button"
                    onClick={() => void sendNow()}
                    disabled={sending}
                    className="inline-flex items-center gap-1.5 border border-(--border) px-3 text-fg hover:bg-(--bg-subtle) disabled:opacity-60 agenda-panel-btn-outline justify-center h-9 rounded-button text-sm font-medium"
                >
                    {sending ? <IconLoader2 size={13} className="animate-spin" aria-hidden /> : null}
                    Enviarme uno ahora
                </button>
                {message ? (
                    <p role={message.tone === 'error' ? 'alert' : 'status'} className={`text-xs ${message.tone === 'error' ? 'text-red-700 dark:text-red-300' : 'text-fg-muted'}`}>
                        {message.text}
                    </p>
                ) : null}
            </div>
        </section>
    );
}
