'use client';

import { useState } from 'react';
import { PanelButton, PanelNotice, PanelScrollModal } from '@simple/ui/panel';
import { createIdempotencyKey, restoOrderingApi, type RestoTable } from '@/lib/resto-api';

/** Cambia los pedidos abiertos de mesa. Si el destino está ocupado, las cuentas se unen. */
export function MoveTableModal({ locationId, table, tables, onClose, onMoved }: {
    locationId: string;
    table: RestoTable;
    tables: RestoTable[];
    onClose: () => void;
    onMoved: (target: RestoTable, joined: boolean) => void;
}) {
    const [target, setTarget] = useState<RestoTable | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const joining = target !== null && target.openOrders > 0;

    async function move() {
        if (!target || busy) return;
        setBusy(true);
        setError(null);
        const result = await restoOrderingApi.moveTable(locationId, table.id, target.id, createIdempotencyKey('move-table'));
        setBusy(false);
        if (result.ok) onMoved(result.data, joining);
        else setError(result.error.message);
    }

    return (
        <PanelScrollModal
            open
            onClose={() => (busy ? undefined : onClose())}
            title={`Cambiar ${table.name}`}
            size="md"
            footer={<PanelButton variant="primary" className="h-12 w-full" loading={busy} disabled={!target} onClick={() => void move()}>{!target ? 'Elige una mesa' : joining ? `Unir con ${target.name}` : `Mover a ${target.name}`}</PanelButton>}
        >
            <p className="mb-4 text-sm text-fg-secondary">Elige una mesa libre para cambiarla, o una ocupada para unir las cuentas.</p>
            <div className="rs-tables" role="radiogroup" aria-label="Mesa de destino">
                {tables.filter((item) => item.id !== table.id).map((item) => (
                    <button key={item.id} type="button" role="radio" className="rt-method" aria-checked={target?.id === item.id} disabled={busy} onClick={() => setTarget(item)}>
                        <span className="text-[15px] font-semibold">{item.name}</span>
                        <span className="text-xs">{item.openOrders > 0 ? 'Ocupada' : 'Libre'}</span>
                    </button>
                ))}
            </div>
            {error ? <PanelNotice tone="error" className="mt-4">{error}</PanelNotice> : null}
        </PanelScrollModal>
    );
}
