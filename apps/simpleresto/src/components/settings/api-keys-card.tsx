'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { IconCopy, IconKey, IconTrash } from '@tabler/icons-react';
import { FormError, PanelButton, PanelField, PanelNotice, PanelScrollModal, usePanelConfirm, useToast } from '@simple/ui/panel';
import { elapsedLabel, useNow } from '@/components/orders/use-now';
import { RowMenu } from '@/components/ui/row-menu';
import { SettingsSection } from '@/components/ui/settings-section';
import { apiKeysApi, type ApiKey, type ApiScope } from '@/lib/growth-api';

const SCOPES: Array<{ id: ApiScope; label: string; hint: string }> = [
    { id: 'read', label: 'Ver carta y pedidos', hint: 'Incluye el nombre y teléfono de quien pide. Siempre va.' },
    { id: 'orders', label: 'Crear, avanzar y anular pedidos', hint: 'Los pedidos nuevos llegan a tu pantalla para que los tomes.' },
    { id: 'catalog', label: 'Marcar productos agotados', hint: 'Cambia al instante lo que ve el cliente.' },
    { id: 'sales', label: 'Ver ventas', hint: 'Totales, medios de pago y productos más vendidos.' },
];
const ENDPOINTS: Array<[string, string, string]> = [
    ['GET', '/open/location', 'Datos del local'],
    ['GET', '/open/menu', 'Carta con id de productos y opciones'],
    ['GET', '/open/orders?status=received', 'Pedidos abiertos y recientes'],
    ['GET', '/open/orders/{id}', 'Un pedido'],
    ['POST', '/open/orders', 'Crear un pedido'],
    ['POST', '/open/orders/{id}/status', 'accept, ready, serve o cancel'],
    ['PUT', '/open/products/{id}/availability', 'Agotado o disponible'],
    ['GET', '/open/sales?from=…&to=…', 'Ventas del período'],
];
const summary = (scopes: ApiScope[]) => (scopes.length === SCOPES.length ? 'Acceso completo' : scopes.length === 1 ? 'Solo lectura' : `${scopes.length} permisos`);

/** Llaves para otros sistemas y asistentes de IA. Cada una abre solo este local. */
export function ApiKeysCard({ locationId }: { locationId: string }) {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const now = useNow();
    const [keys, setKeys] = useState<ApiKey[] | null>(null);
    const [creating, setCreating] = useState(false);
    const [guide, setGuide] = useState(false);
    const [name, setName] = useState('');
    const [scopes, setScopes] = useState<ApiScope[]>(['read']);
    const [token, setToken] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => {
        let cancelled = false;
        void apiKeysApi.list(locationId).then((result) => { if (!cancelled && result.ok) setKeys(result.data); });
        return () => { cancelled = true; };
    }, [locationId]);
    if (!keys) return null;

    const base = `${window.location.origin}/api/resto/v1`;
    const copy = (value: string, message: string) => void navigator.clipboard.writeText(value).then(() => toast(message, 'success'), () => toast('No pudimos copiarlo.', 'error'));
    function open() {
        setName('');
        setScopes(['read']);
        setToken(null);
        setError(null);
        setCreating(true);
    }
    async function create(event: FormEvent) {
        event.preventDefault();
        if (busy || !name.trim()) return;
        setBusy(true);
        setError(null);
        const result = await apiKeysApi.create(locationId, { name: name.trim(), scopes });
        setBusy(false);
        if (!result.ok) return setError(result.error.message);
        const { token: created, ...key } = result.data;
        setKeys((current) => [...(current ?? []), key]);
        setToken(created);
    }
    async function revoke(key: ApiKey) {
        if (!await confirm({ title: `¿Anular ${key.name}?`, message: 'Lo que esté usando esta llave deja de funcionar de inmediato.', confirmLabel: 'Anular llave', tone: 'danger' })) return;
        const result = await apiKeysApi.revoke(locationId, key.id);
        if (result.ok) setKeys((current) => (current ?? []).filter((item) => item.id !== key.id));
        else toast(result.error.message, 'error');
    }

    return (
        <SettingsSection id="integraciones" title="Integraciones y asistentes de IA" description="Conecta tu contabilidad, tu web o un asistente que consulte ventas y tome pedidos por ti. Cada llave abre solo este local.">
            <div className="grid gap-4">
                {keys.length > 0 ? (
                    <ul className="divide-y divide-border">
                        {keys.map((key) => (
                            <li key={key.id} className="flex items-center gap-4 py-3 first:pt-0">
                                <span className="rp-quick-icon"><IconKey size={20} stroke={1.8} /></span>
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-semibold">{key.name}</p>
                                    <p className="truncate text-[13px] text-fg-muted"><span className="font-mono">{key.prefix}…</span> · {summary(key.scopes)} · {key.lastUsedAt ? `usada ${elapsedLabel(key.lastUsedAt, now)}` : 'sin uso'}</p>
                                </div>
                                <RowMenu label={`Más acciones de ${key.name}`} items={[{ label: 'Anular llave', icon: <IconTrash size={16} stroke={1.8} />, tone: 'danger', onSelect: () => void revoke(key) }]} />
                            </li>
                        ))}
                    </ul>
                ) : null}
                <div className="flex flex-wrap items-center gap-3">
                    <PanelButton variant="secondary" className="h-11 px-5" onClick={open}>Crear llave</PanelButton>
                    <button type="button" className="rp-text-button" onClick={() => setGuide(true)}>Cómo conectar</button>
                </div>
            </div>

            <PanelScrollModal open={creating} onClose={() => { setCreating(false); setToken(null); }} title={token ? 'Copia tu llave' : 'Nueva llave'} size="md">
                {token ? (
                    <div className="grid gap-5">
                        <PanelNotice tone="warning">Es la única vez que se muestra. Quien la tenga puede hacer lo que le permitiste.</PanelNotice>
                        <p className="break-all rounded-2xl bg-(--bg-muted) px-4 py-3 font-mono text-[13px]">{token}</p>
                        <PanelButton variant="primary" className="h-12 w-full" onClick={() => copy(token, 'Llave copiada.')}><IconCopy size={17} stroke={1.8} /> Copiar llave</PanelButton>
                    </div>
                ) : (
                    <form onSubmit={create} className="grid gap-5">
                        <PanelField label="¿Para qué es?"><input className="form-input" value={name} maxLength={60} placeholder="Ej.: Contabilidad" disabled={busy} onChange={(event) => setName(event.target.value)} /></PanelField>
                        <fieldset className="grid gap-3">
                            <legend className="mb-2 text-sm font-medium">Qué podrá hacer</legend>
                            {SCOPES.map((scope) => (
                                <label key={scope.id} className="flex cursor-pointer gap-3">
                                    <input type="checkbox" className="rt-check" checked={scopes.includes(scope.id)} disabled={busy || scope.id === 'read'} onChange={(event) => setScopes((current) => (event.target.checked ? [...current, scope.id] : current.filter((item) => item !== scope.id)))} />
                                    <span className="min-w-0"><span className="block text-sm font-medium">{scope.label}</span><span className="block text-[13px] text-fg-muted">{scope.hint}</span></span>
                                </label>
                            ))}
                        </fieldset>
                        {error ? <FormError>{error}</FormError> : null}
                        <PanelButton type="submit" variant="primary" className="h-12 w-full" loading={busy} disabled={!name.trim()}>Crear llave</PanelButton>
                    </form>
                )}
            </PanelScrollModal>

            <PanelScrollModal open={guide} onClose={() => setGuide(false)} title="Cómo conectar" size="lg">
                <div className="grid gap-7 text-sm">
                    <section className="grid gap-3">
                        <h3 className="font-semibold">Asistentes de IA (MCP)</h3>
                        <p className="text-fg-secondary">En un asistente que permita servidores MCP remotos con una cabecera propia, agrega esta dirección y la cabecera <code className="font-mono">Authorization: Bearer TU_LLAVE</code>. Los que solo aceptan iniciar sesión con OAuth aún no funcionan.</p>
                        <button type="button" className="flex items-center justify-between gap-3 break-all rounded-2xl bg-(--bg-muted) px-4 py-3 text-left font-mono text-[13px]" onClick={() => copy(`${base}/mcp`, 'Dirección copiada.')}>{base}/mcp <IconCopy size={16} stroke={1.8} className="shrink-0" aria-label="Copiar" /></button>
                    </section>
                    <section className="grid gap-3">
                        <h3 className="font-semibold">Otros sistemas (API)</h3>
                        <p className="text-fg-secondary">Usa la misma cabecera. Para crear un pedido agrega <code className="font-mono">Idempotency-Key</code> con un valor único: si repites el envío, no se duplica. Hasta 120 consultas por minuto.</p>
                        <button type="button" className="flex items-center justify-between gap-3 break-all rounded-2xl bg-(--bg-muted) px-4 py-3 text-left font-mono text-[13px]" onClick={() => copy(base, 'Dirección copiada.')}>{base} <IconCopy size={16} stroke={1.8} className="shrink-0" aria-label="Copiar" /></button>
                        <ul className="divide-y divide-border">
                            {ENDPOINTS.map(([method, path, label]) => (
                                <li key={`${method}${path}`} className="grid gap-x-4 gap-y-0.5 py-2.5 sm:grid-cols-[3.25rem_1fr_auto]">
                                    <span className="font-mono text-[13px] font-semibold">{method}</span>
                                    <span className="break-all font-mono text-[13px]">{path}</span>
                                    <span className="text-[13px] text-fg-muted">{label}</span>
                                </li>
                            ))}
                        </ul>
                        <pre className="overflow-x-auto rounded-2xl bg-(--bg-muted) px-4 py-3 font-mono text-[12px] leading-relaxed">{`POST ${base}/open/orders
{
  "channel": "takeaway",
  "customerName": "Ana",
  "items": [{ "productId": "…", "quantity": 2, "optionIds": [] }]
}`}</pre>
                    </section>
                </div>
            </PanelScrollModal>
        </SettingsSection>
    );
}
