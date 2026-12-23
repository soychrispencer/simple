'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IconArrowRight, IconExternalLink } from '@tabler/icons-react';
import { PanelPageFrame } from '@simple/ui/panel';
import { NowBoard } from '@/components/home/now-board';
import { DayCard } from '@/components/home/day-card';
import { useResto } from '@/components/resto-context';
import { RestoPageHeader } from '@/components/ui/resto-page-header';
import { settingsHref } from '@/lib/navigation';
import { RESTO_BUSINESS_TYPES, RESTO_COUNTRIES, restoCatalogApi, restoTillApi } from '@/lib/resto-api';

type Step = { id: string; title: string; description: string; state: 'done' | 'todo' | 'soon'; href?: string; cta?: string };
type MenuCounts = { total: number; sellable: number };

function greeting(timezone: string): string {
    const hour = Number(new Intl.DateTimeFormat('es-CL', { hour: 'numeric', hourCycle: 'h23', timeZone: timezone }).format(new Date()));
    if (hour < 12) return 'Buenos días';
    if (hour < 20) return 'Buenas tardes';
    return 'Buenas noches';
}

function todayLabel(timezone: string): string {
    const label = new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: timezone }).format(new Date());
    return label.charAt(0).toUpperCase() + label.slice(1);
}

export default function PanelHomePage() {
    const { activeLocation, state, can } = useResto();
    const catalogEnabled = Boolean(activeLocation?.flags.catalog);
    const locationId = activeLocation?.id ?? null;
    /** Datos reales de la carta en este local; null mientras carga o si la carta no está activa. */
    const [menuCounts, setMenuCounts] = useState<MenuCounts | null>(null);

    const tillEnabled = Boolean(activeLocation?.flags.settlement && activeLocation.flags.ordering);
    const [hasSold, setHasSold] = useState(false);
    const seesSales = tillEnabled && can('sales:read');
    useEffect(() => {
        if (!tillEnabled || !locationId) return;
        let cancelled = false;
        void Promise.all([restoTillApi.till(locationId), restoTillApi.closedShifts(locationId)]).then(([till, closed]) => {
            if (cancelled || !till.ok) return;
            // Sin permiso para ver el historial basta con el turno actual.
            setHasSold((till.data.shift?.paymentCount ?? 0) > 0 || (closed.ok && closed.data.some((item) => item.paymentCount > 0)));
        });
        return () => {
            cancelled = true;
        };
    }, [locationId, tillEnabled]);

    useEffect(() => {
        if (!catalogEnabled || !locationId) return;
        let cancelled = false;
        void restoCatalogApi.get(locationId).then((result) => {
            if (!cancelled && result.ok) {
                setMenuCounts({
                    total: result.data.products.length,
                    sellable: result.data.products.filter((product) => product.sellable).length,
                });
            }
        });
        return () => {
            cancelled = true;
        };
    }, [catalogEnabled, locationId]);

    if (!activeLocation) return null;

    const firstName = state.status === 'ready' ? (state.context.user.name ?? '').trim().split(/\s+/)[0] : '';
    const typeLabel = RESTO_BUSINESS_TYPES.find((item) => item.id === activeLocation.businessType)?.label ?? 'Negocio';
    const countryLabel = RESTO_COUNTRIES.find((item) => item.code === activeLocation.countryCode)?.label ?? activeLocation.countryCode;
    const hasContact = Boolean(activeLocation.addressLine && activeLocation.phone);
    const publicMenuAvailable = Boolean(activeLocation.flags.public_menu && catalogEnabled);
    const publicMenuOn = publicMenuAvailable && activeLocation.settings.publicMenu;

    // Checklist calculado solo con datos reales del local; nada simulado.
    const steps: Step[] = [
        {
            id: 'location',
            title: 'Crea tu local',
            description: `${typeLabel} en ${countryLabel}, con precios en ${activeLocation.currency}.`,
            state: 'done',
        },
        {
            id: 'contact',
            title: 'Agrega dirección y teléfono',
            description: hasContact ? 'Tus clientes saben dónde encontrarte.' : 'Aparecen en tu menú público para que te encuentren.',
            state: hasContact ? 'done' : 'todo',
            href: settingsHref('datos'),
            cta: 'Completar datos',
        },
        catalogEnabled
            ? {
                id: 'menu',
                title: 'Arma tu carta',
                description: menuCounts?.sellable
                    ? `${menuCounts.sellable} ${menuCounts.sellable === 1 ? 'producto' : 'productos'} a la venta.`
                    : menuCounts?.total
                        ? 'Ningún producto está a la venta: revisa borradores y agotados.'
                        : 'Productos con precio, foto y opciones.',
                state: menuCounts?.sellable ? 'done' : 'todo',
                href: '/panel/menu',
                cta: menuCounts?.total ? 'Revisar carta' : 'Agregar productos',
            }
            : { id: 'menu', title: 'Arma tu carta', description: 'Disponible en la próxima etapa.', state: 'soon' },
        ...(publicMenuAvailable
            ? [{
                id: 'public',
                title: 'Publica tu menú',
                description: publicMenuOn ? 'Tu menú está visible con su propio enlace.' : 'Una página con tu carta para compartir o imprimir en un QR.',
                state: publicMenuOn ? 'done' : 'todo',
                href: settingsHref('menu-publico'),
                cta: 'Publicar menú',
            } satisfies Step]
            : []),
        tillEnabled
            ? {
                id: 'sell',
                title: 'Haz tu primera venta',
                description: hasSold ? 'Ya cobraste tu primera cuenta.' : 'Abre la caja y cobra una cuenta del salón.',
                state: hasSold ? 'done' : 'todo',
                href: '/panel/caja',
                cta: 'Ir a la caja',
            }
            : { id: 'sell', title: 'Haz tu primera venta', description: 'Pedidos y cobro en caja llegan en una próxima etapa.', state: 'soon' },
    ];

    const actionable = steps.filter((step) => step.state !== 'soon');
    const done = actionable.filter((step) => step.state === 'done').length;
    const next = steps.find((step) => step.state === 'todo');
    const progress = actionable.length === 0 ? 0 : done / actionable.length;

    return (
        <PanelPageFrame>
            <RestoPageHeader
                title={firstName ? `${greeting(activeLocation.timezone)}, ${firstName}` : greeting(activeLocation.timezone)}
                description={todayLabel(activeLocation.timezone)}
                actions={publicMenuOn ? <Link href={`/${activeLocation.slug}`} target="_blank" rel="noopener noreferrer" className="rp-ghost-link">Ver mi menú público <IconExternalLink size={16} stroke={1.8} aria-hidden /></Link> : null}
            />

            {next && can('location:manage') && (!catalogEnabled || menuCounts) ? (
                <section className="rp-surface rp-setup-hero mt-6 flex flex-wrap items-center gap-x-5 gap-y-4 p-5" aria-label="Puesta en marcha">
                    <ProgressRing value={progress} />
                    <div className="min-w-52 flex-1">
                        <p className="text-[13px] text-fg-secondary">Puesta en marcha · {done} de {actionable.length}</p>
                        <p className="mt-0.5 text-lg font-semibold tracking-tight">{next.title}</p>
                        <p className="text-sm text-fg-secondary">{next.description}</p>
                    </div>
                    {next.href ? <Link href={next.href} className="rp-cta">{next.cta} <IconArrowRight size={18} stroke={2} /></Link> : null}
                </section>
            ) : null}

            {activeLocation.flags.ordering ? <NowBoard key={activeLocation.id} location={activeLocation} canCharge={can('payments:capture')} worksStock={can('stock:write')} /> : null}
            {seesSales ? <DayCard key={`dia-${activeLocation.id}`} location={activeLocation} /> : null}
        </PanelPageFrame>
    );
}

function ProgressRing({ value }: { value: number }) {
    const radius = 26;
    const circumference = 2 * Math.PI * radius;
    return (
        <span className="relative inline-flex h-16 w-16 shrink-0 items-center justify-center">
            <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90" aria-hidden>
                <circle cx="32" cy="32" r={radius} fill="none" strokeWidth="6" className="stroke-bg-muted" />
                <circle
                    cx="32"
                    cy="32"
                    r={radius}
                    fill="none"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={circumference * (1 - value)}
                    className="rp-ring-value"
                />
            </svg>
            <span className="absolute text-sm font-semibold tabular-nums">{Math.round(value * 100)}%</span>
        </span>
    );
}
