'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
    IconArrowRight,
    IconBellRinging,
    IconBolt,
    IconBuildingBank,
    IconCheck,
    IconChevronDown,
    IconCoin,
    IconCurrencyDollar,
    IconGift,
    IconLink,
    IconLivePhoto,
    IconLock,
    IconMessageCircle,
    IconMoon,
    IconPercentage,
    IconRobot,
    IconShieldCheck,
    IconSparkles,
    IconSun,
    IconUserPlus,
    IconWallet,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { BrandLogo } from '@simple/ui/brand';
import { ThemeToggleButton } from '@simple/ui/theme';
import {
    FANS_CURRENCY_RATES,
    fansFetch,
    loadLiveFansFxRates,
    type FansCreatorSummary,
    type FansCurrencyCode,
    type FansLiveRoom,
} from '@/lib/fans-api';
import { ExploreCreatorCard, type ExploreCreator } from './explore-creator-card';
import { ExploreSkeleton, HeaderSelect } from './fans-ui';
import { PaymentFeeBadge } from './payment-fee-badge';
import { PAYMENT_METHOD_FEES } from '@/lib/payment-method-fees';

type DevDemoAccount = {
    id: string;
    name: string;
    email: string;
    role: string;
    handle: string | null;
    creatorKind: string;
};

export type GuestFeaturedCreator = FansCreatorSummary & {
    minPriceAmount?: number | null;
};

/** Fotos de Unsplash (licencia libre). Ilustran tipos de creadores; no representan perfiles de la plataforma. */
function stockPhoto(id: string, w: number, h: number) {
    return `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&h=${h}&q=70`;
}

const HERO_PHOTOS = [
    { id: '1695408247109-3bf125ad0538', label: 'Creadora de contenido' },
    { id: '1579758629938-03607ccdbaba', label: 'Fitness' },
    { id: '1768369109924-6adf39593bd0', label: 'Música' },
    { id: '1622842182823-28bfbfba47e3', label: 'Fotografía' },
    { id: '1630084775816-7abb7383ded5', label: 'Belleza' },
] as const;

const CATEGORY_PHOTOS = [
    { id: '1611784728558-6c7d9b409cdf', label: 'Video y vlogs' },
    { id: '1604480133435-25b86862d276', label: 'Fitness' },
    { id: '1621024994278-e409544f4085', label: 'Fotografía' },
    { id: '1571310100246-e0676f359b42', label: 'Música' },
    { id: '1600565193348-f74bd3c7ccdf', label: 'Cocina' },
    { id: '1760320483882-9aaa762c0726', label: 'Moda' },
    { id: '1594465919760-441fe5908ab0', label: 'Belleza' },
    { id: '1649331593153-7575e5cd3c6e', label: 'Arte digital' },
] as const;

const FAQS = [
    {
        q: '¿Cuánto cuesta vender en SimpleFans?',
        a: 'Pagas un plan fijo desde US$9 al mes y no te cobramos comisión por venta. Puedes probarlo gratis durante 14 días.',
    },
    {
        q: '¿Cómo me pagan mis fans?',
        a: 'Directo a ti: por transferencia, link de pago, Mercado Pago o USDC (un dólar digital). El dinero no pasa por nosotros, así que no esperas retiros.',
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
    const [showStickyCta, setShowStickyCta] = useState(false);

    // Calculadora para creadores: comisión típica de 20% vs plan fijo de US$9.
    const [monthlySales, setMonthlySales] = useState(1000);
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
            if (res.ok) setExploreCreators((res.creators ?? []).slice(0, 6));
            setExploreLoading(false);
        });
    }, []);

    useEffect(() => {
        const onScroll = () => setShowStickyCta(window.scrollY > 560);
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
            contextLabel: 'Crea tu cuenta para abrir tu Estudio en SimpleFans',
        });
    };

    return (
        <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg)', color: 'var(--fg)' }}>
            <header
                className="sticky top-0 z-40 h-14 border-b backdrop-blur-md"
                style={{ borderColor: 'var(--border)', background: 'color-mix(in srgb, var(--surface) 88%, transparent)' }}
            >
                <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-3 px-3 sm:px-6">
                    <div className="flex items-center gap-6 min-w-0">
                        <Link href="/" className="flex items-center gap-2 shrink-0">
                            <BrandLogo appId="simplefans" variant="default" size="sm" />
                        </Link>
                        <nav aria-label="Navegación pública" className="hidden lg:flex items-center gap-5 text-xs font-semibold whitespace-nowrap">
                            <a href="#explorar" className="transition hover:opacity-75" style={{ color: 'var(--fg-muted)' }}>Explorar</a>
                            <a href="#como-funciona" className="transition hover:opacity-75" style={{ color: 'var(--fg-muted)' }}>Cómo funciona</a>
                            <a href="#creadores" className="transition hover:opacity-75" style={{ color: 'var(--fg-muted)' }}>Cuánto ganas</a>
                            <a href="#faq" className="transition hover:opacity-75" style={{ color: 'var(--fg-muted)' }}>Preguntas</a>
                        </nav>
                    </div>

                    <div className="flex items-center gap-1.5 sm:gap-2">
                        {devAccounts.length > 0 ? (
                            <HeaderSelect
                                wrapperClassName="hidden lg:inline-flex"
                                aria-label="Cambio rápido usuario demo (dev)"
                                disabled={switching}
                                value=""
                                onChange={(e) => void handleDevSwitch(e.target.value)}
                                className="max-w-[155px] text-[11px] font-semibold"
                                title="Selector local rápido para probar roles"
                            >
                                <option value="">⚡ Rol demo</option>
                                {devAccounts.map((acc) => (
                                    <option key={acc.id} value={acc.id}>
                                        ⚡ {acc.handle ? `@${acc.handle}` : acc.name}
                                    </option>
                                ))}
                            </HeaderSelect>
                        ) : null}

                        <HeaderSelect
                            wrapperClassName="hidden sm:inline-flex"
                            aria-label="Moneda de visualización"
                            title="Divisa de referencia visual (todos los precios base son en USD)"
                            value={currency}
                            onChange={(e) => onCurrencyChange(e.target.value as FansCurrencyCode)}
                        >
                            {Object.values(FANS_CURRENCY_RATES).map((c) => (
                                <option key={c.code} value={c.code}>
                                    {c.label}
                                </option>
                            ))}
                        </HeaderSelect>

                        <span className="hidden sm:inline-flex">
                            <ThemeToggleButton
                                variant="plain"
                                SunIcon={IconSun}
                                MoonIcon={IconMoon}
                                className="h-8 w-8 rounded-full border border-(--border) bg-(--surface) transition hover:opacity-80"
                            />
                        </span>

                        <button
                            type="button"
                            onClick={() => openAuth('login')}
                            className="inline-flex h-8 shrink-0 items-center rounded-full border border-(--border) bg-(--surface) px-3 sm:px-3.5 text-xs font-semibold transition hover:opacity-85 cursor-pointer"
                        >
                            Entrar
                        </button>
                        {devAccounts.length > 0 ? (
                            <button
                                type="button"
                                onClick={() => void handleDevSwitch(devAccounts[0].id)}
                                className="lg:hidden h-8 shrink-0 whitespace-nowrap rounded-full border border-(--border) bg-(--surface) px-2 text-[11px] font-semibold"
                                title="Entrar rápido en modo demo"
                            >
                                ⚡ Demo
                            </button>
                        ) : null}
                        <button
                            type="button"
                            onClick={openCreatorSignup}
                            className="inline-flex h-8 shrink-0 items-center rounded-full px-3.5 text-xs font-bold transition hover:opacity-90 cursor-pointer"
                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                        >
                            Empieza gratis
                        </button>
                    </div>
                </div>
            </header>

            <main className="flex-1">
                {/* HERO: mensaje para creadores + mosaico de fotos reales */}
                <section className="fans-on-dark relative overflow-hidden bg-[#0B0B0F] text-white">
                    <div
                        className="pointer-events-none absolute inset-0"
                        style={{
                            background:
                                'radial-gradient(circle at 12% 18%, color-mix(in srgb, var(--accent) 32%, transparent), transparent 45%), radial-gradient(circle at 88% 85%, rgba(124,58,237,0.30), transparent 50%)',
                        }}
                    />
                    <div className="relative mx-auto max-w-6xl px-4 sm:px-6 pt-7 pb-12 sm:pt-14 sm:pb-20 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-10 lg:gap-12 items-center">
                        <div className="space-y-5 sm:space-y-6">
                            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-bold text-white/85">
                                <IconSparkles size={13} style={{ color: 'var(--accent)' }} />
                                La plataforma de creadores hecha para Latinoamérica
                            </div>
                            <h1 className="text-[2.5rem] sm:text-6xl font-black tracking-tight leading-[1.02]">
                                Tu contenido.
                                <br />
                                Tus fans.
                                <br />
                                <span style={{ color: 'var(--accent)' }}>El 100% de tus ventas.</span>
                            </h1>
                            <p className="text-base sm:text-lg max-w-lg leading-relaxed text-white/70">
                                Vende suscripciones, contenido exclusivo y sesiones 1 a 1. Tus fans te pagan directo y nosotros no nos quedamos con ninguna comisión.
                            </p>
                            <div className="flex flex-col sm:flex-row gap-3 pt-1">
                                <button
                                    type="button"
                                    onClick={openCreatorSignup}
                                    className="h-13 rounded-full px-7 py-3.5 text-sm sm:text-base font-extrabold inline-flex items-center justify-center gap-2 whitespace-nowrap shadow-[0_10px_40px_-10px_var(--accent)] transition hover:opacity-90 active:scale-[0.98] cursor-pointer"
                                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                >
                                    Empieza a ganar gratis
                                    <IconArrowRight size={18} />
                                </button>
                                <a
                                    href="#explorar"
                                    className="h-13 rounded-full px-7 py-3.5 text-sm sm:text-base font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap border border-white/20 bg-white/5 transition hover:bg-white/10"
                                >
                                    Soy fan: descubrir creadores
                                </a>
                            </div>
                            <ul className="flex flex-wrap gap-x-5 gap-y-2 text-xs sm:text-sm font-semibold text-white/80">
                                {['14 días gratis', 'Sin tarjeta para empezar', '0% de comisión por venta'].map((t) => (
                                    <li key={t} className="inline-flex items-center gap-1.5">
                                        <IconCheck size={15} strokeWidth={3} style={{ color: 'var(--accent)' }} />
                                        {t}
                                    </li>
                                ))}
                            </ul>
                        </div>

                        <HeroMosaic />
                    </div>
                </section>

                {/* Franja de confianza: cómo cobran los creadores */}
                <section className="border-b border-(--border)" style={{ background: 'var(--surface)' }}>
                    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-5 flex flex-col md:flex-row md:items-center gap-3 md:gap-8">
                        <div className="text-xs font-bold uppercase tracking-wider shrink-0" style={{ color: 'var(--fg-muted)' }}>
                            Cobra como quieras
                        </div>
                        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm font-bold">
                            {([
                                { icon: IconBuildingBank, label: 'Transferencia bancaria', fee: 'bank_transfer' },
                                { icon: IconWallet, label: 'Mercado Pago', fee: 'mercadopago' },
                                { icon: IconLink, label: 'Link de pago', fee: 'payment_link' },
                                { icon: IconCurrencyDollar, label: 'USDC', fee: 'usdc_direct' },
                            ] as const).map(({ icon: Icon, label, fee }) => (
                                <span key={label} className="inline-flex items-center gap-2">
                                    <Icon size={18} style={{ color: 'var(--accent)' }} />
                                    {label}
                                    <PaymentFeeBadge fee={PAYMENT_METHOD_FEES[fee]} showDetail={false} />
                                </span>
                            ))}
                        </div>
                        <p className="text-xs md:ml-auto md:max-w-56" style={{ color: 'var(--fg-muted)' }}>
                            SimpleFans cobra 0% en todos. Si un medio cobra comisión, es la suya.
                        </p>
                    </div>
                </section>

                {/* Categorías con fotos */}
                <section className="mx-auto max-w-6xl px-4 sm:px-6 pt-12 sm:pt-16">
                    <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
                        <div>
                            <h2 className="text-2xl sm:text-3xl font-black tracking-tight">Para todo tipo de creadores</h2>
                            <p className="text-sm mt-1" style={{ color: 'var(--fg-muted)' }}>
                                Si tienes una comunidad que quiere más de ti, aquí puedes cobrarle.
                            </p>
                        </div>
                    </div>
                    <div className="flex gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory -mx-4 px-4 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-4 sm:overflow-visible">
                        {CATEGORY_PHOTOS.map((cat) => (
                            <div
                                key={cat.id}
                                className="group relative shrink-0 w-[42vw] sm:w-auto snap-start overflow-hidden rounded-2xl bg-zinc-900"
                                style={{ aspectRatio: '4 / 5' }}
                            >
                                <img
                                    src={stockPhoto(cat.id, 480, 600)}
                                    alt={cat.label}
                                    loading="lazy"
                                    className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105"
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/5 to-transparent" />
                                <div className="absolute bottom-3 left-3 text-sm sm:text-base font-extrabold text-white">{cat.label}</div>
                            </div>
                        ))}
                    </div>
                </section>

                {/* Explorar: el mismo catálogo y tarjetas que /explorar */}
                <section id="explorar" className="mx-auto max-w-6xl px-4 sm:px-6 pt-14 sm:pt-20 scroll-mt-16">
                    <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
                        <div>
                            <div className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--accent)' }}>Para fans</div>
                            <h2 className="text-2xl sm:text-3xl font-black tracking-tight">Descubre creadores</h2>
                            <p className="text-sm mt-1" style={{ color: 'var(--fg-muted)' }}>
                                Perfiles verificados y creadores IA identificados. Mira sus vistas previas sin crear cuenta.
                            </p>
                        </div>
                        <Link
                            href="/explorar"
                            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-(--border) px-4 text-sm font-bold transition hover:opacity-80"
                            style={{ background: 'var(--surface)' }}
                        >
                            Ver todos <IconArrowRight size={15} />
                        </Link>
                    </div>

                    {liveRooms.length > 0 ? (
                        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-3">
                            {liveRooms.slice(0, 4).map((room) => (
                                <Link
                                    key={room.id}
                                    href="/live"
                                    className="shrink-0 inline-flex items-center gap-2 rounded-full border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs transition hover:opacity-90"
                                >
                                    <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                                    <IconLivePhoto size={14} className="text-rose-500" />
                                    <span className="font-bold">@{room.hostHandle}</span>
                                    <span className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>{room.viewersCount} viendo</span>
                                </Link>
                            ))}
                        </div>
                    ) : null}

                    {exploreLoading ? (
                        <ExploreSkeleton count={3} />
                    ) : exploreCreators.length > 0 ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            {exploreCreators.map((cr) => (
                                <ExploreCreatorCard
                                    key={cr.id}
                                    cr={cr}
                                    displayCurrency={currency}
                                    onFollowToggle={openFanSignup}
                                />
                            ))}
                        </div>
                    ) : (
                        <div
                            className="rounded-3xl border p-8 sm:p-10 text-center space-y-3"
                            style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                        >
                            <div className="text-lg font-extrabold">Los primeros creadores están llegando</div>
                            <p className="text-sm max-w-md mx-auto" style={{ color: 'var(--fg-muted)' }}>
                                Abre tu página ahora y aparece primero cuando los fans exploren.
                            </p>
                            <button
                                type="button"
                                onClick={openCreatorSignup}
                                className="h-11 rounded-full px-6 text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                            >
                                Crear mi página <IconArrowRight size={16} />
                            </button>
                        </div>
                    )}

                    <div className="mt-5 flex flex-col sm:flex-row items-center justify-center gap-2 text-sm">
                        <span style={{ color: 'var(--fg-muted)' }}>¿Quieres seguir a tus creadores favoritos?</span>
                        <button type="button" onClick={openFanSignup} className="font-bold hover:underline cursor-pointer" style={{ color: 'var(--accent)' }}>
                            Crea tu cuenta de fan gratis →
                        </button>
                    </div>
                </section>

                {/* Cómo funciona */}
                <section id="como-funciona" className="mx-auto max-w-6xl px-4 sm:px-6 pt-16 sm:pt-24 scroll-mt-16">
                    <div className="text-center max-w-2xl mx-auto mb-8">
                        <div className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--accent)' }}>Para creadores</div>
                        <h2 className="text-2xl sm:text-4xl font-black tracking-tight mt-1">Empieza a vender en 3 pasos</h2>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        {[
                            { icon: IconUserPlus, title: 'Crea tu cuenta', text: 'Gratis y en un minuto. Eliges tu @usuario y tu página queda lista.' },
                            { icon: IconShieldCheck, title: 'Verifica y publica', text: 'Revisamos tu identidad una sola vez y empiezas a subir fotos, videos y packs.' },
                            { icon: IconCoin, title: 'Cobra directo', text: 'Tus fans te pagan a tu cuenta. Tú decides precios, planes y promociones.' },
                        ].map((step, idx) => (
                            <div
                                key={step.title}
                                className="relative rounded-3xl border p-6 space-y-3"
                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                            >
                                <div className="flex items-center justify-between">
                                    <span className="h-11 w-11 rounded-2xl inline-flex items-center justify-center" style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}>
                                        <step.icon size={22} />
                                    </span>
                                    <span className="text-4xl font-black opacity-10">0{idx + 1}</span>
                                </div>
                                <div className="text-lg font-extrabold">{step.title}</div>
                                <p className="text-sm leading-relaxed" style={{ color: 'var(--fg-muted)' }}>{step.text}</p>
                            </div>
                        ))}
                    </div>

                    <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-3">
                        {[
                            { icon: IconLock, label: 'Contenido bloqueado y packs' },
                            { icon: IconGift, label: 'Propinas y pruebas gratis' },
                            { icon: IconMessageCircle, label: 'Mensajes con tus fans' },
                            { icon: IconLivePhoto, label: 'Transmisiones en vivo' },
                            { icon: IconBolt, label: 'Suscripciones mensuales' },
                            { icon: IconRobot, label: 'Perfiles IA transparentes' },
                            { icon: IconPercentage, label: 'Promos y códigos' },
                            { icon: IconShieldCheck, label: 'Identidad verificada' },
                        ].map(({ icon: Icon, label }) => (
                            <div key={label} className="flex items-center gap-2.5 rounded-2xl border px-3.5 py-3 text-sm font-semibold" style={{ borderColor: 'var(--border)' }}>
                                <Icon size={18} className="shrink-0" style={{ color: 'var(--accent)' }} />
                                {label}
                            </div>
                        ))}
                    </div>
                </section>

                {/* Cuánto ganas: calculadora compacta */}
                <section id="creadores" className="mx-auto max-w-6xl px-4 sm:px-6 pt-16 sm:pt-24 scroll-mt-16">
                    <div className="fans-on-dark relative overflow-hidden rounded-3xl bg-[#0B0B0F] text-white grid grid-cols-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] items-stretch">
                        <div className="relative p-6 sm:p-10 space-y-5 flex flex-col justify-center">
                            <div
                                className="pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full opacity-30 blur-3xl"
                                style={{ background: 'var(--accent)' }}
                            />
                            <h2 className="relative text-3xl sm:text-4xl font-black tracking-tight leading-[1.08]">
                                Otras plataformas se quedan con el 20%.
                                <br />
                                <span style={{ color: 'var(--accent)' }}>Aquí, 0%.</span>
                            </h2>

                            <div className="relative rounded-2xl border border-white/10 bg-white/5 p-4 sm:p-5 space-y-4">
                                <label htmlFor="creator-earnings" className="flex items-baseline justify-between gap-2 text-sm text-white/70">
                                    <span>Si vendes al mes</span>
                                    <span className="text-2xl font-black text-white tabular-nums">US${monthlySales.toLocaleString('es-CL')}</span>
                                </label>
                                <input
                                    id="creator-earnings"
                                    type="range"
                                    min={100}
                                    max={10000}
                                    step={100}
                                    value={monthlySales}
                                    onChange={(e) => setMonthlySales(Number(e.target.value))}
                                    className="w-full cursor-pointer"
                                    style={{ accentColor: 'var(--accent)' }}
                                />
                                <div className="grid grid-cols-2 gap-3 text-center">
                                    <div className="rounded-xl bg-white/5 px-3 py-2.5">
                                        <div className="text-[11px] text-white/55">Con 20% de comisión</div>
                                        <div className="text-lg font-bold text-white/60 line-through decoration-rose-400/70 tabular-nums">US${keptElsewhere.toLocaleString('es-CL')}</div>
                                    </div>
                                    <div className="rounded-xl px-3 py-2.5" style={{ background: 'color-mix(in srgb, var(--accent) 22%, transparent)' }}>
                                        <div className="text-[11px] text-white/80">En SimpleFans</div>
                                        <div className="text-lg font-black tabular-nums">US${keptHere.toLocaleString('es-CL')}</div>
                                    </div>
                                </div>
                                <div className="text-center text-sm text-white/80">
                                    <strong className="text-white">+US${(keptHere - keptElsewhere).toLocaleString('es-CL')}</strong> para ti cada mes
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={openCreatorSignup}
                                className="relative h-12 w-full sm:w-auto sm:self-start rounded-full px-7 text-sm font-extrabold inline-flex items-center justify-center gap-2 transition hover:opacity-90 cursor-pointer"
                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                            >
                                Probar gratis 14 días <IconArrowRight size={16} />
                            </button>
                            <p className="relative text-[11px] text-white/45">
                                Cálculo con el plan de US$9 al mes. Los servicios de pago que elijas pueden cobrar su propia tarifa.
                            </p>
                        </div>
                        <div className="relative min-h-[260px] lg:min-h-full">
                            <img
                                src={stockPhoto('1695408247109-3bf125ad0538', 900, 1000)}
                                alt="Creadora grabando contenido con su teléfono"
                                loading="lazy"
                                className="absolute inset-0 h-full w-full object-cover"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t lg:bg-gradient-to-r from-[#0B0B0F] via-[#0B0B0F]/20 to-transparent" />
                            <div className="absolute bottom-5 right-5 left-5 sm:left-auto">
                                <NotificationCard icon={IconBellRinging} tone="emerald" title="Nueva suscripción" subtitle="+US$9 · directo a tu cuenta" />
                            </div>
                        </div>
                    </div>
                </section>

                {/* Preguntas frecuentes */}
                <section id="faq" className="mx-auto max-w-3xl px-4 sm:px-6 pt-16 sm:pt-24 scroll-mt-16">
                    <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-center mb-6">Preguntas frecuentes</h2>
                    <div className="space-y-2.5">
                        {FAQS.map((item) => (
                            <details
                                key={item.q}
                                className="group rounded-2xl border px-5 py-4"
                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                            >
                                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm sm:text-base font-bold [&::-webkit-details-marker]:hidden">
                                    {item.q}
                                    <IconChevronDown size={18} className="shrink-0 transition group-open:rotate-180" style={{ color: 'var(--fg-muted)' }} />
                                </summary>
                                <p className="mt-2.5 text-sm leading-relaxed" style={{ color: 'var(--fg-muted)' }}>{item.a}</p>
                            </details>
                        ))}
                    </div>
                </section>

                {/* CTA final */}
                <section className="mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-24">
                    <div className="fans-on-dark relative overflow-hidden rounded-3xl text-white">
                        <img
                            src={stockPhoto('1571310100246-e0676f359b42', 1400, 700)}
                            alt=""
                            loading="lazy"
                            className="absolute inset-0 h-full w-full object-cover"
                        />
                        <div className="absolute inset-0 bg-black/70" />
                        <div className="relative px-6 py-12 sm:py-16 text-center space-y-5">
                            <h2 className="text-3xl sm:text-5xl font-black tracking-tight leading-[1.05]">
                                Tu comunidad ya existe.
                                <br />
                                <span style={{ color: 'var(--accent)' }}>Empieza a cobrarle hoy.</span>
                            </h2>
                            <p className="text-sm sm:text-base text-white/75 max-w-lg mx-auto">
                                Abre tu página gratis, verifica tu identidad y publica tu primer contenido exclusivo.
                            </p>
                            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                                <button
                                    type="button"
                                    onClick={openCreatorSignup}
                                    className="h-13 w-full sm:w-auto rounded-full px-8 py-3.5 text-base font-extrabold inline-flex items-center justify-center gap-2 transition hover:opacity-90 cursor-pointer"
                                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                >
                                    Crear mi página gratis <IconArrowRight size={18} />
                                </button>
                                <button
                                    type="button"
                                    onClick={openFanSignup}
                                    className="h-13 w-full sm:w-auto rounded-full px-8 py-3.5 text-base font-bold border border-white/25 bg-white/10 transition hover:bg-white/15 cursor-pointer"
                                >
                                    Entrar como fan
                                </button>
                            </div>
                        </div>
                    </div>
                </section>
            </main>

            <footer className="border-t border-(--border) py-6 pb-24 sm:pb-6 text-xs" style={{ color: 'var(--fg-muted)' }}>
                <div className="mx-auto max-w-6xl px-4 sm:px-6 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <BrandLogo appId="simplefans" variant="default" size="sm" />
                        <span>· Suscripciones directas sin comisiones</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 font-semibold">
                        <Link href="/explorar" className="hover:underline">Explorar</Link>
                        <Link href="/live" className="hover:underline">En vivo</Link>
                        <button type="button" onClick={() => openAuth('login')} className="hover:underline cursor-pointer">
                            Iniciar sesión
                        </button>
                        <button type="button" onClick={openFanSignup} className="hover:underline cursor-pointer">
                            Crear cuenta
                        </button>
                    </div>
                </div>
                <div className="mx-auto max-w-6xl px-4 sm:px-6 mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                    <span>Solo para mayores de 18 años.</span>
                    <Link href="/terminos" className="hover:underline">Términos</Link>
                    <Link href="/privacidad" className="hover:underline">Privacidad</Link>
                    <Link href="/contenido" className="hover:underline">Política de contenido</Link>
                    <Link href="/denuncias" className="hover:underline">Denuncias y derechos de autor</Link>
                    <span>Fotos ilustrativas de Unsplash.</span>
                </div>
            </footer>

            {/* CTA fijo en móvil al hacer scroll */}
            <div
                className={`fixed inset-x-0 bottom-0 z-40 border-t p-3 backdrop-blur-md transition-transform duration-300 sm:hidden ${showStickyCta ? 'translate-y-0' : 'translate-y-full'}`}
                style={{ borderColor: 'var(--border)', background: 'color-mix(in srgb, var(--surface) 92%, transparent)' }}
            >
                <div className="flex gap-2">
                    <button
                        type="button"
                        onClick={openFanSignup}
                        className="h-11 flex-1 rounded-full border border-(--border) text-sm font-bold cursor-pointer"
                    >
                        Soy fan
                    </button>
                    <button
                        type="button"
                        onClick={openCreatorSignup}
                        className="h-11 flex-[1.4] rounded-full text-sm font-extrabold cursor-pointer"
                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    >
                        Empieza a ganar gratis
                    </button>
                </div>
            </div>
        </div>
    );
}

/** Mosaico de fotos del hero con avisos flotantes de lo que vive un creador. */
function HeroMosaic() {
    const [a, b, c, d, e] = HERO_PHOTOS;
    const tile = (photo: (typeof HERO_PHOTOS)[number], className: string, delay: number) => (
        <div
            className={`relative overflow-hidden rounded-3xl bg-zinc-800 ring-1 ring-white/10 fans-pop-in ${className}`}
            style={{ animationDelay: `${delay}ms` }}
        >
            <img src={stockPhoto(photo.id, 520, 700)} alt={photo.label} className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
            <span className="absolute bottom-2.5 left-2.5 rounded-full bg-black/45 px-2.5 py-1 text-[10px] font-bold backdrop-blur-sm">{photo.label}</span>
        </div>
    );

    return (
        <div className="relative" aria-hidden="true">
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3 h-[280px] sm:h-[460px]">
                <div className="flex flex-col gap-2.5 sm:gap-3 pt-8">
                    {tile(a, 'flex-[3]', 0)}
                    {tile(b, 'flex-[2]', 80)}
                </div>
                <div className="flex flex-col gap-2.5 sm:gap-3">
                    {tile(c, 'flex-1', 140)}
                </div>
                <div className="flex flex-col gap-2.5 sm:gap-3 pt-14">
                    {tile(d, 'flex-[2]', 200)}
                    {tile(e, 'flex-[3]', 260)}
                </div>
            </div>

            <div className="absolute -left-2 sm:-left-6 top-2 fans-float" style={{ animationDelay: '300ms, 600ms' }}>
                <NotificationCard icon={IconBellRinging} tone="emerald" title="Nuevo suscriptor" subtitle="+US$9 · hace 2 min" />
            </div>
            <div className="absolute -right-2 sm:-right-5 top-1/2 fans-float" style={{ animationDelay: '450ms, 900ms' }}>
                <NotificationCard icon={IconLock} tone="accent" title="Pack desbloqueado" subtitle="+US$15" />
            </div>
            <div className="hidden sm:block absolute right-6 -top-4 fans-float" style={{ animationDelay: '600ms, 1200ms' }}>
                <NotificationCard icon={IconGift} tone="violet" title="Propina recibida" subtitle="+US$5 · “¡Gracias!”" />
            </div>
        </div>
    );
}

function NotificationCard({
    icon: Icon,
    tone,
    title,
    subtitle,
}: {
    icon: typeof IconBellRinging;
    tone: 'emerald' | 'accent' | 'violet';
    title: string;
    subtitle: string;
}) {
    const toneStyle =
        tone === 'emerald'
            ? { background: 'rgba(16,185,129,0.15)', color: '#059669' }
            : tone === 'violet'
              ? { background: 'rgba(124,58,237,0.15)', color: '#7C3AED' }
              : { background: 'var(--accent-subtle)', color: 'var(--accent)' };
    return (
        <div className="flex items-center gap-2.5 rounded-2xl bg-white px-3 py-2.5 text-zinc-900 shadow-2xl ring-1 ring-black/5">
            <span className="h-8 w-8 shrink-0 rounded-xl inline-flex items-center justify-center" style={toneStyle}>
                <Icon size={16} />
            </span>
            <span className="pr-1">
                <span className="block text-[11px] sm:text-xs font-extrabold leading-tight">{title}</span>
                <span className="block text-[10px] sm:text-[11px] text-zinc-500 leading-tight">{subtitle}</span>
            </span>
        </div>
    );
}
