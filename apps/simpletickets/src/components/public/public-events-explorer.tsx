'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
    IconArrowRight,
    IconBuildingBank,
    IconCheck,
    IconChevronDown,
    IconLayoutGrid,
    IconQrcode,
    IconSearch,
    IconShieldCheck,
    IconTicket,
} from '@tabler/icons-react';
import { TICKET_EVENT_CATEGORY_OPTIONS, type TicketEventView } from '@simple/types';
import { fetchPublicEvents } from '@/lib/tickets-api';
import { formatClp, plural } from '@/lib/format';
import { EventCard } from './event-card';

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
        features: ['Múltiples marcas organizadoras', 'Promotores y enlaces de atribución', 'Conexión con otros sistemas'],
        featured: false,
    },
] as const;

const FAQS = [
    {
        q: '¿Realmente SimpleTickets cobra $0 de comisión por entrada?',
        a: 'Sí. Pagas un plan o una licencia por evento, no un porcentaje sobre tu recaudación. El comprador paga el precio publicado y tú conservas el control de tus ingresos.',
    },
    {
        q: '¿El procesamiento de pago con Mercado Pago es gratuito?',
        a: 'No. Sin comisión de SimpleTickets no significa procesamiento gratuito: Mercado Pago aplica sus propias tarifas de procesamiento y plazos de liquidación directo sobre tu cuenta conectada.',
    },
    {
        q: '¿Quién tiene la custodia del dinero de las ventas?',
        a: 'Tú directamente. Conectas tu cuenta de Mercado Pago y cada venta se acredita ahí, sin que SimpleTickets retenga el dinero.',
    },
    {
        q: '¿Cómo evitan que alguien use la misma entrada QR dos veces en la puerta?',
        a: 'Cada código sirve una sola vez y todas las puertas comparten la misma información. Además puedes activar el QR que cambia solo cada 20 segundos, para que una captura de pantalla no sirva. Si se corta internet, cada teléfono sigue controlando con su propia copia; en ese caso conviene usar un solo equipo por puerta.',
    },
    {
        q: '¿Los precios de los planes son definitivos?',
        a: 'Actualmente los montos publicados corresponden a la estructura comercial propuesta en validación piloto junto a productores y bandas en Chile.',
    },
] as const;

type When = 'any' | 'today' | 'weekend' | 'month';
const WHEN_OPTIONS: Array<{ value: When; label: string }> = [
    { value: 'any', label: 'Cualquier fecha' }, { value: 'today', label: 'Hoy' }, { value: 'weekend', label: 'Este fin de semana' }, { value: 'month', label: 'Próximos 30 días' },
];

function whenRange(when: When): { from?: string; to?: string } {
    if (when === 'any') return {};
    const from = new Date();
    const to = new Date();
    if (when === 'month') to.setDate(to.getDate() + 30);
    if (when === 'weekend') {
        // Viernes a domingo; si ya empezó, lo que queda.
        const day = from.getDay();
        if (day >= 1 && day <= 4) {
            from.setDate(from.getDate() + 5 - day);
            from.setHours(0, 0, 0, 0);
        }
        to.setDate(to.getDate() + ((7 - day) % 7));
    }
    to.setHours(23, 59, 59, 999);
    return { from: from.toISOString(), to: to.toISOString() };
}

const FEATURES = [
    { title: 'Venta', items: ['Precios por etapas que cambian solos', 'Mapa de butacas y mesas', 'Packs, abonos y precio libre', 'Adicionales antes y después de comprar', 'Venta dentro de tu propio sitio'] },
    { title: 'Difusión', items: ['Enlaces y comisiones para promotores', 'Premios por invitar amigos', 'Mensajes a asistentes y seguidores', 'Recordatorio de compras sin terminar', 'Embudo por canal de origen'] },
    { title: 'Puerta', items: ['QR que cambia solo cada 20 segundos', 'Escáner que sigue sin conexión', 'Salida y reingreso', 'Taquilla con efectivo o tarjeta', 'Saldo para consumir con la misma entrada'] },
    { title: 'Confianza', items: ['Reventa oficial, nunca más cara', 'Devoluciones en línea', 'Fila virtual para lanzamientos', 'Lista de espera automática', 'Opiniones solo de quienes compraron'] },
] as const;

export function PublicEventsExplorer({ initialEvents }: { initialEvents: TicketEventView[] }) {
    const [events, setEvents] = useState<TicketEventView[]>(initialEvents);
    const [q, setQ] = useState('');
    const [category, setCategory] = useState('all');
    const [loading, setLoading] = useState(false);
    const [when, setWhen] = useState<When>('any');
    const [free, setFree] = useState(false);
    const firstRun = useRef(true);

    // Interactive savings calculator
    const [simQty, setSimQty] = useState(500);
    const [simPrice, setSimPrice] = useState(15000);
    const [simFeePct, setSimFeePct] = useState(8);

    useEffect(() => {
        // La primera lista ya viene del servidor.
        if (firstRun.current) {
            firstRun.current = false;
            return;
        }
        const timer = setTimeout(async () => {
            setLoading(true);
            try {
                const list = await fetchPublicEvents({ q, category, free, ...whenRange(when) });
                setEvents(list);
            } catch {
                // Keep previous list on transient network error
            } finally {
                setLoading(false);
            }
        }, 220);
        return () => clearTimeout(timer);
    }, [q, category, when, free]);

    const filtered = Boolean(q) || category !== 'all' || when !== 'any' || free;
    const simGross = simQty * simPrice;
    const simTraditionalFee = Math.round(simGross * (simFeePct / 100));

    return (
        <div className="tickets-landing w-full">
            {/* Editorial Hero + Interactive Savings Calculator */}
            <section className="tickets-hero-band">
                <div className="container-app py-12 lg:py-16">
                    <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-12">
                        <div className="min-w-0 space-y-6">
                            <span className="inline-flex items-center gap-2 rounded-full border border-(--accent-border) bg-(--accent-soft) px-3 py-1 text-xs font-semibold text-(--accent-ink)">
                                <IconShieldCheck size={14} />
                                0% comisión por venta
                            </span>

                            <div className="space-y-4">
                                <h1 className="type-hero-title text-(--fg)">
                                    Tus eventos, tus entradas.{' '}
                                    <span className="text-(--accent-ink)">Tu dinero sin comisiones.</span>
                                </h1>
                                <p className="max-w-2xl text-base leading-relaxed text-(--fg-secondary) sm:text-lg">
                                    Para bandas, productoras y centros culturales de Chile: publica tu evento, cobra directo en tu cuenta y controla la puerta desde el celular.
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
                                        placeholder="Buscar concierto, banda, recinto o comuna…"
                                        className="form-input form-input-has-leading-icon h-12 rounded-[12px]"
                                    />
                                </div>
                                <Link
                                    href="/panel/eventos/nuevo"
                                    className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-[12px] bg-(--button-primary-bg) px-5 text-sm font-semibold text-(--accent-contrast) transition hover:opacity-92"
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
                                    Escáner para la puerta incluido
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
                                <span className="shrink-0 rounded-full border border-(--accent-border) bg-(--accent-soft) px-2.5 py-1 text-2xs font-semibold text-(--accent-ink)">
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
                                    <p className="text-2xs font-medium text-(--fg-muted)">Recaudación bruta</p>
                                    <p className="tickets-nums mt-0.5 text-lg font-semibold text-(--fg)">{formatClp(simGross)}</p>
                                </div>
                                <div>
                                    <p className="text-2xs font-medium text-(--fg-muted)">Cargo ilustrativo ({simFeePct}%)</p>
                                    <p className="tickets-nums mt-0.5 text-lg font-semibold text-(--fg-secondary) line-through decoration-1">
                                        {formatClp(simTraditionalFee)}
                                    </p>
                                </div>
                                <div className="col-span-2 border-t border-(--border) pt-3 flex items-baseline justify-between gap-2">
                                    <span className="text-xs font-semibold text-(--fg)">Comisión de plataforma SimpleTickets</span>
                                    <span className="tickets-nums text-xl font-bold text-(--accent-ink)">$0</span>
                                </div>
                            </div>

                            <p className="mt-3 text-2xs leading-relaxed text-(--fg-muted)">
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
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                        {WHEN_OPTIONS.map((opt) => <button key={opt.value} type="button" aria-pressed={when === opt.value} onClick={() => setWhen(opt.value)} className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${when === opt.value ? 'border-(--fg) bg-(--fg) text-(--bg)' : 'border-(--border) bg-(--surface) text-(--fg-secondary) hover:border-(--border-strong)'}`}>{opt.label}</button>)}
                        <button type="button" aria-pressed={free} onClick={() => setFree(!free)} className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${free ? 'border-(--fg) bg-(--fg) text-(--bg)' : 'border-(--border) bg-(--surface) text-(--fg-secondary) hover:border-(--border-strong)'}`}>Gratis</button>
                    </div>
                </div>
            </section>

            {/* Events listing */}
            <section id="eventos" className="container-app py-12 lg:py-14 scroll-mt-20">
                <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                        <p className="tickets-eyebrow">Cartelera activa</p>
                        <h2 className="type-public-title mt-1 text-(--fg)">
                            {filtered ? 'Resultados' : 'Próximos eventos'}
                        </h2>
                    </div>
                    <span className="tickets-nums text-xs font-medium text-(--fg-muted)">
                        {loading ? 'Actualizando cartelera…' : `${plural(events.length, 'evento disponible', 'eventos disponibles')}`}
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
                            className="mt-5 inline-flex h-10 items-center gap-2 rounded-[10px] bg-(--button-primary-bg) px-4 text-sm font-semibold text-(--accent-contrast)"
                        >
                            Crear evento
                        </Link>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">{events.map((event) => <EventCard key={event.id} event={event} />)}</div>
                )}
            </section>

            {/* 3-Step Architecture Band */}
            <section id="ahorro" className="tickets-brand-band scroll-mt-20">
                <div className="container-app py-14 lg:py-16">
                    <div className="max-w-2xl">
                        <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#67E8F9]">
                            Cómo funciona
                        </p>
                        <h2 className="type-public-title mt-2 text-white">
                            Control total de principio a fin, sin depender de intermediarios
                        </h2>
                        <p className="mt-3 text-sm leading-relaxed text-white/78 sm:text-base">
                            Diseñado para que cualquier banda, productora o espacio cultural publique, venda directo y controle accesos desde un solo panel.
                        </p>
                    </div>

                    <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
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
                                Conecta tu Mercado Pago una sola vez, o recibe transferencias. El dinero entra a tu cuenta; solo aplican las tarifas propias de Mercado Pago.
                            </p>
                        </div>

                        <div className="rounded-2xl border border-white/15 bg-white/6 p-6">
                            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#22D3EE]/18 text-[#67E8F9]">
                                <IconQrcode size={20} />
                            </div>
                            <h3 className="mt-4 text-base font-semibold text-white">3. Valida QR en puerta</h3>
                            <p className="mt-2 text-sm leading-relaxed text-white/75">
                                Tu equipo escanea desde el celular, en varias puertas a la vez. Cada entrada sirve una sola vez, incluso si se corta internet en el recinto.
                            </p>
                        </div>
                    </div>
                </div>
            </section>

            <section className="container-app py-14 lg:py-16">
                <h2 className="tickets-heading max-w-2xl">Todo lo que tu evento necesita, incluido</h2>
                <div className="mt-8 grid grid-cols-1 gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
                    {FEATURES.map((group) => (
                        <div key={group.title}>
                            <h3 className="border-b border-(--border) pb-3 text-base font-semibold text-(--fg)">{group.title}</h3>
                            <ul className="mt-4 space-y-3 text-sm text-(--fg-secondary)">
                                {group.items.map((item) => <li key={item} className="flex items-start gap-2"><IconCheck size={15} className="mt-0.5 shrink-0 text-(--accent-ink)" />{item}</li>)}
                            </ul>
                        </div>
                    ))}
                </div>
            </section>

            {/* Planes */}
            <section id="planes" className="tickets-band-subtle scroll-mt-20">
                <div className="container-app py-14 lg:py-16">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                        <div>
                            <p className="tickets-eyebrow">Planes</p>
                            <h2 className="tickets-heading mt-1">Paga por la herramienta, nunca por tu éxito</h2>
                            <p className="mt-2 max-w-2xl text-sm text-(--fg-secondary)">
                                Empieza gratis y escala solo cuando tu operación lo necesite. Comisión SimpleTickets siempre en $0.
                            </p>
                        </div>
                        <span className="inline-flex w-fit items-center rounded-full border border-(--border) bg-(--surface) px-3 py-1 text-xs font-medium text-(--fg-muted)">
                            Tarifas propuestas · validación piloto
                        </span>
                    </div>

                    <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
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
                                        <span className="rounded-full bg-(--accent-soft) px-2.5 py-0.5 text-2xs font-semibold text-(--accent-ink)">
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
                                            ? 'bg-(--button-primary-bg) text-(--accent-contrast) hover:opacity-90'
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
                <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
                    <div>
                        <p className="tickets-eyebrow">Preguntas frecuentes</p>
                        <h2 className="tickets-heading mt-1">Todo claro antes de publicar</h2>
                        <p className="mt-3 text-sm leading-relaxed text-(--fg-secondary)">
                            ¿Dudas sobre cómo operan los cobros, entregas QR o accesos en puerta? Aquí está lo esencial.
                        </p>
                        <Link
                            href="/panel/eventos/nuevo"
                            className="mt-6 inline-flex h-11 items-center gap-2 rounded-[10px] bg-(--button-primary-bg) px-5 text-sm font-semibold text-(--accent-contrast) transition hover:opacity-90"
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
