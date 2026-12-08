'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
    IconActivity,
    IconBell,
    IconBookmark,
    IconCompass,
    IconHome,
    IconUserHeart,
    IconLayoutDashboard,
    IconLivePhoto,
    IconMessageCircle,
    IconMoon,
    IconPlus,
    IconShieldCheck,
    IconSparkles,
    IconSun,
    IconUser,
    IconX,
    IconBuildingStore,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { BrandLogo } from '@simple/ui/brand';
import { ThemeToggleButton } from '@simple/ui/theme';
import { resolveAccountAvatarUrl } from '@simple/utils';
import {
    FANS_CURRENCY_RATES,
    fansFetch,
    loadLiveFansFxRates,
    type FansCurrencyCode,
    type FansNotification,
} from '@/lib/fans-api';
import {
    OPEN_PUBLISH_EVENT,
    POST_CREATED_EVENT,
    notifyPostPublished,
    openPublishModal,
    setCachedCreatorProfile,
} from '@/lib/publish-bus';
import { PublishComposerForm } from '@/components/studio-composer-vault';
import { HeaderSelect } from '@/components/fans-ui';

type NavItem = {
    href: string;
    label: string;
    icon: typeof IconHome;
    accent?: boolean;
    badgeKey?: 'messages' | 'collabs';
};

const MOBILE_DOCK_ITEMS: NavItem[] = [
    { href: '/', label: 'Inicio', icon: IconHome },
    { href: '/explorar', label: 'Explorar', icon: IconCompass },
    { href: '#publish', label: 'Publicar', icon: IconPlus, accent: true },
    { href: '/mensajes', label: 'Mensajes', icon: IconMessageCircle, badgeKey: 'messages' },
    { href: '/studio', label: 'Estudio', icon: IconLayoutDashboard, badgeKey: 'collabs' },
];

const DESKTOP_RAIL_ITEMS: NavItem[] = [
    { href: '/', label: 'Inicio', icon: IconHome },
    { href: '/explorar', label: 'Explorar', icon: IconCompass },
    { href: '/live', label: 'En vivo', icon: IconLivePhoto },
    { href: '/mensajes', label: 'Mensajes', icon: IconMessageCircle, badgeKey: 'messages' },
    { href: '/actividad', label: 'Mi actividad', icon: IconActivity },
    { href: '/studio', label: 'Estudio', icon: IconLayoutDashboard, badgeKey: 'collabs' },
    { href: '/cuenta', label: 'Mi cuenta', icon: IconUser },
];

type DevDemoAccount = {
    id: string;
    name: string;
    email: string;
    role: string;
    handle: string | null;
    creatorKind: string;
};

export function FansShell({
    children,
    currency,
    onCurrencyChange,
}: {
    children: React.ReactNode;
    currency: FansCurrencyCode;
    onCurrencyChange: (next: FansCurrencyCode) => void;
}) {
    const router = useRouter();
    const pathname = usePathname();
    const { user, openAuth, logout } = useAuth();
    const [menuOpen, setMenuOpen] = useState(false);
    const [notifOpen, setNotifOpen] = useState(false);
    const [notifications, setNotifications] = useState<FansNotification[]>([]);
    const [unreadNotifications, setUnreadNotifications] = useState(0);
    const [unreadMessages, setUnreadMessages] = useState(0);
    const [pendingCollabs, setPendingCollabs] = useState(0);
    const [devAccounts, setDevAccounts] = useState<DevDemoAccount[]>([]);
    const [switching, setSwitching] = useState(false);
    const [creatorOverview, setCreatorOverview] = useState<any>(null);
    const [publishModalOpen, setPublishModalOpen] = useState(false);
    const [publishModalNotice, setPublishModalNotice] = useState<string | null>(null);
    const [globalToast, setGlobalToast] = useState<string | null>(null);
    const [, setFxSynced] = useState(false);

    useEffect(() => {
        let active = true;
        void loadLiveFansFxRates().then((updated) => {
            if (active && updated) setFxSynced(true);
        });
        return () => { active = false; };
    }, []);

    // Devuelve el perfil activo para que quien la llame sepa si ya existe (p. ej. recién creado en el Estudio).
    const loadCreatorOverview = useCallback(async (profileId?: string): Promise<any | null> => {
        if (!user) {
            setCreatorOverview(null);
            setCachedCreatorProfile(null);
            return null;
        }
        const qs = profileId ? `?profileId=${encodeURIComponent(profileId)}` : '';
        const res = await fansFetch<any>(`/api/fans/studio/overview${qs}`);
        if (res.ok) {
            setCreatorOverview(res);
            const profile = res.activeProfile;
            const role = (profile?.studioRole ?? res.studioRole ?? 'owner') as string;
            const canEdit = Boolean(profile && ['owner', 'manager', 'editor'].includes(role));
            setCachedCreatorProfile(canEdit ? {
                id: profile.id,
                handle: profile.handle,
                displayName: profile.displayName,
                avatarUrl: profile.avatarUrl,
                studioRole: role,
            } : null);
            return profile ?? null;
        }
        return null;
    }, [user]);

    const loadNotifications = useCallback(async () => {
        if (!user) return;
        const res = await fansFetch<{
            notifications?: FansNotification[];
            unreadNotifications?: number;
            unreadMessages?: number;
            pendingCollabs?: number;
        }>('/api/fans/notifications');
        if (res.ok) {
            setNotifications(res.notifications ?? []);
            setUnreadNotifications(res.unreadNotifications ?? 0);
            setUnreadMessages(res.unreadMessages ?? 0);
            setPendingCollabs(res.pendingCollabs ?? 0);
        }
    }, [user]);

    useEffect(() => {
        void loadCreatorOverview();
    }, [loadCreatorOverview]);

    useEffect(() => {
        const onOpenPublish = (ev: Event) => {
            const detail = (ev as CustomEvent<{ profileId?: string }>).detail;
            if (!user) {
                openAuth('login');
                return;
            }
            const current = creatorOverview?.activeProfile ?? null;
            if (!current || (detail?.profileId && detail.profileId !== current.id)) {
                // El perfil pudo crearse después de la última carga: recargar antes de decidir.
                void loadCreatorOverview(detail?.profileId).then((profile) => {
                    if (!profile) {
                        router.push('/studio');
                        return;
                    }
                    setPublishModalNotice(null);
                    setPublishModalOpen(true);
                });
                return;
            }
            setPublishModalNotice(null);
            setPublishModalOpen(true);
        };
        const onPostCreated = () => {
            void loadCreatorOverview();
        };
        window.addEventListener(OPEN_PUBLISH_EVENT, onOpenPublish);
        window.addEventListener(POST_CREATED_EVENT, onPostCreated);
        return () => {
            window.removeEventListener(OPEN_PUBLISH_EVENT, onOpenPublish);
            window.removeEventListener(POST_CREATED_EVENT, onPostCreated);
        };
    }, [user, openAuth, router, creatorOverview, loadCreatorOverview]);

    useEffect(() => {
        if (!publishModalOpen) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setPublishModalOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [publishModalOpen]);

    useEffect(() => {
        if (!globalToast) return;
        const timer = window.setTimeout(() => setGlobalToast(null), 4000);
        return () => window.clearTimeout(timer);
    }, [globalToast]);

    useEffect(() => {
        void fansFetch<{ enabled?: boolean; accounts?: DevDemoAccount[] }>('/api/fans/dev/accounts')
            .then((res) => {
                if (res.ok && res.enabled && res.accounts) {
                    setDevAccounts(res.accounts);
                }
            });
    }, []);

    useEffect(() => {
        if (!user) return;
        void loadNotifications();
        const es = new EventSource('/api/fans/stream/notifications', { withCredentials: true });
        es.onmessage = (event) => {
            try {
                const payload = JSON.parse(event.data);
                if (payload?.type === 'notification') {
                    void loadNotifications();
                }
            } catch {
                // Ignore parse error
            }
        };
        return () => es.close();
    }, [user, loadNotifications]);

    async function handleMarkAllRead() {
        await fansFetch('/api/fans/notifications/read-all', { method: 'POST' });
        setUnreadNotifications(0);
        setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    }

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

    const activeCreator = creatorOverview?.activeProfile ?? null;
    const creatorRole = (activeCreator?.studioRole ?? creatorOverview?.studioRole ?? 'owner') as string;
    const canQuickPublish = Boolean(activeCreator && ['owner', 'manager', 'editor'].includes(creatorRole));
    // Agencia: gestiona más de un perfil (o tiene plan Estudio) como titular o manager.
    const isAgencyUser = Boolean(
        activeCreator
        && (creatorOverview?.profiles ?? []).some((p: any) => p.studioRole === 'owner' || p.studioRole === 'manager')
        && ((creatorOverview?.profiles?.length ?? 0) > 1 || creatorOverview?.studioCoverage?.active || activeCreator.saasPlan === 'studio'),
    );

    const isNavActive = (href: string) => {
        if (href === '/') return pathname === '/';
        if (href === '/explorar') return pathname.startsWith('/explorar');
        if (href === '/actividad') return pathname.startsWith('/actividad') || pathname.startsWith('/biblioteca');
        if (href === '#publish') return publishModalOpen;
        return pathname.startsWith(href);
    };

    // Misma lógica que el evento global (recarga el perfil si aún no lo tenemos).
    const handleTriggerPublish = () => openPublishModal();

    const badgeFor = (key?: 'messages' | 'collabs') => {
        if (key === 'messages') return unreadMessages;
        if (key === 'collabs') return pendingCollabs;
        return 0;
    };

    return (
        <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg)', color: 'var(--fg)' }}>
            {/* Top sticky mobile-first bar */}
            <header
                className="sticky top-0 z-40 h-14 border-b backdrop-blur-md"
                style={{ borderColor: 'var(--border)', background: 'color-mix(in srgb, var(--surface) 88%, transparent)' }}
            >
                <div className="mx-auto flex h-full max-w-6xl items-center justify-between px-3 sm:px-5 gap-2">
                    <div className="flex items-center gap-3">
                        <Link href="/" className="flex items-center gap-2">
                            <BrandLogo appId="simplefans" variant="default" size="sm" />
                        </Link>
                    </div>

                    <div className="flex items-center gap-1.5 sm:gap-2">
                        {canQuickPublish ? (
                            <button
                                type="button"
                                onClick={handleTriggerPublish}
                                className="hidden md:inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-bold transition hover:opacity-90 cursor-pointer"
                                style={{
                                    background: 'var(--accent)',
                                    color: 'var(--accent-contrast)',
                                }}
                            >
                                <IconPlus size={14} strokeWidth={2.4} />
                                <span>Publicar</span>
                            </button>
                        ) : null}

                        {devAccounts.length > 0 ? (
                            <HeaderSelect
                                wrapperClassName="hidden lg:inline-flex"
                                aria-label="Cambio rápido usuario demo (dev)"
                                disabled={switching}
                                value={user?.id ?? ''}
                                onChange={(e) => void handleDevSwitch(e.target.value)}
                                className="max-w-[160px] text-[11px] font-semibold"
                                title="Selector local rápido para probar roles"
                            >
                                <option value="">⚡ Visitante</option>
                                {devAccounts.map((acc) => (
                                    <option key={acc.id} value={acc.id}>
                                        ⚡ {acc.handle ? `@${acc.handle}` : acc.name}
                                    </option>
                                ))}
                            </HeaderSelect>
                        ) : null}

                        {/* Con sesión iniciada, en móvil la moneda y el tema viven en el menú de la cuenta. */}
                        <HeaderSelect
                            wrapperClassName={user ? 'hidden sm:inline-flex' : 'inline-flex'}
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

                        <span className={user ? 'hidden sm:inline-flex' : 'inline-flex'}>
                            <ThemeToggleButton
                                variant="plain"
                                SunIcon={IconSun}
                                MoonIcon={IconMoon}
                                className="h-8 w-8 rounded-full border border-(--border) bg-(--surface) transition hover:opacity-80"
                            />
                        </span>

                        {user ? (
                            <div className="relative">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setMenuOpen(false);
                                        setNotifOpen((o) => !o);
                                    }}
                                    className="relative h-8 w-8 rounded-lg border border-(--border) bg-(--surface) inline-flex items-center justify-center transition hover:opacity-80"
                                    aria-label="Notificaciones"
                                >
                                    <IconBell size={16} />
                                    {unreadNotifications > 0 ? (
                                        <span className="absolute -top-1 -right-1 min-w-[16px] h-4 rounded-full px-1 text-[10px] font-extrabold bg-rose-600 text-white flex items-center justify-center">
                                            {unreadNotifications > 9 ? '9+' : unreadNotifications}
                                        </span>
                                    ) : null}
                                </button>
                                {notifOpen ? (
                                    <div className="absolute right-0 mt-1.5 w-80 rounded-2xl border border-(--border) bg-(--surface) p-2.5 shadow-2xl z-50 space-y-2">
                                        <div className="flex items-center justify-between px-1">
                                            <span className="text-xs font-extrabold">Notificaciones</span>
                                            {unreadNotifications > 0 ? (
                                                <button
                                                    type="button"
                                                    onClick={() => void handleMarkAllRead()}
                                                    className="text-[11px] font-semibold hover:underline"
                                                    style={{ color: 'var(--accent)' }}
                                                >
                                                    Marcar leídas
                                                </button>
                                            ) : null}
                                        </div>
                                        <div className="max-h-72 overflow-y-auto space-y-1.5">
                                            {notifications.length === 0 ? (
                                                <p className="py-4 text-center text-xs" style={{ color: 'var(--fg-muted)' }}>
                                                    Sin notificaciones recientes.
                                                </p>
                                            ) : notifications.map((n) => (
                                                <Link
                                                    key={n.id}
                                                    href={n.href || '/'}
                                                    onClick={() => setNotifOpen(false)}
                                                    className="block rounded-xl p-2 text-xs transition hover:opacity-90"
                                                    style={{
                                                        background: n.isRead ? 'var(--bg)' : 'var(--accent-subtle)',
                                                    }}
                                                >
                                                    <div className="font-bold line-clamp-1">{n.title}</div>
                                                    {n.body ? (
                                                        <div className="text-[11px] line-clamp-2 mt-0.5" style={{ color: 'var(--fg-muted)' }}>
                                                            {n.body}
                                                        </div>
                                                    ) : null}
                                                </Link>
                                            ))}
                                        </div>
                                    </div>
                                ) : null}
                            </div>
                        ) : null}

                        {user ? (() => {
                            const headerAvatarUrl = resolveAccountAvatarUrl(user.avatar);
                            return (
                            <div className="relative">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setNotifOpen(false);
                                        setMenuOpen((o) => !o);
                                    }}
                                    aria-label="Menú de la cuenta"
                                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-(--border) bg-(--surface) px-1.5 sm:px-2.5 text-xs font-semibold"
                                >
                                    {headerAvatarUrl ? (
                                        <img
                                            src={headerAvatarUrl}
                                            alt={user.name}
                                            className="h-5 w-5 rounded-full object-cover shrink-0"
                                        />
                                    ) : (
                                        <IconUser size={14} style={{ color: 'var(--accent)' }} />
                                    )}
                                    <span className="hidden sm:inline max-w-[92px] truncate">{user.name.split(' ')[0]}</span>
                                </button>
                                {menuOpen ? (
                                    <div
                                        className="absolute right-0 mt-1.5 w-56 rounded-xl border border-(--border) bg-(--surface) p-1.5 shadow-xl z-50"
                                    >
                                        <div className="px-2.5 py-1.5 text-[11px] truncate" style={{ color: 'var(--fg-muted)' }}>
                                            {user.email}
                                        </div>
                                        <Link href="/cuenta" onClick={() => setMenuOpen(false)} className="block rounded-lg px-2.5 py-1.5 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5">
                                            Mi cuenta
                                        </Link>
                                        <Link href="/cuenta?tab=security" onClick={() => setMenuOpen(false)} className="block rounded-lg px-2.5 py-1.5 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5">
                                            Seguridad
                                        </Link>
                                        {activeCreator && ['owner', 'manager', 'accounting'].includes(creatorRole) ? (
                                            <>
                                                <Link href="/studio?tab=payouts" onClick={() => setMenuOpen(false)} className="block rounded-lg px-2.5 py-1.5 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5">
                                                    Finanzas y cobros
                                                </Link>
                                                <Link href="/cuenta?tab=plan" onClick={() => setMenuOpen(false)} className="block rounded-lg px-2.5 py-1.5 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5">
                                                    Mi plan SimpleFans
                                                </Link>
                                            </>
                                        ) : null}
                                        <div className="my-1 border-t border-(--border)" />
                                        {isAgencyUser ? (
                                            <Link href="/agencia" onClick={() => setMenuOpen(false)} className="block rounded-lg px-2.5 py-1.5 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5">
                                                Mi agencia
                                            </Link>
                                        ) : null}
                                        <Link href="/studio" onClick={() => setMenuOpen(false)} className="block rounded-lg px-2.5 py-1.5 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5">
                                            {activeCreator ? 'Estudio de creador' : 'Conviértete en creador'}
                                        </Link>
                                        <Link href="/actividad" onClick={() => setMenuOpen(false)} className="block rounded-lg px-2.5 py-1.5 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5">
                                            Mi actividad
                                        </Link>
                                        <Link href="/mensajes" onClick={() => setMenuOpen(false)} className="block rounded-lg px-2.5 py-1.5 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5">
                                            Mensajes privados
                                        </Link>
                                        <div className="mt-1 pt-1.5 border-t border-(--border) px-2.5 pb-1 flex flex-wrap gap-x-2.5 gap-y-1 text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                                            <Link href="/terminos" onClick={() => setMenuOpen(false)} className="hover:underline">Términos</Link>
                                            <Link href="/privacidad" onClick={() => setMenuOpen(false)} className="hover:underline">Privacidad</Link>
                                            <Link href="/contenido" onClick={() => setMenuOpen(false)} className="hover:underline">Contenido</Link>
                                            <Link href="/denuncias" onClick={() => setMenuOpen(false)} className="hover:underline">Denuncias</Link>
                                        </div>
                                        <div className="sm:hidden mt-1 pt-1 border-t border-(--border) px-2.5 py-1.5 flex items-center justify-between gap-2">
                                            <span className="text-xs font-medium">Moneda</span>
                                            <select
                                                aria-label="Moneda de visualización"
                                                value={currency}
                                                onChange={(e) => onCurrencyChange(e.target.value as FansCurrencyCode)}
                                                className="h-8 rounded-lg border border-(--border) bg-(--bg) px-2 text-[11px] font-semibold"
                                            >
                                                {Object.values(FANS_CURRENCY_RATES).map((c) => (
                                                    <option key={c.code} value={c.code}>
                                                        {c.label}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        <div className="sm:hidden px-2.5 py-1 flex items-center justify-between gap-2">
                                            <span className="text-xs font-medium">Tema</span>
                                            <ThemeToggleButton
                                                variant="plain"
                                                SunIcon={IconSun}
                                                MoonIcon={IconMoon}
                                                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-(--border) bg-(--bg) transition hover:opacity-80"
                                            />
                                        </div>
                                        {devAccounts.length > 0 ? (
                                            <div className="lg:hidden mt-1 pt-1 border-t border-(--border) px-2 py-1">
                                                <select
                                                    value={user.id}
                                                    onChange={(e) => void handleDevSwitch(e.target.value)}
                                                    className="w-full h-8 rounded-lg border border-(--border) bg-(--bg) px-2 text-[11px] font-semibold"
                                                >
                                                    {devAccounts.map((acc) => (
                                                        <option key={acc.id} value={acc.id}>
                                                            ⚡ {acc.handle ? `@${acc.handle}` : acc.name}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                        ) : null}
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setMenuOpen(false);
                                                void logout();
                                            }}
                                            className="w-full text-left rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-500 hover:bg-rose-500/10"
                                        >
                                            Cerrar sesión
                                        </button>
                                    </div>
                                ) : null}
                            </div>
                            );
                        })() : (
                            <div className="flex items-center gap-1.5">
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
                                    onClick={() => openAuth('login')}
                                    className="inline-flex h-8 shrink-0 whitespace-nowrap items-center rounded-full px-3 sm:px-3.5 text-xs font-semibold transition"
                                    style={{ background: 'var(--fans-ink)', color: 'var(--fans-ink-contrast)' }}
                                >
                                    <span className="sm:hidden">Entrar</span>
                                    <span className="hidden sm:inline">Entrar / Crear cuenta</span>
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </header>

            {/* Body with Desktop Sidebar Rail + Center Social Feed */}
            <div className="mx-auto flex w-full max-w-6xl flex-1 gap-6 px-0 sm:px-5 pb-20 md:pb-8">
                <aside className="hidden md:flex w-60 shrink-0 flex-col gap-1.5 pt-5 sticky top-14 h-[calc(100vh-3.5rem)]">
                    {DESKTOP_RAIL_ITEMS.flatMap((item): NavItem[] => (
                        item.href === '/studio' && isAgencyUser
                            ? [{ href: '/agencia', label: 'Agencia', icon: IconBuildingStore }, item]
                            : [item]
                    )).map((item) => {
                        const isCreatorEntry = item.href === '/studio';
                        const showBecomeCreator = isCreatorEntry && (!user || (creatorOverview !== null && !activeCreator));
                        const Icon = showBecomeCreator ? IconSparkles : item.icon;
                        const label = showBecomeCreator ? 'Conviértete en creador' : item.label;
                        const active = isNavActive(item.href);
                        const count = badgeFor(item.badgeKey);
                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                className="relative flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition hover:bg-(--bg-subtle)"
                                style={{
                                    background: active ? 'var(--bg-subtle)' : 'transparent',
                                    color: active ? 'var(--fg)' : 'var(--fg-secondary)',
                                    fontWeight: active ? 700 : 600,
                                }}
                            >
                                {active ? (
                                    <span
                                        className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full"
                                        style={{ background: 'var(--accent)' }}
                                        aria-hidden="true"
                                    />
                                ) : null}
                                <span className="flex items-center gap-3 min-w-0">
                                    <Icon
                                        size={18}
                                        strokeWidth={active ? 2.2 : 1.9}
                                        style={{ color: active ? 'var(--accent)' : undefined }}
                                    />
                                    <span className="truncate">{label}</span>
                                </span>
                                {count > 0 ? (
                                    <span className="shrink-0 rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                                        {count > 99 ? '99+' : count}
                                    </span>
                                ) : null}
                            </Link>
                        );
                    })}
                </aside>

                <main className="min-w-0 flex-1">{children}</main>
            </div>

            {/* Mobile-First Thumb Bottom Navigation Dock */}
            <nav
                aria-label="Navegación principal móvil"
                className="fixed bottom-0 inset-x-0 z-40 flex md:hidden h-16 items-center justify-around border-t px-1 backdrop-blur-md"
                style={{
                    borderColor: 'var(--border)',
                    background: 'color-mix(in srgb, var(--surface) 92%, transparent)',
                    paddingBottom: 'env(safe-area-inset-bottom, 0px)',
                }}
            >
                {MOBILE_DOCK_ITEMS.map((item): NavItem => (
                    // Para fans el botón central de publicar no aplica: lo reemplazamos por sus suscripciones.
                    item.accent && !canQuickPublish
                        ? { href: '/actividad', label: 'Suscripciones', icon: IconUserHeart }
                        : item
                )).map((item) => {
                    const isCreatorEntry = item.href === '/studio';
                    const showBecomeCreator = isCreatorEntry && (!user || (creatorOverview !== null && !activeCreator));
                    const Icon = showBecomeCreator ? IconSparkles : item.icon;
                    const label = showBecomeCreator ? 'Ser creador' : item.label;
                    const active = isNavActive(item.href);
                    if (item.accent) {
                        return (
                            <button
                                key={item.href}
                                type="button"
                                onClick={handleTriggerPublish}
                                className="flex h-11 w-12 items-center justify-center rounded-2xl shadow-md transition active:scale-95"
                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                aria-label={label}
                            >
                                <Icon size={22} strokeWidth={2.4} />
                            </button>
                        );
                    }
                    return (
                        <Link
                            key={item.href}
                            href={item.href === '/actividad' ? '/actividad?section=subs' : item.href}
                            className="relative flex flex-col items-center justify-center gap-0.5 px-2 py-1 text-[11px] font-medium"
                            style={{ color: active ? 'var(--accent)' : 'var(--fg-muted)' }}
                        >
                            <Icon size={20} strokeWidth={active ? 2.3 : 1.8} />
                            {badgeFor(item.badgeKey) > 0 ? (
                                <span className="absolute top-0.5 right-1.5 min-w-[15px] h-3.5 rounded-full bg-rose-600 px-1 text-[9px] font-extrabold text-white flex items-center justify-center">
                                    {badgeFor(item.badgeKey)}
                                </span>
                            ) : null}
                            <span>{label}</span>
                        </Link>
                    );
                })}
            </nav>

            {/* Global + Publicar Modal */}
            {publishModalOpen && activeCreator ? (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto"
                    onClick={() => setPublishModalOpen(false)}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="Nueva publicación"
                        className="w-full max-w-2xl rounded-3xl border shadow-2xl overflow-hidden my-auto"
                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b" style={{ borderColor: 'var(--border)' }}>
                            <span className="text-sm font-extrabold">Nueva publicación</span>
                            <button
                                type="button"
                                onClick={() => setPublishModalOpen(false)}
                                aria-label="Cerrar"
                                className="h-8 w-8 rounded-full border inline-flex items-center justify-center hover:opacity-80"
                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                            >
                                <IconX size={16} />
                            </button>
                        </div>
                        {publishModalNotice ? (
                            <div
                                className="mx-4 sm:mx-5 mt-3 rounded-2xl border px-3.5 py-2 text-xs font-semibold flex items-center justify-between"
                                style={{ borderColor: 'var(--accent)', background: 'var(--accent-subtle)', color: 'var(--accent)' }}
                            >
                                <span>{publishModalNotice}</span>
                                <button type="button" onClick={() => setPublishModalNotice(null)}>Cerrar</button>
                            </div>
                        ) : null}
                        {activeCreator.billingState?.effectiveStatus === 'pending_verification' ? (
                            // La API no deja publicar hasta aprobar la identidad: avisarlo antes de que escriban el post.
                            <div className="px-5 py-6 sm:px-6 space-y-4">
                                <div className="flex items-start gap-3">
                                    <span className="h-10 w-10 shrink-0 rounded-2xl inline-flex items-center justify-center" style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}>
                                        <IconShieldCheck size={20} />
                                    </span>
                                    <div className="space-y-1">
                                        <div className="text-sm font-extrabold">Verifica tu identidad para empezar a publicar</div>
                                        <p className="text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                                            Por seguridad de tus fans, cada creador verifica su identidad (documento y selfie) antes de su primera
                                            publicación. Al aprobarse empiezan tus 14 días gratis y tu perfil aparece en Explorar.
                                        </p>
                                    </div>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    <Link
                                        href="/cuenta?tab=verification"
                                        onClick={() => setPublishModalOpen(false)}
                                        className="h-10 rounded-full px-5 text-xs font-bold inline-flex items-center"
                                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                    >
                                        Verificar mi identidad
                                    </Link>
                                    <Link
                                        href="/studio?tab=page"
                                        onClick={() => setPublishModalOpen(false)}
                                        className="h-10 rounded-full border px-5 text-xs font-semibold inline-flex items-center"
                                        style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                    >
                                        Mientras tanto, arma tu página
                                    </Link>
                                </div>
                            </div>
                        ) : (
                        <PublishComposerForm
                            borderless
                            profile={activeCreator}
                            profiles={creatorOverview?.profiles ?? []}
                            onSelectProfileId={(id) => void loadCreatorOverview(id)}
                            tiers={creatorOverview?.tiers ?? []}
                            vaultItems={creatorOverview?.vaultItems ?? []}
                            storageUsedBytes={creatorOverview?.studioCoverage?.active ? creatorOverview.studioCoverage.sharedStorageUsedBytes : activeCreator.vaultUsedBytes}
                            storageQuotaBytes={creatorOverview?.studioCoverage?.active ? creatorOverview.studioCoverage.sharedStorageQuotaBytes : activeCreator.storageQuotaBytes}
                            onNotice={setPublishModalNotice}
                            onSuccess={(msg) => {
                                setPublishModalOpen(false);
                                setGlobalToast(msg);
                                notifyPostPublished();
                            }}
                        />
                        )}
                    </div>
                </div>
            ) : null}

            {/* Global Toast */}
            {globalToast ? (
                <div
                    className="fixed bottom-20 md:bottom-6 right-4 z-50 rounded-2xl border px-4 py-2.5 text-xs font-bold shadow-xl flex items-center gap-3"
                    style={{ borderColor: 'var(--accent)', background: 'var(--surface)', color: 'var(--accent)' }}
                >
                    <span>{globalToast}</span>
                    <button type="button" onClick={() => setGlobalToast(null)} aria-label="Cerrar aviso">
                        <IconX size={14} />
                    </button>
                </div>
            ) : null}
        </div>
    );
}
