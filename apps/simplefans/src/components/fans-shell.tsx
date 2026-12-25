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
    IconSparkles,
    IconSun,
    IconLogout,
    IconX,
    IconBuildingStore,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { AppSwitcher, BrandLogo } from '@simple/ui/brand';
import {
    PanelShell,
    openPanelMobileMenu,
    type PanelShellProps,
    PanelScrollModal,
    useEscapeClose,
} from '@simple/ui/panel';
import { SimpleAction, SimpleBar } from '@simple/ui/layout';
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
import { PublishComposerForm } from '@/components/publish-composer';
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
    const [switcherOpen, setSwitcherOpen] = useState(false);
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

    useEscapeClose(menuOpen || notifOpen, () => {
        setMenuOpen(false);
        setNotifOpen(false);
    });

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
        if (href === '/explorar') return pathname.startsWith('/explorar') || pathname.startsWith('/creador');
        if (href === '/actividad') return pathname.startsWith('/actividad') || pathname.startsWith('/biblioteca');
        return pathname.startsWith(href);
    };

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

    const bottomNavItems = [
        { href: '/', label: 'Inicio', icon: IconHome, active: isNavActive('/') },
        { href: '/explorar', label: 'Explorar', icon: IconCompass, active: isNavActive('/explorar') },
        canQuickPublish
            ? { href: PUBLISH_HREF, label: 'Publicar', icon: IconPlus, active: publishModalOpen }
            : user
              ? { href: '/actividad?section=subs', label: 'Suscritos', icon: IconUserHeart, active: isNavActive('/actividad') }
              : { href: '/live', label: 'En vivo', icon: IconLivePhoto, active: isNavActive('/live') },
        { href: '/mensajes', label: 'Mensajes', icon: IconMessageCircle, active: isNavActive('/mensajes'), count: unreadMessages },
    ];
    const bottomNavHrefs = ['/', '/explorar', '/mensajes', ...(canQuickPublish ? [] : [user ? '/actividad' : '/live'])];
    const headerAvatarUrl = resolveAccountAvatarUrl(user?.avatar);
    const moreActive = !bottomNavHrefs.some((href) => isNavActive(href));

    const guestAccountSlot = (
        <div className="grid gap-2">
            <button type="button" className="simple-chip simple-chip--ink w-full justify-center" onClick={() => openAuth('register')}>Crear cuenta</button>
            <button type="button" className="simple-chip simple-chip--soft w-full justify-center" onClick={() => openAuth('login')}>Iniciar sesión</button>
        </div>
    );

    const menuLinkClass = 'flex min-h-11 items-center rounded-card px-3 transition-colors hover:bg-(--bg-subtle)';

    const currencySelect = (className?: string) => (
        <HeaderSelect
            className={className}
            aria-label="Moneda en que ves los precios"
            value={currency}
            onChange={(event) => onCurrencyChange(event.target.value as FansCurrencyCode)}
        >
            {Object.values(FANS_CURRENCY_RATES).map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
        </HeaderSelect>
    );

    /** Solo en este computador, con datos de ejemplo: cambia de persona sin escribir claves. */
    const demoSelect = devAccounts.length > 0 ? (
        <HeaderSelect
            className="w-full"
            aria-label="Cambiar de persona de ejemplo"
            disabled={switching}
            value={user?.id ?? ''}
            onChange={(event) => void handleDevSwitch(event.target.value)}
        >
            <option value="">Ver como…</option>
            {devAccounts.map((account) => <option key={account.id} value={account.id}>{account.handle ? `@${account.handle}` : account.name}</option>)}
        </HeaderSelect>
    ) : null;

    const notificationsButton = user ? (
        <div className="relative">
            <button
                type="button"
                onClick={() => {
                    setMenuOpen(false);
                    setNotifOpen((open) => !open);
                }}
                className="header-icon-chip relative"
                aria-label="Notificaciones"
                aria-expanded={notifOpen}
            >
                <IconBell size={20} stroke={1.8} />
                {unreadNotifications > 0 ? (
                    <span className="simple-count">
                        {unreadNotifications > 9 ? '9+' : unreadNotifications}
                    </span>
                ) : null}
            </button>
            {notifOpen ? (
                <div className="header-popover header-popover--wide p-3">
                    <div className="mb-2 flex items-baseline justify-between gap-3 px-2">
                        <p className="text-xl font-semibold tracking-tight">Avisos</p>
                        {unreadNotifications > 0 ? <button type="button" onClick={() => void handleMarkAllRead()} className="simple-link">Marcar leídos</button> : null}
                    </div>
                    <div className="max-h-[min(65dvh,28rem)] overflow-y-auto">
                        {notifications.length === 0 ? (
                            <p className="px-2 py-4 text-(--fg-muted)">Sin novedades por ahora.</p>
                        ) : notifications.map((item) => (
                            <Link key={item.id} href={item.href || '/'} onClick={() => setNotifOpen(false)} className="flex gap-3 rounded-[1.25rem] px-3 py-3 transition-colors hover:bg-(--bg-subtle)">
                                <span className={`mt-2 size-2 shrink-0 rounded-full ${item.isRead ? '' : 'bg-(--app-color)'}`} aria-hidden />
                                <span className="min-w-0">
                                    <span className="block font-semibold">{item.title}</span>
                                    {item.body ? <span className="line-clamp-2 block text-sm text-(--fg-muted)">{item.body}</span> : null}
                                </span>
                            </Link>
                        ))}
                    </div>
                </div>
            ) : null}
        </div>
    ) : null;

    return (
        <div className="flex min-h-dvh flex-col bg-(--bg) text-(--fg)">
            <header className="marketplace-header marketplace-header--scrolled lg:hidden">
                <div className="container-app flex min-h-[4.25rem] items-center justify-between gap-3 py-2">
                    <button type="button" onClick={() => setSwitcherOpen(true)} className="flex shrink-0 items-center" aria-label="Cambiar de app" aria-haspopup="dialog">
                        <BrandLogo appId="simplefans" size="lg" wordmark="app" className="header-app-logo" />
                    </button>
                    {switcherOpen ? <AppSwitcher currentAppId="simplefans" onClose={() => setSwitcherOpen(false)} /> : null}
                    <div className="flex items-center gap-2">
                        {notificationsButton}
                        {user ? (
                            <div className="relative">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setNotifOpen(false);
                                        setMenuOpen((open) => !open);
                                    }}
                                    aria-label="Tu cuenta"
                                    aria-expanded={menuOpen}
                                    className="header-icon-chip overflow-hidden"
                                >
                                    {headerAvatarUrl
                                        ? <img src={headerAvatarUrl} alt="" className="size-full object-cover" />
                                        : <span className="font-semibold">{userName.charAt(0).toUpperCase()}</span>}
                                </button>
                                {menuOpen ? (
                                    <div className="header-popover p-2">
                                        <div className="px-3 pt-2 pb-3">
                                            <p className="truncate font-semibold">{userName}</p>
                                            <p className="truncate text-sm text-(--fg-muted)">{user.email}</p>
                                        </div>
                                        <nav aria-label="Tu cuenta" onClick={() => setMenuOpen(false)}>
                                            <Link href="/actividad" className={menuLinkClass}>Mi actividad</Link>
                                            <Link href="/studio" className={menuLinkClass}>{activeCreator ? 'Estudio' : 'Hazte creador'}</Link>
                                            {activeCreator && ['owner', 'manager', 'accounting'].includes(creatorRole) ? <Link href="/studio?tab=payouts" className={menuLinkClass}>Cobros</Link> : null}
                                            {isAgencyUser ? <Link href="/agencia" className={menuLinkClass}>Agencia</Link> : null}
                                            <Link href="/cuenta" className={menuLinkClass}>Mi cuenta</Link>
                                        </nav>
                                        <div className="mt-2 grid gap-2 border-t border-(--border) px-1 pt-3">
                                            <div className="flex gap-2">
                                                {currencySelect('flex-1')}
                                                <ThemeToggleButton variant="plain" SunIcon={IconSun} MoonIcon={IconMoon} iconSize={18} className="simple-round simple-round--muted" />
                                                <button type="button" onClick={() => { setMenuOpen(false); void logout(); }} className="simple-round simple-round--muted" aria-label="Cerrar sesión"><IconLogout size={18} /></button>
                                            </div>
                                            {demoSelect}
                                        </div>
                                        <div className="flex flex-wrap gap-x-4 px-2 pt-2 text-sm text-(--fg-muted)" onClick={() => setMenuOpen(false)}>
                                            <Link href="/terminos" className="py-2">Términos</Link>
                                            <Link href="/privacidad" className="py-2">Privacidad</Link>
                                            <Link href="/contenido" className="py-2">Contenido</Link>
                                            <Link href="/denuncias" className="py-2">Denuncias</Link>
                                        </div>
                                    </div>
                                ) : null}
                            </div>
                        ) : (
                            <button type="button" className="simple-chip simple-chip--ink" onClick={() => openAuth('register')}>Únete</button>
                        )}
                    </div>
                </div>
            </header>

            <PanelShell
                navItems={navItems}
                user={{ name: userName, role: roleLabel, avatar: user?.avatar }}
                roleLabel={roleLabel}
                collapsedStorageKey="simplefans:panel:collapsed"
                accountHref={user ? '/cuenta' : null}
                accountLabel="Tu cuenta"
                commandPalette={null}
                accountSlot={user ? undefined : guestAccountSlot}
                mobileDrawerTitle="Menú"
                showVerificationBanner={false}
                activeHref={activeHref}
                frame={{
                    appId: 'simplefans',
                    notificationSlot: notificationsButton,
                    onLogout: user ? () => void logout() : undefined,
                    tools: currencySelect('simple-side__currency'),
                }}
                bottomNav={(
                    <SimpleBar
                        items={bottomNavItems}
                        LinkComponent={FansBottomNavLink}
                        onMoreClick={() => openPanelMobileMenu()}
                        moreActive={moreActive}
                    />
                )}
            >
                <main className="min-w-0">{children}</main>
            </PanelShell>

            {/* Global + Publicar Modal */}
            {publishModalOpen && activeCreator ? (
                <PanelScrollModal title="Nueva publicación" onClose={() => setPublishModalOpen(false)} size="2xl" height="tall" bodyClassName="pt-5">
                        {publishModalNotice ? (
                            <div
                                className="simple-notice mb-4"
                            >
                                <span>{publishModalNotice}</span>
                                <button type="button" onClick={() => setPublishModalNotice(null)}>Cerrar</button>
                            </div>
                        ) : null}
                        {activeCreator.billingState?.effectiveStatus === 'pending_verification' ? (
                            // La API no deja publicar hasta aprobar la identidad: avisarlo antes de que escriban el post.
                            <div className="grid gap-4">
                                <h2 className="text-xl font-semibold tracking-tight">Primero verifica tu identidad</h2>
                                <p className="text-(--fg-muted)">Cuida a tus fans y se hace una sola vez. Al aprobarse empiezan tus 14 días gratis y apareces en Explorar.</p>
                                <div onClick={() => setPublishModalOpen(false)}><SimpleAction href="/cuenta?tab=verification" LinkComponent={Link}>Verificar mi identidad</SimpleAction></div>
                                <Link href="/studio?tab=page" onClick={() => setPublishModalOpen(false)} className="simple-link justify-self-center">Mientras tanto, armar mi página</Link>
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
                </PanelScrollModal>
            ) : null}

            {globalToast ? (
                <div className="animate-scale-in fixed inset-x-4 bottom-28 z-50 mx-auto flex w-fit max-w-md items-center gap-3 rounded-full bg-(--fg) py-1.5 pr-1.5 pl-5 text-(--bg) lg:bottom-6" role="status">
                    <span>{globalToast}</span>
                    <button type="button" className="flex size-11 items-center justify-center" onClick={() => setGlobalToast(null)} aria-label="Cerrar aviso"><IconX size={18} /></button>
                </div>
            ) : null}
        </div>
    );
}
