'use client';

import { useState } from 'react';
import Image from 'next/image';
import { IconBrandMeta, IconCalendarCheck, IconSearch } from '@tabler/icons-react';

/** La «G» de Google en sus colores; tabler solo la trae en un color. */
function GoogleMark() {
    return (
        <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
            <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
        </svg>
    );
}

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
