'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
    IconArrowRight,
    IconBuildingBank,
    IconCalendar,
    IconCheck,
    IconChevronDown,
    IconLayoutGrid,
    IconMapPin,
    IconQrcode,
    IconSearch,
    IconShieldCheck,
    IconTicket,
} from '@tabler/icons-react';
import { TICKET_EVENT_CATEGORY_OPTIONS, type TicketEventView } from '@simple/types';
import { fetchPublicEvents } from '@/lib/tickets-api';
import { formatClp, formatShortDate } from '@/lib/format';

const PROPOSED_PLANS = [
    {
        id: 'free',
        name: 'Free',
        price: '$0',
        cadence: 'Primer evento',
        summary: 'Ideal para validar tu primer concierto, tocata o encuentro.',
        features: ['1 evento publicado', 'Entradas con QR único', 'Panel de asistentes y puerta'],
        featured: false,
    },
    {
        id: 'event',
        name: 'Evento',
        price: '$9.990',
        cadence: 'por evento',
        summary: 'Para organizadores ocasionales que quieren control operativo completo.',
        features: ['Licencia por evento activo', 'Cupones de descuento y cortesías', 'Reportes y exportación CSV'],
        featured: false,
    },
    {
        id: 'pro',
        name: 'Pro',
        price: '$19.990',
        cadence: '/mes',
        summary: 'Bandas, ciclos y organizadores recurrentes con múltiples fechas.',
        features: ['Eventos simultáneos', 'Mapas de asientos y listas de espera', 'Equipo y colaboradores por rol'],
        featured: true,
    },
    {
        id: 'producer',
        name: 'Productora',
        price: '$39.990',
        cadence: '/mes',
        summary: 'Productoras y recintos con varias marcas, promotores y puertas.',
        features: ['Múltiples marcas organizadoras', 'Promotores y enlaces de atribución', 'API pública v1 y webhooks'],
        featured: false,
    },
] as const;

const FAQS = [
    {
        q: '¿Realmente SimpleTickets cobra $0 de comisión por entrada?',
        a: 'Sí. Nuestro modelo es SaaS (planes o licencia por evento), no un porcentaje sobre tu recaudación. El comprador paga el precio publicado y tú conservas el control de tus ingresos.',
    },
    {
        q: '¿El procesamiento de pago con Mercado Pago es gratuito?',
        a: 'No. Sin comisión de SimpleTickets no significa procesamiento gratuito: Mercado Pago aplica sus propias tarifas de procesamiento y plazos de liquidación directo sobre tu cuenta conectada.',
    },
    {
        q: '¿Quién tiene la custodia del dinero de las ventas?',
        a: 'Tú directamente. Conectas tu cuenta de Mercado Pago por OAuth y cada venta se acredita directo a tu cuenta, sin intermediación ni retención de fondos por parte de SimpleTickets.',
    },
    {
        q: '¿Cómo evitan que alguien use la misma entrada QR dos veces en la puerta?',
        a: 'Cada ticket emite un token criptográfico opaco. El Scanner PWA en /panel/accesos valida atómicamente en línea y marca el ingreso al instante, rechazando duplicados y permitiendo transferir entradas rotando el QR anterior.',
    },
    {
        q: '¿Los precios de los planes son definitivos?',
        a: 'Actualmente los montos publicados corresponden a la estructura comercial propuesta en validación piloto junto a productores y bandas en Chile.',
    },
] as const;

export function PublicEventsExplorer({ initialEvents }: { initialEvents: TicketEventView[] }) {
    const [events, setEvents] = useState<TicketEventView[]>(initialEvents);
    const [q, setQ] = useState('');
    const [category, setCategory] = useState('all');
    const [loading, setLoading] = useState(false);

    // Interactive savings calculator
    const [simQty, setSimQty] = useState(500);
    const [simPrice, setSimPrice] = useState(15000);
    const [simFeePct, setSimFeePct] = useState(8);

    useEffect(() => {
        const timer = setTimeout(async () => {
            setLoading(true);
            try {
                const list = await fetchPublicEvents({ q, category });
                setEvents(list);
            } catch {
                // Keep previous list on transient network error
            } finally {
                setLoading(false);
            }
        }, 220);
        return () => clearTimeout(timer);
    }, [q, category]);

    const featured = useMemo(() => events.slice(0, 2), [events]);
    const simGross = simQty * simPrice;
    const simTraditionalFee = Math.round(simGross * (simFeePct / 100));

    return (
        <div className="tickets-landing w-full">
            {/* Editorial Hero + Interactive Savings Calculator */}
            <section className="tickets-hero-band">
                <div className="container-app py-12 lg:py-16">
                    <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-12">
                        <div className="min-w-0 space-y-6">
                            <span className="inline-flex items-center gap-2 rounded-full border border-(--accent-border) bg-(--accent-soft) px-3 py-1 text-xs font-semibold text-(--accent-ink)">
                                <IconShieldCheck size={14} />
                                0% comisión por venta · Ecosistema Simple
                            </span>

                            <div className="space-y-4">
                                <h1 className="text-4xl font-bold tracking-tight text-(--fg) sm:text-5xl lg:text-[3.25rem] lg:leading-[1.06]">
                                    Tus eventos, tus entradas.{' '}
                                    <span className="text-(--accent-ink)">Tu dinero sin comisiones.</span>
                                </h1>
                                <p className="max-w-2xl text-base leading-relaxed text-(--fg-secondary) sm:text-lg">
                                    Infraestructura para bandas, productoras y centros culturales en Chile: vende con precios transparentes, cobra directo en tu Mercado Pago y valida QRs en puerta sin duplicados.
                                </p>
                            </div>

                            {/* Search + CTA */}
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                                <div className="relative flex-1">
                                    <IconSearch size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-(--fg-muted)" />
                                    <input
                                        type="search"
                                        value={q}
                                        onChange={(e) => setQ(e.target.value)}
                                        placeholder="Buscar concierto, banda, recinto o comuna..."
                                        className="form-input form-input-has-leading-icon h-12 rounded-[12px]"
                                    />
                                </div>
                                <Link
                                    href="/panel/eventos/nuevo"
                                    className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-[12px] bg-(--accent) px-5 text-sm font-semibold text-(--accent-contrast) transition hover:opacity-92"
                                >
                                    Publicar un evento
                                    <IconArrowRight size={16} />
                                </Link>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-(--fg-muted)">
                                <span className="inline-flex items-center gap-1.5">
                                    <IconCheck size={14} className="text-(--accent-ink)" />
                                    Sin custodia de fondos
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                    <IconCheck size={14} className="text-(--accent-ink)" />
                                    Compradores sin registro obligatorio
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                    <IconCheck size={14} className="text-(--accent-ink)" />
                                    Scanner PWA incluido
                                </span>
                            </div>
                        </div>

                        {/* Interactive Savings Calculator */}
                        <div className="tickets-card p-6 shadow-sm sm:p-7">
                            <div className="flex items-start justify-between gap-3">
                                <div>
                                    <p className="tickets-eyebrow">Simulador transparente</p>
                                    <h2 className="mt-1 text-lg font-semibold text-(--fg)">
                                        Calcula cuánto evitas en comisión de plataforma
                                    </h2>
                                </div>
                                <span className="shrink-0 rounded-full border border-(--accent-border) bg-(--accent-soft) px-2.5 py-1 text-[11px] font-semibold text-(--accent-ink)">
                                    0% Simple
                                </span>
                            </div>

                            <div className="mt-5 space-y-4">
                                <div>
                                    <div className="mb-1.5 flex items-center justify-between text-xs">
                                        <span className="font-medium text-(--fg-secondary)">Entradas vendidas</span>
                                        <span className="tickets-nums font-semibold text-(--fg)">{simQty.toLocaleString('es-CL')} entradas</span>
                                    </div>
                                    <input
                                        type="range"
                                        min={50}
                                        max={3000}
                                        step={50}
                                        value={simQty}
                                        onChange={(e) => setSimQty(Number(e.target.value))}
                                        aria-label="Entradas vendidas"
                                        className="w-full accent-(--accent-ink)"
                                    />
                                </div>

                                <div>
                                    <div className="mb-1.5 flex items-center justify-between text-xs">
                                        <span className="font-medium text-(--fg-secondary)">Valor promedio por entrada</span>
                                        <span className="tickets-nums font-semibold text-(--fg)">{formatClp(simPrice)}</span>
                                    </div>
                                    <input
                                        type="range"
                                        min={3000}
                                        max={60000}
                                        step={1000}
                                        value={simPrice}
                                        onChange={(e) => setSimPrice(Number(e.target.value))}
                                        aria-label="Valor promedio por entrada"
                                        className="w-full accent-(--accent-ink)"
                                    />
                                </div>

                                <div className="flex items-center justify-between gap-2 text-xs">
                                    <span className="text-(--fg-secondary)">Cargo ilustrativo ticketera tradicional:</span>
                                    <div className="flex items-center gap-1">
                                        {[8, 10, 12].map((pct) => (
                                            <button
                                                key={pct}
                                                type="button"
                                                onClick={() => setSimFeePct(pct)}
                                                className={`rounded-md border px-2 py-0.5 text-xs font-medium transition ${
                                                    simFeePct === pct
                                                        ? 'border-(--fg) bg-(--fg) text-(--bg)'
                                                        : 'border-(--border) bg-(--bg-subtle) text-(--fg-secondary)'
                                                }`}
                                            >
                                                {pct}%
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl border border-(--border) bg-(--bg-subtle) p-4">
                                <div>
                                    <p className="text-[11px] font-medium text-(--fg-muted)">Recaudación bruta</p>
                                    <p className="tickets-nums mt-0.5 text-lg font-semibold text-(--fg)">{formatClp(simGross)}</p>
                                </div>
                                <div>
                                    <p className="text-[11px] font-medium text-(--fg-muted)">Cargo ilustrativo ({simFeePct}%)</p>
                                    <p className="tickets-nums mt-0.5 text-lg font-semibold text-(--fg-secondary) line-through decoration-1">
                                        {formatClp(simTraditionalFee)}
                                    </p>
                                </div>
                                <div className="col-span-2 border-t border-(--border) pt-3 flex items-baseline justify-between gap-2">
                                    <span className="text-xs font-semibold text-(--fg)">Comisión de plataforma SimpleTickets</span>
                                    <span className="tickets-nums text-xl font-bold text-(--accent-ink)">$0</span>
                                </div>
                            </div>

                            <p className="mt-3 text-[11px] leading-relaxed text-(--fg-muted)">
                                Cálculo ilustrativo. No corresponde a una tarifa atribuida a un competidor específico ni incluye la comisión de procesamiento de Mercado Pago.
                            </p>
                        </div>
                    </div>

                    {/* Category pills */}
                    <div className="tickets-chip-scroll mt-8 flex items-center gap-2 overflow-x-auto border-t border-(--border) pt-6">
                        <button
                            type="button"
                            onClick={() => setCategory('all')}
                            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                                category === 'all'
                                    ? 'border-(--fg) bg-(--fg) text-(--bg)'
                                    : 'border-(--border) bg-(--surface) text-(--fg-secondary) hover:border-(--border-strong)'
                            }`}
                        >
                            Todos
                        </button>
                        {TICKET_EVENT_CATEGORY_OPTIONS.map((opt) => (
                            <button
                                key={opt.value}
                                type="button"
                                onClick={() => setCategory(opt.value)}
                                className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                                    category === opt.value
                                        ? 'border-(--fg) bg-(--fg) text-(--bg)'
                                        : 'border-(--border) bg-(--surface) text-(--fg-secondary) hover:border-(--border-strong)'
                                }`}
                            >
                                {opt.label}
                            </button>
                        ))}
                    </div>
                </div>
            </section>

            {/* Events listing */}
            <section id="eventos" className="container-app py-12 lg:py-14 scroll-mt-20">
                <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                        <p className="tickets-eyebrow">Cartelera activa</p>
                        <h2 className="mt-1 text-2xl font-bold text-(--fg)">
                            {q || category !== 'all' ? 'Resultados de búsqueda' : 'Próximos eventos'}
                        </h2>
                    </div>
                    <span className="tickets-nums text-xs font-medium text-(--fg-muted)">
                        {loading ? 'Actualizando cartelera…' : `${events.length} evento(s) disponible(s)`}
                    </span>
                </div>

                {events.length === 0 ? (
                    <div className="tickets-card p-10 text-center">
                        <IconTicket size={32} className="mx-auto mb-3 text-(--fg-muted)" />
                        <h3 className="text-base font-semibold text-(--fg)">No encontramos eventos con ese filtro</h3>
                        <p className="mx-auto mt-1 max-w-md text-sm text-(--fg-muted)">
                            Prueba otra búsqueda o publica tu propio concierto, fiesta o encuentro cultural sin comisión por entrada.
                        </p>
                        <Link
                            href="/panel/eventos/nuevo"
                            className="mt-5 inline-flex h-10 items-center gap-2 rounded-[10px] bg-(--accent) px-4 text-sm font-semibold text-(--accent-contrast)"
                        >
                            Crear evento
                        </Link>
                    </div>
                ) : (
                    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                        {events.map((event) => {
                            const prices = event.ticketTypes.filter((t) => t.isActive !== false).map((t) => t.price);
                            const minPrice = prices.length ? Math.min(...prices) : 0;
                            const isFeatured = featured.some((f) => f.id === event.id) && !q && category === 'all';
                            const catLabel = TICKET_EVENT_CATEGORY_OPTIONS.find((c) => c.value === event.categories?.[0])?.label;

                            return (
                                <Link
                                    key={event.id}
                                    href={`/evento/${encodeURIComponent(event.slug)}`}
                                    className="tickets-card tickets-card-interactive group flex flex-col overflow-hidden"
                                >
                                    <div className="relative aspect-[16/10] w-full overflow-hidden bg-(--bg-subtle)">
                                        {event.coverImageUrl ? (
                                            <img
                                                src={event.coverImageUrl}
                                                alt={event.title}
                                                className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                                            />
                                        ) : (
                                            <div className="flex h-full w-full items-center justify-center text-(--fg-muted)">
                                                <IconTicket size={36} stroke={1.4} />
                                            </div>
                                        )}
                                        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                                            {event.status === 'sold_out' ? (
                                                <span className="rounded-full bg-[#111111]/88 px-2.5 py-1 text-[11px] font-semibold text-white">
                                                    Agotado
                                                </span>
                                            ) : isFeatured ? (
                                                <span className="rounded-full bg-(--accent) px-2.5 py-1 text-[11px] font-semibold text-(--accent-contrast)">
                                                    Destacado
                                                </span>
                                            ) : null}
                                            {catLabel ? (
                                                <span className="rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-xs">
                                                    {catLabel}
                                                </span>
                                            ) : null}
                                        </div>
                                    </div>
                                    <div className="flex flex-1 flex-col p-5">
                                        <div className="flex items-center gap-1.5 text-xs font-semibold text-(--accent-ink)">
                                            <IconCalendar size={14} />
                                            <span>{formatShortDate(event.startsAt, event.timezone)}</span>
                                        </div>
                                        <h3 className="mt-1.5 line-clamp-2 text-lg font-semibold leading-snug text-(--fg)">
                                            {event.title}
                                        </h3>
                                        <div className="mt-2 flex items-center gap-1.5 text-xs text-(--fg-muted)">
                                            <IconMapPin size={14} className="shrink-0" />
                                            <span className="truncate">
                                                {event.venueName}{event.venueCommune ? ` · ${event.venueCommune}` : ''}
                                            </span>
                                        </div>
                                        <div className="mt-4 flex items-center justify-between border-t border-(--border) pt-3.5">
                                            <span className="truncate text-xs text-(--fg-muted)">
                                                {event.organizer?.displayName ?? 'Organizador'}
                                            </span>
                                            <span className="tickets-nums shrink-0 text-sm font-semibold text-(--fg)">
                                                {minPrice === 0 ? 'Gratis' : `Desde ${formatClp(minPrice)}`}
                                            </span>
                                        </div>
                                    </div>
                                </Link>
                            );
                        })}
                    </div>
                )}
            </section>

            {/* 3-Step Architecture Band */}
            <section id="ahorro" className="tickets-brand-band scroll-mt-20">
                <div className="container-app py-14 lg:py-16">
                    <div className="max-w-2xl">
                        <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#67E8F9]">
                            Cómo funciona
                        </p>
                        <h2 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                            Control total de principio a fin, sin depender de intermediarios
                        </h2>
                        <p className="mt-3 text-sm leading-relaxed text-white/78 sm:text-base">
                            Diseñado para que cualquier banda, productora o espacio cultural publique, venda directo y controle accesos desde un solo panel.
                        </p>
                    </div>

                    <div className="mt-8 grid gap-5 md:grid-cols-3">
                        <div className="rounded-2xl border border-white/15 bg-white/6 p-6">
                            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#22D3EE]/18 text-[#67E8F9]">
                                <IconLayoutGrid size={20} />
                            </div>
                            <h3 className="mt-4 text-base font-semibold text-white">1. Configura tu evento y aforo</h3>
                            <p className="mt-2 text-sm leading-relaxed text-white/75">
                                Crea tipos de entrada, cupos ocultos por código, cupones promocionales, listas de espera y mapas con sectores y asientos numerados.
                            </p>
                        </div>

                        <div className="rounded-2xl border border-white/15 bg-white/6 p-6">
                            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#22D3EE]/18 text-[#67E8F9]">
                                <IconBuildingBank size={20} />
                            </div>
                            <h3 className="mt-4 text-base font-semibold text-white">2. Cobra directo en tu cuenta</h3>
                            <p className="mt-2 text-sm leading-relaxed text-white/75">
                                Conecta Mercado Pago vía OAuth una sola vez. La recaudación entra a tu cuenta con 0% comisión SimpleTickets (aplican tarifas propias de Mercado Pago).
                            </p>
                        </div>

                        <div className="rounded-2xl border border-white/15 bg-white/6 p-6">
                            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#22D3EE]/18 text-[#67E8F9]">
                                <IconQrcode size={20} />
                            </div>
                            <h3 className="mt-4 text-base font-semibold text-white">3. Valida QR en puerta</h3>
                            <p className="mt-2 text-sm leading-relaxed text-white/75">
                                Tu equipo escanea desde el celular con el Scanner PWA. Validación atómica anti-duplicados, múltiples puertas y transferencia segura de entradas.
                            </p>
                        </div>
                    </div>
                </div>
            </section>

            {/* Transparent SaaS Plans */}
            <section id="planes" className="tickets-band-subtle scroll-mt-20">
                <div className="container-app py-14 lg:py-16">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                        <div>
                            <p className="tickets-eyebrow">Modelo SaaS transparente</p>
                            <h2 className="tickets-heading mt-1">Paga por la herramienta, nunca por tu éxito</h2>
                            <p className="mt-2 max-w-2xl text-sm text-(--fg-secondary)">
                                Empieza gratis y escala solo cuando tu operación lo necesite. Comisión SimpleTickets siempre en $0.
                            </p>
                        </div>
                        <span className="inline-flex w-fit items-center rounded-full border border-(--border) bg-(--surface) px-3 py-1 text-xs font-medium text-(--fg-muted)">
                            Tarifas propuestas · validación piloto
                        </span>
                    </div>

                    <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                        {PROPOSED_PLANS.map((plan) => (
                            <div
                                key={plan.id}
                                className={`tickets-card flex flex-col p-6 ${
                                    plan.featured ? 'border-(--accent) ring-1 ring-(--accent-border)' : ''
                                }`}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <h3 className="text-base font-semibold text-(--fg)">{plan.name}</h3>
                                    {plan.featured ? (
                                        <span className="rounded-full bg-(--accent-soft) px-2.5 py-0.5 text-[11px] font-semibold text-(--accent-ink)">
                                            Recomendado
                                        </span>
                                    ) : null}
                                </div>
                                <div className="mt-4 flex items-baseline gap-1.5">
                                    <span className="tickets-nums text-3xl font-bold text-(--fg)">{plan.price}</span>
                                    <span className="text-xs text-(--fg-muted)">{plan.cadence}</span>
                                </div>
                                <p className="mt-2 text-xs leading-relaxed text-(--fg-secondary)">{plan.summary}</p>
                                <ul className="mt-5 flex-1 space-y-2.5 border-t border-(--border) pt-4 text-xs text-(--fg-secondary)">
                                    {plan.features.map((feat) => (
                                        <li key={feat} className="flex items-start gap-2">
                                            <IconCheck size={14} className="mt-0.5 shrink-0 text-(--accent-ink)" />
                                            <span>{feat}</span>
                                        </li>
                                    ))}
                                </ul>
                                <Link
                                    href="/panel/planes"
                                    className={`mt-6 inline-flex h-10 items-center justify-center rounded-[10px] text-xs font-semibold transition ${
                                        plan.featured
                                            ? 'bg-(--accent) text-(--accent-contrast) hover:opacity-90'
                                            : 'border border-(--border) bg-(--bg-subtle) text-(--fg) hover:border-(--border-strong)'
                                    }`}
                                >
                                    {plan.id === 'free' ? 'Empezar gratis' : 'Ver en el panel'}
                                </Link>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* FAQs */}
            <section className="container-app py-14 lg:py-16">
                <div className="grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
                    <div>
                        <p className="tickets-eyebrow">Preguntas frecuentes</p>
                        <h2 className="tickets-heading mt-1">Todo claro antes de publicar</h2>
                        <p className="mt-3 text-sm leading-relaxed text-(--fg-secondary)">
                            ¿Dudas sobre cómo operan los cobros, entregas QR o accesos en puerta? Aquí está lo esencial.
                        </p>
                        <Link
                            href="/panel/eventos/nuevo"
                            className="mt-6 inline-flex h-11 items-center gap-2 rounded-[10px] bg-(--accent) px-5 text-sm font-semibold text-(--accent-contrast) transition hover:opacity-90"
                        >
                            Crear mi primer evento
                            <IconArrowRight size={16} />
                        </Link>
                    </div>

                    <div className="space-y-3">
                        {FAQS.map((item) => (
                            <details key={item.q} className="tickets-card group p-4 sm:p-5">
                                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-(--fg) marker:content-none">
                                    <span>{item.q}</span>
                                    <span className="tickets-accordion-icon group-open:rotate-180">
                                        <IconChevronDown size={16} />
                                    </span>
                                </summary>
                                <p className="mt-3 border-t border-(--border) pt-3 text-sm leading-relaxed text-(--fg-secondary)">
                                    {item.a}
                                </p>
                            </details>
                        ))}
                    </div>
                </div>
            </section>
        </div>
    );
}
