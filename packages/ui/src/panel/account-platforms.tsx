'use client';

import { useEffect, useState } from 'react';
import { API_BASE } from '@simple/config';
import { PanelCard } from './panel-card';
import { PanelNotice, PanelStatusBadge } from './panel-primitives';
import type { PanelSectionTabItem } from './panel-section-tabs';

export type SimplePlatformKey = 'agenda' | 'autos' | 'propiedades' | 'serenatas' | 'tickets' | 'tiendas';

type MyPlatform = {
    vertical: SimplePlatformKey;
    active: boolean;
    planLabel: string | null;
    detail: string | null;
};

const PLATFORM_INFO: Record<SimplePlatformKey, { name: string; url: string | null; pitch: string }> = {
    tiendas: { name: 'SimpleTiendas', url: 'https://simpletiendas.app', pitch: 'Tu tienda online con cobro directo y 0% comisión.' },
    tickets: { name: 'SimpleTickets', url: null, pitch: 'Vende entradas con QR y 0% comisión por ticket.' },
    agenda: { name: 'SimpleAgenda', url: 'https://simpleagenda.app', pitch: 'Tu página de reservas, agenda y cobros.' },
    autos: { name: 'SimpleAutos', url: 'https://simpleautos.app', pitch: 'Publica y vende autos.' },
    propiedades: { name: 'SimplePropiedades', url: 'https://simplepropiedades.app', pitch: 'Publica propiedades en venta o arriendo.' },
    serenatas: { name: 'SimpleSerenatas', url: 'https://simpleserenatas.app', pitch: 'Recibe y organiza serenatas con tu grupo.' },
};

export const SIMPLE_SUPPORT_WHATSAPP_URL = 'https://wa.me/56978623828';
export const SIMPLE_SUPPORT_EMAIL = 'hola@simpleplataforma.app';

/** Pestañas que comparten todas las verticales al final de Mi cuenta. */
export const ACCOUNT_PLATFORMS_TAB: PanelSectionTabItem = { key: 'plataformas', label: 'Tus plataformas', href: '/panel/mi-cuenta/plataformas' };
export const ACCOUNT_HELP_TAB: PanelSectionTabItem = { key: 'ayuda', label: 'Ayuda', href: '/panel/mi-cuenta/ayuda' };

export const ACCOUNT_PLATFORMS_PAGE = {
    title: 'Tus plataformas',
    description: 'Con la misma cuenta Simple puedes usar todas las plataformas.',
} as const;

export const ACCOUNT_HELP_PAGE = {
    title: 'Ayuda',
    description: 'Escríbenos si algo no funciona o tienes una duda.',
} as const;

/** Mi cuenta › Tus plataformas: en qué plataformas Simple estás y con qué plan. */
export function PanelAccountPlatforms({ current }: { current: SimplePlatformKey }) {
    const [platforms, setPlatforms] = useState<MyPlatform[] | null>(null);
    const [error, setError] = useState(false);

    useEffect(() => {
        let active = true;
        fetch(`${API_BASE}/api/platform/my-platforms`, { credentials: 'include' })
            .then((response) => response.json() as Promise<{ ok?: boolean; platforms?: MyPlatform[] }>)
            .then((data) => {
                if (!active) return;
                if (data.ok && data.platforms) setPlatforms(data.platforms);
                else setError(true);
            })
            .catch(() => { if (active) setError(true); });
        return () => { active = false; };
    }, []);

    if (error) return <PanelNotice tone="error">No pudimos cargar tus plataformas. Recarga la página para intentarlo de nuevo.</PanelNotice>;
    if (!platforms) return <p className="text-sm text-[var(--fg-muted)]">Cargando…</p>;

    // La plataforma en la que estás va primero.
    const ordered = [...platforms].sort((a, b) => Number(b.vertical === current) - Number(a.vertical === current));

    return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {ordered.map((platform) => {
                const info = PLATFORM_INFO[platform.vertical];
                if (!info) return null;
                const isCurrent = platform.vertical === current;
                return (
                    <PanelCard key={platform.vertical} size="sm" className="flex flex-col gap-3">
                        <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                                <p className="text-sm font-semibold text-[var(--fg)]">{info.name}</p>
                                <p className="mt-0.5 text-sm text-[var(--fg-muted)]">{platform.detail ?? info.pitch}</p>
                            </div>
                            {platform.active
                                ? <PanelStatusBadge tone={platform.planLabel === 'Gratis' ? 'neutral' : 'accent'} label={platform.planLabel ?? 'Activa'} />
                                : <PanelStatusBadge tone="neutral" label="Sin activar" />}
                        </div>
                        <div className="mt-auto text-sm">
                            {isCurrent
                                ? <span className="text-[var(--fg-muted)]">Estás aquí</span>
                                : !info.url
                                    ? <span className="text-[var(--fg-muted)]">Disponible pronto</span>
                                    : (
                                    <a
                                        href={`${info.url}/panel`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="font-medium text-[var(--accent-ink,var(--accent))] underline-offset-2 hover:underline"
                                    >
                                        {platform.active ? `Ir a ${info.name}` : 'Activar'}
                                    </a>
                                )}
                        </div>
                    </PanelCard>
                );
            })}
        </div>
    );
}

/** Mi cuenta › Ayuda: cómo escribirnos. */
export function PanelAccountHelp({ appLabel }: { appLabel: string }) {
    const message = encodeURIComponent(`Hola, necesito ayuda con ${appLabel}.`);
    return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <PanelCard size="sm" className="flex flex-col gap-2">
                <p className="text-sm font-semibold text-[var(--fg)]">WhatsApp</p>
                <p className="text-sm text-[var(--fg-muted)]">La forma más rápida. Respondemos en horario hábil.</p>
                <a
                    href={`${SIMPLE_SUPPORT_WHATSAPP_URL}?text=${message}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-auto text-sm font-medium text-[var(--accent-ink,var(--accent))] underline-offset-2 hover:underline"
                >
                    Escríbenos por WhatsApp
                </a>
            </PanelCard>
            <PanelCard size="sm" className="flex flex-col gap-2">
                <p className="text-sm font-semibold text-[var(--fg)]">Correo</p>
                <p className="text-sm text-[var(--fg-muted)]">Para consultas con más detalle o capturas de pantalla.</p>
                <a
                    href={`mailto:${SIMPLE_SUPPORT_EMAIL}?subject=${encodeURIComponent(`Ayuda con ${appLabel}`)}`}
                    className="mt-auto text-sm font-medium text-[var(--accent-ink,var(--accent))] underline-offset-2 hover:underline"
                >
                    {SIMPLE_SUPPORT_EMAIL}
                </a>
            </PanelCard>
        </div>
    );
}
