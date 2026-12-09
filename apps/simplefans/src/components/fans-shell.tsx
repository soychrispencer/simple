'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
    IconActivity,
    IconBell,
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
    IconLogout,
    IconX,
    IconBuildingStore,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { BrandLogo } from '@simple/ui/brand';
import {
    PanelBottomNav as SharedPanelBottomNav,
    PanelButton,
    PanelShell,
    openPanelMobileMenu,
    type PanelShellProps,
} from '@simple/ui/panel';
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

const PUBLISH_HREF = '#publish';

/** En la barra del celular, «Publicar» abre el formulario en vez de navegar. */
function FansBottomNavLink({
    href,
    className,
    children,
    'aria-current': ariaCurrent,
}: {
    href: string;
    className?: string;
    'aria-current'?: 'page' | undefined;
    children: ReactNode;
}) {
    if (href === PUBLISH_HREF) {
        return (
            <button type="button" className={className} onClick={() => openPublishModal()} aria-label="Publicar">
                {children}
            </button>
        );
    }
    return (
        <Link href={href} className={className} aria-current={ariaCurrent}>
            {children}
        </Link>
    );
}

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
        return pathname.startsWith(href);
    };

    // Misma lógica que el evento global (recarga el perfil si aún no lo tenemos).
    const handleTriggerPublish = () => openPublishModal();

    const userName = user?.name?.trim() || 'Visitante';
    const roleLabel = !user ? 'Visitante' : activeCreator ? 'Creador' : 'Fan';
    const showBecomeCreator = !user || (creatorOverview !== null && !activeCreator);
    const countBadge = (count: number) => (count > 0 ? (count > 99 ? '99+' : String(count)) : undefined);

    const navItems: PanelShellProps['navItems'] = [
        { href: '/', label: 'Inicio', icon: IconHome },
        { href: '/explorar', label: 'Explorar', icon: IconCompass },
        { href: '/live', label: 'En vivo', icon: IconLivePhoto },
        { href: '/mensajes', label: 'Mensajes', icon: IconMessageCircle, badge: countBadge(unreadMessages) },
        { href: '/actividad', label: 'Mi actividad', icon: IconActivity },
        ...(isAgencyUser ? [{ href: '/agencia', label: 'Agencia', icon: IconBuildingStore, section: 'Creador' }] : []),
        {
            href: '/studio',
            label: showBecomeCreator ? 'Hazte creador' : 'Estudio',
            icon: showBecomeCreator ? IconSparkles : IconLayoutDashboard,
            badge: countBadge(pendingCollabs),
            section: 'Creador',
        },
    ];
    const activeHref = navItems.find((item) => isNavActive(item.href))?.href ?? null;
    // Estudio, cuenta y agencia son trabajo: panel completo como SimpleAgenda. El resto es el lado social: menú liviano.
    const isWorkspace = ['/studio', '/cuenta', '/agencia'].some((href) => pathname.startsWith(href));
    // Lado social: encabezado, menú, feed y columna derecha en un mismo bloque centrado (como una red social).
    const frameClass = isWorkspace ? 'container-app' : 'mx-auto w-full max-w-7xl px-4 sm:px-6';

    const bottomNavItems = [
        { href: '/', label: 'Inicio', icon: IconHome, active: isNavActive('/') },
        { href: '/explorar', label: 'Explorar', icon: IconCompass, active: isNavActive('/explorar') },
        canQuickPublish
            ? { href: PUBLISH_HREF, label: 'Publicar', icon: IconPlus, active: publishModalOpen, highlight: true }
            : user
              ? { href: '/actividad?section=subs', label: 'Suscritos', icon: IconUserHeart, active: isNavActive('/actividad') }
              : { href: '/live', label: 'En vivo', icon: IconLivePhoto, active: isNavActive('/live') },
        { href: '/mensajes', label: 'Mensajes', icon: IconMessageCircle, active: isNavActive('/mensajes') },
    ];
    const bottomNavHrefs = ['/', '/explorar', '/mensajes', ...(canQuickPublish ? [] : [user ? '/actividad' : '/live'])];
    const moreActive = !bottomNavHrefs.some((href) => isNavActive(href));

    const guestAccountSlot = (
        <div className="grid gap-2">
            <PanelButton variant="secondary" className="h-10 w-full text-sm" onClick={() => openAuth('login')}>
                Entrar
            </PanelButton>
            <PanelButton variant="primary" className="h-10 w-full text-sm" onClick={() => openAuth('register')}>
                Crear cuenta
            </PanelButton>
        </div>
    );

    const menuLinkClass = 'flex items-center rounded-card px-2.5 py-2 text-sm transition-colors hover:bg-(--bg-subtle)';

    return (
        <div className="flex min-h-screen flex-col" style={{ background: 'var(--bg)', color: 'var(--fg)' }}>
            <header
                className="marketplace-header"
                style={{
                    borderBottom: '1px solid var(--border)',
                    background: 'color-mix(in srgb, var(--bg) 88%, transparent)',
                    backdropFilter: 'blur(12px)',
                    WebkitBackdropFilter: 'blur(12px)',
                }}
            >
                <div className={`${frameClass} flex min-h-[4.25rem] items-center justify-between gap-3 py-2 md:min-h-[4.5rem]`}>
                    <Link href="/" className="flex shrink-0 items-center gap-2">
                        <span className="sm:hidden"><BrandLogo appId="simplefans" size="sm" /></span>
                        <span className="hidden sm:inline-flex"><BrandLogo appId="simplefans" /></span>
                    </Link>

                    <div className="flex items-center gap-2">
                        {devAccounts.length > 0 ? (
                            <HeaderSelect
                                wrapperClassName="hidden lg:inline-flex"
                                aria-label="Cambio rápido usuario demo (dev)"
                                disabled={switching}
                                value={user?.id ?? ''}
                                onChange={(e) => void handleDevSwitch(e.target.value)}
                                className="max-w-[160px]"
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

                        {/* Con sesión iniciada, en el celular la moneda y el tema viven en el menú de la cuenta. */}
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

                        {user ? (
                            <div className="relative">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setMenuOpen(false);
                                        setNotifOpen((o) => !o);
                                    }}
                                    className="header-icon-chip relative"
                                    aria-label="Notificaciones"
                                    aria-expanded={notifOpen}
                                >
                                    <IconBell size={16} />
                                    {unreadNotifications > 0 ? (
                                        <span
                                            className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-semibold"
                                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                        >
                                            {unreadNotifications > 9 ? '9+' : unreadNotifications}
                                        </span>
                                    ) : null}
                                </button>
                                {notifOpen ? (
                                    <div
                                        className="absolute right-0 z-[60] mt-2.5 w-[min(380px,calc(100vw-1.5rem))] rounded-card border p-3"
                                        style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-md)' }}
                                    >
                                        <div className="mb-2 flex items-center justify-between gap-3 px-1 py-1">
                                            <p className="text-sm font-semibold">Notificaciones</p>
                                            <span className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                                                {unreadNotifications} sin leer
                                            </span>
                                        </div>
                                        <div className="max-h-[min(65dvh,28rem)] space-y-1.5 overflow-y-auto">
                                            {notifications.length === 0 ? (
                                                <div className="rounded-lg px-3 py-5 text-sm" style={{ color: 'var(--fg-muted)' }}>
                                                    Sin novedades por ahora.
                                                </div>
                                            ) : notifications.map((n) => (
                                                <Link
                                                    key={n.id}
                                                    href={n.href || '/'}
                                                    onClick={() => setNotifOpen(false)}
                                                    className="block rounded-card px-3 py-2.5 transition-colors hover:bg-(--bg-subtle)"
                                                    style={{ background: n.isRead ? 'transparent' : 'var(--accent-soft)' }}
                                                >
                                                    <p className="line-clamp-1 text-sm font-medium">{n.title}</p>
                                                    {n.body ? (
                                                        <p className="mt-0.5 line-clamp-2 text-xs" style={{ color: 'var(--fg-muted)' }}>
                                                            {n.body}
                                                        </p>
                                                    ) : null}
                                                </Link>
                                            ))}
                                        </div>
                                        {unreadNotifications > 0 ? (
                                            <div className="mt-2 border-t pt-2" style={{ borderColor: 'var(--border)' }}>
                                                <button
                                                    type="button"
                                                    onClick={() => void handleMarkAllRead()}
                                                    className="w-full rounded-lg px-3 py-2.5 text-left text-xs font-semibold transition-colors hover:bg-(--bg-subtle)"
                                                    style={{ color: 'var(--fg-secondary)' }}
                                                >
                                                    Marcar todas como leídas
                                                </button>
                                            </div>
                                        ) : null}
                                    </div>
                                ) : null}
                            </div>
                        ) : null}

                        <span className="hidden sm:inline-flex">
                            <ThemeToggleButton variant="plain" SunIcon={IconSun} MoonIcon={IconMoon} className="header-icon-chip" />
                        </span>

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
                                    aria-expanded={menuOpen}
                                    className="header-icon-chip overflow-hidden"
                                >
                                    {headerAvatarUrl ? (
                                        <img src={headerAvatarUrl} alt="" className="h-full w-full object-cover" />
                                    ) : (
                                        <span className="text-sm font-semibold" style={{ color: 'var(--fg)' }}>
                                            {userName.charAt(0).toUpperCase()}
                                        </span>
                                    )}
                                </button>
                                {menuOpen ? (
                                    <div
                                        className="absolute right-0 z-[60] mt-2.5 w-[min(290px,calc(100vw-1rem))] rounded-card border p-2"
                                        style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-md)' }}
                                    >
                                        <div className="mb-1 rounded-lg px-2.5 py-2" style={{ background: 'var(--bg-subtle)' }}>
                                            <p className="truncate text-sm font-medium">{userName}</p>
                                            <p className="truncate text-xs" style={{ color: 'var(--fg-muted)' }}>{user.email}</p>
                                        </div>
                                        <nav className="space-y-0.5" aria-label="Tu cuenta" style={{ color: 'var(--fg-secondary)' }}>
                                            <Link href="/cuenta" onClick={() => setMenuOpen(false)} className={menuLinkClass}>Mi cuenta</Link>
                                            <Link href="/cuenta?tab=security" onClick={() => setMenuOpen(false)} className={menuLinkClass}>Seguridad</Link>
                                            {activeCreator && ['owner', 'manager', 'accounting'].includes(creatorRole) ? (
                                                <>
                                                    <Link href="/studio?tab=payouts" onClick={() => setMenuOpen(false)} className={menuLinkClass}>Finanzas y cobros</Link>
                                                    <Link href="/cuenta?tab=plan" onClick={() => setMenuOpen(false)} className={menuLinkClass}>Mi plan SimpleFans</Link>
                                                </>
                                            ) : null}
                                            <div className="my-1.5 border-t" style={{ borderColor: 'var(--border)' }} />
                                            {isAgencyUser ? (
                                                <Link href="/agencia" onClick={() => setMenuOpen(false)} className={menuLinkClass}>Mi agencia</Link>
                                            ) : null}
                                            <Link href="/studio" onClick={() => setMenuOpen(false)} className={menuLinkClass}>
                                                {activeCreator ? 'Estudio de creador' : 'Conviértete en creador'}
                                            </Link>
                                            <Link href="/actividad" onClick={() => setMenuOpen(false)} className={menuLinkClass}>Mi actividad</Link>
                                            <Link href="/mensajes" onClick={() => setMenuOpen(false)} className={menuLinkClass}>Mensajes privados</Link>
                                        </nav>
                                        <div className="sm:hidden mt-1.5 space-y-1 border-t pt-1.5" style={{ borderColor: 'var(--border)' }}>
                                            <div className="flex items-center justify-between gap-2 px-2.5 py-1">
                                                <span className="text-sm" style={{ color: 'var(--fg-secondary)' }}>Moneda</span>
                                                <HeaderSelect
                                                    aria-label="Moneda de visualización"
                                                    value={currency}
                                                    onChange={(e) => onCurrencyChange(e.target.value as FansCurrencyCode)}
                                                >
                                                    {Object.values(FANS_CURRENCY_RATES).map((c) => (
                                                        <option key={c.code} value={c.code}>
                                                            {c.label}
                                                        </option>
                                                    ))}
                                                </HeaderSelect>
                                            </div>
                                            <div className="flex items-center justify-between gap-2 px-2.5 py-1">
                                                <span className="text-sm" style={{ color: 'var(--fg-secondary)' }}>Tema</span>
                                                <ThemeToggleButton variant="plain" SunIcon={IconSun} MoonIcon={IconMoon} className="header-icon-chip" />
                                            </div>
                                        </div>
                                        {devAccounts.length > 0 ? (
                                            <div className="lg:hidden mt-1.5 border-t px-1 pt-1.5" style={{ borderColor: 'var(--border)' }}>
                                                <HeaderSelect
                                                    wrapperClassName="flex w-full"
                                                    aria-label="Cambio rápido usuario demo (dev)"
                                                    value={user.id}
                                                    onChange={(e) => void handleDevSwitch(e.target.value)}
                                                >
                                                    {devAccounts.map((acc) => (
                                                        <option key={acc.id} value={acc.id}>
                                                            ⚡ {acc.handle ? `@${acc.handle}` : acc.name}
                                                        </option>
                                                    ))}
                                                </HeaderSelect>
                                            </div>
                                        ) : null}
                                        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 border-t px-2.5 pb-1 pt-2 text-xs" style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}>
                                            <Link href="/terminos" onClick={() => setMenuOpen(false)} className="hover:underline">Términos</Link>
                                            <Link href="/privacidad" onClick={() => setMenuOpen(false)} className="hover:underline">Privacidad</Link>
                                            <Link href="/contenido" onClick={() => setMenuOpen(false)} className="hover:underline">Contenido</Link>
                                            <Link href="/denuncias" onClick={() => setMenuOpen(false)} className="hover:underline">Denuncias</Link>
                                        </div>
                                        <div className="mt-1.5 border-t pt-1.5" style={{ borderColor: 'var(--border)' }}>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setMenuOpen(false);
                                                    void logout();
                                                }}
                                                className="flex w-full items-center gap-2.5 rounded-card px-2.5 py-2 text-left text-sm transition-colors hover:bg-(--bg-subtle)"
                                                style={{ color: 'var(--fg-secondary)' }}
                                            >
                                                <IconLogout size={16} stroke={1.9} />
                                                Cerrar sesión
                                            </button>
                                        </div>
                                    </div>
                                ) : null}
                            </div>
                            );
                        })() : (
                            <div className="flex items-center gap-2">
                                {devAccounts.length > 0 ? (
                                    <PanelButton
                                        variant="secondary"
                                        size="sm"
                                        className="h-9 whitespace-nowrap px-3 text-sm lg:hidden!"
                                        onClick={() => void handleDevSwitch(devAccounts[0].id)}
                                    >
                                        ⚡ Demo
                                    </PanelButton>
                                ) : null}
                                <span className="hidden sm:inline-flex">
                                    <PanelButton variant="secondary" size="sm" className="h-9 px-4 text-sm header-login-button" onClick={() => openAuth('login')}>
                                        Entrar
                                    </PanelButton>
                                </span>
                                <PanelButton variant="primary" size="sm" className="h-9 whitespace-nowrap px-4 text-sm" onClick={() => openAuth('register')}>
                                    <span className="sm:hidden">Únete</span>
                                    <span className="hidden sm:inline">Crear cuenta</span>
                                </PanelButton>
                            </div>
                        )}

                        {canQuickPublish ? (
                            <span className="hidden lg:inline-flex">
                                <PanelButton variant="primary" size="sm" className="h-9 px-4 text-sm" onClick={handleTriggerPublish}>
                                    <IconPlus size={13} /> Publicar
                                </PanelButton>
                            </span>
                        ) : null}
                    </div>
                </div>
            </header>

            <div className={isWorkspace ? 'w-full' : frameClass}>
            <PanelShell
                navItems={navItems}
                user={{ name: userName, role: roleLabel, avatar: user?.avatar }}
                roleLabel={roleLabel}
                collapsedStorageKey="simplefans:panel:collapsed"
                accountHref={user ? '/cuenta' : null}
                accountLabel="Tu cuenta"
                accountSlot={user ? undefined : guestAccountSlot}
                mobileDrawerTitle="Menú"
                showVerificationBanner={false}
                activeHref={activeHref}
                sidebarVariant={isWorkspace ? 'card' : 'plain'}
                bottomNav={(
                    <SharedPanelBottomNav
                        items={bottomNavItems}
                        LinkComponent={FansBottomNavLink}
                        onMoreClick={() => openPanelMobileMenu()}
                        moreActive={moreActive}
                        ariaLabel="Navegación principal"
                    />
                )}
            >
                <main className="min-w-0 px-0 pb-8 sm:px-3 lg:px-4">{children}</main>
            </PanelShell>
            </div>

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
                    className="fixed bottom-24 lg:bottom-6 right-4 z-50 rounded-2xl border px-4 py-2.5 text-xs font-bold shadow-xl flex items-center gap-3"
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
