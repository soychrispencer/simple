'use client';

import { useEffect, useState } from 'react';
import { IconDeviceMobileDollar, IconQrcode } from '@tabler/icons-react';
import { PanelButton, PanelNotice, PanelScrollModal, useToast } from '@simple/ui/panel';
import { useResto } from '@/components/resto-context';
import { restoTillApi, type PointTerminal, type RestoPayment } from '@/lib/resto-api';

const STORAGE_KEY = 'simpleresto:terminal';

/** La terminal de esta caja: se recuerda en el equipo, porque cada caja tiene la suya. */
export function readTerminal(): string | null {
    try {
        return localStorage.getItem(STORAGE_KEY);
    } catch {
        return null;
    }
}
function saveTerminal(id: string | null) {
    try {
        if (id) localStorage.setItem(STORAGE_KEY, id);
        else localStorage.removeItem(STORAGE_KEY);
    } catch {
        // Sin almacenamiento: se elige de nuevo la próxima vez.
    }
}

/** QR en pantalla o una terminal Point. Sin terminales, queda solo el QR. */
export function PointChoice({ locationId, value, disabled, onChange }: { locationId: string; value: string | null; disabled: boolean; onChange: (terminalId: string | null) => void }) {
    const { toast } = useToast();
    const { can } = useResto();
    const [terminals, setTerminals] = useState<PointTerminal[] | null>(null);
    const [preparing, setPreparing] = useState<string | null>(null);
    useEffect(() => {
        let cancelled = false;
        void restoTillApi.terminals(locationId).then((result) => { if (!cancelled) setTerminals(result.ok ? result.data : []); });
        return () => { cancelled = true; };
    }, [locationId]);
    // La terminal recordada puede ser de otro negocio o ya no existir.
    const known = terminals === null || value === null || terminals.some((item) => item.id === value && item.ready);
    useEffect(() => { if (!known) onChange(null); }, [known, onChange]);

    function choose(id: string | null) {
        saveTerminal(id);
        onChange(id);
    }
    async function prepare(terminal: PointTerminal) {
        setPreparing(terminal.id);
        const result = await restoTillApi.activateTerminal(locationId, terminal.id);
        setPreparing(null);
        if (!result.ok) return toast(result.error.message, 'error');
        setTerminals(result.data);
        choose(terminal.id);
        toast('Terminal lista. Si no reacciona, reiníciala.', 'success');
    }
    return (
        <div className="grid gap-3">
            {terminals?.length ? (
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Cómo cobrar con Mercado Pago">
                    <button type="button" role="radio" aria-checked={value === null} className="rt-chip inline-flex items-center gap-2" disabled={disabled} onClick={() => choose(null)}><IconQrcode size={18} stroke={1.8} aria-hidden /> QR</button>
                    {terminals.map((item) => item.ready ? (
                        <button key={item.id} type="button" role="radio" aria-checked={value === item.id} className="rt-chip inline-flex items-center gap-2" disabled={disabled} onClick={() => choose(item.id)}><IconDeviceMobileDollar size={18} stroke={1.8} aria-hidden /> {item.label}</button>
                    ) : can('location:manage') ? (
                        <button key={item.id} type="button" className="rt-chip" disabled={disabled || preparing !== null} onClick={() => void prepare(item)}>{preparing === item.id ? 'Preparando…' : `Usar terminal ${item.label}`}</button>
                    ) : null)}
                </div>
            ) : null}
            <p className="text-sm text-fg-secondary">{value ? 'El monto aparece en la terminal y el cobro queda registrado solo cuando se apruebe.' : 'Se crea un QR y un enlace por este monto.'} El dinero llega directo a tu cuenta de Mercado Pago.</p>
        </div>
    );
}

export function TerminalWait({ locationId, payment, title, money, onClose, onChange }: { locationId: string; payment: RestoPayment; title: string; money: (amountMinor: number) => string; onClose: () => void; onChange: (payment: RestoPayment) => void }) {
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState<string | null>(null);
    async function cancel() {
        setBusy(true);
        const result = await restoTillApi.cancelPayment(locationId, payment.id);
        setBusy(false);
        if (!result.ok) return setNotice(result.error.message);
        if (result.data.status === 'pending') setNotice('El cobro ya está en la terminal. Cancélalo ahí con el botón rojo.');
        onChange(result.data);
    }
    return (
        <PanelScrollModal open onClose={onClose} title={`${title} · Terminal`} size="md">
            <div className="grid justify-items-center gap-1 py-4 text-center">
                <span className="rp-quick-icon mb-3"><IconDeviceMobileDollar size={22} stroke={1.8} /></span>
                <p className="text-sm text-fg-secondary">Total a pagar</p>
                <p className="rt-total">{money(payment.amountMinor + payment.tipMinor)}</p>
                {payment.tipMinor > 0 ? <p className="text-sm text-fg-secondary">Incluye {money(payment.tipMinor)} de propina</p> : null}
                <p className="mt-4 max-w-xs text-sm text-fg-secondary">Pide al cliente que acerque, inserte o pase su tarjeta en la terminal.</p>
                <p className="rt-waiting mt-3" role="status"><span className="ro-pulse" aria-hidden /> Esperando el pago</p>
            </div>
            {notice ? <PanelNotice tone="warning">{notice}</PanelNotice> : null}
            <PanelButton variant="secondary" className="mt-4 h-12 w-full" loading={busy} onClick={() => void cancel()}>Cancelar y cobrar de otra forma</PanelButton>
        </PanelScrollModal>
    );
}
