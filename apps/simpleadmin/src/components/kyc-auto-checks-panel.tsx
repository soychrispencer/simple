'use client';

import { useState } from 'react';
import { runAdminFansVerificationAutoChecks, type AdminFansKycAutoChecks } from '@/lib/api';

const OVERALL: Record<AdminFansKycAutoChecks['overall'], { label: string; color: string; bg: string }> = {
    ok: { label: 'Todo coincide', color: '#047857', bg: 'rgba(16,185,129,0.12)' },
    review: { label: 'Revisar con atención', color: '#B45309', bg: 'rgba(245,158,11,0.14)' },
    alert: { label: 'Alerta', color: '#BE123C', bg: 'rgba(244,63,94,0.12)' },
};

function dateLine(d: AdminFansKycAutoChecks['date']): string {
    if (d.status === 'match') {
        return d.declaredIsMinor
            ? `La fecha declarada (${d.declared}) aparece en el documento y es de un menor de edad.`
            : `La fecha declarada (${d.declared}) aparece en el documento.`;
    }
    if (d.status === 'no_text') return 'No se pudo leer texto en el documento (foto borrosa, oscura o recortada).';
    if (d.status === 'error') return 'Falló la lectura del documento.';
    return d.foundDates.length > 0
        ? `La fecha declarada (${d.declared}) no aparece. Fechas leídas: ${d.foundDates.join(', ')}.`
        : `La fecha declarada (${d.declared}) no aparece y no se leyó ninguna fecha.`;
}

function faceLine(f: AdminFansKycAutoChecks['face']): string {
    const pct = f.similarity === null ? '' : ` (similitud ${Math.round(f.similarity * 100)}%)`;
    switch (f.status) {
        case 'same_person': return `La selfie parece la misma persona del documento${pct}.`;
        case 'unsure': return `No es claro si es la misma persona${pct}. Compáralas tú.`;
        case 'different': return `La selfie parece otra persona${pct}.`;
        case 'no_face_document': return 'No se encontró una cara en la foto del documento.';
        case 'no_face_selfie': return 'No se encontró una cara clara en la selfie.';
        default: return 'Falló la comparación de caras.';
    }
}

export function KycAutoChecksPanel({
    verificationId,
    checks,
    onDone,
}: {
    verificationId: string;
    checks: AdminFansKycAutoChecks | null | undefined;
    onDone: (message: string, isError?: boolean) => void;
}) {
    const [running, setRunning] = useState(false);

    async function rerun() {
        setRunning(true);
        try {
            await runAdminFansVerificationAutoChecks(verificationId);
            onDone('Análisis automático actualizado.');
        } catch (err) {
            onDone(err instanceof Error ? err.message : 'No pudimos analizar las imágenes.', true);
        } finally {
            setRunning(false);
        }
    }

    const rerunButton = (
        <button
            type="button"
            disabled={running}
            onClick={() => void rerun()}
            className="font-semibold underline disabled:opacity-50"
            style={{ color: 'var(--accent-ink)' }}
        >
            {running ? 'Analizando…' : checks ? 'Analizar de nuevo' : 'Analizar ahora'}
        </button>
    );

    if (!checks) {
        return (
            <div className="mt-2 rounded-lg border p-2 text-[11px] flex flex-wrap items-center gap-2" style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}>
                Ayudas automáticas: aún sin análisis. {rerunButton}
            </div>
        );
    }

    const tone = OVERALL[checks.overall];
    const realPct = checks.face.selfieRealScore === null ? null : Math.round(checks.face.selfieRealScore * 100);

    return (
        <div className="mt-2 rounded-lg border p-2.5 text-[11px] space-y-1" style={{ borderColor: 'var(--border)' }}>
            <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full px-2 py-0.5 font-bold" style={{ color: tone.color, background: tone.bg }}>
                    Ayudas automáticas · {tone.label}
                </span>
                {rerunButton}
            </div>
            <div>📄 {dateLine(checks.date)}</div>
            <div>🙂 {faceLine(checks.face)}</div>
            {realPct !== null ? (
                <div>
                    📷 Selfie {realPct >= 50 ? 'parece tomada en vivo' : 'podría ser foto de una pantalla o impresa'} ({realPct}%).
                </div>
            ) : null}
            {checks.duplicates.sameImageForBoth ? <div>⚠️ El documento y la selfie son la misma imagen.</div> : null}
            {checks.duplicates.reusedInOtherProfiles > 0 ? (
                <div>⚠️ Estas fotos ya se usaron en otra verificación de otro perfil.</div>
            ) : null}
            <div style={{ color: 'var(--fg-muted)' }}>
                Son señales de apoyo, no una decisión. No detectan documentos falsificados: la revisión final es tuya.
            </div>
        </div>
    );
}
