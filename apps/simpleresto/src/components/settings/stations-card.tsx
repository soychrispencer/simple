'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { FormError, PanelButton, usePanelConfirm } from '@simple/ui/panel';
import { SettingsSection } from '@/components/ui/settings-section';
import { createIdempotencyKey, restoCatalogApi, type RestoResult, type RestoStation } from '@/lib/resto-api';

/** Puestos que preparan por separado: barra, parrilla, postres. Se montan con `key` por local. */
export function StationsCard({ locationId, canManage }: { locationId: string; canManage: boolean }) {
    const { confirm } = usePanelConfirm();
    const [stations, setStations] = useState<RestoStation[] | null>(null);
    const [name, setName] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        void restoCatalogApi.get(locationId).then((result) => {
            if (cancelled) return;
            if (result.ok) setStations(result.data.stations);
            else setError(result.error.message);
        });
        return () => { cancelled = true; };
    }, [locationId]);

    async function run(action: () => Promise<RestoResult<RestoStation[]>>): Promise<boolean> {
        setBusy(true);
        setError(null);
        const result = await action();
        setBusy(false);
        if (result.ok) setStations(result.data);
        else setError(result.error.message);
        return result.ok;
    }
    async function add(event: FormEvent) {
        event.preventDefault();
        if (!name.trim() || busy) return;
        if (await run(() => restoCatalogApi.saveStation(locationId, null, name.trim(), createIdempotencyKey('create-station')))) setName('');
    }
    async function remove(station: RestoStation) {
        if (await confirm({ title: `¿Eliminar "${station.name}"?`, message: 'Sus categorías pasan a la cocina.', confirmLabel: 'Eliminar', tone: 'danger' })) {
            await run(() => restoCatalogApi.deleteStation(locationId, station.id, createIdempotencyKey('delete-station')));
        }
    }

    return (
        <SettingsSection id="estaciones" title="Estaciones" description={<>Cada puesto ve y marca solo lo suyo en la pantalla de cocina. Elige qué categorías prepara al editarlas en la <Link href="/panel/menu" className="font-medium underline underline-offset-4">carta</Link>.</>}>
            {stations?.length ? (
                <ul className="rp-settings-list mb-5 grid">
                    {stations.map((station) => (
                        <li key={station.id} className="rp-settings-row flex items-center gap-2">
                            <input
                                key={station.name}
                                className="form-input h-11 flex-1"
                                defaultValue={station.name}
                                maxLength={40}
                                disabled={!canManage || busy}
                                aria-label={`Nombre de la estación ${station.name}`}
                                onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
                                onBlur={(event) => {
                                    const next = event.target.value.trim();
                                    if (!next) event.target.value = station.name;
                                    else if (next !== station.name) void run(() => restoCatalogApi.saveStation(locationId, station.id, next, createIdempotencyKey('rename-station')));
                                }}
                            />
                            {canManage ? <button type="button" className="rp-icon-button" disabled={busy} aria-label={`Eliminar ${station.name}`} onClick={() => void remove(station)}><IconTrash size={18} stroke={1.8} /></button> : null}
                        </li>
                    ))}
                </ul>
            ) : stations ? <p className="mb-4 text-sm text-fg-secondary">Hoy todo se prepara en la cocina. Agrega otro puesto si trabajan por separado.</p> : null}
            {canManage ? (
                <form onSubmit={add} className="flex gap-2" noValidate>
                    <input className="form-input h-11 min-w-0 flex-1" value={name} maxLength={40} placeholder="Nueva estación, ej.: Parrilla" aria-label="Nueva estación" onChange={(event) => setName(event.target.value)} />
                    <PanelButton type="submit" variant="secondary" className="h-11" disabled={!name.trim() || busy}><IconPlus size={18} /> Agregar</PanelButton>
                </form>
            ) : null}
            {error ? <div className="mt-3"><FormError>{error}</FormError></div> : null}
        </SettingsSection>
    );
}
