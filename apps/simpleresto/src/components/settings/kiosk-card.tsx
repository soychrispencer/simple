'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { IconCopy, IconDeviceTablet, IconExternalLink, IconQrcode, IconRefresh, IconTrash } from '@tabler/icons-react';
import { PanelButton, PanelField, PanelScrollModal, PanelSelect, usePanelConfirm, useToast } from '@simple/ui/panel';
import { elapsedLabel, useNow } from '@/components/orders/use-now';
import { TableQr } from '@/components/tables/table-qr';
import { RowMenu } from '@/components/ui/row-menu';
import { SettingsSection } from '@/components/ui/settings-section';
import { kioskApi, type RestoKiosk } from '@/lib/growth-api';
import { restoTillApi, type PointTerminal } from '@/lib/resto-api';

const ONLINE_MS = 10 * 60_000;
const urlOf = (kiosk: RestoKiosk) => `${window.location.origin}/totem/${kiosk.publicToken}`;

/** Pantallas donde el cliente pide solo. Cada una tiene su enlace, que se puede anular. */
export function KioskCard({ locationId, charges }: { locationId: string; charges: boolean }) {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const now = useNow();
    const [kiosks, setKiosks] = useState<RestoKiosk[] | null>(null);
    const [name, setName] = useState('');
    const [busy, setBusy] = useState(false);
    const [showing, setShowing] = useState<RestoKiosk | null>(null);
    useEffect(() => {
        let cancelled = false;
        void kioskApi.list(locationId).then((result) => { if (!cancelled && result.ok) setKiosks(result.data); });
        return () => { cancelled = true; };
    }, [locationId]);
    // Las terminales se piden a Mercado Pago solo al abrir un tótem.
    const [terminals, setTerminals] = useState<PointTerminal[]>([]);
    const open = showing !== null && charges;
    useEffect(() => {
        if (!open) return;
        let cancelled = false;
        void restoTillApi.terminals(locationId).then((result) => { if (!cancelled && result.ok) setTerminals(result.data); });
        return () => { cancelled = true; };
    }, [locationId, open]);
    if (!kiosks) return null;

    async function setTerminal(kiosk: RestoKiosk, terminalId: string | null) {
        if (terminalId && !terminals.find((item) => item.id === terminalId)?.ready) {
            const activated = await restoTillApi.activateTerminal(locationId, terminalId);
            if (!activated.ok) return toast(activated.error.message, 'error');
            setTerminals(activated.data);
        }
        const result = await kioskApi.update(locationId, kiosk.id, { terminalId });
        if (!result.ok) return toast(result.error.message, 'error');
        setKiosks((current) => (current ?? []).map((item) => (item.id === kiosk.id ? result.data : item)));
        setShowing(result.data);
        toast(terminalId ? 'Ya se puede pagar con tarjeta en el tótem.' : 'El tótem ya no usa terminal.', 'success');
    }

    async function add(event: FormEvent) {
        event.preventDefault();
        if (busy || !name.trim()) return;
        setBusy(true);
        const result = await kioskApi.create(locationId, name.trim());
        setBusy(false);
        if (!result.ok) return toast(result.error.message, 'error');
        setKiosks((current) => [...(current ?? []), result.data]);
        setName('');
        setShowing(result.data);
    }
    async function renew(kiosk: RestoKiosk) {
        if (!await confirm({ title: `¿Cambiar el enlace de ${kiosk.name}?`, message: 'El enlace actual deja de tomar pedidos. Tendrás que abrir el nuevo en la pantalla.', confirmLabel: 'Cambiar enlace' })) return;
        const result = await kioskApi.renew(locationId, kiosk.id);
        if (!result.ok) return toast(result.error.message, 'error');
        setKiosks((current) => (current ?? []).map((item) => (item.id === kiosk.id ? result.data : item)));
        setShowing(result.data);
    }
    async function remove(kiosk: RestoKiosk) {
        if (!await confirm({ title: `¿Quitar ${kiosk.name}?`, message: 'La pantalla deja de tomar pedidos. Los que ya tomó se conservan.', confirmLabel: 'Quitar', tone: 'danger' })) return;
        const result = await kioskApi.remove(locationId, kiosk.id);
        if (result.ok) setKiosks((current) => (current ?? []).filter((item) => item.id !== kiosk.id));
        else toast(result.error.message, 'error');
    }
    const copy = (kiosk: RestoKiosk) => void navigator.clipboard.writeText(urlOf(kiosk)).then(() => toast('Enlace copiado.', 'success'), () => toast('No pudimos copiarlo.', 'error'));

    return (
        <SettingsSection id="totem" title="Tótem de autoservicio" description="Convierte cualquier tablet o pantalla táctil en un punto donde tus clientes piden solos. El pedido llega a la misma pantalla que los demás.">
            <div className="grid gap-5">
                {kiosks.length > 0 ? (
                    <ul className="divide-y divide-border">
                        {kiosks.map((kiosk) => {
                            const online = kiosk.lastSeenAt !== null && now - Date.parse(kiosk.lastSeenAt) < ONLINE_MS;
                            return (
                                <li key={kiosk.id} className="flex items-center gap-4 py-3 first:pt-0">
                                    <span className="rp-quick-icon"><IconDeviceTablet size={20} stroke={1.8} /></span>
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-semibold">{kiosk.name}</p>
                                        <p className="text-[13px] text-fg-muted">{online ? 'Encendido' : kiosk.lastSeenAt ? `Visto ${elapsedLabel(kiosk.lastSeenAt, now)}` : 'Aún no se abre en una pantalla'}</p>
                                    </div>
                                    <RowMenu label={`Más acciones de ${kiosk.name}`} items={[
                                        { label: 'Ver código', icon: <IconQrcode size={16} stroke={1.8} />, onSelect: () => setShowing(kiosk) },
                                        { label: 'Abrir aquí', icon: <IconExternalLink size={16} stroke={1.8} />, onSelect: () => window.open(urlOf(kiosk), '_blank', 'noopener') },
                                        { label: 'Cambiar enlace', icon: <IconRefresh size={16} stroke={1.8} />, onSelect: () => void renew(kiosk) },
                                        { label: 'Quitar', icon: <IconTrash size={16} stroke={1.8} />, tone: 'danger', onSelect: () => void remove(kiosk) },
                                    ]} />
                                </li>
                            );
                        })}
                    </ul>
                ) : null}
                <form onSubmit={add} className="flex flex-wrap items-end gap-3">
                    <PanelField label="Nombre del tótem" className="min-w-48 flex-1"><input className="form-input" value={name} maxLength={40} placeholder="Ej.: Entrada" disabled={busy} onChange={(event) => setName(event.target.value)} /></PanelField>
                    <PanelButton type="submit" variant="secondary" className="h-11 px-5" loading={busy} disabled={!name.trim()}>Agregar tótem</PanelButton>
                </form>
            </div>
            <PanelScrollModal open={showing !== null} onClose={() => setShowing(null)} title={showing?.name ?? ''} size="md">
                {showing ? (
                    <div className="grid gap-5 text-center">
                        <p className="text-sm text-fg-secondary">Escanea el código con la tablet y deja la página en pantalla completa.</p>
                        <div className="mx-auto w-56"><TableQr value={urlOf(showing)} label={`Código para abrir ${showing.name}`} /></div>
                        <p className="break-all rounded-2xl bg-(--bg-muted) px-4 py-3 font-mono text-[13px]">{urlOf(showing)}</p>
                        {terminals.length > 0 ? (
                            <div className="text-left">
                                <PanelField label="Terminal junto al tótem" hint="Para pagar con tarjeta ahí mismo con Mercado Pago Point.">
                                    <PanelSelect value={showing.terminalId ?? ''} onChange={(event: { target: { value: string } }) => void setTerminal(showing, event.target.value || null)}>
                                        <option value="">Sin terminal</option>
                                        {terminals.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                                    </PanelSelect>
                                </PanelField>
                            </div>
                        ) : null}
                        <PanelButton variant="secondary" className="h-11 justify-self-center px-5" onClick={() => copy(showing)}><IconCopy size={16} stroke={1.8} /> Copiar enlace</PanelButton>
                    </div>
                ) : null}
            </PanelScrollModal>
        </SettingsSection>
    );
}
