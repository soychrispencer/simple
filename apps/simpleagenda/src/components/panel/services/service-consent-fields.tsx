'use client';

import { IconFileCertificate } from '@tabler/icons-react';
import { suggestedConsentText } from '@/lib/note-templates';

/**
 * Consentimiento informado del servicio: si está activo, quien reserva lo lee y
 * lo firma (nombre y RUT) antes de confirmar la cita.
 */
export function ServiceConsentFields({
    enabled,
    text,
    serviceName,
    professionalName,
    isHealth,
    isOnline = false,
    onChange,
}: {
    enabled: boolean;
    text: string;
    serviceName: string;
    professionalName: string;
    isHealth: boolean;
    /** Si el servicio se atiende online, el texto sugerido suma lo propio de una teleconsulta. */
    isOnline?: boolean;
    onChange: (next: { enabled: boolean; text: string }) => void;
}) {
    const suggestion = () => suggestedConsentText({ professionalName, serviceName, isHealth, isOnline });

    return (
        <div className="space-y-3 rounded-2xl border p-4" style={{ borderColor: 'var(--border)' }}>
            <label className="flex cursor-pointer items-start gap-3">
                <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(event) => onChange({ enabled: event.target.checked, text: event.target.checked && !text.trim() ? suggestion() : text })}
                    className="mt-1 size-4 shrink-0 accent-(--accent)"
                />
                <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-fg">
                        <IconFileCertificate size={15} aria-hidden /> Pedir consentimiento informado
                    </span>
                    <span className="mt-0.5 block text-xs text-fg-muted">
                        Al reservar, la persona lo lee y lo firma con su nombre (y RUT si quiere). Queda guardado en su ficha con fecha y hora.
                    </span>
                </span>
            </label>
            {enabled && (
                <div className="space-y-2">
                    <textarea
                        value={text}
                        onChange={(event) => onChange({ enabled, text: event.target.value })}
                        rows={9}
                        maxLength={20000}
                        placeholder="Explica en qué consiste la atención, riesgos, beneficios y que puede retirar su consentimiento."
                        className="field-input min-h-40 text-sm"
                        aria-label="Texto del consentimiento informado"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-fg-muted">Revísalo y adáptalo a tu atención antes de guardarlo.</p>
                        <button
                            type="button"
                            onClick={() => onChange({ enabled, text: suggestion() })}
                            className="text-xs font-semibold text-accent-ink hover:underline"
                        >
                            Usar texto sugerido
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
