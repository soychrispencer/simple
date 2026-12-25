'use client';

import { useState, type ReactNode } from 'react';
import { PanelScrollModal, PanelButton } from '@simple/ui/panel';
import { PanelField } from '@simple/ui/panel';
import { IconCheck, IconLoader2, IconX } from '@tabler/icons-react';
import { type Serenata, serenatasApi } from '@/lib/serenatas-api';
import { isEventBeforeToday, needsClosure } from '@/lib/serenata-dates';
import { FieldTextarea, FormFeedback, type FormStatus } from './shared';

export function canOwnerCompleteSerenata(item: Serenata, timezone?: string): boolean {
    return item.status === 'scheduled' || needsClosure(item, timezone);
}

export function canOwnerCancelSerenata(item: Serenata, timezone?: string): boolean {
    return (item.status === 'scheduled' || item.status === 'accepted_pending_group')
        && !isEventBeforeToday(item.eventDate, timezone);
}

export function shouldShowSerenataPastDateNotice(item: Serenata, timezone?: string): boolean {
    return (item.status === 'scheduled' || item.status === 'accepted_pending_group')
        && isEventBeforeToday(item.eventDate, timezone);
}

export function SerenataPastDateNotice({ item, timezone }: { item: Serenata; timezone?: string }) {
    if (!shouldShowSerenataPastDateNotice(item, timezone)) return null;
    return (
        <p className="text-xs text-fg-muted">
            Ya pasó la fecha. Márcala como realizada para que cuente en tus ganancias.
        </p>
    );
}

export function SerenataClosureActions({
    item,
    refresh,
    size = 'sm',
    inline = false,
    timezone,
    canComplete = true,
}: {
    item: Serenata;
    refresh: () => Promise<void>;
    size?: 'sm' | 'default';
    /** Botones en la misma fila que otras acciones; aviso de fecha pasada va fuera (p. ej. footer de la card). */
    inline?: boolean;
    timezone?: string;
    /** Antes del día no hay nada que dar por hecho. */
    canComplete?: boolean;
}) {
    const [loadingAction, setLoadingAction] = useState<'complete' | 'cancel' | null>(null);
    const [cancelOpen, setCancelOpen] = useState(false);
    const [status, setStatus] = useState<FormStatus>({ loading: false, error: null, ok: null });
    const [cancelReason, setCancelReason] = useState('');
    const showActions = canOwnerCompleteSerenata(item, timezone) || canOwnerCancelSerenata(item, timezone);
    const cancelBlocked = shouldShowSerenataPastDateNotice(item, timezone);

    if (!showActions) return null;

    const btnSize = size === 'sm' ? 'sm' as const : undefined;

    async function complete() {
        setLoadingAction('complete');
        setStatus({ loading: true, error: null, ok: null });
        const response = await serenatasApi.updateSerenataStatus(item.id, 'complete');
        setLoadingAction(null);
        if (!response.ok) {
            setStatus({ loading: false, error: response.error ?? 'No pudimos completar la serenata.', ok: null });
            return;
        }
        setStatus({ loading: false, error: null, ok: 'Serenata completada.' });
        await refresh();
    }

    async function submitCancel() {
        const reason = cancelReason.trim();
        if (reason.length < 3) {
            setStatus({ loading: false, error: 'Indica un motivo de al menos 3 caracteres.', ok: null });
            return;
        }
        setLoadingAction('cancel');
        setStatus({ loading: true, error: null, ok: null });
        const response = await serenatasApi.updateSerenataStatus(item.id, 'cancel', { cancelReason: reason });
        setLoadingAction(null);
        if (!response.ok) {
            setStatus({ loading: false, error: response.error ?? 'No pudimos cancelar la serenata.', ok: null });
            return;
        }
        setCancelOpen(false);
        setCancelReason('');
        setStatus({ loading: false, error: null, ok: 'Serenata cancelada.' });
        await refresh();
    }

    const buttons = (
        <>
            {canComplete && canOwnerCompleteSerenata(item) ? (
                <PanelButton size={btnSize} variant="secondary" disabled={loadingAction != null} onClick={() => void complete()}>
                    {loadingAction === 'complete' ? <IconLoader2 size={13} className="animate-spin" /> : <IconCheck size={13} />}
                    Marcar realizada
                </PanelButton>
            ) : null}
            {canOwnerCancelSerenata(item) ? (
                <PanelButton
                    size={btnSize}
                    variant="secondary"
                    disabled={loadingAction != null}
                    onClick={() => {
                        setStatus({ loading: false, error: null, ok: null });
                        setCancelOpen(true);
                    }}
                >
                    <IconX size={13} />
                    Cancelar
                </PanelButton>
            ) : null}
        </>
    );

    return (
        <>
            {inline ? buttons : (
                <>
                    {cancelBlocked ? (
                        <p className="w-full text-xs text-fg-muted">Ya pasó la fecha. Márcala como realizada para que cuente en tus ganancias.</p>
                    ) : null}
                    <ButtonsRow>{buttons}</ButtonsRow>
                </>
            )}
            {status.ok && !cancelOpen ? (
                <p className={`text-xs text-success ${inline ? 'basis-full w-full' : 'w-full'}`}>{status.ok}</p>
            ) : null}
            {status.error && !cancelOpen ? (
                <p className={`text-xs text-danger ${inline ? 'basis-full w-full' : 'w-full'}`}>{status.error}</p>
            ) : null}
            {cancelOpen ? (
                <PanelScrollModal
                title="Cancelar serenata"
                description="Indica el motivo. El cliente recibirá una notificación."
                onClose={() => setCancelOpen(false)}
                size="lg"
                zIndexClass="z-[90]"
                footer={(
                    <div className="modal-actions">
                            <PanelButton variant="secondary" disabled={loadingAction === 'cancel'} onClick={() => setCancelOpen(false)}>
                                Volver
                            </PanelButton>
                            <PanelButton variant="danger" disabled={loadingAction === 'cancel'} onClick={() => void submitCancel()}>
                                {loadingAction === 'cancel' ? <IconLoader2 size={15} className="animate-spin" /> : null}
                                Confirmar cancelación
                            </PanelButton>
                    </div>
                )}
            >
                        <PanelField className="mt-4" label="Motivo" required>
                            <FieldTextarea
                                value={cancelReason}
                                onChange={(event) => setCancelReason(event.target.value)}
                                rows={4}
                                placeholder="Ej.: el cliente reprogramó por fuera de la app"
                            />
                        </PanelField>
                        <FormFeedback status={status} />
        </PanelScrollModal>
            ) : null}
        </>
    );
}

function ButtonsRow({ children, className = '' }: { children: ReactNode; className?: string }) {
    return <div className={`flex flex-wrap gap-2 ${className}`.trim()}>{children}</div>;
}
