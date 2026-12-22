'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
    IconArrowRight,
    IconBuildingStore,
    IconChartBar,
    IconCheck,
    IconClock,
    IconExternalLink,
    IconPlus,
    IconReceipt,
    IconSettings,
} from '@tabler/icons-react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { PanelPageFrame } from '@simple/ui/panel';
import { DayCard } from '@/components/home/day-card';
import { useResto } from '@/components/resto-context';
import { RestoPageHeader } from '@/components/ui/resto-page-header';
import { StatTile } from '@/components/ui/stat-tile';
import { RESTO_BUSINESS_TYPES, RESTO_COUNTRIES, restoCatalogApi, restoReportsApi, restoTillApi, type RestoSalesReport, type RestoShift } from '@/lib/resto-api';

type Step = { id: string; title: string; description: string; state: 'done' | 'todo' | 'soon'; href?: string; cta?: string };
type MenuCounts = { total: number; sellable: number; categories: number };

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
    /** undefined mientras carga; null = caja cerrada. */
    const [shift, setShift] = useState<RestoShift | null | undefined>(undefined);
    const [hasSold, setHasSold] = useState(false);
    const seesSales = tillEnabled && can('sales:read');
    const [today, setToday] = useState<RestoSalesReport | null>(null);

    useEffect(() => {
        if (!seesSales || !locationId) return;
        let cancelled = false;
        void restoReportsApi.sales(locationId).then((result) => {
            if (!cancelled && result.ok) setToday(result.data);
        });
        return () => {
            cancelled = true;
        };
    }, [locationId, seesSales]);

    useEffect(() => {
        if (!tillEnabled || !locationId) return;
        let cancelled = false;
        void Promise.all([restoTillApi.till(locationId), restoTillApi.closedShifts(locationId)]).then(([till, closed]) => {
            if (cancelled || !till.ok) return;
            setShift(till.data.shift);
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
                    categories: result.data.categories.length,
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
            href: '/panel/ajustes',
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
                href: '/panel/ajustes#menu-publico',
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
                eyebrow={todayLabel(activeLocation.timezone)}
                title={firstName ? `${greeting(activeLocation.timezone)}, ${firstName}` : greeting(activeLocation.timezone)}
                description={<>{activeLocation.name} · {typeLabel} en {countryLabel}</>}
            />

            {seesSales ? <DayCard key={activeLocation.id} location={activeLocation} /> : null}

            <section className="rp-surface rp-setup mt-8 grid overflow-hidden lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
                <div className="rp-setup-hero flex flex-col justify-between gap-8 p-6 sm:p-8">
                    <div className="flex items-center gap-5">
                        <ProgressRing value={progress} />
                        <div>
                            <p className="rp-eyebrow">Puesta en marcha</p>
                            <p className="mt-1 text-xl font-semibold tracking-tight font-display">
                                {next ? `${done} de ${actionable.length} pasos listos` : 'Tu local está listo'}
                            </p>
                        </div>
                    </div>
                    {next ? (
                        <div>
                            <p className="text-sm text-fg-secondary">Siguiente paso</p>
                            <p className="mt-1 text-2xl font-semibold tracking-tight font-display">{next.title}</p>
                            <p className="mt-1 text-sm text-fg-secondary">{next.description}</p>
                            {next.href ? (
                                <Link href={next.href} className="rp-cta mt-5">
                                    {next.cta} <IconArrowRight size={18} stroke={2} />
                                </Link>
                            ) : null}
                        </div>
                    ) : (
                        <p className="text-sm text-fg-secondary">{tillEnabled ? 'Tu carta, tus mesas y tu caja ya están funcionando.' : 'Completaste todo lo disponible por ahora. Te avisaremos cuando lleguen pedidos y caja.'}</p>
                    )}
                </div>

                <ol className="rp-steps border-t p-3 sm:p-4 lg:border-l lg:border-t-0 border-border">
                    {steps.map((step, index) => {
                        const content = (
                            <>
                                <span className="rp-step-marker" data-state={step.state} aria-hidden>
                                    {step.state === 'done' ? <IconCheck size={14} stroke={3} /> : step.state === 'soon' ? <IconClock size={14} stroke={2} /> : index + 1}
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="flex flex-wrap items-center gap-2 text-[15px] font-medium" data-done={step.state === 'done'}>
                                        {step.title}
                                        {step.state === 'soon' ? <span className="rp-status">Próximamente</span> : null}
                                    </span>
                                    <span className="mt-0.5 block text-[13px] text-fg-muted">{step.description}</span>
                                </span>
                                {step.href && step.state !== 'soon' ? <IconArrowRight size={16} stroke={1.8} className="rp-step-arrow shrink-0" /> : null}
                            </>
                        );
                        return (
                            <li key={step.id}>
                                {step.href && step.state !== 'soon'
                                    ? <Link href={step.href} className="rp-step">{content}</Link>
                                    : <div className="rp-step">{content}</div>}
                            </li>
                        );
                    })}
                </ol>
            </section>

            <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatTile
                    label="A la venta"
                    value={catalogEnabled ? menuCounts?.sellable ?? '–' : '–'}
                    hint={menuCounts ? `de ${menuCounts.total} ${menuCounts.total === 1 ? 'producto' : 'productos'}` : 'Productos en tu carta'}
                    icon={<IconReceipt size={16} stroke={2} />}
                    tone="accent"
                />
                {seesSales ? (
                    <StatTile
                        label="Ventas de hoy"
                        value={<span className="text-[1.375rem]">{today ? formatMoney({ amountMinor: today.sales.totalMinor, currency: today.currency as CurrencyCode }) : '–'}</span>}
                        hint={<Link href="/panel/reportes" className="font-medium underline underline-offset-4">Ver reportes</Link>}
                        icon={<IconChartBar size={16} stroke={2} />}
                    />
                ) : (
                    <StatTile
                        label="Categorías"
                        value={catalogEnabled ? menuCounts?.categories ?? '–' : '–'}
                        hint="Secciones de tu carta"
                    />
                )}
                <StatTile
                    label="Menú público"
                    value={<span className="text-[1.375rem]">{publicMenuOn ? 'Publicado' : 'Sin publicar'}</span>}
                    hint={publicMenuOn ? `/${activeLocation.slug}` : 'Actívalo en Ajustes'}
                />
                <StatTile
                    label="Cobrado en el turno"
                    value={shift ? <span className="text-[1.375rem]">{formatMoney({ amountMinor: shift.salesMinor, currency: shift.currency as CurrencyCode })}</span> : '–'}
                    hint={!tillEnabled ? 'Disponible cuando llegue la caja' : shift ? `${shift.paymentCount} ${shift.paymentCount === 1 ? 'cobro' : 'cobros'}` : shift === null ? 'La caja está cerrada' : 'Cargando…'}
                    icon={<IconClock size={16} stroke={2} />}
                />
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-3">
                {catalogEnabled ? (
                    <QuickAction href="/panel/menu" icon={<IconPlus size={20} stroke={1.8} />} title="Agregar producto" description="Con precio, foto y opciones" />
                ) : null}
                {publicMenuOn ? (
                    <QuickAction href={`/${activeLocation.slug}`} external icon={<IconExternalLink size={20} stroke={1.8} />} title="Ver menú público" description="Como lo ven tus clientes" />
                ) : (
                    <QuickAction href="/panel/ajustes" icon={<IconBuildingStore size={20} stroke={1.8} />} title="Datos del local" description="Nombre, dirección y teléfono" />
                )}
                <QuickAction href="/panel/ajustes" icon={<IconSettings size={20} stroke={1.8} />} title="Ajustes" description="Impuestos y forma de operar" />
            </div>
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

function QuickAction({ href, icon, title, description, external = false }: { href: string; icon: React.ReactNode; title: string; description: string; external?: boolean }) {
    return (
        <Link href={href} target={external ? '_blank' : undefined} rel={external ? 'noopener noreferrer' : undefined} className="rp-quick group">
            <span className="rp-quick-icon">{icon}</span>
            <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-medium">{title}</span>
                <span className="block text-[13px] text-fg-muted">{description}</span>
            </span>
            <IconArrowRight size={16} stroke={1.8} className="rp-step-arrow shrink-0" />
        </Link>
    );
}
