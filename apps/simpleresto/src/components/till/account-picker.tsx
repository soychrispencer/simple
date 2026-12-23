'use client';

import { useCallback } from 'react';
import { financeApi } from '@/lib/finance-api';
import { useFinance } from '@/components/finance/shared';

/** A quién se le carga la cuenta. Solo aparecen clientes con cuenta abierta. */
export function AccountPicker({ locationId, value, totalMinor, money, disabled, onChange }: {
    locationId: string; value: string | null; totalMinor: number; money: (amountMinor: number) => string; disabled: boolean; onChange: (customerId: string) => void;
}) {
    const { data, fallback } = useFinance(useCallback(() => financeApi.creditAccounts(locationId), [locationId]));
    if (!data) return fallback;
    const open = data.items.filter((item) => item.limitMinor !== null);
    if (open.length === 0) return <p className="text-sm text-fg-secondary">Ningún cliente tiene cuenta abierta. El dueño puede abrir una en Finanzas.</p>;
    return (
        <div className="grid gap-2" role="radiogroup" aria-label="Cliente">
            <p className="text-sm font-medium">¿A la cuenta de quién?</p>
            <ul className="rp-surface rp-list max-h-64 overflow-y-auto!">
                {open.map((item) => (
                    <li key={item.customerId}>
                        <label className="rp-row rt-row cursor-pointer">
                            <input type="radio" name="cuenta" className="rt-check" checked={value === item.customerId} disabled={disabled} onChange={() => onChange(item.customerId)} />
                            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{item.name}</span><span className="block text-[13px] text-fg-muted tabular-nums">{item.balanceMinor > 0 ? `Debe ${money(item.balanceMinor)}` : 'No debe nada'}</span></span>
                            <span className={`text-[13px] tabular-nums ${item.availableMinor < totalMinor ? 'text-(--color-error)' : 'text-fg-secondary'}`}>puede usar {money(item.availableMinor)}</span>
                        </label>
                    </li>
                ))}
            </ul>
        </div>
    );
}
