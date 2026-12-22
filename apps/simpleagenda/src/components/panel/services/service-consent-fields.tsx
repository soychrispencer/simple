'use client';

import { IconFileCertificate } from '@tabler/icons-react';
import { PanelSwitch } from '@simple/ui/panel';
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
        <div className="space-y-3 rounded-2xl border border-border p-3">
            <div className="flex items-center gap-3">
                <IconFileCertificate size={18} className="shrink-0 text-fg-muted" aria-hidden />
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-fg">Consentimiento informado</p>
                    <p className="text-xs text-fg-muted">La persona lo lee y lo firma antes de confirmar.</p>
                </div>
                <PanelSwitch
                    checked={enabled}
                    ariaLabel="Pedir consentimiento informado"
                    onChange={(next) => onChange({ enabled: next, text: next && !text.trim() ? suggestion() : text })}
                />
            </div>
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
