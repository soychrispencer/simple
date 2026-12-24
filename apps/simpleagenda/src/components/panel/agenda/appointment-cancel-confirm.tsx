import { IconLoader2 } from '@tabler/icons-react';

type AppointmentCancelConfirmProps = {
    isSeries: boolean;
    savingStatus: string | null;
    onCancelOne: () => void;
    onCancelSeries: (scope: 'future' | 'all') => void;
    onClose: () => void;
};

export function AppointmentCancelConfirm({ isSeries, savingStatus, onCancelOne, onCancelSeries, onClose }: AppointmentCancelConfirmProps) {
    if (!isSeries) {
        return (
            <div className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs bg-(--color-error-bg) border border-(--color-error-border)">
                <span className="flex-1">¿Cancelar esta cita?</span>
                <button
                    onClick={() => onCancelOne()}
                    disabled={savingStatus === 'cancelled'}
                    className="rounded-button px-2.5 py-1 text-xs font-semibold transition-opacity hover:opacity-90 text-white bg-(--color-error-solid)"
                >
                    {savingStatus === 'cancelled' ? <IconLoader2 size={11} className="animate-spin" /> : 'Sí, cancelar'}
                </button>
                <button
                    onClick={() => onClose()}
                    className="agenda-panel-btn-outline border px-2.5 transition-colors inline-flex items-center justify-center h-9 rounded-button text-sm font-medium"
                >
                    No
                </button>
            </div>
        );
    }
    return (
        <div className="flex flex-col gap-2 rounded-xl px-3 py-3 text-xs bg-(--color-error-bg) border border-(--color-error-border)">
            <p>Esta cita es parte de una serie. ¿Qué quieres cancelar?</p>
            <div className="flex flex-col gap-1.5">
                <button
                    onClick={() => onCancelOne()}
                    disabled={!!savingStatus}
                    className="w-full rounded-lg px-3 py-2 text-left text-xs font-semibold transition-colors hover:bg-error-subtle border border-(--border) text-(--fg)"
                >
                    Solo esta cita
                </button>
                <button
                    onClick={() => onCancelSeries('future')}
                    disabled={!!savingStatus}
                    className="w-full rounded-lg px-3 py-2 text-left text-xs font-semibold transition-colors hover:bg-error-subtle border border-(--border) text-(--fg)"
                >
                    Esta y todas las futuras
                </button>
                <button
                    onClick={() => onCancelSeries('all')}
                    disabled={!!savingStatus}
                    className="w-full rounded-lg px-3 py-2 text-left text-xs font-semibold transition-colors hover:bg-error-subtle border border-(--color-error) text-(--color-error)"
                >
                    Toda la serie
                </button>
                <button
                    onClick={() => onClose()}
                    className="w-full rounded-lg px-3 py-1.5 text-center text-xs transition-colors hover:bg-(--bg-subtle)"
                >
                    Volver
                </button>
            </div>
        </div>
    );
}
