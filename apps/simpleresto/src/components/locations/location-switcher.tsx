'use client';

import { useRouter } from 'next/navigation';
import { IconBuildingStore, IconSelector } from '@tabler/icons-react';
import { useResto } from '@/components/resto-context';

/** En qué local se está trabajando. Solo aparece cuando hay más de uno. */
export function LocationSwitcher() {
    const router = useRouter();
    const { state, activeLocation, setActiveLocationId, can } = useResto();
    const locations = state.status === 'ready' ? state.context.locations : [];
    if (locations.length < 2 || !activeLocation) return null;
    return (
        <div className="rq-switcher">
            <label className="rq-switcher-field">
                <IconBuildingStore size={17} stroke={1.8} aria-hidden />
                <span className="sr-only">Local en el que trabajas</span>
                <select value={activeLocation.id} onChange={(event) => (event.target.value === 'all' ? router.push('/panel/locales') : setActiveLocationId(event.target.value))}>
                    {locations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                    {can('sales:read') ? <option value="all">Ver todos los locales…</option> : null}
                </select>
                <IconSelector size={16} stroke={1.8} aria-hidden />
            </label>
        </div>
    );
}
