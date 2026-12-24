'use client';

import { useMemo, useState } from 'react';
import { IconMapPin } from '@tabler/icons-react';
import { getCommunesForRegion, LOCATION_REGIONS } from '@simple/utils';
import { useCart } from '@/context/cart-context';

/** A qué comuna llega la compra: con eso se calcula el envío de cada producto. */
export function DeliveryPicker({ className = '' }: { className?: string }) {
    const { deliveryLocation, setDeliveryLocation } = useCart();
    const [open, setOpen] = useState(false);
    const communes = useMemo(() => getCommunesForRegion(deliveryLocation.regionId), [deliveryLocation.regionId]);

    const pick = (regionId: string, communeId?: string) => {
        const region = LOCATION_REGIONS.find((item) => item.id === regionId) ?? LOCATION_REGIONS[0]!;
        const options = getCommunesForRegion(region.id);
        const commune = options.find((item) => item.id === communeId) ?? options[0];
        setDeliveryLocation({
            regionId: region.id,
            regionName: region.name,
            communeId: commune?.id ?? region.id,
            communeName: commune?.name ?? region.name,
        });
    };

    return (
        <div className={`grid grid-cols-[minmax(0,1fr)] justify-items-start gap-3 ${className}`}>
            <button type="button" className="simple-chip max-w-full" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
                <IconMapPin size={18} className="shrink-0" aria-hidden />
                <span className="truncate">Enviar a {deliveryLocation.communeName}</span>
            </button>
            {open ? (
                <div className="simple-card animate-scale-in grid w-full max-w-xl gap-3 p-4 sm:grid-cols-2">
                    <label className="grid gap-1.5 text-sm text-(--fg-muted)">
                        Región
                        <select className="form-select w-full" value={deliveryLocation.regionId} onChange={(event) => pick(event.target.value)}>
                            {LOCATION_REGIONS.map((region) => <option key={region.id} value={region.id}>{region.name}</option>)}
                        </select>
                    </label>
                    <label className="grid gap-1.5 text-sm text-(--fg-muted)">
                        Comuna
                        <select className="form-select w-full" value={deliveryLocation.communeId} onChange={(event) => pick(deliveryLocation.regionId, event.target.value)}>
                            {communes.map((commune) => <option key={commune.id} value={commune.id}>{commune.name}</option>)}
                        </select>
                    </label>
                    <button type="button" className="simple-chip simple-chip--ink sm:col-span-2 sm:justify-self-end" onClick={() => setOpen(false)}>Listo</button>
                </div>
            ) : null}
        </div>
    );
}
