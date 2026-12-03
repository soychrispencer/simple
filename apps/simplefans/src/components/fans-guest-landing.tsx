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
import { GoogleLoginButton, PasswordInput, useAuth } from '@simple/auth';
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

function GoogleMark() {
    return (
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
                fill="#34A853"
                d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.08.72-2.45 1.16-4.22 1.16-3.24 0-5.99-2.19-6.97-5.14H1.05v3.14C3.06 21.14 7.21 24 12 24Z"
            />
            <path
                fill="#FBBC05"
                d="M5.03 14.01c-.25-.72-.39-1.49-.39-2.29 0-.8.14-1.57.39-2.29V6.29H1.05A11.98 11.98 0 0 0 0 11.72c0 1.93.46 3.75 1.05 5.43l3.98-3.14Z"
            />
            <path
                fill="#EA4335"
                d="M12 4.75c1.79 0 3.41.62 4.68 1.82l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.06 2.86 1.05 7.01l3.98 3.14c.98-2.95 3.73-5.4 6.97-5.4Z"
            />
        </svg>
    );
}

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
    const { login, openAuth } = useAuth();
    const [devAccounts, setDevAccounts] = useState<DevDemoAccount[]>([]);
    const [switching, setSwitching] = useState(false);

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [loginError, setLoginError] = useState('');
    const [highlightGoogle, setHighlightGoogle] = useState(false);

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

    async function handleInlineLogin(e: React.FormEvent) {
        e.preventDefault();
        if (submitting) return;
        setLoginError('');
        setHighlightGoogle(false);
        setSubmitting(true);
        const result = await login(email, password);
        setSubmitting(false);
        if (!result.ok || !result.user) {
            if (result.code === 'google_only') {
                setHighlightGoogle(true);
                setPassword('');
                setLoginError('Esta cuenta inicia sesión con Google. Usa el botón de arriba.');
                return;
            }
            setLoginError(result.error || 'Correo o contraseña incorrectos.');
        }
    }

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
                            onClick={() => openAuth('register')}
                            className="inline-flex h-8 shrink-0 items-center rounded-full px-3.5 text-xs font-bold transition hover:opacity-90 cursor-pointer"
                            style={{ background: 'var(--fans-ink)', color: 'var(--fans-ink-contrast)' }}
                        >
                            Crear cuenta
                        </button>
                    </div>
                </div>
            </header>

            <main className="flex-1">
                {/* Hero Split: Brand Positioning + Instant Access Card */}
                <section className="relative overflow-hidden border-b border-(--border)">
                    <div
                        className="pointer-events-none absolute inset-0 opacity-65"
                        style={{
                            background:
                                'radial-gradient(circle at 18% 20%, color-mix(in srgb, var(--accent) 16%, transparent), transparent 52%), radial-gradient(circle at 82% 15%, rgba(124,58,237,0.09), transparent 46%)',
                        }}
                    />
                    <div className="relative mx-auto max-w-6xl px-4 sm:px-6 py-8 sm:py-12 lg:py-14 grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,400px)] gap-8 lg:gap-10 items-center">
                        <div className="space-y-5">
                            <div
                                className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-bold"
                                style={{
                                    borderColor: 'var(--accent-border)',
                                    background: 'var(--accent-subtle)',
                                    color: 'var(--accent)',
                                }}
                            >
                                <IconSparkles size={13} />
                                Creadores reales e IA verificados · 0% comisión siempre
                            </div>

                            <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-[1.06]">
                                Apoya a tus creadores favoritos.{' '}
                                <span style={{ color: 'var(--accent)' }}>Quédate con el 100%</span> si creas.
                            </h1>

                            <p className="text-sm sm:text-base max-w-xl leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                                Suscripciones directas, contenido exclusivo, salas en vivo y pedidos personalizados en un solo lugar.
                                Para fans que buscan conexión real y creadores que no regalan el 20% de sus ventas.
                            </p>

                            <div className="flex flex-wrap items-center gap-2.5 pt-1">
                                <button
                                    type="button"
                                    onClick={() => openAuth('register')}
                                    className="h-11 rounded-full px-6 text-sm font-bold inline-flex items-center gap-2 transition hover:opacity-90 cursor-pointer"
                                    style={{ background: 'var(--fans-ink)', color: 'var(--fans-ink-contrast)' }}
                                >
                                    Empezar gratis
                                    <IconChevronRight size={16} />
                                </button>
                                <Link
                                    href="/explorar"
                                    className="h-11 rounded-full border px-5 text-sm font-semibold inline-flex items-center gap-2 transition hover:opacity-85"
                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                >
                                    <IconCompass size={16} style={{ color: 'var(--accent)' }} />
                                    Explorar creadores
                                </Link>
                                <button
                                    type="button"
                                    onClick={openCreatorSignup}
                                    className="h-11 rounded-full px-4 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition hover:underline cursor-pointer"
                                    style={{ color: 'var(--accent)' }}
                                >
                                    Abrir mi Estudio (14 días gratis) →
                                </button>
                            </div>

                            <div className="grid grid-cols-3 gap-2.5 pt-2 max-w-xl">
                                <div className="rounded-2xl border p-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                    <div className="text-base sm:text-lg font-black" style={{ color: 'var(--accent)' }}>0%</div>
                                    <div className="text-[11px] font-semibold">Comisión por venta</div>
                                    <div className="text-[10px] mt-0.5" style={{ color: 'var(--fg-muted)' }}>Suscripciones, PPV y tips</div>
                                </div>
                                <div className="rounded-2xl border p-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                    <div className="text-base sm:text-lg font-black">14 días</div>
                                    <div className="text-[11px] font-semibold">Prueba creador</div>
                                    <div className="text-[10px] mt-0.5" style={{ color: 'var(--fg-muted)' }}>Planes desde US$9/mes</div>
                                </div>
                                <div className="rounded-2xl border p-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                    <div className="text-base sm:text-lg font-black">Directo</div>
                                    <div className="text-[11px] font-semibold">MP y USDC</div>
                                    <div className="text-[10px] mt-0.5" style={{ color: 'var(--fg-muted)' }}>A tus propias cuentas</div>
                                </div>
                            </div>
                        </div>

                        {/* Right Column: OnlyFans-speed Login Card */}
                        <div
                            className="rounded-3xl border p-5 sm:p-6 shadow-xl space-y-4"
                            style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                        >
                            <div>
                                <h2 className="text-base font-extrabold">Entra a SimpleFans</h2>
                                <p className="text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>
                                    Inicia sesión como fan o creador en segundos.
                                </p>
                            </div>

                            <GoogleLoginButton
                                highlighted={highlightGoogle}
                                returnTo="/"
                                onError={(msg) => setLoginError(msg)}
                            >
                                <button
                                    type="button"
                                    className="w-full h-10 rounded-xl border border-(--border) bg-(--bg) px-4 text-xs font-bold inline-flex items-center justify-center gap-2.5 transition hover:opacity-90 cursor-pointer"
                                >
                                    <GoogleMark />
                                    <span>Continuar con Google</span>
                                </button>
                            </GoogleLoginButton>

                            <div className="flex items-center gap-2.5 text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                <span className="h-px flex-1 bg-(--border)" />
                                <span>o con tu correo</span>
                                <span className="h-px flex-1 bg-(--border)" />
                            </div>

                            <form onSubmit={handleInlineLogin} className="space-y-2.5">
                                <input
                                    type="email"
                                    required
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    placeholder="tu@correo.com"
                                    autoComplete="email"
                                    className="w-full h-10 rounded-xl border border-(--border) bg-(--bg) px-3 text-xs outline-none focus:border-(--accent)"
                                />
                                <PasswordInput
                                    id="guest-login-password"
                                    required
                                    plain
                                    value={password}
                                    onChange={setPassword}
                                    placeholder="Tu contraseña"
                                    autoComplete="current-password"
                                    className="w-full h-10 rounded-xl border border-(--border) bg-(--bg) px-3 pr-10 text-xs outline-none focus:border-(--accent)"
                                />
                                {loginError ? (
                                    <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                                        {loginError}
                                    </div>
                                ) : null}
                                <button
                                    type="submit"
                                    disabled={submitting}
                                    className="w-full h-10 rounded-xl text-xs font-bold transition hover:opacity-90 disabled:opacity-60 cursor-pointer"
                                    style={{ background: 'var(--fans-ink)', color: 'var(--fans-ink-contrast)' }}
                                >
                                    {submitting ? 'Entrando…' : 'Iniciar sesión'}
                                </button>
                            </form>

                            <div className="flex items-center justify-between gap-2 pt-1 border-t border-(--border) text-[11px]">
                                <button
                                    type="button"
                                    onClick={() => openAuth('register')}
                                    className="font-bold hover:underline cursor-pointer"
                                    style={{ color: 'var(--accent)' }}
                                >
                                    Crear cuenta gratis
                                </button>
                                <Link href="/auth/reset-password" className="hover:underline" style={{ color: 'var(--fg-muted)' }}>
                                    ¿Olvidaste tu clave?
                                </Link>
                            </div>
                        </div>
                    </div>
                </section>

                {/* Featured Creators & Live Rooms Spotlight */}
                {(creators.length > 0 || liveRooms.length > 0) ? (
                    <section id="destacados" className="mx-auto max-w-6xl px-4 sm:px-6 pt-8 pb-4 space-y-4">
                        <div className="flex flex-wrap items-end justify-between gap-2">
                            <div>
                                <h2 className="text-lg sm:text-xl font-extrabold tracking-tight">Creadores destacados ahora</h2>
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

                        {creators.length > 0 ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                                {creators.slice(0, 4).map((cr) => {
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

                {/* Creator Value Prop Comparison (Dark Editorial Anchor + Blue Hook) */}
                <section id="creadores" className="mx-auto max-w-6xl px-4 sm:px-6 pb-12">
                    <div
                        className="relative overflow-hidden rounded-3xl border border-zinc-800 bg-[#111111] text-white p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-6 items-center shadow-xl"
                    >
                        <div
                            className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full opacity-25 blur-3xl"
                            style={{ background: '#0284C7' }}
                        />
                        <div className="relative space-y-4">
                            <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/15 px-3 py-1 text-[11px] font-bold text-sky-300">
                                <IconShieldCheck size={14} /> Para creadores y agencias
                            </div>
                            <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
                                No pagues un 20% por cada suscripción o mensaje vendido.
                            </h2>
                            <p className="text-xs sm:text-sm leading-relaxed text-zinc-300">
                                En SimpleFans pagas una suscripción SaaS predecible después de tus 14 días de prueba (desde US$9/mes)
                                y conservas el 100% del precio de tus suscripciones, packs PPV, propinas y pedidos personalizados.
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                                {[
                                    { icon: IconUsers, text: 'Creadores reales verificados +18' },
                                    { icon: IconRobot, text: 'Perfiles IA y gemelos autorizados' },
                                    { icon: IconLivePhoto, text: 'Salas en vivo y metas de aporte' },
                                    { icon: IconCheck, text: 'Cobro directo vía Mercado Pago y USDC' },
                                ].map((item) => {
                                    const Icon = item.icon;
                                    return (
                                        <div key={item.text} className="flex items-center gap-2 font-medium text-zinc-100">
                                            <span className="h-6 w-6 rounded-lg inline-flex items-center justify-center shrink-0 bg-sky-500/15 text-sky-300">
                                                <Icon size={14} />
                                            </span>
                                            <span>{item.text}</span>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="relative space-y-3">
                            <div className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-3 backdrop-blur-xs">
                                <div className="flex items-center justify-between text-xs">
                                    <span className="text-zinc-300">Plataformas tradicionales</span>
                                    <span className="font-bold text-rose-400">20% comisión por venta</span>
                                </div>
                                <div className="h-2 rounded-full bg-rose-500/20 overflow-hidden">
                                    <div className="h-full w-4/5 bg-rose-500/80 rounded-full" />
                                </div>
                                <div className="flex items-center justify-between text-xs pt-1">
                                    <span className="font-bold text-white">SimpleFans</span>
                                    <span className="font-extrabold text-sky-300">0% comisión · 100% para ti</span>
                                </div>
                                <div className="h-2 rounded-full bg-sky-500/20 overflow-hidden">
                                    <div className="h-full w-full bg-sky-400 rounded-full" />
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={openCreatorSignup}
                                className="w-full h-11 rounded-2xl text-sm font-bold transition hover:opacity-90 cursor-pointer bg-[#0284C7] text-white"
                            >
                                Abrir mi Estudio (14 días gratis) →
                            </button>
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
                        <button type="button" onClick={() => openAuth('register')} className="hover:underline cursor-pointer">
                            Crear cuenta
                        </button>
                    </div>
                </div>
            </footer>
        </div>
    );
}
