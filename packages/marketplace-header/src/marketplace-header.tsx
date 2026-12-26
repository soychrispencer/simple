'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from '@simple/ui/theme';
import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import {
    IconSun, IconMoon, IconPlus, IconSparkles, IconMenu2, IconX, IconChevronDown,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { AppSwitcher, BrandLogo } from '@simple/ui/brand';
import { PanelAccountMenu, PanelButton, PanelNotificationBell, type PanelNotificationItem } from '@simple/ui/panel';

export type MarketplacePanelNavItem = {
  href: string;
  label: string;
  icon: ComponentType<{ size?: number; stroke?: number }>;
  visibility?: 'all' | 'admin_plus' | 'professional_plus';
  badge?: string;
  section?: string;
  /** La sección agrupa con un separador pero sin título visible. */
  sectionHidden?: boolean;
};

export type PanelNotification = {
  id: string;
  type: 'message_thread' | 'activity';
  title: string;
  time: string;
  href: string;
  createdAt: number;
  /** Etiqueta corta opcional (p. ej. Serenatas: tipo de alerta). */
  categoryLabel?: string;
};

function notificationKind({ type, href, categoryLabel = '' }: PanelNotification): PanelNotificationItem['kind'] {
  if (/invitaci|alta /i.test(categoryLabel)) return 'people';
  if (type === 'message_thread') return 'message';
  if (/cancelad|rechazad|expirad/i.test(categoryLabel)) return 'cancel';
  if (/\/(compras|pedidos)/.test(href)) return 'order';
  if (href.startsWith('/producto/')) return 'price';
  if (/solicitud|serenata|oferta|recordatorio|cierre/i.test(categoryLabel)) return 'calendar';
  return 'other';
}

export type MarketplacePublicLinkItem = {
  href: string;
  label: string;
  description?: string;
};

export type MarketplacePublicLink = {
  href: string;
  label: string;
  isNew?: boolean;
  items?: MarketplacePublicLinkItem[];
};

function isPublicLinkActive(pathname: string, link: MarketplacePublicLink): boolean {
  if (link.items?.length) {
    return link.items.some((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
  }
  return pathname === link.href || pathname.startsWith(`${link.href}/`);
}

export type MarketplaceHeaderProps = {
  brandAppId: 'simpleautos' | 'simplepropiedades' | 'simpleserenatas' | 'simpleadmin' | 'simpleagenda' | 'simpletickets' | 'simpleresto' | 'simplefans' | 'simpletiendas';
  publicLinks: MarketplacePublicLink[];
  /** Ancho mínimo de la navegación completa cuando la página necesita más espacio. */
  desktopNavigationAt?: 'md' | 'lg' | 'xl';
  getPanelNavItems: () => MarketplacePanelNavItem[];
  isPanelNavActive: (pathname: string, href: string) => boolean;
  fetchPanelNotifications: () => Promise<PanelNotification[]>;
  /** Cache de favoritos al cambiar sesión (opcional). */
  savedListings?: {
    clearCache: () => void;
    syncFromApi: () => Promise<unknown>;
  };
  /** En celular y tablet, tocar el ícono abre la pantalla para cambiar de app. */
  appSwitcher?: boolean;
  /** Ruta de inicio al hacer clic en el logo (default "/"). */
  homeHref?: string;
  /** Contenido central opcional. Si se entrega, reemplaza la navegación pública en desktop. */
  centerSlot?: ReactNode;
  /** Acciones personalizadas opcionales a la derecha. Si se entrega, reemplaza el bloque por defecto. */
  rightSlot?: ReactNode;
  /** Botón propio de la app, antes de los avisos (el carro de Tiendas). También lo ve quien no ha ingresado. */
  extraAction?: ReactNode;
  /** Opciones propias de la app dentro del menú de la cuenta (la moneda en Fans). */
  accountExtra?: ReactNode;
  /** Contenido opcional para el menú hamburguesa mobile. */
  renderMobileMenu?: (closeMenu: () => void) => ReactNode;
  /** Slot opcional para notificaciones cuando una vertical ya tiene su propio flujo. */
  notificationSlot?: ReactNode;
  /** Acción principal del header autenticado. Defaults: Publicar -> /panel/publicar. */
  primaryActionLabel?: string;
  primaryActionHref?: string;
  primaryActionIcon?: ComponentType<{ size?: number; stroke?: number }>;
  showPrimaryAction?: boolean;
  /** Si se define, reemplaza `logout` de useAuth (p. ej. redirigir al inicio). */
  onLogout?: () => void | Promise<void>;
  /** Al abrir una notificación (p. ej. marcar como leída). */
  onNotificationOpened?: (notification: PanelNotification) => void | Promise<void>;
  /** Acción "Marcar todas como leídas" en el dropdown. */
  onMarkAllNotificationsRead?: () => void | Promise<void>;
    /** Prefetch de Next en enlaces del panel (desactivar reduce ruido RSC en Serenatas). */
    panelLinkPrefetch?: boolean;
    /** Registro propio de la app; si no se entrega, abre el registro común. */
    onGuestRegister?: () => void;
};

/** Campana con las novedades de la cuenta; también se usa en el panel. */
export function MarketplaceNotificationBell({
  fetchPanelNotifications,
  panelLinkPrefetch = true,
  onNotificationOpened,
  onMarkAllNotificationsRead,
}: Pick<MarketplaceHeaderProps, 'fetchPanelNotifications' | 'panelLinkPrefetch' | 'onNotificationOpened' | 'onMarkAllNotificationsRead'>) {
  const pathname = usePathname() ?? '';
  const [notifications, setNotifications] = useState<PanelNotification[]>([]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      const items = await fetchPanelNotifications();
      if (active) setNotifications(items);
    };
    const onRefresh = () => void run();
    void run();
    window.addEventListener('simple:panel-notifications-changed', onRefresh);
    return () => {
      active = false;
      window.removeEventListener('simple:panel-notifications-changed', onRefresh);
    };
  }, [pathname, fetchPanelNotifications]);

  // Estas apps solo entregan las que faltan por leer.
  const items = useMemo<PanelNotificationItem[]>(() => notifications.map((item) => ({
    id: item.id,
    kind: notificationKind(item),
    title: item.title,
    label: item.categoryLabel,
    createdAt: item.createdAt,
    href: item.href,
    unread: true,
  })), [notifications]);

  return (
    <PanelNotificationBell
      items={items}
      prefetch={panelLinkPrefetch}
      onItemOpened={(id) => {
        const item = notifications.find((candidate) => candidate.id === id);
        if (item) void onNotificationOpened?.(item);
      }}
      onMarkAllRead={onMarkAllNotificationsRead ? () => void onMarkAllNotificationsRead() : undefined}
    />
  );
}

export function MarketplaceHeader({
  brandAppId,
  publicLinks,
  desktopNavigationAt = 'md',
  getPanelNavItems,
  isPanelNavActive,
  fetchPanelNotifications,
  savedListings,
  appSwitcher = false,
  homeHref = '/',
  centerSlot,
  rightSlot,
  extraAction,
  accountExtra,
  renderMobileMenu,
  notificationSlot,
  primaryActionLabel = 'Publicar',
  primaryActionHref = '/panel/publicar',
  primaryActionIcon: PrimaryActionIcon = IconPlus,
  showPrimaryAction = true,
  onLogout,
  onNotificationOpened,
    onMarkAllNotificationsRead,
    panelLinkPrefetch = true,
    onGuestRegister,
}: MarketplaceHeaderProps) {
  const desktopNavigationClass = desktopNavigationAt === 'xl' ? 'hidden xl:flex' : desktopNavigationAt === 'lg' ? 'hidden lg:flex' : 'hidden md:flex';
  const mobileNavigationClass = desktopNavigationAt === 'xl' ? 'relative xl:hidden' : desktopNavigationAt === 'lg' ? 'relative lg:hidden' : 'relative md:hidden';
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [publicNavOpen, setPublicNavOpen] = useState<string | null>(null);
  const [headerScrolled, setHeaderScrolled] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const publicNavRef = useRef<HTMLDivElement | null>(null);
  const { user, isLoggedIn, requireAuth, logout: authLogout, openAuth } = useAuth();
  const logout = onLogout ?? authLogout;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const onScroll = () => {
      setHeaderScrolled(window.scrollY > 8);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
    setPublicNavOpen(null);
  }, [pathname, isLoggedIn]);

  useEffect(() => {
    if (!isLoggedIn) {
      savedListings?.clearCache();
      return;
    }
    void savedListings?.syncFromApi();
  }, [isLoggedIn, savedListings]);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target)) setMenuOpen(false);
      if (!publicNavRef.current?.contains(target)) setPublicNavOpen(null);
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMenuOpen(false);
      setPublicNavOpen(null);
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  // Solo desde la portada: en una publicación o en la página de un profesional, se queda donde está.
  const entryOptions = pathname === '/' || pathname.startsWith('/para/') ? { goToPanel: true } : undefined;

  const handleRegister = onGuestRegister ?? (() => openAuth('register', entryOptions));

  const handlePrimaryAction = () => {
    if (requireAuth(() => router.push(primaryActionHref))) {
      router.push(primaryActionHref);
    }
  };

  const panelItems = useMemo(() => getPanelNavItems(), [getPanelNavItems]);
  const panelHome = panelItems[0]?.href ?? null;
  const inPanel = /^\/panel(\/|$)/.test(pathname) || panelItems.some((item) => isPanelNavActive(pathname, item.href));
  return (
    <header
      className={`marketplace-header${headerScrolled ? ' marketplace-header--scrolled' : ''}`}
    >
      <div className="container-app flex min-h-[4.25rem] items-center justify-between gap-2 py-2 sm:gap-3 md:min-h-[4.5rem]">
        {appSwitcher ? (
          <button type="button" onClick={() => setSwitcherOpen(true)} className="flex shrink-0 items-center lg:hidden" aria-label="Cambiar de app" aria-haspopup="dialog">
            <BrandLogo appId={brandAppId} size="lg" wordmark="app" className="header-app-logo" />
          </button>
        ) : (
          <Link href={homeHref} className="flex shrink-0 items-center lg:hidden">
            <BrandLogo appId={brandAppId} size="lg" wordmark="app" className="header-app-logo" />
          </Link>
        )}
        <Link href={homeHref} className="hidden shrink-0 items-center gap-2 group lg:flex">
          <BrandLogo appId={brandAppId} />
        </Link>
        {switcherOpen ? <AppSwitcher currentAppId={brandAppId} onClose={() => setSwitcherOpen(false)} /> : null}

        {centerSlot ? (
          <div className="flex min-w-0 flex-1 justify-center px-2">
            <div className="flex min-w-0 items-center justify-center">
              {centerSlot}
            </div>
          </div>
        ) : (
          <nav className={`${desktopNavigationClass} flex-1 items-center justify-center gap-1 px-2 min-[1400px]:gap-2 min-[1400px]:px-4`} ref={publicNavRef}>
            {publicLinks.map((l) => {
              const active = isPublicLinkActive(pathname, l);
              if (l.items?.length) {
                const open = publicNavOpen === l.href;
                return (
                  <div key={l.href} className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        setPublicNavOpen((prev) => (prev === l.href ? null : l.href));
                        setMenuOpen(false);
                      }}
                      className="header-nav-link inline-flex items-center gap-1.5 whitespace-nowrap px-3 py-2.5 min-[1400px]:px-4 text-sm font-medium transition-colors duration-200"
                      data-active={active ? 'true' : 'false'}
                      aria-expanded={open}
                      aria-haspopup="menu"
                    >
                      <span>{l.label}</span>
                      <IconChevronDown size={14} stroke={2} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
                    </button>
                    {open ? (
                      <div
                        role="menu"
                        className="header-nav-dropdown absolute left-0 z-[60] animate-slide-down top-[calc(100%_+_12px)]"
                      >
                        <div className="flex flex-col gap-1.5 p-1.5">
                        {l.items.map((item) => {
                          const itemActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
                          return (
                            <Link
                              key={item.href}
                              href={item.href}
                              role="menuitem"
                              onClick={() => setPublicNavOpen(null)}
                              className="header-nav-dropdown-item"
                              data-active={itemActive ? 'true' : 'false'}
                            >
                              <span className="header-nav-dropdown-item__label">{item.label}</span>
                              {item.description ? (
                                <span className="header-nav-dropdown-item__description">{item.description}</span>
                              ) : null}
                            </Link>
                          );
                        })}
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              }

              return (
              <Link
                key={l.href}
                href={l.href}
                className="header-nav-link whitespace-nowrap px-3 py-2.5 min-[1400px]:px-4 text-sm font-medium transition-colors duration-200"
                data-active={active ? 'true' : 'false'}
              >
                <span className="inline-flex items-center gap-1.5">
                  <span>{l.label}</span>
                  {l.isNew ? (
                    <span className="header-nav-link-badge inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-2xs font-medium">
                      <IconSparkles size={10} />
                      Nuevo
                    </span>
                  ) : null}
                </span>
              </Link>
              );
            })}
          </nav>
        )}

        <div className={`flex items-center justify-end gap-1.5 sm:gap-2 ${rightSlot ? '' : 'min-w-28'}`}>
          {rightSlot ? (
            <div className="flex items-center gap-2">{rightSlot}</div>
          ) : (
            <>
          {extraAction}
          {isLoggedIn && notificationSlot ? notificationSlot : null}

          {isLoggedIn && !notificationSlot && (
            <MarketplaceNotificationBell
              fetchPanelNotifications={fetchPanelNotifications}
              panelLinkPrefetch={panelLinkPrefetch}
              onNotificationOpened={onNotificationOpened}
              onMarkAllNotificationsRead={onMarkAllNotificationsRead}
            />
          )}

          {mounted && (
            <button
              type="button"
              onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
              className={`header-icon-chip ${isLoggedIn || appSwitcher ? 'header-theme-toggle' : ''}`}
              aria-label="Cambiar tema"
            >
              {resolvedTheme === 'dark' ? <IconSun size={20} stroke={1.8} /> : <IconMoon size={20} stroke={1.8} />}
            </button>
          )}

          {isLoggedIn ? (
            <PanelAccountMenu
              key={pathname}
              user={{ name: user?.name?.trim() || 'Usuario', detail: user?.email, avatar: user?.avatar }}
              panelHref={inPanel ? null : panelHome}
              siteHref={inPanel && panelHome !== homeHref ? homeHref : null}
              settingsHref={panelItems.find((item) => item.sectionHidden)?.href}
              onLogout={() => void logout()}
              extra={accountExtra}
            />
          ) : null}

          {showPrimaryAction ? (
          <div className={desktopNavigationClass}>
            {isLoggedIn ? (
              <PanelButton onClick={handlePrimaryAction} variant="primary" size="sm" className="h-9 shrink-0 whitespace-nowrap px-4 text-sm">
                <PrimaryActionIcon size={13} /> {primaryActionLabel}
              </PanelButton>
            ) : (
              <div className="flex items-center gap-2">
                <PanelButton onClick={() => openAuth('login', entryOptions)} variant="secondary" size="sm" className="h-9 shrink-0 whitespace-nowrap px-4 text-sm">
                  Iniciar sesión
                </PanelButton>
                <PanelButton onClick={handleRegister} variant="primary" size="sm" className="h-9 shrink-0 whitespace-nowrap px-4 text-sm">
                  Crear cuenta
                </PanelButton>
              </div>
            )}
          </div>
          ) : null}

          {isLoggedIn && appSwitcher && /^\/panel(\/|$)/.test(pathname) ? null : isLoggedIn && publicLinks.length === 0 && !renderMobileMenu ? (
            // Con la barra de abajo (appSwitcher), la acción principal ya está ahí.
            showPrimaryAction && !appSwitcher ? (
              /* Sin enlaces que mostrar, el menú tendría una sola opción: se ofrece directa. */
              <div className={mobileNavigationClass}>
                <button
                  type="button"
                  onClick={handlePrimaryAction}
                  className="header-icon-chip"
                  aria-label={primaryActionLabel}
                  title={primaryActionLabel}
                >
                  <PrimaryActionIcon size={18} />
                </button>
              </div>
            ) : null
          ) : (
          <div className={mobileNavigationClass} ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="header-icon-chip"
              aria-label="Menú"
              aria-expanded={menuOpen}
            >
              {menuOpen ? <IconX size={18} /> : <IconMenu2 size={18} />}
            </button>

            {menuOpen && (
              <div
                className="header-popover p-2 animate-slide-down"
              >
                {renderMobileMenu ? (
                  renderMobileMenu(() => setMenuOpen(false))
                ) : (
                  <>
                {isLoggedIn && showPrimaryAction ? (
                  <PanelButton
                    onClick={() => {
                      setMenuOpen(false);
                      handlePrimaryAction();
                    }}
                    variant="primary"
                    className="w-full h-10 text-sm mb-2"
                  >
                    <PrimaryActionIcon size={14} /> {primaryActionLabel}
                  </PanelButton>
                ) : !isLoggedIn ? (
                  <div className="mb-2 grid gap-2">
                    <PanelButton
                      onClick={() => {
                        setMenuOpen(false);
                        openAuth('login', entryOptions);
                      }}
                      variant="secondary"
                      className="w-full h-10 text-sm"
                    >
                      Iniciar sesión
                    </PanelButton>
                    <PanelButton
                      onClick={() => {
                        setMenuOpen(false);
                        handleRegister();
                      }}
                      variant="primary"
                      className="w-full h-10 text-sm"
                    >
                      Crear cuenta
                    </PanelButton>
                  </div>
                ) : null}

                {appSwitcher && !isLoggedIn ? (
                  <button
                    type="button"
                    onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
                    className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-sm text-(--fg-secondary) transition-colors hover:bg-(--bg-subtle) sm:hidden"
                  >
                    {resolvedTheme === 'dark' ? <IconSun size={17} aria-hidden /> : <IconMoon size={17} aria-hidden />}
                    {resolvedTheme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
                  </button>
                ) : null}
                {publicLinks.length > 0 ? <div className="my-2 border-t border-(--border)" /> : null}

                {publicLinks.map((l) => {
                  if (l.items?.length) {
                    return (
                      <div key={l.href} className="py-2.5">
                        <p className="header-nav-mobile-group-label">{l.label}</p>
                        <div className="mt-2 flex flex-col gap-1.5">
                        {l.items.map((item) => (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => setMenuOpen(false)}
                            className="header-nav-dropdown-item"
                          >
                            <span className="header-nav-dropdown-item__label">{item.label}</span>
                            {item.description ? (
                              <span className="header-nav-dropdown-item__description">{item.description}</span>
                            ) : null}
                          </Link>
                        ))}
                        </div>
                      </div>
                    );
                  }

                  return (
                  <Link
                    key={l.href}
                    href={l.href}
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm transition-colors hover:bg-(--bg-subtle) text-(--fg-secondary)"
                  >
                    <span>{l.label}</span>
                    {l.isNew ? (
                      <span
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-2xs font-medium bg-(--bg-muted) text-(--fg-muted)"
                      >
                        <IconSparkles size={10} />
                        Nuevo
                      </span>
                    ) : null}
                  </Link>
                  );
                })}
                  </>
                )}
              </div>
            )}
          </div>
          )}
            </>
          )}
        </div>
      </div>
    </header>
  );
}
