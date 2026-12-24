import {
    IconBan, IconBrandWhatsapp, IconBuildingBank, IconCash, IconCertificate, IconCheck, IconEdit, IconLoader2, IconMail, IconMessage, IconReceipt,
} from '@tabler/icons-react';
import { SimpleMenu } from '@simple/ui/layout';
import type { AgendaAppointment } from '@/lib/agenda-api';
import { STATUS_LABELS } from '@/lib/appointment-status';
import { buildWhatsAppClickUrl } from '@/lib/whatsapp-click';
import { hasPendingPayment, isOpenAppointment } from './agenda-helpers';
import type { AppointmentWhatsApp } from './appointment-whatsapp';

type AppointmentActionsProps = {
    appointment: AgendaAppointment;
    whatsapp: AppointmentWhatsApp;
    savingStatus: string | null;
    markingPaid: boolean;
    resendingEmail: boolean;
    onStatusChange: (status: string) => void;
    onEdit: () => void;
    onMarkPaid: (method: 'cash' | 'transfer') => void;
    onResendEmail: () => void;
    onAskCancel: () => void;
};

/** Botones fijos del detalle y menú «Más acciones». */
export function AppointmentActions({
    appointment: appt, whatsapp, savingStatus, markingPaid, resendingEmail, onStatusChange, onEdit, onMarkPaid, onResendEmail, onAskCancel,
}: AppointmentActionsProps) {
    const isOpenStatus = isOpenAppointment(appt);
    const hasPendingPaymentAction = hasPendingPayment(appt);
    const canMarkPaid = appt.status !== 'cancelled' && appt.paymentStatus !== 'paid';
    const paidLabel = appt.paymentStatus === 'pending' && appt.depositAmount ? 'Abono recibido' : appt.paymentStatus === 'partial' ? 'Saldo pagado' : 'Marcar pagada';
    const { phone: waPhone, reminderUrl: reminderWaUrl, items: waItems } = whatsapp;

    return (
        <div className="relative flex items-center gap-2">
            {isOpenStatus ? (
                <>
                    <button
                        type="button"
                        onClick={() => onStatusChange('completed')}
                        disabled={!!savingStatus}
                        className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-60 bg-(--button-primary-bg) text-(--button-primary-color)"
                    >
                        {savingStatus === 'completed' ? <IconLoader2 size={15} className="animate-spin" /> : <IconCheck size={15} />}
                        Completada
                    </button>
                    {appt.status !== 'no_show' && (
                        <button
                            type="button"
                            onClick={() => onStatusChange('no_show')}
                            disabled={!!savingStatus}
                            className="agenda-panel-btn-outline inline-flex flex-1 items-center justify-center gap-2 border transition-colors hover:bg-(--bg-subtle) disabled:opacity-60 h-10 rounded-button text-sm font-medium"
                        >
                            {savingStatus === 'no_show' ? <IconLoader2 size={15} className="animate-spin" /> : null}
                            No asistió
                        </button>
                    )}
                </>
            ) : (
                <p className="flex-1 text-sm text-(--fg-muted)">
                    Cita {(STATUS_LABELS[appt.status] ?? appt.status).toLowerCase()}
                </p>
            )}
            <SimpleMenu
                label="Más acciones"
                items={[
                    { label: 'Editar cita', icon: <IconEdit size={18} aria-hidden />, onSelect: onEdit },
                    { label: 'Mensajes de la cita', icon: <IconMessage size={18} aria-hidden />, href: `/panel/mensajes?contextType=agenda_appointment&contextId=${encodeURIComponent(appt.id)}` },
                    { label: 'Comprobante PDF', icon: <IconReceipt size={18} aria-hidden />, href: `/comprobante/${encodeURIComponent(appt.id)}`, external: true },
                    appt.status !== 'cancelled' && { label: 'Certificado de atención', icon: <IconCertificate size={18} aria-hidden />, href: `/certificado/${encodeURIComponent(appt.id)}`, external: true },
                    canMarkPaid && { label: `${paidLabel} en efectivo`, icon: <IconCash size={18} aria-hidden />, disabled: markingPaid, separated: true, onSelect: () => onMarkPaid('cash') },
                    canMarkPaid && { label: `${paidLabel} por transferencia`, icon: <IconBuildingBank size={18} aria-hidden />, disabled: markingPaid, onSelect: () => onMarkPaid('transfer') },
                    isOpenStatus && { label: hasPendingPaymentAction ? 'Enviar cobro y recordatorio por correo' : 'Reenviar recordatorio por correo', icon: <IconMail size={18} aria-hidden />, disabled: resendingEmail, separated: true, onSelect: onResendEmail },
                    isOpenStatus && { label: hasPendingPaymentAction ? 'Enviar cobro por WhatsApp' : 'Reenviar recordatorio por WhatsApp', icon: <IconBrandWhatsapp size={18} aria-hidden />, href: reminderWaUrl, external: true },
                    ...waItems.map((item, index) => ({ label: item.label, icon: <IconBrandWhatsapp size={18} aria-hidden />, href: buildWhatsAppClickUrl(waPhone, item.message), external: true, separated: index === 0 })),
                    isOpenStatus && { label: 'Cancelar cita', icon: <IconBan size={18} aria-hidden />, separated: true, onSelect: onAskCancel },
                ]}
            />
        </div>
    );
}
