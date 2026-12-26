'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { IconPlus, IconUserHeart, IconX } from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { MarketplaceHeader } from '@simple/marketplace-header';
import {
    buildPanelNav,
    PanelBottomNav,
    panelBarItem,
    PanelShell,
    type PanelSectionId,
    type PanelTreeEntry,
    PanelScrollModal,
    PanelNotificationBell,
    type PanelNotificationItem,
} from '@simple/ui/panel';
import { SimpleAction } from '@simple/ui/layout';
import { readTabMemory, writeTabMemory } from '@simple/utils';
import {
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
import { CurrencySelect, HeaderSelect } from '@/components/fans-ui';
import { creatorToday, setCreatorToday } from '@/lib/creator-today';
import { fansAccess, studioBusinessTabs } from '@/lib/studio-sections';

const PUBLISH_HREF = '#publish';

const SECTION_BY_PATH: Array<[string, PanelSectionId]> = [
    ['/explorar', 'explorar'],
    ['/creador', 'explorar'],
    ['/live', 'en-vivo'],
    ['/actividad', 'actividad'],
    ['/biblioteca', 'actividad'],
    ['/mensajes', 'mensajes'],
    ['/agencia', 'agencia'],
    ['/cuenta', 'configuracion'],
];

/** Qué ícono lleva cada aviso. */
function notificationKind(kind: string): PanelNotificationItem['kind'] {
    if (/sub|collab/.test(kind)) return 'people';
    if (/payment|tip|unlock|renewal|goal/.test(kind)) return 'payment';
    if (/comment|broadcast$|request/.test(kind)) return 'message';
    return 'other';
}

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

/** El menú se arma igual en cada página: se recuerda el perfil para que no parpadee al cambiar de una a otra. */
let lastOverview: { userId: string; overview: any } | null = null;

export function FansShell({
    children,
    currency,
    onCurrencyChange,
    section,
    profile,
}: {
    children: React.ReactNode;
    /** Sección abierta, cuando la dirección sola no alcanza para saberlo. */
    section?: PanelSectionId;
    /** Página que se está administrando, si maneja más de una. */
    profile?: any;
    currency: FansCurrencyCode;
    onCurrencyChange: (next: FansCurrencyCode) => void;
}) {
    const router = useRouter();
    const pathname = usePathname();
    const { user, openAuth, logout } = useAuth();
    const [notifications, setNotifications] = useState<FansNotification[]>([]);
    const [unreadNotifications, setUnreadNotifications] = useState(0);
    const [unreadMessages, setUnreadMessages] = useState(0);
    const [pendingCollabs, setPendingCollabs] = useState(0);
    const [devAccounts, setDevAccounts] = useState<DevDemoAccount[]>([]);
    const [switching, setSwitching] = useState(false);
    const [creatorOverview, setCreatorOverview] = useState<any>(() => (user && lastOverview?.userId === user.id ? lastOverview.overview : null));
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
            setCreatorToday(null);
            return null;
        }
        const qs = profileId ? `?profileId=${encodeURIComponent(profileId)}` : '';
        const res = await fansFetch<any>(`/api/fans/studio/overview${qs}`);
        if (res.ok) {
            setCreatorOverview(res);
            lastOverview = { userId: user.id, overview: res };
            setCreatorToday(creatorToday(res));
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

    const userName = user?.name?.trim() || 'Visitante';
    const roleLabel = !user ? 'Visitante' : activeCreator ? 'Creador' : 'Fan';
    const showBecomeCreator = !user || (creatorOverview !== null && !activeCreator);
    const countBadge = (count: number) => (count > 0 ? (count > 99 ? '99+' : String(count)) : undefined);
    const managed = profile ?? activeCreator;
    const can = fansAccess(managed?.studioRole ?? creatorRole);
    const pendingRequests = (creatorOverview?.customRequests ?? []).filter((item: any) => item.status === 'pending' || item.status === 'in_progress').length;

    // Lo de todos y, si crea contenido, las ramas de su página. Orden y nombres: árbol común de Simple.
    const loadedEntries: PanelTreeEntry[] = !managed ? [] : [
        ...(can.edit ? [{ id: 'publicaciones' as const, href: '/studio?tab=posts', badge: countBadge(pendingCollabs) }] : []),
        ...(can.sell ? [{ id: 'tienda' as const, href: '/studio?tab=growth', badge: countBadge(pendingRequests) }] : []),
        ...(can.money ? [{ id: 'finanzas' as const, href: '/studio?tab=payouts' }] : []),
        { id: 'estadisticas', href: '/studio?tab=metrics' },
        ...(isAgencyUser ? [{ id: 'agencia' as const, href: '/agencia' }] : []),
        ...(can.edit || can.money ? [{ id: 'mi-negocio' as const, href: studioBusinessTabs(can)[0].href }] : []),
    ];
    // Al recargar, el menú parte completo: se usan las secciones recordadas hasta que llega el perfil.
    const menuPending = Boolean(user) && creatorOverview === null && !profile;
    const creatorEntries = menuPending ? readTabMemory<PanelTreeEntry[]>('fans-menu') ?? [] : loadedEntries;
    const savedMenu = user && !menuPending ? JSON.stringify(loadedEntries) : null;
    useEffect(() => {
        if (savedMenu) writeTabMemory('fans-menu', JSON.parse(savedMenu));
    }, [savedMenu]);
    const navItems = buildPanelNav([
        { id: 'inicio', href: '/' },
        { id: 'explorar', href: '/explorar' },
        { id: 'en-vivo', href: '/live' },
        { id: 'actividad', href: '/actividad' },
        { id: 'mensajes', href: '/mensajes', badge: countBadge(unreadMessages) },
        ...creatorEntries,
        ...(showBecomeCreator ? [{ id: 'hazte-creador' as const, href: '/studio' }] : []),
        ...(user ? [{ id: 'configuracion' as const, href: '/cuenta' }] : []),
    ]);
    const activeSection = section ?? SECTION_BY_PATH.find(([path]) => pathname === path || pathname.startsWith(`${path}/`))?.[1] ?? (pathname === '/' ? 'inicio' : null);
    const activeHref = navItems.find((item) => item.id === activeSection)?.href ?? null;

    const place = (id: PanelSectionId, href: string, label: string, count = 0) => panelBarItem(id, { href, label, count, active: activeSection === id });
    const bottomNavItems = [
        place('inicio', '/', 'Inicio'),
        place('explorar', '/explorar', 'Explorar'),
        canQuickPublish
            ? { href: PUBLISH_HREF, label: 'Publicar', icon: IconPlus, active: publishModalOpen }
            : user
              ? { href: '/actividad?section=subs', label: 'Suscritos', icon: IconUserHeart, active: activeSection === 'actividad' }
              : place('en-vivo', '/live', 'En vivo'),
        place('mensajes', '/mensajes', 'Mensajes', unreadMessages),
    ];

    const guestAccountSlot = (
        <div className="grid gap-2">
            <button type="button" className="simple-chip simple-chip--ink w-full justify-center" onClick={() => openAuth('register')}>Crear cuenta</button>
            <button type="button" className="simple-chip simple-chip--soft w-full justify-center" onClick={() => openAuth('login')}>Iniciar sesión</button>
        </div>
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
        <PanelNotificationBell
            items={notifications.map((item) => ({
                id: item.id,
                kind: notificationKind(item.kind),
                title: item.title,
                body: item.body,
                createdAt: new Date(item.createdAt).getTime(),
                href: item.href || '/',
                unread: !item.isRead,
            }))}
            unreadCount={unreadNotifications}
            onMarkAllRead={() => void handleMarkAllRead()}
        />
    ) : null;

    return (
        <div className="flex min-h-dvh flex-col bg-(--bg) text-(--fg)">
            <div className="lg:hidden">
                <MarketplaceHeader
                    brandAppId="simplefans"
                    appSwitcher
                    desktopNavigationAt="lg"
                    publicLinks={[]}
                    getPanelNavItems={() => navItems}
                    isPanelNavActive={(_, href) => href === activeHref}
                    fetchPanelNotifications={async () => []}
                    notificationSlot={notificationsButton}
                    showPrimaryAction={false}
                    onGuestRegister={() => openAuth('register')}
                    accountExtra={(
                        <div className="grid gap-2">
                            <CurrencySelect className="w-full" value={currency} onChange={onCurrencyChange} />
                            {demoSelect}
                            <div className="flex flex-wrap gap-x-4 px-1 text-sm text-(--fg-muted)">
                                <Link href="/terminos" className="py-2">Términos</Link>
                                <Link href="/privacidad" className="py-2">Privacidad</Link>
                                <Link href="/contenido" className="py-2">Contenido</Link>
                                <Link href="/denuncias" className="py-2">Denuncias</Link>
                            </div>
                        </div>
                    )}
                />
            </div>

            <PanelShell
                navItems={navItems}
                user={{ name: userName, role: roleLabel, avatar: user?.avatar, email: user?.email }}
                roleLabel={roleLabel}
                accountHref={user ? '/cuenta' : null}
                accountSlot={user ? undefined : guestAccountSlot}
                mobileDrawerTitle="Menú"
                showVerificationBanner={false}
                activeHref={activeHref}
                frame={{
                    appId: 'simplefans',
                    primary: !user ? { label: 'Crear cuenta', plain: true, onClick: () => openAuth('register') }
                        : canQuickPublish || menuPending ? { label: 'Publicar', onClick: () => openPublishModal({ profileId: managed?.id }) }
                            : activeCreator ? null : { label: 'Crear mi página', href: '/studio' },
                    notificationSlot: notificationsButton,
                    onLogout: user ? () => void logout() : undefined,
                    tools: <CurrencySelect className="simple-side__currency" value={currency} onChange={onCurrencyChange} />,
                }}
                bottomNav={(
                    <PanelBottomNav items={bottomNavItems} LinkComponent={FansBottomNavLink} />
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
