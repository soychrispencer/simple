'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { IconClockDollar, IconPlus } from '@tabler/icons-react';
import { CURRENCY_MINOR_DIGITS, formatMoney, parseMoneyInput, type CurrencyCode } from '@simple/utils';
import { FormError, PanelButton, PanelField, PanelNotice, PanelScrollModal, PanelSwitch, SkeletonList, usePanelConfirm, useToast } from '@simple/ui/panel';
import { EVERY_DAY, ScheduleFields, scheduleLabel } from '@/components/ui/schedule-fields';
import { createIdempotencyKey, restoCatalogApi, type RestoCatalog, type RestoPriceRule, type SavePriceRuleInput } from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

const KINDS = [{ id: 'percent', label: 'Porcentaje' }, { id: 'amount', label: 'Rebaja' }, { id: 'price', label: 'Precio fijo' }] as const;
const EMPTY: SavePriceRuleInput = { name: '', kind: 'percent', value: 0, categoryIds: [], productIds: [], schedule: EVERY_DAY, active: true };

/** Happy hour y otros precios que cambian solos según el día y la hora. */
export function PriceRulesModal({ locationId, catalog, onClose }: { locationId: string; catalog: RestoCatalog; onClose: () => void }) {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const currency = catalog.currency as CurrencyCode;
    const [rules, setRules] = useState<RestoPriceRule[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [editing, setEditing] = useState<RestoPriceRule | 'new' | null>(null);

    useEffect(() => {
        let cancelled = false;
        void restoCatalogApi.priceRules(locationId).then((result) => {
            if (cancelled) return;
            if (result.ok) setRules(result.data);
            else setError(result.error.message);
        });
        return () => { cancelled = true; };
    }, [locationId]);

    const money = (amountMinor: number) => formatMoney({ amountMinor, currency });
    const effect = (rule: RestoPriceRule) => (rule.kind === 'percent' ? `${rule.value}% menos` : rule.kind === 'amount' ? `${money(rule.value)} menos` : `a ${money(rule.value)}`);
    const targets = (rule: RestoPriceRule) => [
        ...catalog.categories.filter((item) => rule.categoryIds.includes(item.id)),
        ...catalog.products.filter((item) => rule.productIds.includes(item.id)),
    ].map((item) => item.name).join(', ') || 'Sin productos';

    async function toggle(rule: RestoPriceRule, active: boolean) {
        const { id, live: _, ...input } = rule;
        const result = await restoCatalogApi.savePriceRule(locationId, id, { ...input, active }, createIdempotencyKey('toggle-price-rule'));
        if (result.ok) setRules(result.data);
        else toast(result.error.message, 'error');
    }
    async function remove(rule: RestoPriceRule) {
        if (!await confirm({ title: `¿Eliminar "${rule.name}"?`, message: 'Los productos vuelven a su precio normal. Las ventas pasadas no cambian.', confirmLabel: 'Eliminar', tone: 'danger' })) return;
        const result = await restoCatalogApi.deletePriceRule(locationId, rule.id, createIdempotencyKey('delete-price-rule'));
        if (!result.ok) return toast(result.error.message, 'error');
        setRules(result.data);
        setEditing(null);
    }

    if (editing) {
        const rule = editing === 'new' ? null : editing;
        return <RuleForm key={rule?.id ?? 'new'} locationId={locationId} catalog={catalog} rule={rule} onBack={() => setEditing(null)} onDelete={rule ? () => void remove(rule) : undefined} onSaved={(next) => { setRules(next); setEditing(null); }} />;
    }
    return (
        <PanelScrollModal
            open
            size="lg"
            title="Precios por horario"
            onClose={onClose}
            footer={rules?.length ? <PanelButton variant="primary" className="ml-auto h-11 px-5" onClick={() => setEditing('new')}><IconPlus size={18} /> Agregar</PanelButton> : undefined}
        >
            {error ? <PanelNotice tone="error">{error}</PanelNotice> : !rules ? <SkeletonList /> : rules.length === 0 ? (
                <div className="ro-empty">
                    <IconClockDollar size={26} stroke={1.5} aria-hidden />
                    <p>Crea tu happy hour o el precio del almuerzo. Se aplica y se quita solo, en la carta y en la caja.</p>
                    <PanelButton variant="primary" className="mt-2 h-11 px-5" onClick={() => setEditing('new')}>Crear precio por horario</PanelButton>
                </div>
            ) : (
                <ul className="rp-list">
                    {rules.map((rule) => (
                        <li key={rule.id} className="rp-row px-0!">
                            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing(rule)}>
                                <span className="flex items-center gap-2 text-[15px] font-medium">{rule.name}{rule.live ? <span className="rp-status" data-tone="success">Ahora</span> : null}</span>
                                <span className="mt-0.5 block text-[13px] text-fg-secondary">{effect(rule)} · {scheduleLabel(rule.schedule)}</span>
                                <span className="block truncate text-[13px] text-fg-muted">{targets(rule)}</span>
                            </button>
                            <PanelSwitch checked={rule.active} onChange={(active) => void toggle(rule, active)} ariaLabel={`${rule.name} activo`} size="sm" />
                        </li>
                    ))}
                </ul>
            )}
        </PanelScrollModal>
    );
}

function RuleForm({ locationId, catalog, rule, onBack, onDelete, onSaved }: {
    locationId: string;
    catalog: RestoCatalog;
    rule: RestoPriceRule | null;
    onBack: () => void;
    onDelete?: () => void;
    onSaved: (rules: RestoPriceRule[]) => void;
}) {
    const key = useIdempotentKey('save-price-rule');
    const currency = catalog.currency as CurrencyCode;
    const digits = CURRENCY_MINOR_DIGITS[currency] ?? 0;
    const [draft, setDraft] = useState<SavePriceRuleInput>(() => (rule ? { name: rule.name, kind: rule.kind, value: rule.value, categoryIds: rule.categoryIds, productIds: rule.productIds, schedule: rule.schedule, active: rule.active } : EMPTY));
    const [value, setValue] = useState(rule ? (rule.kind === 'percent' ? String(rule.value) : (rule.value / 10 ** digits).toFixed(digits)) : '');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const patch = (next: Partial<SavePriceRuleInput>) => { setDraft((current) => ({ ...current, ...next })); setError(null); };
    const flip = (list: string[], id: string) => (list.includes(id) ? list.filter((item) => item !== id) : [...list, id]);

    function amount(): number | null {
        if (draft.kind === 'percent') return /^\d{1,3}$/.test(value.trim()) ? Number(value) : null;
        try {
            return parseMoneyInput(value, currency)?.amountMinor ?? null;
        } catch {
            return null;
        }
    }

    async function save(event: FormEvent) {
        event.preventDefault();
        const parsed = amount();
        if (!draft.name.trim()) return setError('Ponle un nombre: tus clientes lo ven junto al precio.');
        if (!parsed || (draft.kind === 'percent' && parsed > 100)) return setError(draft.kind === 'percent' ? 'Usa un porcentaje entre 1 y 100.' : 'Escribe el valor.');
        if (draft.categoryIds.length + draft.productIds.length === 0) return setError('Elige al menos una categoría o un producto.');
        if (draft.schedule.days.length === 0 || !draft.schedule.from || !draft.schedule.to) return setError('Completa los días y las horas.');
        const body = { ...draft, name: draft.name.trim(), value: parsed };
        setSaving(true);
        const result = await restoCatalogApi.savePriceRule(locationId, rule?.id ?? null, body, key.keyFor(body));
        setSaving(false);
        if (result.ok) onSaved(result.data);
        else setError(result.error.message);
    }

    return (
        <PanelScrollModal
            open
            size="lg"
            title={rule ? 'Editar precio por horario' : 'Nuevo precio por horario'}
            onClose={() => (saving ? undefined : onBack())}
            footer={(
                <div className="flex w-full items-center gap-2">
                    {onDelete ? <button type="button" className="rp-text-button text-(--color-error)!" disabled={saving} onClick={onDelete}>Eliminar</button> : null}
                    <PanelButton variant="secondary" className="ml-auto h-11" disabled={saving} onClick={onBack}>Volver</PanelButton>
                    <PanelButton variant="primary" className="h-11 px-5" loading={saving} onClick={(event) => void save(event)}>Guardar</PanelButton>
                </div>
            )}
        >
            <form onSubmit={save} className="grid gap-6" noValidate>
                <PanelField label="Nombre" required>
                    <input className="form-input" value={draft.name} maxLength={60} autoFocus placeholder="Happy hour" onChange={(event) => patch({ name: event.target.value })} />
                </PanelField>
                <div className="grid gap-3">
                    <div className="ro-segment" role="group" aria-label="Tipo de precio">
                        {KINDS.map((kind) => <button key={kind.id} type="button" aria-selected={draft.kind === kind.id} aria-pressed={draft.kind === kind.id} onClick={() => { patch({ kind: kind.id }); setValue(''); }}>{kind.label}</button>)}
                    </div>
                    <PanelField label={draft.kind === 'percent' ? 'Porcentaje de descuento' : draft.kind === 'amount' ? 'Cuánto se rebaja' : 'Precio durante el horario'} required>
                        <input className="form-input tabular-nums" inputMode="decimal" value={value} maxLength={12} onChange={(event) => { setValue(event.target.value); setError(null); }} placeholder={draft.kind === 'percent' ? '20' : '2.500'} />
                    </PanelField>
                </div>
                <PanelField label="Cuándo"><ScheduleFields value={draft.schedule} disabled={saving} onChange={(schedule) => patch({ schedule })} /></PanelField>
                <PanelField label="Categorías">
                    <div className="flex flex-wrap gap-2">
                        {catalog.categories.map((item) => <button key={item.id} type="button" className="rt-chip" aria-pressed={draft.categoryIds.includes(item.id)} onClick={() => patch({ categoryIds: flip(draft.categoryIds, item.id) })}>{item.name}</button>)}
                    </div>
                </PanelField>
                <PanelField label="Productos sueltos">
                    <div className="flex flex-wrap gap-2">
                        {catalog.products.filter((item) => item.price && !draft.categoryIds.includes(item.categoryId ?? '')).map((item) => <button key={item.id} type="button" className="rt-chip" aria-pressed={draft.productIds.includes(item.id)} onClick={() => patch({ productIds: flip(draft.productIds, item.id) })}>{item.name}</button>)}
                    </div>
                </PanelField>
                {error ? <FormError>{error}</FormError> : null}
            </form>
        </PanelScrollModal>
    );
}
