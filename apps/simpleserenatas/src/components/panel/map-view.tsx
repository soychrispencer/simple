'use client';

import dynamic from 'next/dynamic';
import { IconNavigation } from '@tabler/icons-react';
import { PanelNotice } from '@simple/ui/panel';
import type { Serenata } from '@/lib/serenatas-api';
import { googleMapsDirectionsUrl, googleMapsUrl } from './shared';

const SerenataMap = dynamic(() => import('@/components/serenata-map'), {
    ssr: false,
    loading: () => <div className="h-full min-h-96 rounded-2xl bg-(--bg-subtle)" />,
});

/** La ruta de un día: paradas en orden de horario y su mapa. */
export function MapView({ items }: { items: Serenata[] }) {
    const stops = [...items].sort((a, b) => (a.eventTime ?? '').localeCompare(b.eventTime ?? ''));
    const missing = stops.filter((item) => !item.lat || !item.lng).length;

    return (
        <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <div className="min-w-0">
                <a className="simple-chip" href={googleMapsDirectionsUrl(stops)} target="_blank" rel="noopener noreferrer"><IconNavigation size={18} aria-hidden /> Abrir la ruta en Google Maps</a>
                <ol className="mt-3">
                    {stops.map((item, index) => (
                        <li key={item.id} className="simple-row">
                            <a href={googleMapsUrl(item)} target="_blank" rel="noreferrer" className="simple-row__main">
                                <span className="simple-row__icon font-semibold">{index + 1}</span>
                                <span className="min-w-0 flex-1">
                                    <span className="simple-row__title">{item.eventTime}, {item.recipientName}</span>
                                    <span className="simple-row__detail">{[item.address, item.comuna].filter(Boolean).join(', ')}</span>
                                </span>
                            </a>
                        </li>
                    ))}
                </ol>
                {missing > 0 ? (
                    <PanelNotice tone="warning" className="mt-3">
                        {missing === 1 ? '1 dirección no aparece' : `${missing} direcciones no aparecen`} en el mapa. Edita la serenata y elige la dirección de la lista.
                    </PanelNotice>
                ) : null}
            </div>
            <div className="h-[50dvh] min-h-96 overflow-hidden rounded-2xl"><SerenataMap items={stops} /></div>
        </div>
    );
}
