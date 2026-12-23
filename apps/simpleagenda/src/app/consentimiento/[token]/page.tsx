'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { IconAlertCircle, IconCheck, IconFileCertificate, IconLoader2, IconSignature } from '@tabler/icons-react';
import { fetchPublicConsent, signPublicConsent, type PublicConsent } from '@/lib/agenda-api';

function fmtSignedAt(iso: string | null): string {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString('es-CL', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Consentimiento informado: la persona lo lee y lo firma desde el enlace que le mandó el profesional. */
export default function ConsentSignPage() {
    const params = useParams<{ token: string }>();
    const token = params?.token ?? '';

    const [consent, setConsent] = useState<PublicConsent | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [accepted, setAccepted] = useState(false);
    const [signerName, setSignerName] = useState('');
    const [signerRut, setSignerRut] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!token) return;
        let active = true;
        void fetchPublicConsent(token).then((result) => {
            if (!active) return;
            if (result.ok && result.consent) {
                setConsent(result.consent);
                setSignerName(result.consent.suggestedName);
            } else {
                setLoadError(result.error ?? 'Este enlace ya no está disponible.');
            }
            setLoading(false);
        });
        return () => { active = false; };
    }, [token]);

    const handleSign = async () => {
        if (!accepted) {
            setError('Marca que leíste y aceptas el consentimiento.');
            return;
        }
        if (signerName.trim().length < 3) {
            setError('Escribe tu nombre completo para firmar.');
            return;
        }
        setError('');
        setSubmitting(true);
        const result = await signPublicConsent(token, {
            accepted: true,
            signerName: signerName.trim(),
            signerRut: signerRut.trim() || undefined,
        });
        setSubmitting(false);
        if (result.ok && result.consent) {
            setConsent(result.consent);
        } else {
            setError(result.error ?? 'No pudimos registrar tu firma. Inténtalo de nuevo.');
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center p-6 bg-(--bg)">
                <IconLoader2 size={28} className="animate-spin text-(--fg-muted)" />
            </div>
        );
    }

    if (!consent) {
        return (
            <div className="min-h-screen flex items-center justify-center p-6 bg-(--bg)">
                <div className="text-center max-w-sm">
                    <IconAlertCircle size={44} className="mx-auto mb-4 text-(--color-error)" />
                    <h1 className="text-xl font-semibold mb-2 text-(--fg)">Enlace no disponible</h1>
                    <p className="text-sm text-(--fg-muted)">{loadError}</p>
                </div>
            </div>
        );
    }

    const prof = consent.professional;
    const signed = consent.status === 'signed';

    return (
        <div className="min-h-screen flex items-start justify-center p-4 md:p-8 bg-(--bg)">
            <div className="w-full max-w-2xl rounded-2xl border p-6 md:p-8 bg-(--surface)" style={{ borderColor: 'var(--border)' }}>
                <div className="flex items-center gap-3 mb-5">
                    {prof?.avatarUrl ? (
                        <img
                            src={prof.avatarUrl}
                            alt={prof.displayName}
                            className="w-12 h-12 rounded-full object-cover border"
                            style={{ borderColor: 'var(--border)' }}
                        />
                    ) : (
                        <span className="w-12 h-12 rounded-full flex items-center justify-center bg-(--accent-soft) text-(--accent-ink)">
                            <IconFileCertificate size={22} />
                        </span>
                    )}
                    <div className="min-w-0">
                        <div className="text-xs uppercase tracking-wide text-(--fg-muted)">Consentimiento informado</div>
                        <div className="text-base font-semibold truncate text-(--fg)">
                            {prof?.displayName || 'Profesional'}
                            {prof?.profession ? <span className="font-normal text-(--fg-muted)"> · {prof.profession}</span> : null}
                        </div>
                    </div>
                </div>

                <h1 className="text-lg md:text-xl font-semibold mb-3 text-(--fg)">{consent.title}</h1>
                <div
                    className="whitespace-pre-wrap rounded-xl border p-4 text-sm leading-relaxed bg-(--bg-subtle) text-(--fg-secondary)"
                    style={{ borderColor: 'var(--border)' }}
                >
                    {consent.body}
                </div>

                {signed ? (
                    <div className="mt-6 flex items-start gap-3 rounded-xl border p-4 bg-(--accent-soft)" style={{ borderColor: 'var(--accent)' }}>
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-(--accent) text-(--accent-contrast)">
                            <IconCheck size={18} />
                        </span>
                        <div>
                            <p className="text-sm font-semibold text-(--fg)">Consentimiento firmado</p>
                            <p className="text-sm text-(--fg-secondary)">
                                Firmado por {consent.signerName ?? '—'}{consent.signedAt ? ` el ${fmtSignedAt(consent.signedAt)}` : ''}. Ya puedes cerrar esta página.
                            </p>
                        </div>
                    </div>
                ) : (
                    <>
                        <label className="mt-6 flex items-start gap-3 cursor-pointer select-none text-sm text-(--fg)">
                            <input
                                type="checkbox"
                                checked={accepted}
                                onChange={(event) => { setAccepted(event.target.checked); setError(''); }}
                                className="mt-0.5 size-4 shrink-0"
                            />
                            <span>Leí el consentimiento informado y acepto recibir la atención de forma libre y voluntaria.</span>
                        </label>

                        <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_11rem]">
                            <div>
                                <label htmlFor="consent-signer-name" className="block text-xs font-medium mb-1.5 text-(--fg-muted)">
                                    Firma: tu nombre completo *
                                </label>
                                <input
                                    id="consent-signer-name"
                                    type="text"
                                    autoComplete="name"
                                    value={signerName}
                                    onChange={(event) => { setSignerName(event.target.value); setError(''); }}
                                    maxLength={160}
                                    className="w-full px-3 py-2.5 rounded-xl border text-sm outline-none focus:border-(--accent)"
                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--fg)' }}
                                />
                            </div>
                            <div>
                                <label htmlFor="consent-signer-rut" className="block text-xs font-medium mb-1.5 text-(--fg-muted)">
                                    RUT (opcional)
                                </label>
                                <input
                                    id="consent-signer-rut"
                                    type="text"
                                    value={signerRut}
                                    onChange={(event) => { setSignerRut(event.target.value); setError(''); }}
                                    placeholder="12.345.678-9"
                                    maxLength={14}
                                    className="w-full px-3 py-2.5 rounded-xl border text-sm outline-none focus:border-(--accent)"
                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--fg)' }}
                                />
                            </div>
                        </div>

                        {error ? (
                            <div
                                role="alert"
                                className="mt-4 text-sm px-3 py-2 rounded-lg border flex items-start gap-2 bg-(--color-error-bg) text-(--color-error)"
                                style={{ borderColor: 'var(--color-error-border)' }}
                            >
                                <IconAlertCircle size={14} className="mt-0.5 shrink-0" />
                                <span>{error}</span>
                            </div>
                        ) : null}

                        <button
                            type="button"
                            onClick={() => void handleSign()}
                            disabled={submitting}
                            className="mt-5 w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold transition-opacity disabled:opacity-60 bg-(--accent) text-(--accent-contrast)"
                        >
                            {submitting ? <IconLoader2 size={15} className="animate-spin" /> : <IconSignature size={16} />}
                            Firmar consentimiento
                        </button>
                        <p className="mt-3 text-center text-xs text-(--fg-muted)">
                            Se guarda la fecha, la hora y tu nombre como firma. Puedes pedir que se revoque cuando quieras.
                        </p>
                    </>
                )}
            </div>
        </div>
    );
}
