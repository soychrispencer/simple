import { useState } from 'react';
import { IconBrandWhatsapp, IconLoader2, IconMail } from '@tabler/icons-react';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import type { AgendaAppointment } from '@/lib/agenda-api';
import { hasPendingPayment, isOpenAppointment } from './agenda-helpers';
import type { AppointmentWhatsApp } from './appointment-whatsapp';

export type ReminderFeedback = { kind: 'success' | 'error'; text: string };

type AppointmentRemindersProps = {
    appointment: AgendaAppointment;
    whatsapp: AppointmentWhatsApp;
    sending: boolean;
    /** Falta el correo: se pide antes de enviar. */
    promptOpen: boolean;
    feedback: ReminderFeedback | null;
    onSend: (email?: string) => void;
};

/** Avisos al cliente: correo (gratis) y WhatsApp. */
export function AppointmentReminders({ appointment: appt, whatsapp, sending, promptOpen, feedback, onSend }: AppointmentRemindersProps) {
    const vocab = useAgendaVocab();
    const [input, setInput] = useState('');
    const email = (appt.clientEmail ?? appt.client?.email ?? '').trim();
    const isOpenStatus = isOpenAppointment(appt);
    const hasPendingPaymentAction = hasPendingPayment(appt);

    return (
        <div className="flex flex-col gap-2.5 border-t pt-4 agenda-panel-border">
            <div className="flex flex-col gap-1.5 text-sm text-(--fg-muted)">
                <p className="flex items-center gap-2">
                    <IconMail size={16} className="shrink-0" />
                    <span className="truncate">
                        {email
                            ? `Correo: ${email}`
                            : `Sin correo: agrégalo para enviar avisos gratis`}
                    </span>
                </p>
                <p className="flex items-center gap-2">
                    <IconBrandWhatsapp size={16} className="shrink-0 text-(--whatsapp-ink)" />
                    <span>{whatsapp.status}</span>
                </p>
            </div>

            {isOpenStatus && (
                <div className="flex flex-col gap-2 sm:flex-row">
                    <button
                        type="button"
                        disabled={sending}
                        onClick={() => onSend()}
                        className="agenda-panel-btn-outline inline-flex h-12 items-center justify-center gap-2 rounded-button border px-4 text-sm sm:flex-1 font-medium transition-colors hover:bg-(--bg-subtle) disabled:opacity-60"
                    >
                        {sending ? <IconLoader2 size={14} className="animate-spin" /> : <IconMail size={18} />}
                        {sending ? 'Enviando…' : hasPendingPaymentAction ? 'Enviar cobro por correo' : 'Reenviar por correo'}
                    </button>
                    <a
                        href={whatsapp.reminderUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="agenda-panel-btn-outline inline-flex h-12 items-center justify-center gap-2 rounded-button border px-4 text-sm sm:flex-1 font-medium transition-colors hover:bg-(--bg-subtle)"
                    >
                        <IconBrandWhatsapp size={18} className="text-(--whatsapp-ink)" />
                        {hasPendingPaymentAction ? 'Enviar cobro por WhatsApp' : 'Reenviar por WhatsApp'}
                    </a>
                </div>
            )}

            {promptOpen && isOpenStatus && (
                <div className="flex flex-col gap-2 rounded-xl border p-3 bg-(--bg-subtle) border-(--border)">
                    <p className="text-xs font-medium agenda-panel-fg">
                        Ingresa el correo del {vocab.client} para enviarle el recordatorio gratis:
                    </p>
                    <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                            type="email"
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            placeholder="correo@ejemplo.com"
                            className="field-input flex-1"
                            autoComplete="off"
                        />
                        <button
                            type="button"
                            disabled={sending || !input.trim()}
                            onClick={() => onSend(input)}
                            className="agenda-panel-btn-accent inline-flex h-10 items-center justify-center gap-1.5 rounded-button px-3.5 text-xs font-semibold disabled:opacity-60"
                        >
                            {sending && <IconLoader2 size={13} className="animate-spin" />}
                            Enviar
                        </button>
                    </div>
                </div>
            )}

            {feedback && (
                <div
                    role={feedback.kind === 'error' ? 'alert' : 'status'}
                    className={`rounded-xl border px-3 py-2 text-xs ${feedback.kind === 'error'
                    ? 'border-(--color-error-border) bg-(--color-error-bg) text-(--color-error)'
                    : 'border-(--border) bg-(--bg-subtle) text-(--accent-ink)'}`}
                >
                    {feedback.text}
                </div>
            )}
        </div>
    );
}
