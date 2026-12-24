import Link from 'next/link';
import { useState } from 'react';
import {
    IconBan, IconBrandWhatsapp, IconBuildingBank, IconCash, IconCertificate, IconCheck, IconDots, IconEdit, IconLoader2, IconMail, IconMessage, IconReceipt,
} from '@tabler/icons-react';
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

const menuItemClass = 'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-(--bg-subtle) disabled:opacity-60';

/** Botones fijos del detalle y menú «Más acciones». */
export function AppointmentActions({
    appointment: appt, whatsapp, savingStatus, markingPaid, resendingEmail, onStatusChange, onEdit, onMarkPaid, onResendEmail, onAskCancel,
}: AppointmentActionsProps) {
    const [menuOpen, setMenuOpen] = useState(false);
    const closeMenu = () => setMenuOpen(false);
    const isOpenStatus = isOpenAppointment(appt);
    const hasPendingPaymentAction = hasPendingPayment(appt);
    const canMarkPaid = appt.status !== 'cancelled' && appt.paymentStatus !== 'paid';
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
            <button
                type="button"
                aria-label="Más acciones"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((open) => !open)}
                className="agenda-panel-btn-outline inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-button border transition-colors hover:bg-(--bg-subtle)"
            >
                <IconDots size={18} />
            </button>

            {menuOpen && (
                <>
                    <button type="button" aria-label="Cerrar menú" className="fixed inset-0 z-10 cursor-default" onClick={closeMenu} />
                    <div
                        role="menu"
                        className="absolute bottom-full right-0 z-20 mb-2 w-72 max-w-[calc(100vw-2.5rem)] rounded-2xl border p-1.5 shadow-xl bg-(--surface) border-(--border)"
                    >
                        <button type="button" role="menuitem" className={menuItemClass} onClick={() => { closeMenu(); onEdit(); }}>
                            <IconEdit size={16} /> Editar cita
                        </button>
                        <Link
                            role="menuitem"
                            href={`/panel/mensajes?contextType=agenda_appointment&contextId=${encodeURIComponent(appt.id)}`}
                            className={menuItemClass}
                            onClick={closeMenu}
                        >
                            <IconMessage size={16} /> Mensajes de la cita
                        </Link>
                        <a
                            role="menuitem"
                            href={`/comprobante/${encodeURIComponent(appt.id)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={menuItemClass}
                            onClick={closeMenu}
                        >
                            <IconReceipt size={16} /> Comprobante PDF
                        </a>
                        {appt.status !== 'cancelled' && (
                            <a
                                role="menuitem"
                                href={`/certificado/${encodeURIComponent(appt.id)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={menuItemClass}
                                onClick={closeMenu}
                            >
                                <IconCertificate size={16} /> Certificado de atención
                            </a>
                        )}

                        {canMarkPaid && (
                            <>
                                <div className="my-1 border-t border-(--border)" />
                                <button type="button" role="menuitem" className={menuItemClass} disabled={markingPaid} onClick={() => { closeMenu(); onMarkPaid('cash'); }}>
                                    <IconCash size={16} /> {appt.paymentStatus === 'pending' && appt.depositAmount ? 'Abono recibido en efectivo' : appt.paymentStatus === 'partial' ? 'Saldo pagado en efectivo' : 'Marcar pagada en efectivo'}
                                </button>
                                <button type="button" role="menuitem" className={menuItemClass} disabled={markingPaid} onClick={() => { closeMenu(); onMarkPaid('transfer'); }}>
                                    <IconBuildingBank size={16} /> {appt.paymentStatus === 'pending' && appt.depositAmount ? 'Abono recibido por transferencia' : appt.paymentStatus === 'partial' ? 'Saldo pagado por transferencia' : 'Marcar pagada por transferencia'}
                                </button>
                            </>
                        )}

                        {isOpenStatus && (
                            <>
                                <div className="my-1 border-t border-(--border)" />
                                <button
                                    type="button"
                                    role="menuitem"
                                    disabled={resendingEmail}
                                    className={menuItemClass}
                                    onClick={() => { closeMenu(); onResendEmail(); }}
                                >
                                    {resendingEmail ? <IconLoader2 size={16} className="animate-spin" /> : <IconMail size={16} />}
                                    {hasPendingPaymentAction ? 'Enviar cobro y recordatorio por correo' : 'Reenviar recordatorio por correo'}
                                </button>
                                <a
                                    role="menuitem"
                                    href={reminderWaUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className={menuItemClass}
                                    onClick={closeMenu}
                                >
                                    <IconBrandWhatsapp size={16} className="text-(--whatsapp-ink)" />
                                    {hasPendingPaymentAction ? 'Enviar cobro por WhatsApp' : 'Reenviar recordatorio por WhatsApp'}
                                </a>
                            </>
                    )}

                        {waItems.length > 0 && (
                            <>
                                <div className="my-1 border-t border-(--border)" />
                                {waItems.map((item) => (
                                    <a
                                        key={item.label}
                                        role="menuitem"
                                        href={buildWhatsAppClickUrl(waPhone, item.message)}
                                        target="_blank"
                                        rel="noreferrer"
                                        className={menuItemClass}
                                        onClick={closeMenu}
                                    >
                                        <IconBrandWhatsapp size={16} className="text-(--whatsapp-ink)" /> {item.label}
                                    </a>
                                ))}
                            </>
                        )}

                        {isOpenStatus && (
                            <>
                                <div className="my-1 border-t border-(--border)" />
                                <button
                                    type="button"
                                    role="menuitem"
                                    className={`${menuItemClass} text-(--color-error)`}
                                    onClick={() => { closeMenu(); onAskCancel(); }}
                                >
                                    <IconBan size={16} /> Cancelar cita
                                </button>
                            </>
                        )}
                    </div>
                </>
            )}
        </div>
    );
}
