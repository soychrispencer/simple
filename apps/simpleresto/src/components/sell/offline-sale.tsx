'use client';

import { useState } from 'react';
import { IconCloudOff, IconPrinter } from '@tabler/icons-react';
import { FormError, PanelButton } from '@simple/ui/panel';
import { MoneyInput, parseAmount } from '@/components/till/money-input';
import { paySale, type QueuedSale } from '@/lib/offline-queue';
import { printOfflineTicket } from '@/lib/print-ticket';
import { createIdempotencyKey, type RestoLocation } from '@/lib/resto-api';

/** Venta guardada en este equipo: se imprime y se cobra en efectivo sin esperar internet. */
export function OfflineSale({ sale, location, canCharge, money, onNew }: {
    sale: QueuedSale;
    location: RestoLocation;
    canCharge: boolean;
    money: (amountMinor: number) => string;
    onNew: () => void;
}) {
    const [received, setReceived] = useState('');
    const [paid, setPaid] = useState<{ change: number } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const receivedMinor = received.trim() ? parseAmount(received, location.currency) : null;
    const short = receivedMinor !== null && receivedMinor < sale.totalMinor;

    function charge() {
        if (short) return setError('El efectivo recibido no alcanza para el total.');
        const saved = paySale(sale.id, {
            body: { orderIds: [], split: null, tipMinor: 0, expectedAmountMinor: sale.totalMinor, method: 'cash', receivedMinor },
            key: createIdempotencyKey('offline-cash'),
        });
        if (!saved) return setError('No pudimos guardar el cobro. Regístralo en Caja cuando vuelva internet.');
        setError(null);
        setPaid({ change: receivedMinor === null ? 0 : receivedMinor - sale.totalMinor });
    }

    return (
        <div className="grid gap-5" role="status">
            <div className="grid justify-items-center gap-1 text-center">
                <span className="rp-quick-icon"><IconCloudOff size={22} stroke={1.8} /></span>
                <p className="mt-3 font-display text-2xl font-semibold tracking-tight">Guardado en este equipo</p>
                <p className="text-sm text-fg-secondary">Se enviará al volver internet. La cocina aún no lo ve: avísale o imprime la comanda.</p>
                <p className="rt-total mt-3">{money(sale.totalMinor)}</p>
                {paid ? <span className="ro-status" data-tone="success">Pagado en efectivo</span> : null}
                {paid && paid.change > 0 ? <p className="rt-change mt-3">Vuelto <strong>{money(paid.change)}</strong></p> : null}
            </div>
            {canCharge && !paid ? (
                <div className="grid gap-3">
                    <MoneyInput value={received} currency={location.currency} onChange={(value) => { setReceived(value); setError(null); }} label="Efectivo recibido" invalid={short} />
                    <p className="text-center text-[13px] text-fg-muted">Cuánto te entregó el cliente. Déjalo vacío si pagó justo.</p>
                    {error ? <FormError>{error}</FormError> : null}
                    <PanelButton variant="primary" className="h-12 w-full" onClick={charge}>Cobrar en efectivo</PanelButton>
                </div>
            ) : null}
            <div className="grid gap-2">
                <PanelButton variant={canCharge && !paid ? 'secondary' : 'primary'} className="h-12 w-full" onClick={onNew}>{canCharge && !paid ? 'Cobrar después' : 'Nueva venta'}</PanelButton>
                <PanelButton variant="secondary" className="h-11" onClick={() => void printOfflineTicket(location, { ...sale, note: sale.order?.body.note ?? null })}><IconPrinter size={16} stroke={1.8} /> Comanda</PanelButton>
            </div>
        </div>
    );
}
