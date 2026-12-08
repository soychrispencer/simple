'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
    IconCheck,
    IconChevronRight,
    IconCompass,
    IconFlame,
    IconLivePhoto,
    IconMoon,
    IconRobot,
    IconShieldCheck,
    IconSparkles,
    IconSun,
    IconUsers,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { BrandLogo } from '@simple/ui/brand';
import { ThemeToggleButton } from '@simple/ui/theme';
import {
    FANS_CURRENCY_RATES,
    fansFetch,
    formatApproximateCurrency,
    loadLiveFansFxRates,
    type FansCreatorSummary,
    type FansCurrencyCode,
    type FansLiveRoom,
} from '@/lib/fans-api';
import { CreatorKindBadge } from './creator-badge';
import { FansHeroMockup } from './fans-hero-mockup';
import { CreatorAvatar, HeaderSelect } from './fans-ui';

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

export function FansGuestLanding({
    currency,
    onCurrencyChange,
    creators,
    liveRooms,
    children,
}: {
    currency: FansCurrencyCode;
    onCurrencyChange: (next: FansCurrencyCode) => void;
    creators: GuestFeaturedCreator[];
    liveRooms: FansLiveRoom[];
    children: React.ReactNode;
}) {
    const { openAuth } = useAuth();
    const [devAccounts, setDevAccounts] = useState<DevDemoAccount[]>([]);
    const [switching, setSwitching] = useState(false);

    // Galería del hero: hasta 4 creadores con foto; el resto se muestra más abajo.
    const heroCreators = creators.filter((cr) => cr.coverUrl || cr.avatarUrl).slice(0, 4);
    const heroIds = new Set(heroCreators.map((cr) => cr.id));
    const moreCreators = creators.filter((cr) => !heroIds.has(cr.id)).slice(0, 4);
    // Con menos de 4 creadores con foto la galería se ve vacía: mostramos la vista del producto.
    const showCreatorGallery = heroCreators.length >= 4;
    // Calculadora para creadores: comisión típica de 20% vs plan fijo de US$9.
    // El medio de pago cambia lo que llega: un link de pago cobra su comisión (estimada en ~4%).
    const [monthlySales, setMonthlySales] = useState(1000);
    const [payMethod, setPayMethod] = useState<'transfer' | 'link' | 'usdc'>('transfer');
    const PAY_METHODS = [
        { id: 'transfer', label: 'Transferencia', feePct: 0, note: 'Sin comisión del medio de pago' },
        { id: 'link', label: 'Link de pago', feePct: 4, note: 'Comisión aprox. del servicio de pago: 4%' },
        { id: 'usdc', label: 'USDC', feePct: 0, note: 'Costo de red mínimo (centavos)' },
    ] as const;
    const selectedPay = PAY_METHODS.find((m) => m.id === payMethod) ?? PAY_METHODS[0];
    const keptElsewhere = Math.round(monthlySales * 0.8);
    const keptHere = Math.max(0, Math.round(monthlySales * (1 - selectedPay.feePct / 100)) - 9);

    useEffect(() => {
        void loadLiveFansFxRates();
        void fansFetch<{ enabled?: boolean; accounts?: DevDemoAccount[] }>('/api/fans/dev/accounts').then((res) => {
            if (res.ok && res.enabled && res.accounts) {
                setDevAccounts(res.accounts);
            }
        });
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
            {/* Guest Top Navigation */}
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
                            <a href="#destacados" className="whitespace-nowrap transition hover:opacity-75" style={{ color: 'var(--fg-muted)' }}>
                                Creadores
                            </a>
                            <a href="#vitrina" className="whitespace-nowrap transition hover:opacity-75" style={{ color: 'var(--fg-muted)' }}>
                                Feed público
                            </a>
                            <a href="#creadores" className="whitespace-nowrap transition hover:opacity-75" style={{ color: 'var(--fg-muted)' }}>
                                Para creadores
                            </a>
                            <Link href="/explorar" className="whitespace-nowrap transition hover:opacity-75" style={{ color: 'var(--fg-muted)' }}>
                                Explorar
                            </Link>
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

                        <ThemeToggleButton
                            variant="plain"
                            SunIcon={IconSun}
                            MoonIcon={IconMoon}
                            className="h-8 w-8 rounded-full border border-(--border) bg-(--surface) transition hover:opacity-80"
                        />

                        <button
                            type="button"
                            onClick={() => openAuth('login')}
                            className="hidden sm:inline-flex h-8 shrink-0 items-center rounded-full border border-(--border) bg-(--surface) px-3.5 text-xs font-semibold transition hover:opacity-85 cursor-pointer"
                        >
                            Iniciar sesión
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
                            onClick={openFanSignup}
                            className="inline-flex h-8 shrink-0 items-center rounded-full px-3.5 text-xs font-bold transition hover:opacity-90 cursor-pointer"
                            style={{ background: 'var(--fans-ink)', color: 'var(--fans-ink-contrast)' }}
                        >
                            Crear cuenta
                        </button>
                    </div>
                </div>
            </header>

            <main className="flex-1">
                {/* Hero: galería de creadores arriba (lo que vende) + un mensaje y una acción para el fan */}
                <section className="relative overflow-hidden border-b border-(--border)">
                    <div
                        className="pointer-events-none absolute inset-0 opacity-65"
                        style={{
                            background:
                                'radial-gradient(circle at 18% 20%, color-mix(in srgb, var(--accent) 16%, transparent), transparent 52%), radial-gradient(circle at 82% 15%, rgba(124,58,237,0.09), transparent 46%)',
                        }}
                    />
                    <div className="relative mx-auto max-w-6xl px-4 sm:px-6 py-6 sm:py-12 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] gap-6 lg:gap-10 items-center">
                        {showCreatorGallery ? (
                            <div className="order-first lg:order-last grid grid-cols-2 gap-2.5 sm:gap-3">
                                {heroCreators.map((cr, idx) => {
                                    const isLive = liveRooms.some((r) => r.hostHandle === cr.handle || r.coHostHandle === cr.handle);
                                    return (
                                        <Link
                                            key={cr.id}
                                            href={`/creador/${cr.handle}`}
                                            className={`group relative overflow-hidden rounded-3xl border border-(--border) bg-zinc-900 fans-pop-in ${idx % 2 === 1 ? 'translate-y-4' : ''}`}
                                            style={{ aspectRatio: '3 / 4', animationDelay: `${idx * 70}ms` }}
                                        >
                                            {cr.coverUrl || cr.avatarUrl ? (
                                                <img
                                                    src={cr.coverUrl || cr.avatarUrl || ''}
                                                    alt=""
                                                    className={`absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105 ${cr.contentLane === 'adult_verified' ? 'blur-[2px] scale-105' : ''}`}
                                                />
                                            ) : null}
                                            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                                            <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-1">
                                                {isLive ? (
                                                    <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[9px] font-extrabold text-white">EN VIVO</span>
                                                ) : <span />}
                                                {cr.contentLane === 'adult_verified' ? (
                                                    <span className="rounded-md bg-black/55 px-1.5 py-0.5 text-[9px] font-extrabold text-rose-300">+18</span>
                                                ) : cr.isAiProfile ? (
                                                    <span className="rounded-md bg-black/55 px-1.5 py-0.5 text-[9px] font-extrabold text-violet-300">IA</span>
                                                ) : null}
                                            </div>
                                            <div className="absolute inset-x-0 bottom-0 p-3 text-white">
                                                <div className="flex items-center gap-2">
                                                    <CreatorAvatar src={cr.avatarUrl} name={cr.displayName} size="sm" isAi={cr.isAiProfile} className="ring-2 ring-white/70" />
                                                    <div className="min-w-0">
                                                        <div className="text-xs sm:text-sm font-bold truncate">{cr.displayName}</div>
                                                        <div className="text-[10px] sm:text-[11px] text-white/75 truncate">
                                                            {typeof cr.minPriceAmount === 'number' && cr.minPriceAmount > 0
                                                                ? `desde ${formatApproximateCurrency(cr.minPriceAmount, cr.currency, currency)}/mes`
                                                                : `@${cr.handle}`}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        </Link>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="order-last">
                                <FansHeroMockup />
                            </div>
                        )}

                        <div className="space-y-5">
                            <div
                                className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-bold"
                                style={{
                                    borderColor: 'var(--accent-border)',
                                    background: 'var(--accent-subtle)',
                                    color: 'var(--accent)',
                                }}
                            >
                                <IconShieldCheck size={13} />
                                Creadores reales e IA verificados
                            </div>
                            <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-[1.06]">
                                Contenido exclusivo,{' '}
                                <span style={{ color: 'var(--accent)' }}>directo de quien lo crea.</span>
                            </h1>
                            <p className="text-sm sm:text-base max-w-xl leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                                Suscríbete, desbloquea publicaciones y conversa con tus creadores favoritos. Lo que pagas llega a ellos, sin intermediarios.
                            </p>
                            <div className="space-y-3 pt-1">
                                <button
                                    type="button"
                                    onClick={openFanSignup}
                                    className="h-12 w-full sm:w-auto rounded-full px-7 text-sm font-bold inline-flex items-center justify-center gap-2 shadow-lg transition hover:opacity-90 active:scale-[0.98] cursor-pointer"
                                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                >
                                    Crear cuenta gratis
                                    <IconChevronRight size={16} />
                                </button>
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold">
                                    <Link href="/explorar" className="inline-flex items-center gap-1 hover:underline" style={{ color: 'var(--fg)' }}>
                                        <IconCompass size={14} style={{ color: 'var(--accent)' }} /> Explorar sin cuenta
                                    </Link>
                                    <button
                                        type="button"
                                        onClick={() => openAuth('login')}
                                        className="hover:underline cursor-pointer"
                                        style={{ color: 'var(--fg-muted)' }}
                                    >
                                        ¿Ya tienes cuenta? <span style={{ color: 'var(--accent)' }}>Inicia sesión</span>
                                    </button>
                                </div>
                            </div>

                            {/* Prueba social con datos reales del catálogo */}
                            {creators.length >= 3 ? (
                                <div className="flex items-center gap-3 pt-1">
                                    <div className="flex -space-x-2">
                                        {creators.slice(0, 5).map((cr) => (
                                            <CreatorAvatar
                                                key={cr.id}
                                                src={cr.avatarUrl}
                                                name={cr.displayName}
                                                size="sm"
                                                isAi={cr.isAiProfile}
                                                className="ring-2 ring-(--bg)"
                                            />
                                        ))}
                                    </div>
                                    <div className="text-xs leading-tight" style={{ color: 'var(--fg-muted)' }}>
                                        <strong style={{ color: 'var(--fg)' }}>{creators.length} creadores</strong> publicando
                                        {liveRooms.length > 0 ? (
                                            <>
                                                {' · '}
                                                <span className="inline-flex items-center gap-1 font-semibold text-rose-500">
                                                    <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse" />
                                                    {liveRooms.length} en vivo ahora
                                                </span>
                                            </>
                                        ) : null}
                                    </div>
                                </div>
                            ) : null}
                        </div>
                    </div>
                </section>

                {/* Featured Creators & Live Rooms Spotlight */}
                {(moreCreators.length > 0 || liveRooms.length > 0) ? (
                    <section id="destacados" className="mx-auto max-w-6xl px-4 sm:px-6 pt-8 pb-4 space-y-4">
                        <div className="flex flex-wrap items-end justify-between gap-2">
                            <div>
                                <h2 className="text-lg sm:text-xl font-extrabold tracking-tight">Más creadores para descubrir</h2>
                                <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                                    Perfiles humanos verificados y creadores IA transparentes, ordenados por actividad.
                                </p>
                            </div>
                            <Link
                                href="/explorar"
                                className="inline-flex items-center gap-1 text-xs font-bold hover:underline"
                                style={{ color: 'var(--accent)' }}
                            >
                                Explorar catálogo completo <IconChevronRight size={14} />
                            </Link>
                        </div>

                        {liveRooms.length > 0 ? (
                            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                                {liveRooms.slice(0, 4).map((room) => (
                                    <Link
                                        key={room.id}
                                        href="/live"
                                        className="shrink-0 inline-flex items-center gap-2 rounded-full border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs transition hover:opacity-90"
                                    >
                                        <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                                        <IconLivePhoto size={14} className="text-rose-500" />
                                        <span className="font-bold">@{room.hostHandle}</span>
                                        <span className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                            {room.viewersCount} viendo en vivo
                                        </span>
                                    </Link>
                                ))}
                            </div>
                        ) : null}

                        {moreCreators.length > 0 ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                                {moreCreators.map((cr) => {
                                    const accent = cr.linkInBioTheme?.accentColor
                                        || (cr.contentLane === 'adult_verified' ? '#E11D48' : cr.isAiProfile ? '#7C3AED' : '#18181B');
                                    const isLive = liveRooms.some((r) => r.hostHandle === cr.handle || r.coHostHandle === cr.handle);
                                    return (
                                        <Link
                                            key={cr.id}
                                            href={`/creador/${cr.handle}`}
                                            className="group rounded-3xl border overflow-hidden flex flex-col justify-between transition hover:-translate-y-0.5 hover:shadow-lg"
                                            style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                        >
                                            <div>
                                                <div
                                                    className="h-20 relative overflow-hidden"
                                                    style={{ background: `linear-gradient(135deg, ${accent}, #0F172A)` }}
                                                >
                                                    {cr.coverUrl ? (
                                                        <img
                                                            src={cr.coverUrl}
                                                            alt={cr.displayName}
                                                            className="h-full w-full object-cover opacity-80 group-hover:scale-105 transition duration-300"
                                                        />
                                                    ) : null}
                                                    <div className="absolute top-2 right-2 flex items-center gap-1">
                                                        {isLive ? (
                                                            <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[9px] font-extrabold text-white">
                                                                EN VIVO
                                                            </span>
                                                        ) : null}
                                                        {cr.contentLane === 'adult_verified' ? (
                                                            <span className="rounded-full bg-rose-600/90 px-2 py-0.5 text-[9px] font-extrabold text-white inline-flex items-center gap-0.5">
                                                                <IconFlame size={10} /> +18
                                                            </span>
                                                        ) : null}
                                                    </div>
                                                </div>

                                                <div className="px-4 pb-3 -mt-6 relative">
                                                    <div className="flex items-end justify-between gap-2">
                                                        <div className="rounded-full border-2 border-(--surface) shadow">
                                                            <CreatorAvatar
                                                                src={cr.avatarUrl}
                                                                name={cr.displayName}
                                                                size="md"
                                                                isLive={isLive}
                                                                isAi={cr.isAiProfile}
                                                                className="h-12 w-12"
                                                            />
                                                        </div>
                                                        <CreatorKindBadge
                                                            creatorKind={cr.creatorKind}
                                                            verificationStatus={cr.verificationStatus}
                                                            compact
                                                        />
                                                    </div>

                                                    <div className="mt-2.5">
                                                        <div className="font-bold text-sm truncate group-hover:underline">{cr.displayName}</div>
                                                        <div className="text-[11px] truncate" style={{ color: 'var(--fg-muted)' }}>
                                                            @{cr.handle} · {cr.category}
                                                        </div>
                                                        {cr.headline ? (
                                                            <p className="text-xs line-clamp-2 mt-1.5" style={{ color: 'var(--fg-muted)' }}>
                                                                {cr.headline}
                                                            </p>
                                                        ) : null}
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="px-4 py-2.5 border-t border-(--border) flex items-center justify-between text-[11px]">
                                                <span style={{ color: 'var(--fg-muted)' }}>
                                                    {cr.subscribersCount > 0 ? `${cr.subscribersCount} suscriptores` : `${cr.followersCount} seguidores`}
                                                </span>
                                                <span className="font-bold" style={{ color: 'var(--accent)' }}>
                                                    {typeof cr.minPriceAmount === 'number' && cr.minPriceAmount > 0
                                                        ? `Desde ${formatApproximateCurrency(cr.minPriceAmount, cr.currency, currency)}`
                                                        : 'Ver perfil →'}
                                                </span>
                                            </div>
                                        </Link>
                                    );
                                })}
                            </div>
                        ) : null}
                    </section>
                ) : null}

                {/* Live Public Showcase Slot (Feed + Stories + Filters from HomePage) */}
                <section id="vitrina" className="mx-auto max-w-6xl px-1 sm:px-2 pt-4 pb-6">
                    <div className="px-3 sm:px-4 mb-1 flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="text-lg font-extrabold tracking-tight">Vitrina en vivo</h2>
                            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                                Explora publicaciones recientes y vistas previas antes de crear tu cuenta.
                            </p>
                        </div>
                    </div>
                    {children}
                </section>

                {/* Para creadores: un mensaje simple + calculadora de cuánto se quedan */}
                <section id="creadores" className="mx-auto max-w-6xl px-4 sm:px-6 pb-12">
                    <div
                        className="relative overflow-hidden rounded-3xl border border-zinc-800 bg-[#111111] text-white p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-8 items-center shadow-xl"
                    >
                        <div
                            className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full opacity-25 blur-3xl"
                            style={{ background: '#0284C7' }}
                        />
                        <div className="relative space-y-5">
                            <div className="text-xs font-bold uppercase tracking-wider text-sky-300">¿Eres creador?</div>
                            <h2 className="text-3xl sm:text-4xl font-black tracking-tight leading-[1.08]">
                                Lo que ganas es tuyo.
                                <br />
                                <span className="text-sky-300">Completo.</span>
                            </h2>
                            <p className="text-sm sm:text-base leading-relaxed text-zinc-300 max-w-md">
                                Otras plataformas se quedan con 1 de cada 5 dólares que te pagan tus fans.
                                Aquí pagas un plan fijo desde US$9 al mes y el resto es todo para ti.
                            </p>
                            <ul className="space-y-2.5 text-sm">
                                {[
                                    'Tus fans te pagan directo a tu cuenta',
                                    'Vende suscripciones, fotos y videos sueltos, y recibe propinas',
                                    'Pruébalo gratis durante 14 días',
                                ].map((text) => (
                                    <li key={text} className="flex items-center gap-2.5 text-zinc-100">
                                        <span className="h-6 w-6 rounded-full inline-flex items-center justify-center shrink-0 bg-sky-500/20 text-sky-300">
                                            <IconCheck size={14} strokeWidth={3} />
                                        </span>
                                        {text}
                                    </li>
                                ))}
                            </ul>
                        </div>

                        <div className="relative space-y-4">
                            <div className="rounded-2xl border border-white/10 bg-white/5 p-5 space-y-5 backdrop-blur-xs">
                                <div className="space-y-2">
                                    <label htmlFor="creator-earnings" className="flex items-baseline justify-between gap-2 text-sm text-zinc-300">
                                        <span>Si tus fans te pagan al mes</span>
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
                                        className="w-full accent-sky-400 cursor-pointer"
                                    />
                                </div>

                                <div className="space-y-2">
                                    <div className="text-sm text-zinc-300">¿Cómo te pagan tus fans?</div>
                                    <div className="grid grid-cols-3 gap-1 rounded-xl bg-white/5 p-1" role="radiogroup" aria-label="Medio de pago">
                                        {PAY_METHODS.map((m) => (
                                            <button
                                                key={m.id}
                                                type="button"
                                                role="radio"
                                                aria-checked={payMethod === m.id}
                                                onClick={() => setPayMethod(m.id)}
                                                className={`h-9 rounded-lg text-xs font-bold transition ${payMethod === m.id ? 'bg-sky-400 text-[#06131E]' : 'text-zinc-300 hover:bg-white/10'}`}
                                            >
                                                {m.label}
                                            </button>
                                        ))}
                                    </div>
                                    <div className="text-[11px] text-zinc-400">{selectedPay.note}</div>
                                </div>

                                <div className="space-y-1.5">
                                    <div className="flex items-baseline justify-between gap-2 text-sm">
                                        <span className="text-zinc-400">Con 20% de comisión recibes</span>
                                        <span className="font-bold text-rose-400 tabular-nums">US${keptElsewhere.toLocaleString('es-CL')}</span>
                                    </div>
                                    <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
                                        <div className="h-full rounded-full bg-rose-500/80 transition-all" style={{ width: `${(keptElsewhere / monthlySales) * 100}%` }} />
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <div className="flex items-baseline justify-between gap-2 text-sm">
                                        <span className="font-bold text-white">En SimpleFans recibes</span>
                                        <span className="text-xl font-black text-sky-300 tabular-nums">US${keptHere.toLocaleString('es-CL')}</span>
                                    </div>
                                    <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
                                        <div className="h-full rounded-full bg-sky-400 transition-all" style={{ width: `${(keptHere / monthlySales) * 100}%` }} />
                                    </div>
                                </div>

                                <div className="rounded-xl bg-sky-400/15 px-4 py-3 text-center text-sm text-sky-100">
                                    Son <strong className="text-white">US${(keptHere - keptElsewhere).toLocaleString('es-CL')} más</strong> para ti cada mes.
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={openCreatorSignup}
                                className="w-full h-12 rounded-2xl text-sm font-bold transition hover:opacity-90 active:scale-[0.99] cursor-pointer bg-[#0284C7] text-white"
                            >
                                Probar gratis 14 días →
                            </button>
                            <p className="text-center text-[11px] text-zinc-400">
                                Cálculo con el plan de US$9 al mes{selectedPay.feePct > 0 ? ` y la comisión aprox. del link de pago (${selectedPay.feePct}%); la tarifa real depende del servicio que uses` : ``}. USDC es un dólar digital.
                            </p>
                        </div>
                    </div>
                </section>
            </main>

            <footer className="border-t border-(--border) py-6 text-xs" style={{ color: 'var(--fg-muted)' }}>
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
                </div>
            </footer>
        </div>
    );
}
