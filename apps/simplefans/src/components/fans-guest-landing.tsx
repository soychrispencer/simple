'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { IconMoon, IconPlus, IconShieldCheck, IconSun, IconUserPlus, IconWallet } from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { BrandLogo } from '@simple/ui/brand';
import { ThemeToggleButton } from '@simple/ui/theme';
import { SimpleAction } from '@simple/ui/layout';
import {
    FANS_CURRENCY_RATES,
    fansFetch,
    loadLiveFansFxRates,
    type FansCurrencyCode,
    type FansLiveRoom,
} from '@/lib/fans-api';
import { CreatorGrid, ExploreCreatorCard, type ExploreCreator } from './explore-creator-card';
import { ExploreSkeleton, HeaderSelect } from './fans-ui';
import { FansPublicFooter } from './fans-public-footer';

type DevDemoAccount = {
    id: string;
    name: string;
    email: string;
    role: string;
    handle: string | null;
    creatorKind: string;
};

const FAQS = [
    {
        q: '¿Cuánto cuesta?',
        a: 'Pagas un plan fijo desde US$9 al mes y no te cobramos comisión por venta. Puedes probarlo gratis durante 14 días.',
    },
    {
        q: '¿Cómo me pagan mis fans?',
        a: 'Directo a ti: por transferencia, link de pago, Mercado Pago o dólares digitales (USDC). El dinero no pasa por nosotros, así que no esperas retiros.',
    },
    {
        q: '¿Qué puedo vender?',
        a: 'Suscripciones mensuales, publicaciones y packs que se desbloquean por pago, propinas y sesiones 1 a 1. Tú pones los precios.',
    },
    {
        q: '¿Por qué tengo que verificar mi identidad?',
        a: 'Para proteger a todos. Revisamos tu edad e identidad antes de habilitar publicaciones y ventas. Los perfiles creados con IA siempre se muestran como IA.',
    },
    {
        q: '¿Necesito cuenta para ver creadores?',
        a: 'No. Puedes explorar perfiles y vistas previas sin cuenta. Para suscribirte, desbloquear contenido o enviar mensajes necesitas una cuenta gratis.',
    },
] as const;

export function FansGuestLanding({
    currency,
    onCurrencyChange,
    liveRooms,
}: {
    currency: FansCurrencyCode;
    onCurrencyChange: (next: FansCurrencyCode) => void;
    liveRooms: FansLiveRoom[];
}) {
    const { openAuth } = useAuth();
    const [devAccounts, setDevAccounts] = useState<DevDemoAccount[]>([]);
    const [switching, setSwitching] = useState(false);
    const [exploreCreators, setExploreCreators] = useState<ExploreCreator[]>([]);
    const [exploreLoading, setExploreLoading] = useState(true);

    // Calculadora para creadores: comisión típica de 20% vs plan fijo de US$9.
    const [monthlySales, setMonthlySales] = useState(1000);
    const [headerScrolled, setHeaderScrolled] = useState(false);
    const keptElsewhere = Math.round(monthlySales * 0.8);
    const keptHere = Math.max(0, monthlySales - 9);

    useEffect(() => {
        void loadLiveFansFxRates();
        void fansFetch<{ enabled?: boolean; accounts?: DevDemoAccount[] }>('/api/fans/dev/accounts').then((res) => {
            if (res.ok && res.enabled && res.accounts) {
                setDevAccounts(res.accounts);
            }
        });
        // Mismo catálogo que /explorar, solo contenido apto para todo público en la portada.
        void fansFetch<{ creators?: ExploreCreator[] }>('/api/fans/explore?kind=all&lane=sfw').then((res) => {
            if (res.ok) setExploreCreators((res.creators ?? []).slice(0, 8));
            setExploreLoading(false);
        });
    }, []);

    useEffect(() => {
        const onScroll = () => {
            setHeaderScrolled(window.scrollY > 8);
        };
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    async function handleDevSwitch(userId: string) {
        if (!userId || switching) return;
        setSwitching(true);
        const res = await fansFetch('/api/fans/dev/switch', {
            method: 'POST',
            body: JSON.stringify({ userId }),
        });
        if (res.ok) {
            window.location.reload();
        } else {
            setSwitching(false);
        }
    }

    // Los fans vuelven al feed al terminar el registro (sin returnTo, la app los mandaría al Estudio).
    const openFanSignup = () => {
        openAuth('register', { returnTo: '/' });
    };

    const openCreatorSignup = () => {
        openAuth('register', {
            returnTo: '/studio',
            contextLabel: 'Crea tu cuenta para abrir tu página',
        });
    };

    const nav = [
        { href: '#creadores', label: 'Cuánto ganas' },
        { href: '#explorar', label: 'Explorar' },
        { href: '#faq', label: 'Preguntas' },
    ];

    return (
        <div className="flex min-h-dvh flex-col bg-(--bg) text-(--fg)">
            <header className={`marketplace-header${headerScrolled ? ' marketplace-header--scrolled' : ''}`}>
                <div className="container-app flex min-h-[4.25rem] items-center justify-between gap-3 py-2">
                    <Link href="/"><BrandLogo appId="simplefans" size="lg" wordmark="app" className="header-app-logo" /></Link>
                    <nav aria-label="Secciones" className="hidden items-center gap-2 lg:flex">
                        {nav.map((item) => <a key={item.href} href={item.href} className="header-nav-link inline-flex items-center px-4 py-2.5">{item.label}</a>)}
                    </nav>
                    <div className="flex items-center gap-2">
                        {devAccounts.length > 0 ? (
                            <HeaderSelect wrapperClassName="hidden xl:inline-flex" className="max-w-44" aria-label="Ver como una persona de ejemplo" disabled={switching} value="" onChange={(e) => void handleDevSwitch(e.target.value)}>
                                <option value="">Ver como…</option>
                                {devAccounts.map((account) => <option key={account.id} value={account.id}>{account.handle ? `@${account.handle}` : account.name}</option>)}
                            </HeaderSelect>
                        ) : null}
                        <HeaderSelect wrapperClassName="hidden md:inline-flex" aria-label="Moneda en que ves los precios" value={currency} onChange={(e) => onCurrencyChange(e.target.value as FansCurrencyCode)}>
                            {Object.values(FANS_CURRENCY_RATES).map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
                        </HeaderSelect>
                        <span className="hidden sm:inline-flex"><ThemeToggleButton variant="plain" SunIcon={IconSun} MoonIcon={IconMoon} iconSize={20} className="header-icon-chip" /></span>
                        <button type="button" className="simple-chip" onClick={() => openAuth('login')}>Entrar</button>
                    </div>
                </div>
            </header>

            <main className="grid flex-1 grid-cols-[minmax(0,1fr)] gap-20 pb-16 lg:gap-32 lg:pb-28">
                <section className="container-app simple-enter grid items-center gap-8 pt-6 lg:grid-cols-2 lg:gap-16 lg:pt-12">
                    <div className="grid gap-6">
                        <h1 className="type-hero-title">Tus fans te pagan a ti</h1>
                        <p className="max-w-md text-lg leading-relaxed text-(--fg-muted) lg:text-xl">Vende suscripciones, contenido exclusivo y sesiones 1 a 1. Nosotros no cobramos comisión.</p>
                        <div className="grid max-w-md gap-4">
                            <SimpleAction onClick={openCreatorSignup} detail="14 días gratis, sin tarjeta">Crear mi página</SimpleAction>
                            <Link href="/explorar" className="simple-link justify-self-center">Vengo a ver creadores</Link>
                        </div>
                    </div>
                    <div className="grid h-[24rem] grid-cols-[1.35fr_1fr] gap-3 lg:h-[36rem] lg:gap-4" aria-hidden="true">
                        <StockPhoto id="1695408247109-3bf125ad0538" width={900} height={1200} eager />
                        <div className="grid grid-rows-2 gap-3 lg:gap-4">
                            <StockPhoto id="1768369109924-6adf39593bd0" width={600} height={700} eager />
                            <StockPhoto id="1579758629938-03607ccdbaba" width={600} height={700} eager />
                        </div>
                    </div>
                </section>

                <section id="creadores" className="container-app scroll-mt-24">
                    <div className="simple-card simple-card--signal grid gap-8 p-6 lg:grid-cols-2 lg:items-end lg:gap-16 lg:p-12">
                        <div className="grid content-between gap-6 lg:h-full">
                            <h2 className="type-public-title text-balance">Lo que vendes es tuyo</h2>
                            <p className="max-w-md text-lg">Pagas un plan desde US$9 al mes. Otras páginas se quedan con el 20% de cada venta.</p>
                        </div>
                        <div className="grid gap-6">
                            <label className="grid gap-3">
                                <span className="flex items-baseline justify-between gap-3">Si vendes al mes <span className="text-xl font-semibold tabular-nums">{usd(monthlySales)}</span></span>
                                <input type="range" min={100} max={10000} step={100} value={monthlySales} onChange={(e) => setMonthlySales(Number(e.target.value))} className="h-11 w-full cursor-pointer accent-[#0B0B0C]" />
                            </label>
                            <div>
                                <p>Te quedan</p>
                                <p className="text-[2.75rem] leading-none font-semibold tracking-tight tabular-nums lg:text-[4.5rem]">{usd(keptHere)}</p>
                                <p className="mt-3">Son {usd(keptHere - keptElsewhere)} más que pagando el 20%.</p>
                            </div>
                        </div>
                    </div>
                    <p className="mt-4 px-2 text-sm text-(--fg-muted)">Cálculo con el plan de US$9. El medio de pago que elijas puede cobrar su propia tarifa.</p>
                </section>

                <section className="container-app grid gap-8">
                    <h2 className="type-public-title max-w-2xl text-balance">Empezar toma un minuto</h2>
                    <ol className="grid gap-4 lg:grid-cols-3">
                        {[
                            { icon: IconUserPlus, title: 'Crea tu página', text: 'Eliges tu nombre de usuario, tu foto y tus precios.' },
                            { icon: IconShieldCheck, title: 'Verifica quién eres', text: 'Lo hacemos una sola vez, para cuidarte a ti y a tus fans.' },
                            { icon: IconWallet, title: 'Publica y cobra', text: 'Te pagan por transferencia, Mercado Pago, link de pago o dólares digitales.' },
                        ].map((step) => (
                            <li key={step.title} className="simple-card grid content-between gap-10 p-6 lg:min-h-64">
                                <step.icon size={32} stroke={1.5} aria-hidden />
                                <div><h3 className="text-xl font-semibold tracking-tight">{step.title}</h3><p className="mt-2 text-(--fg-muted)">{step.text}</p></div>
                            </li>
                        ))}
                    </ol>
                </section>

                <section id="explorar" className="container-app grid scroll-mt-24 grid-cols-[minmax(0,1fr)] gap-8">
                    <div className="flex flex-wrap items-end justify-between gap-4">
                        <h2 className="type-public-title">Descubre creadores</h2>
                        <Link href="/explorar" className="simple-link">Ver todos</Link>
                    </div>
                    {exploreLoading ? <ExploreSkeleton count={4} /> : exploreCreators.length > 0 ? (
                        <CreatorGrid>
                            {exploreCreators.map((creator) => (
                                <ExploreCreatorCard key={creator.id} cr={creator} displayCurrency={currency} isLive={liveRooms.some((room) => room.hostHandle === creator.handle)} onFollowToggle={openFanSignup} />
                            ))}
                        </CreatorGrid>
                    ) : (
                        <div className="simple-card grid justify-items-start gap-4 p-6">
                            <p className="text-xl font-semibold tracking-tight">Los primeros creadores están llegando</p>
                            <button type="button" onClick={openCreatorSignup} className="simple-chip simple-chip--ink">Ser de los primeros</button>
                        </div>
                    )}
                </section>

                <section id="faq" className="container-app grid scroll-mt-24 gap-8 lg:grid-cols-[1fr_1.4fr] lg:gap-16">
                    <h2 className="type-public-title">Preguntas</h2>
                    <div className="simple-card px-6 py-2">
                        {FAQS.map((item) => (
                            <details key={item.q} className="group border-t border-(--border) first:border-t-0">
                                <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 font-semibold [&::-webkit-details-marker]:hidden">
                                    {item.q}
                                    <IconPlus size={20} className="shrink-0 transition-transform group-open:rotate-45" aria-hidden />
                                </summary>
                                <p className="max-w-[60ch] pb-6 leading-relaxed text-(--fg-muted)">{item.a}</p>
                            </details>
                        ))}
                    </div>
                </section>

                <section className="container-app">
                    <div className="simple-card simple-card--ink grid gap-8 p-6 lg:grid-cols-[1fr_24rem] lg:items-end lg:p-12">
                        <h2 className="type-hero-title">Abre tu página hoy</h2>
                        <SimpleAction onClick={openCreatorSignup}>Crear mi página</SimpleAction>
                    </div>
                </section>
            </main>

            <FansPublicFooter />
        </div>
    );
}

const usd = (amount: number) => `US$${amount.toLocaleString('es-CL')}`;

/** Fotos de Unsplash (licencia libre). Ilustran tipos de creadores; no representan perfiles de la plataforma. */
function StockPhoto({ id, width, height, eager = false }: { id: string; width: number; height: number; eager?: boolean }) {
    return (
        <img
            src={`https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${width}&h=${height}&q=75`}
            alt=""
            loading={eager ? 'eager' : 'lazy'}
            className="size-full min-h-0 rounded-[2.25rem] bg-(--bg-muted) object-cover grayscale"
        />
    );
}
