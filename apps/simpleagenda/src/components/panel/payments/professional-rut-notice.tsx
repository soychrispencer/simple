'use client';

import { useState } from 'react';
import { IconId, IconLoader2 } from '@tabler/icons-react';
import { formatRut, validateRut } from '@simple/utils';
import { saveAgendaProfile } from '@/lib/agenda-api';

/** Pide el RUT del profesional una vez: aparece en los comprobantes para reembolso. */
export function ProfessionalRutNotice({ onSaved }: { onSaved: (rut: string) => void }) {
    const [value, setValue] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const save = async () => {
        const rut = value.trim();
        if (!rut || !validateRut(formatRut(rut))) {
            setError('Revisa tu RUT: no parece válido.');
            return;
        }
        setSaving(true);
        setError('');
        const result = await saveAgendaProfile({ professionalRut: rut })
            .catch((err: unknown) => ({ ok: false as const, profile: undefined, error: err instanceof Error ? err.message : undefined }));
        setSaving(false);
        if (!result.ok) {
            setError(result.error ?? 'No se pudo guardar tu RUT.');
            return;
        }
        onSaved(result.profile?.professionalRut ?? formatRut(rut).toUpperCase());
    };

    return (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border p-4 agenda-pagos-surface">
            <IconId size={18} className="shrink-0" style={{ color: 'var(--accent-ink)' }} />
            <div className="min-w-[14rem] flex-1">
                <p className="text-sm font-semibold" style={{ color: 'var(--fg)' }}>Agrega tu RUT a los comprobantes</p>
                <p className="text-xs agenda-pagos-muted">Lo piden la Isapre o el seguro para reembolsar. Solo aparece en certificados y comprobantes.</p>
                {error ? <p role="alert" className="mt-1 text-xs" style={{ color: 'var(--color-error)' }}>{error}</p> : null}
            </div>
            <div className="flex items-center gap-2">
                <input
                    value={value}
                    onChange={(event) => { setValue(event.target.value); setError(''); }}
                    onKeyDown={(event) => { if (event.key === 'Enter') void save(); }}
                    placeholder="12.345.678-9"
                    maxLength={14}
                    aria-label="Tu RUT"
                    className="field-input w-36"
                />
                <button
                    type="button"
                    onClick={() => void save()}
                    disabled={saving || !value.trim()}
                    className="inline-flex items-center gap-1.5 rounded-button px-3 py-2 text-sm font-semibold disabled:opacity-60"
                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                >
                    {saving ? <IconLoader2 size={14} className="animate-spin" /> : null}
                    Guardar
                </button>
            </div>
        </div>
    );
}
