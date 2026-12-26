'use client';

import { useState } from 'react';
import Image from 'next/image';
import { IconBrandMeta, IconCalendarCheck, IconSearch } from '@tabler/icons-react';
import { GoogleMark } from '@simple/ui/brand';

type Network = 'meta' | 'google';

const NETWORKS: Array<{ id: Network; label: string; logo: React.ReactNode }> = [
    { id: 'meta', label: 'Meta', logo: <IconBrandMeta size={20} stroke={2} className="text-(--brand-meta)" aria-hidden="true" /> },
    { id: 'google', label: 'Google', logo: <GoogleMark /> },
];

/** Un ejemplo a la vez: el anuncio en Instagram o el resultado en Google, y la cita que llega. */
export function AgendaAdsExample() {
    const [network, setNetwork] = useState<Network>('meta');

    return (
        <div className="mx-auto w-full max-w-xs">
            <div className="mb-4 flex gap-1 rounded-full border border-border bg-bg-subtle p-1" role="group" aria-label="Ver el ejemplo en">
                {NETWORKS.map((item) => (
                    <button
                        key={item.id}
                        type="button"
                        aria-pressed={network === item.id}
                        onClick={() => setNetwork(item.id)}
                        className={`flex min-h-10 flex-1 items-center justify-center gap-2 rounded-button text-sm font-semibold transition-colors ${network === item.id ? 'bg-surface text-fg shadow-sm' : 'text-fg-muted'}`}
                    >
                        {item.logo}
                        {item.label}
                    </button>
                ))}
            </div>

            {/* Los dos ocupan la misma celda para que la página no salte al cambiar. */}
            <div className="relative grid" aria-hidden="true">
                <div className={`col-start-1 row-start-1 overflow-hidden rounded-2xl border border-border bg-surface shadow-xl ${network === 'meta' ? '' : 'invisible'}`}>
                    <div className="flex items-center gap-2 px-3 py-2.5">
                        <span className="flex size-8 items-center justify-center rounded-full bg-fg text-xs font-bold text-(--bg)">CR</span>
                        <span>
                            <span className="block text-sm font-semibold text-fg">Camila Rojas</span>
                            <span className="block text-xs text-fg-muted">Publicidad</span>
                        </span>
                    </div>
                    <Image src="/hero/mosaico-psicologia.jpg" alt="" width={640} height={640} sizes="320px" className="aspect-square w-full object-cover" />
                    <div className="flex items-center justify-between gap-3 px-3 py-3">
                        <span className="text-sm font-semibold text-fg">Reserva tu hora con Camila</span>
                        <span className="rounded-lg bg-fg px-3 py-1.5 text-xs font-semibold text-(--bg)">Reservar</span>
                    </div>
                </div>
                <div className={`simple-light col-start-1 row-start-1 rounded-2xl border border-(--border) bg-white p-4 text-(--fg-secondary) shadow-xl ${network === 'google' ? '' : 'invisible'}`}>
                    <p className="flex items-center gap-2 rounded-full border border-(--border) px-3 py-2 text-sm text-(--fg)">
                        <IconSearch size={15} className="shrink-0" /> psicóloga en Providencia
                    </p>
                    <p className="mt-5 text-xs"><strong className="text-(--fg)">Patrocinado</strong> · simpleagenda.app/camila</p>
                    <p className="mt-1 text-lg font-medium leading-snug text-(--brand-google-link)">Psicóloga · Camila Rojas</p>
                    <p className="mt-1 text-sm">Terapia online y presencial. Reserva tu hora en línea.</p>
                    {[0, 1].map((row) => (
                        <div key={row} className="mt-6 space-y-2">
                            <span className="block h-2 w-2/5 rounded-full bg-(--bg-muted)" />
                            <span className="block h-3 w-4/5 rounded-full bg-(--bg-muted)" />
                            <span className="block h-2 w-full rounded-full bg-(--bg-muted)" />
                        </div>
                    ))}
                </div>

                <div className="absolute -left-3 bottom-20 z-10 flex items-center gap-3 rounded-2xl border border-border bg-surface py-3 pl-3 pr-5 shadow-xl lg:-left-24">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-(--accent-subtle) text-accent-ink"><IconCalendarCheck size={18} /></span>
                    <span>
                        <span className="block text-sm font-semibold text-fg">Nueva cita online</span>
                        <span className="block text-xs text-fg-muted">Llegó desde tu anuncio</span>
                    </span>
                </div>
            </div>

        </div>
    );
}
