'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconChefHat, IconCopy, IconPlus, IconReceipt, IconShoppingCart } from '@tabler/icons-react';
import { PanelButton, PanelNotice, SkeletonList, useToast } from '@simple/ui/panel';
import { inventoryApi, type RestoInventory, type RestoProductCost, type RestoPurchase, type RestoShoppingList } from '@/lib/inventory-api';
import type { RestoLocation, RestoResult } from '@/lib/resto-api';
import { formatQuantity } from '@/lib/units';
import { PurchaseModal } from './purchase-modal';
import { RecipeModal } from './recipe-modal';

type TabProps = { location: RestoLocation; inventory: RestoInventory; money: (amountMinor: number) => string; onChanged: () => Promise<void> };

/** Carga de una pestaña; `version` la vuelve a leer sin mostrar el esqueleto. */
export function useLoad<T>(load: () => Promise<RestoResult<T>>, version: unknown) {
    const [data, setData] = useState<T | null>(null);
    const [error, setError] = useState<string | null>(null);
    const reload = useCallback(async () => {
        const result = await load();
        if (result.ok) {
            setData(result.data);
            setError(null);
        } else setError(result.error.message);
    }, [load]);
    useEffect(() => void reload(), [reload, version]);
    const fallback = error ? (
        <div className="mt-8 grid justify-items-start gap-3"><PanelNotice tone="error">{error}</PanelNotice><PanelButton variant="secondary" onClick={() => void reload()}>Reintentar</PanelButton></div>
    ) : <div className="mt-8" role="status"><span className="sr-only">Cargando…</span><SkeletonList /></div>;
    return { data, fallback, reload };
}

const marginTone = (percent: number) => (percent >= 60 ? 'success' : percent >= 40 ? 'info' : 'danger');

/** Cuánto cuesta y cuánto deja cada producto. */
export function RecipesTab({ location, inventory, money, onChanged }: TabProps) {
    const { toast } = useToast();
    const { data, fallback, reload } = useLoad(useCallback(() => inventoryApi.recipes(location.id), [location.id]), inventory);
    const [editing, setEditing] = useState<RestoProductCost | null>(null);
    if (!data) return fallback;
    if (data.length === 0) return <div className="ro-empty mt-8"><IconChefHat size={22} stroke={1.5} /><p>Primero agrega productos a tu menú.</p></div>;
    const pending = data.filter((item) => item.items.length === 0).length;
    return (
        <>
            {inventory.ingredients.length === 0 ? <PanelNotice tone="info" className="mt-8">Agrega ingredientes en Existencias para armar tus recetas.</PanelNotice>
                : pending > 0 ? <p className="mt-8 text-sm text-fg-secondary">{pending === 1 ? 'Falta la receta de 1 producto.' : `Faltan las recetas de ${pending} productos.`} Sin receta, vender no descuenta inventario.</p> : null}
            <ul className="rp-surface rp-list mt-4">
                {data.map((item) => (
                    <li key={item.productId}>
                        <button type="button" className="rp-row flex w-full items-center gap-4 px-4 py-3 text-left" disabled={inventory.ingredients.length === 0} onClick={() => setEditing(item)}>
                            <span className="min-w-0 flex-1">
                                <span className="flex flex-wrap items-center gap-2 text-sm font-semibold"><span className="truncate">{item.name}</span>{item.soldOutByStock ? <span className="ro-status" data-tone="danger">Agotado por inventario</span> : null}</span>
                                <span className="block text-[13px] text-fg-muted">{item.items.length === 0 ? 'Sin receta' : item.costMinor === null ? 'Falta el costo de un ingrediente' : `Cuesta ${money(item.costMinor)}${item.netPriceMinor === null ? '' : ` · se vende a ${money(item.netPriceMinor)} sin IVA`}`}</span>
                            </span>
                            {item.marginPercent === null ? <span className="text-sm font-medium text-fg-secondary">{item.items.length === 0 ? 'Armar receta' : 'Revisar'}</span> : (
                                <span className="shrink-0 text-right tabular-nums">
                                    <span className="ro-status" data-tone={marginTone(item.marginPercent)}>{item.marginPercent}%</span>
                                    <span className="mt-0.5 block text-[13px] text-fg-muted">deja {money(item.marginMinor as number)}</span>
                                </span>
                            )}
                        </button>
                    </li>
                ))}
            </ul>
            {editing ? <RecipeModal locationId={location.id} product={editing} ingredients={inventory.ingredients} money={money} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); toast('Receta guardada.', 'success'); void reload(); void onChanged(); }} /> : null}
        </>
    );
}

export function PurchasesTab({ location, inventory, money, onChanged }: TabProps) {
    const { toast } = useToast();
    const { data, fallback, reload } = useLoad(useCallback(() => inventoryApi.purchases(location.id), [location.id]), null);
    const [adding, setAdding] = useState(false);
    if (!data) return fallback;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: location.timezone }).format(new Date());
    const date = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', timeZone: 'UTC' });
    return (
        <>
            <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-fg-secondary">{inventory.ai.available ? 'Ingrésalas con una foto de la factura o a mano.' : 'Cada compra suma existencias y actualiza el costo de tus platos.'}</p>
                <PanelButton variant="primary" className="h-11 px-5" onClick={() => setAdding(true)}><IconPlus size={18} stroke={2} /> Ingresar compra</PanelButton>
            </div>
            {data.length === 0 ? <div className="ro-empty mt-4"><IconReceipt size={22} stroke={1.5} /><p>Todavía no ingresas compras.</p></div> : (
                <ul className="rp-surface rp-list mt-4">
                    {data.map((item) => (
                        <li key={item.id} className="rp-row flex items-center gap-4 px-4 py-3">
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold">{item.supplier ?? 'Sin proveedor'}{item.documentNumber ? <span className="font-normal text-fg-muted"> · N.º {item.documentNumber}</span> : null}</p>
                                <p className="truncate text-[13px] text-fg-muted">{date.format(new Date(`${item.purchasedOn}T00:00:00Z`))} · {item.lines.map((line) => `${formatQuantity(line.quantity, line.unit)} de ${line.name.toLocaleLowerCase('es')}`).join(', ')}</p>
                            </div>
                            <p className="shrink-0 text-sm font-semibold tabular-nums">{money(item.totalMinor)}</p>
                        </li>
                    ))}
                </ul>
            )}
            {adding ? <PurchaseModal location={location} ingredients={inventory.ingredients} ai={inventory.ai} today={today} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); toast('Compra ingresada.', 'success'); void reload(); void onChanged(); }} /> : null}
        </>
    );
}

const PERIODS = [{ days: 3, label: '3 días' }, { days: 7, label: 'Una semana' }, { days: 14, label: 'Dos semanas' }];

export function ShoppingTab({ location, inventory, money }: Omit<TabProps, 'onChanged'>) {
    const { toast } = useToast();
    const [days, setDays] = useState(7);
    const { data, fallback } = useLoad<RestoShoppingList>(useCallback(() => inventoryApi.shoppingList(location.id, days), [days, location.id]), inventory);

    async function copy(list: RestoShoppingList) {
        try {
            await navigator.clipboard.writeText([`Compra para ${location.name}`, ...list.items.map((item) => `- ${item.name}: ${formatQuantity(item.suggested, item.unit)}`)].join('\n'));
            toast('Lista copiada.', 'success');
        } catch {
            toast('No pudimos copiar la lista.', 'error');
        }
    }

    return (
        <>
            <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
                <div className="ro-segment" role="tablist" aria-label="Para cuántos días">
                    {PERIODS.map((item) => <button key={item.days} type="button" role="tab" aria-selected={days === item.days} onClick={() => setDays(item.days)}>{item.label}</button>)}
                </div>
                {data && data.items.length > 0 ? <PanelButton variant="secondary" className="h-11 px-4" onClick={() => void copy(data)}><IconCopy size={16} stroke={1.8} /> Copiar lista</PanelButton> : null}
            </div>
            {!data ? fallback : (
                <>
                    <p className="mt-4 text-sm text-fg-secondary">
                        {data.historyDays === 0 ? 'Todavía no hay ventas con receta de días anteriores: por ahora solo sugerimos llegar al mínimo.'
                            : data.historyDays < 14 ? `Según lo que usaste en ${data.historyDays === 1 ? 'el último día' : `los últimos ${data.historyDays} días`}. Con dos semanas distingue un viernes de un lunes.`
                                : `Según lo que usaste cada día de la semana en los últimos ${data.historyDays} días, más tu mínimo.`}
                        {data.estimatedTotalMinor ? <> Costo estimado: <strong className="text-fg tabular-nums">{money(data.estimatedTotalMinor)}</strong> sin IVA.</> : null}
                    </p>
                    {data.items.length === 0 ? <div className="ro-empty mt-4"><IconShoppingCart size={22} stroke={1.5} /><p>Tienes suficiente para estos días.</p></div> : (
                        <ul className="rp-surface rp-list mt-4">
                            {data.items.map((item) => (
                                <li key={item.ingredientId} className="rp-row flex items-center gap-4 px-4 py-3">
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-semibold">{item.name}</p>
                                        <p className="text-[13px] text-fg-muted">Hay {formatQuantity(item.onHand, item.unit)}{item.expected > 0 ? ` · usarás cerca de ${formatQuantity(item.expected, item.unit)}` : ''}{item.minimum > 0 ? ` · mínimo ${formatQuantity(item.minimum, item.unit)}` : ''}</p>
                                    </div>
                                    <div className="shrink-0 text-right tabular-nums"><p className="text-sm font-semibold">{formatQuantity(item.suggested, item.unit)}</p>{item.estimatedCostMinor === null ? null : <p className="text-[13px] text-fg-muted">{money(item.estimatedCostMinor)}</p>}</div>
                                </li>
                            ))}
                        </ul>
                    )}
                </>
            )}
        </>
    );
}
