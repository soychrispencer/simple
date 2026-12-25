import { useState } from 'react';
import { IconCheck, IconCopy, IconHeart, IconLoader2 } from '@tabler/icons-react';
import { WhatsAppClickButton } from '@/components/whatsapp-click-button';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { createNpsTokenForAppointment } from '@/lib/agenda-api';
import { buildNpsSurveyWaMessage } from '@/lib/whatsapp-click';

/** Enlace de la encuesta de satisfacción, para citas completadas. */
export function AppointmentSurvey({ appointmentId, phone }: { appointmentId: string; phone: string | null }) {
    const vocab = useAgendaVocab();
    const [shareUrl, setShareUrl] = useState('');
    const [loading, setLoading] = useState(false);
    const [copied, setCopied] = useState(false);

    const generate = async () => {
        setLoading(true);
        const token = await createNpsTokenForAppointment(appointmentId);
        setLoading(false);
        if (token) setShareUrl(`${window.location.origin}/nps/${token}`);
    };

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(shareUrl);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            // Sin permiso para copiar: el enlace queda a la vista.
        }
    };

    return (
        <div className="flex flex-col gap-2 pt-3 border-t">
            <div className="flex items-center gap-2">
                <span
                    className="w-7 h-7 rounded-lg border flex items-center justify-center agenda-panel-btn-muted"
                >
                    <IconHeart size={13} />
                </span>
                <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold">Encuesta de satisfacción</p>
                    <p className="text-xs">
                        Comparte el enlace para que tu {vocab.client} responda.
                    </p>
                </div>
            </div>
            {!shareUrl ? (
                <button
                    type="button"
                    onClick={() => void generate()}
                    disabled={loading}
                    className="inline-flex items-center justify-center gap-2 px-3 border transition-colors hover:bg-(--bg-subtle) disabled:opacity-60 agenda-panel-btn-outline h-10 rounded-button text-sm font-medium border-(--border) text-(--fg)"
                >
                    {loading ? <IconLoader2 size={13} className="animate-spin" /> : <IconHeart size={13} />}
                    Crear encuesta
                </button>
            ) : (
                <div className="flex flex-col gap-2">
                    <div
                        className="px-3 py-2 rounded-xl border text-xs break-all font-mono bg-(--bg-subtle) text-(--fg-secondary) border-(--border)"
                    >
                        {shareUrl}
                    </div>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={() => void copy()}
                            className="flex-1 inline-flex items-center justify-center gap-2 px-3 border transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline h-10 rounded-button text-sm font-medium border-(--border) text-(--fg)"
                            aria-label="Copiar enlace de la encuesta"
                        >
                            {copied ? <IconCheck size={13} /> : <IconCopy size={13} />}
                            {copied ? 'Copiado' : 'Copiar enlace'}
                        </button>
                        {phone ? (
                                <WhatsAppClickButton
                                    phone={phone}
                                    message={buildNpsSurveyWaMessage({ surveyUrl: shareUrl })}
                                    iconOnly
                                    className="w-10 h-10"
                                    aria-label="Enviar encuesta por WhatsApp"
                                />
                            ) : null}
                    </div>
                </div>
            )}
        </div>
    );
}
