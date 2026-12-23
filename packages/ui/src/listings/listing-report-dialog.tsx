'use client';

import { useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { API_BASE } from '@simple/config';
import { PanelButton } from '../panel/panel-button';
import { PanelField } from '../panel/panel-display';
import { PanelNotice } from '../panel/panel-primitives';
import { PanelScrollModal } from '../panel/panel-scroll-modal';

const REASONS = [
    { value: 'estafa', label: 'Posible estafa' },
    { value: 'datos_falsos', label: 'Datos o precio falsos' },
    { value: 'no_disponible', label: 'Ya no está disponible' },
    { value: 'inapropiado', label: 'Contenido inapropiado' },
    { value: 'otro', label: 'Otro motivo' },
] as const;

export type ListingReportDialogProps = {
    open: boolean;
    listingId: string;
    title: string;
    onClose: () => void;
};

/** Reportar una publicación. No pide iniciar sesión; el equipo lo recibe en SimpleAdmin. */
export function ListingReportDialog({ open, listingId, title, onClose }: ListingReportDialogProps) {
    const [reason, setReason] = useState<string>('');
    const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle');
    const [error, setError] = useState('');
    // La misma clave al reintentar evita reportes repetidos; cambia si se edita el formulario.
    const requestId = useRef<string | null>(null);

    if (!open || typeof document === 'undefined') return null;

    function close() {
        onClose();
        setReason('');
        setStatus('idle');
        setError('');
        requestId.current = null;
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (status !== 'idle') return;
        const data = new FormData(event.currentTarget);
        requestId.current ??= crypto.randomUUID();
        setStatus('sending');
        setError('');
        try {
            const response = await fetch(`${API_BASE}/api/public/listing-reports`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'omit',
                signal: AbortSignal.timeout(20_000),
                body: JSON.stringify({
                    requestId: requestId.current,
                    listingId,
                    reason,
                    detail: String(data.get('detail') ?? ''),
                    email: String(data.get('email') ?? '').trim(),
                    website: String(data.get('website') ?? ''),
                }),
            });
            const result = await response.json().catch(() => null) as { ok?: boolean; error?: string } | null;
            if (!response.ok || !result?.ok) {
                setError(result?.error || 'No pudimos enviar el reporte. Inténtalo nuevamente.');
                setStatus('idle');
                return;
            }
            setStatus('sent');
        } catch {
            setError('No pudimos conectar. Inténtalo nuevamente; tu reporte no se duplicará.');
            setStatus('idle');
        }
    }

    // El diálogo vive fuera de la tarjeta, pero React igual le pasa sus clics: se detienen aquí.
    return createPortal(
        <div
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
            onTouchStart={(event) => event.stopPropagation()}
            onTouchEnd={(event) => event.stopPropagation()}
        >
            <PanelScrollModal title="Reportar publicación" subtitle={title} onClose={close} size="md" zIndexClass="z-[210]">
                {status === 'sent' ? (
                    <div className="space-y-4" role="status">
                        <p className="text-sm text-(--fg)">Gracias. Recibimos tu reporte y revisaremos la publicación.</p>
                        <div className="flex justify-end"><PanelButton size="sm" onClick={close}>Cerrar</PanelButton></div>
                    </div>
                ) : (
                    <form className="space-y-4" onSubmit={(event) => void submit(event)} onChange={() => { requestId.current = null; }}>
                        <fieldset className="space-y-2" disabled={status === 'sending'}>
                            <legend className="mb-2 text-sm font-medium text-(--fg)">¿Qué pasa con esta publicación?</legend>
                            {REASONS.map((item) => (
                                <label key={item.value} className="flex cursor-pointer items-center gap-3 rounded-xl border border-(--border) px-3 py-2.5 text-sm text-(--fg) transition hover:bg-(--bg-subtle) has-checked:border-(--accent)">
                                    <input type="radio" name="reason" required value={item.value} checked={reason === item.value} onChange={() => setReason(item.value)} className="h-4 w-4 accent-(--accent)" />
                                    {item.label}
                                </label>
                            ))}
                        </fieldset>
                        <PanelField label="Cuéntanos más" required={reason === 'otro'} hint={reason === 'otro' ? undefined : 'Opcional'}>
                            <textarea name="detail" maxLength={1000} rows={3} required={reason === 'otro'} className="form-textarea" />
                        </PanelField>
                        <PanelField label="Tu correo" hint="Opcional. Solo lo usaremos si necesitamos más información.">
                            <input name="email" type="email" maxLength={254} autoComplete="email" className="form-input" />
                        </PanelField>
                        <input name="website" type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
                        {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                        <div className="flex justify-end gap-2">
                            <PanelButton type="button" variant="secondary" size="sm" onClick={close}>Cancelar</PanelButton>
                            <PanelButton type="submit" size="sm" disabled={!reason || status === 'sending'}>{status === 'sending' ? 'Enviando…' : 'Enviar reporte'}</PanelButton>
                        </div>
                    </form>
                )}
            </PanelScrollModal>
        </div>,
        document.body,
    );
}
