'use client';

import { useState } from 'react';
import { IconClipboardCheck, IconHistory, IconPencil, IconPlus, IconSearch, IconTrash, IconTrashX } from '@tabler/icons-react';
import { PanelButton, usePanelConfirm, useToast } from '@simple/ui/panel';
import { RowMenu } from '@/components/ui/row-menu';
import { StatTile } from '@/components/ui/stat-tile';
import { inventoryApi, type RestoIngredient, type RestoInventory } from '@/lib/inventory-api';
import type { RestoLocation } from '@/lib/resto-api';
import { formatQuantity, PRICE_UNIT } from '@/lib/units';
import { IngredientModal } from './ingredient-modal';
import { CountModal, MovementsModal, WasteModal } from './stock-modals';

type Action = { kind: 'create' } | { kind: 'count' } | { kind: 'edit' | 'waste' | 'movements'; ingredient: RestoIngredient };

/** Qué hay y cuánto queda. */
export function StockList({ location, inventory, canManage, money, onChanged }: {
    location: RestoLocation;
    inventory: RestoInventory;
    canManage: boolean;
    money: (amountMinor: number) => string;
    onChanged: () => Promise<void>;
}) {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const [search, setSearch] = useState('');
    const [onlyLow, setOnlyLow] = useState(false);
    const [action, setAction] = useState<Action | null>(null);
    const { ingredients, canSeeCosts } = inventory;
    const low = ingredients.filter((item) => item.level !== 'ok');
    const term = search.trim().toLocaleLowerCase('es');
    const shown = (onlyLow ? low : ingredients).filter((item) => item.name.toLocaleLowerCase('es').includes(term));

    const done = (message: string) => {
        setAction(null);
        toast(message, 'success');
        void onChanged();
    };

    async function archive(ingredient: RestoIngredient) {
        const accepted = await confirm({ title: `¿Eliminar ${ingredient.name}?`, message: 'Deja de aparecer en el inventario. Sus compras y movimientos anteriores se conservan.', confirmLabel: 'Eliminar', tone: 'danger' });
        if (!accepted) return;
        const result = await inventoryApi.archiveIngredient(location.id, ingredient.id);
        if (result.ok) done(`${ingredient.name} se eliminó.`);
        else toast(result.error.message, 'error');
    }

    if (ingredients.length === 0) {
        return (
            <div className="rp-empty-hero mt-8 grid justify-items-center gap-2 px-6 py-14 text-center">
                <span className="rp-empty-icon"><IconClipboardCheck size={26} stroke={1.6} /></span>
                <h2 className="mt-3 font-display text-2xl font-semibold tracking-tight">Empieza por lo que más usas</h2>
                <p className="max-w-md text-[15px] text-fg-secondary">Con diez ingredientes ya sabes cuánto te cuesta tu plato más vendido. También se crean solos cuando ingresas una compra.</p>
                {canManage ? <PanelButton variant="primary" className="mt-4 h-11 px-5" onClick={() => setAction({ kind: 'create' })}><IconPlus size={18} stroke={2} /> Agregar ingrediente</PanelButton> : null}
                {action?.kind === 'create' ? <IngredientModal location={location} ingredient={null} canSeeCosts={canSeeCosts} onClose={() => setAction(null)} onSaved={() => done('Ingrediente agregado.')} /> : null}
            </div>
        );
    }

    return (
        <>
            <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-3">
                <StatTile label="Por reponer" value={low.length} hint={low.length === 0 ? 'Todo sobre el mínimo' : 'Agotados o bajo el mínimo'} tone={low.length > 0 ? 'warning' : 'default'} active={onlyLow} onClick={() => setOnlyLow((current) => !current)} />
                <StatTile label="Ingredientes" value={ingredients.length} hint={`${ingredients.filter((item) => item.recipes > 0).length} en recetas`} />
                {inventory.valueMinor === null ? null : <StatTile label="Valor de lo que hay" value={money(inventory.valueMinor)} hint="Sin IVA, a costo promedio" />}
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-2">
                <label className="rp-search flex h-11 min-w-0 flex-1 basis-56 items-center gap-2 px-3.5"><IconSearch size={18} stroke={1.8} className="shrink-0 text-fg-muted" aria-hidden /><input type="search" className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none" value={search} placeholder="Buscar ingrediente" aria-label="Buscar ingrediente" onChange={(event) => setSearch(event.target.value)} /></label>
                <PanelButton variant="secondary" className="h-11 px-4" onClick={() => setAction({ kind: 'count' })}><IconClipboardCheck size={18} stroke={1.8} /> Contar</PanelButton>
                {canManage ? <PanelButton variant="secondary" className="h-11 px-4" onClick={() => setAction({ kind: 'create' })}><IconPlus size={18} stroke={2} /> Ingrediente</PanelButton> : null}
            </div>
            {shown.length === 0 ? <div className="ro-empty mt-4"><IconSearch size={22} stroke={1.5} /><p>{onlyLow && !term ? 'No falta nada por ahora.' : 'Ningún ingrediente coincide.'}</p></div> : (
                <ul className="rp-surface rp-list mt-4">
                    {shown.map((item) => (
                        <li key={item.id} className="rp-row flex items-center gap-4 px-4 py-3">
                            <div className="min-w-0 flex-1">
                                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold"><span className="truncate">{item.name}</span>{item.level === 'ok' ? null : <span className="ro-status" data-tone={item.level === 'out' ? 'danger' : 'accent'}>{item.level === 'out' ? 'Agotado' : 'Queda poco'}</span>}</p>
                                <p className="text-[13px] text-fg-muted">{item.preparation ? 'Se prepara aquí · ' : ''}{item.minimum > 0 ? `Mínimo ${formatQuantity(item.minimum, item.unit)}` : 'Sin mínimo'}{item.recipes > 0 ? ` · en ${item.recipes} ${item.recipes === 1 ? 'producto' : 'productos'}` : ''}</p>
                            </div>
                            <div className="shrink-0 text-right tabular-nums">
                                <p className="text-sm font-semibold">{formatQuantity(item.onHand, item.unit)}</p>
                                {canSeeCosts ? <p className="text-[13px] text-fg-muted">{item.unitCostMinor === null ? 'Sin costo' : `${money(Math.round(item.unitCostMinor * PRICE_UNIT[item.unit].factor))} / ${PRICE_UNIT[item.unit].label}`}</p> : null}
                            </div>
                            <RowMenu
                                label={`Acciones de ${item.name}`}
                                items={[
                                    { label: 'Registrar merma', icon: <IconTrashX size={16} stroke={1.8} />, onSelect: () => setAction({ kind: 'waste', ingredient: item }) },
                                    { label: 'Ver movimientos', icon: <IconHistory size={16} stroke={1.8} />, onSelect: () => setAction({ kind: 'movements', ingredient: item }) },
                                    ...(canManage ? [
                                        { label: 'Editar', icon: <IconPencil size={16} stroke={1.8} />, onSelect: () => setAction({ kind: 'edit' as const, ingredient: item }) },
                                        { label: 'Eliminar', icon: <IconTrash size={16} stroke={1.8} />, tone: 'danger' as const, onSelect: () => void archive(item) },
                                    ] : []),
                                ]}
                            />
                        </li>
                    ))}
                </ul>
            )}
            {action?.kind === 'create' || action?.kind === 'edit' ? <IngredientModal location={location} ingredient={action.kind === 'edit' ? action.ingredient : null} canSeeCosts={canSeeCosts} onClose={() => setAction(null)} onSaved={() => done('Ingrediente guardado.')} /> : null}
            {action?.kind === 'waste' ? <WasteModal locationId={location.id} ingredient={action.ingredient} onClose={() => setAction(null)} onSaved={() => done('Merma registrada.')} /> : null}
            {action?.kind === 'movements' ? <MovementsModal locationId={location.id} timezone={location.timezone} ingredient={action.ingredient} onClose={() => setAction(null)} /> : null}
            {action?.kind === 'count' ? <CountModal locationId={location.id} ingredients={ingredients} onClose={() => setAction(null)} onSaved={(adjusted) => done(adjusted === 0 ? 'Todo calzaba con lo registrado.' : adjusted === 1 ? 'Conteo guardado: 1 diferencia.' : `Conteo guardado: ${adjusted} diferencias.`)} /> : null}
        </>
    );
}
