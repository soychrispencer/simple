'use client';

import { useState } from 'react';
import Link from 'next/link';
import { PanelButton, PanelSwitch } from '@simple/ui/panel';
import { SettingsRow, SettingsSection } from '@/components/ui/settings-section';
import type { RestoLocation } from '@/lib/resto-api';
import { useLocationPatch } from '@/lib/use-location-patch';

type Props = { location: RestoLocation; canManage: boolean; onUpdated: (location: RestoLocation) => void };

export function InventorySettingsCard({ location, canManage, onUpdated }: Props) {
    const { saving, patch } = useLocationPatch(location, onUpdated);
    return (
        <SettingsSection id="inventario" title="Inventario" description={<>Cada venta descuenta los ingredientes de su receta. <Link href="/panel/inventario" className="underline underline-offset-4">Ver inventario</Link></>}>
            <SettingsRow
                title="Marcar agotado automáticamente"
                description="Cuando un ingrediente no alcanza para una porción, el producto deja de venderse. Vuelve al ingresar una compra o un conteo."
                control={<PanelSwitch checked={location.settings.autoSoldOut} onChange={(autoSoldOut) => void patch({ autoSoldOut })} disabled={!canManage || saving} ariaLabel="Marcar agotado automáticamente" />}
            />
        </SettingsSection>
    );
}

/** Tope de gasto en IA. Lo que se genera siempre lo confirma una persona. */
export function AiSettingsCard({ location, canManage, onUpdated }: Props) {
    const { saving, patch } = useLocationPatch(location, onUpdated);
    const [limit, setLimit] = useState(String(location.settings.aiMonthlyLimit));
    const value = Number(limit);
    return (
        <SettingsSection id="ia" title="Asistente de IA" description="Propone y tú decides: nada cambia en tu negocio sin que alguien lo confirme. El tope evita usos inesperados.">
            <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); if (limit !== '' && value !== location.settings.aiMonthlyLimit) void patch({ aiMonthlyLimit: value }, 'Tope guardado.'); }}>
                <label className="grid min-w-0 flex-1 basis-48 gap-2 text-sm font-medium">Usos al mes en este local
                    <input className="form-input tabular-nums" inputMode="numeric" maxLength={4} value={limit} disabled={!canManage || saving} onChange={(event) => setLimit(event.target.value.replace(/\D/g, ''))} />
                </label>
                <PanelButton type="submit" variant="secondary" className="h-11 px-5" loading={saving} disabled={!canManage || limit === '' || value > 5000 || value === location.settings.aiMonthlyLimit}>Guardar</PanelButton>
            </form>
            <p className="mt-2 text-[13px] text-fg-muted">Cada factura leída, texto o consulta cuenta como un uso. Con 0, la IA queda apagada.</p>
        </SettingsSection>
    );
}
