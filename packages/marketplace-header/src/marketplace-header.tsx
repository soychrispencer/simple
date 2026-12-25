'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from '@simple/ui/theme';
import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import {
    IconBell, IconSun, IconMoon, IconUser, IconPlus, IconLogout, IconSparkles, IconMenu2, IconX, IconMessage, IconChevronDown,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { resolveAccountAvatarUrl } from '@simple/utils';
import { AppSwitcher, BrandLogo } from '@simple/ui/brand';
import { PanelButton } from '@simple/ui/panel';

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

function notificationListIcon(type: PanelNotification['type']) {
  if (type === 'message_thread') return IconMessage;
  return IconSparkles;
}

function HeaderAccountAvatar({
  avatar,
  name,
  sizeClass = 'h-8 w-8 rounded-button',
  bordered = true,
}: {
  avatar?: string | null;
  name: string;
  sizeClass?: string;
  bordered?: boolean;
}) {
  const borderClass = bordered ? 'border border-(--border)' : '';
  const avatarSrc = resolveAccountAvatarUrl(avatar);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [avatarSrc]);

  if (avatarSrc && !imageFailed) {
    return (
      <span className={`inline-flex shrink-0 items-center justify-center overflow-hidden bg-(--bg-subtle) ${borderClass} ${sizeClass}`}>
        <img
          src={avatarSrc}
          alt=""
          className="h-full w-full object-cover"
          onError={() => setImageFailed(true)}
        />
      </span>
    );
  }

  return (
    <span className={`inline-flex shrink-0 items-center justify-center bg-(--bg-subtle) text-(--fg-secondary) ${borderClass} ${sizeClass}`}>
      <IconUser size={16} stroke={1.9} />
    </span>
  );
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
    guestLoginLabel?: string;
    guestRegisterLabel?: string;
    /** Registro propio de la app; si no se entrega, abre el registro común. */
    onGuestRegister?: () => void;
};

/** Campana con las novedades de la cuenta; también se usa en el menú lateral del panel. */
export function MarketplaceNotificationBell({
  fetchPanelNotifications,
  panelLinkPrefetch = true,
  onNotificationOpened,
  onMarkAllNotificationsRead,
}: Pick<MarketplaceHeaderProps, 'fetchPanelNotifications' | 'panelLinkPrefetch' | 'onNotificationOpened' | 'onMarkAllNotificationsRead'>) {
  const pathname = usePathname() ?? '';
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<PanelNotification[]>([]);
  const notificationsRef = useRef<HTMLDivElement | null>(null);
  const unreadNotifications = notifications.length;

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

  useEffect(() => {
    setNotificationsOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (!notificationsRef.current?.contains(event.target as Node)) setNotificationsOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNotificationsOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return (
    <div className="relative" ref={notificationsRef}>
      <button
        type="button"
        onClick={() => {
          setNotificationsOpen((prev) => !prev);
        }}
        className="relative header-icon-chip"
        aria-label="Notificaciones"
        aria-expanded={notificationsOpen}
      >
        <IconBell size={16} stroke={1.9} />
        {unreadNotifications > 0 ? (
          <span className="simple-count">
            {unreadNotifications > 9 ? '9+' : unreadNotifications}
          </span>
        ) : null}
      </button>

      {notificationsOpen ? (
        <div
          className="header-popover header-popover--wide p-3 animate-slide-down"
        >
          <div className="mb-2 flex items-center justify-between gap-3 px-1 py-1">
            <p className="text-sm font-semibold text-(--fg)">
              Notificaciones
            </p>
            <span className="shrink-0 text-xs text-(--fg-muted)">
              {unreadNotifications} sin leer
            </span>
          </div>
          <div className="max-h-[min(65dvh,28rem)] space-y-1.5 overflow-y-auto overscroll-contain px-0.5">
            {notifications.length === 0 ? (
              <div className="rounded-lg px-3 py-5 text-sm leading-relaxed text-(--fg-muted)">
                Sin novedades por ahora.
              </div>
            ) : (
              notifications.map((item) => {
                const ItemIcon = notificationListIcon(item.type);
                return (
                <Link
                  key={item.id}
                  href={item.href}
                  prefetch={panelLinkPrefetch}
                  onClick={() => {
                    void onNotificationOpened?.(item);
                    setNotificationsOpen(false);
                  }}
                  className="flex items-start gap-3 rounded-card px-3 py-3 transition-colors hover:bg-(--bg-subtle)"
                >
                  <span
                    className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-card bg-(--bg-subtle) text-(--fg-muted)"
                  >
                    <ItemIcon size={17} stroke={1.75} />
                  </span>
                  <span className="min-w-0 flex-1 space-y-1">
                    {item.categoryLabel ? (
                      <p className="text-xs font-medium uppercase tracking-wide text-(--fg-muted)">
                        {item.categoryLabel}
                      </p>
                    ) : null}
                    <p className="text-sm leading-relaxed text-(--fg)">
                      {item.title}
                    </p>
                    <p className="text-xs leading-relaxed text-(--fg-muted)">
                      {item.time}
                    </p>
                  </span>
                </Link>
                );
              })
            )}
          </div>
          {onMarkAllNotificationsRead && notifications.length > 0 ? (
            <div className="mt-2 border-t border-(--border) pt-2">
              <button
                type="button"
                className="w-full rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-(--fg-secondary) transition-colors hover:bg-(--bg-subtle) hover:text-(--fg)"
                onClick={() => {
                  void onMarkAllNotificationsRead();
                  setNotificationsOpen(false);
                }}
              >
                Marcar todas como leídas
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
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
    guestLoginLabel = 'Iniciar sesión',
    guestRegisterLabel = 'Crear cuenta',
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
  const [accountOpen, setAccountOpen] = useState(false);
  const [publicNavOpen, setPublicNavOpen] = useState<string | null>(null);
  const [headerScrolled, setHeaderScrolled] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const accountRef = useRef<HTMLDivElement | null>(null);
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
    setAccountOpen(false);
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
      if (!accountRef.current?.contains(target)) setAccountOpen(false);
      if (!publicNavRef.current?.contains(target)) setPublicNavOpen(null);
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMenuOpen(false);
      setAccountOpen(false);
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
  const userName = user?.name?.trim() || 'Usuario';
  const userAvatar = user?.avatar ?? null;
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
                        setAccountOpen(false);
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
              {resolvedTheme === 'dark' ? <IconSun size={16} /> : <IconMoon size={16} />}
            </button>
          )}

          {isLoggedIn && (
            <div className="relative" ref={accountRef}>
              <button
                type="button"
                onClick={() => {
                  setAccountOpen((prev) => !prev);
                  setMenuOpen(false);
                }}
                className="header-icon-chip overflow-hidden"
                aria-label="Panel de usuario"
                aria-expanded={accountOpen}
              >
                <HeaderAccountAvatar avatar={userAvatar} name={userName} sizeClass="h-full w-full rounded-button" bordered={false} />
              </button>

              {accountOpen && (
                <div
                  className="header-popover p-2 animate-slide-down"
                >
                  <div className="mb-1 flex items-center gap-3 rounded-lg px-2.5 py-2 bg-(--bg-subtle)">
                    <HeaderAccountAvatar avatar={userAvatar} name={userName} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-(--fg)">
                        {userName}
                      </p>
                      <p className="truncate text-xs text-(--fg-muted)">
                        {user?.email}
                      </p>
                    </div>
                  </div>

                  <nav className="space-y-1" aria-label="Navegación de panel">
                    {panelItems.map((item, index) => {
                      const ItemIcon = item.icon;
                      const active = isPanelNavActive(pathname, item.href);
                      const previousSection = panelItems[index - 1]?.section;
                      const showSectionDivider = item.section && item.section !== previousSection;
                      return (
                        <div key={item.href}>
                          {showSectionDivider ? (
                            <div className="my-2 px-2.5">
                              {item.sectionHidden ? (
                                <div className="border-t border-(--border)" />
                              ) : (
                                <p className="text-2xs font-semibold uppercase tracking-[0.14em] text-(--fg-muted)">
                                  {item.section}
                                </p>
                              )}
                            </div>
                          ) : null}
                        <Link
                          href={item.href}
                          prefetch={panelLinkPrefetch}
                          onClick={() => setAccountOpen(false)}
                          className={`group flex items-center gap-2.5 rounded-card px-2.5 py-2 text-sm transition-colors hover:bg-(--bg-subtle) ${active ? 'text-(--fg) bg-(--bg-subtle)' : 'text-(--fg-secondary) bg-transparent'}`}
                        >
                          <span
                            className={`w-9 h-9 rounded-button border flex items-center justify-center transition-colors ${active ? 'border-[color:var(--panel-nav-active-icon-border,var(--button-primary-border))] bg-[color:var(--panel-nav-active-icon-background,var(--button-primary-bg))] text-[color:var(--panel-nav-active-icon-color,var(--button-primary-color))]' : 'group-hover:border-(--border-strong) group-hover:text-(--fg) border-(--border) bg-(--bg-subtle)/70 text-(--fg-secondary)'}`}
                          >
                            <ItemIcon size={17} stroke={1.9} />
                          </span>
                          <span className="flex-1 truncate font-medium">{item.label}</span>
                          {item.badge ? (
                            <span
                              className="text-2xs font-medium px-1.5 py-[0.2rem] rounded-md border uppercase tracking-[0.04em] text-(--fg-muted) border-(--border)"
                            >
                              {item.badge}
                            </span>
                          ) : null}
                        </Link>
                        </div>
                      );
                    })}
                  </nav>

                  <div className="sticky -bottom-2 -mx-2 -mb-2 mt-2 border-t px-2 pb-2 pt-2 border-(--border) bg-(--surface)">
                    <button
                      type="button"
                      onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
                      className="group flex w-full items-center gap-2.5 rounded-card px-2.5 py-2 text-sm text-(--fg-secondary) transition-colors hover:bg-(--bg-subtle) sm:hidden"
                    >
                      <span className="flex h-9 w-9 items-center justify-center rounded-button border border-(--border)">
                        {resolvedTheme === 'dark' ? <IconSun size={17} stroke={1.9} /> : <IconMoon size={17} stroke={1.9} />}
                      </span>
                      <span className="font-medium">{resolvedTheme === 'dark' ? 'Modo claro' : 'Modo oscuro'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountOpen(false);
                        void logout();
                      }}
                      className="group w-full flex items-center gap-2.5 rounded-card px-2.5 py-2 text-sm transition-colors hover:bg-(--bg-subtle) text-(--fg-secondary)"
                    >
                      <span
                        className="w-9 h-9 rounded-button border flex items-center justify-center transition-colors group-hover:border-(--border-strong) group-hover:text-(--fg) border-(--border) text-(--fg-secondary)"
                      >
                        <IconLogout size={17} stroke={1.9} />
                      </span>
                      <span className="font-medium">Cerrar sesión</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {showPrimaryAction ? (
          <div className={desktopNavigationClass}>
            {isLoggedIn ? (
              <PanelButton onClick={handlePrimaryAction} variant="primary" size="sm" className="h-9 shrink-0 whitespace-nowrap px-4 text-sm">
                <PrimaryActionIcon size={13} /> {primaryActionLabel}
              </PanelButton>
            ) : (
              <div className="flex items-center gap-2">
                <PanelButton onClick={() => openAuth('login', entryOptions)} variant="secondary" size="sm" className="h-9 shrink-0 whitespace-nowrap px-4 text-sm">
                  {guestLoginLabel}
                </PanelButton>
                <PanelButton onClick={handleRegister} variant="primary" size="sm" className="h-9 shrink-0 whitespace-nowrap px-4 text-sm">
                  {guestRegisterLabel}
                </PanelButton>
              </div>
            )}
          </div>
          ) : null}

          {isLoggedIn && publicLinks.length === 0 && !renderMobileMenu ? (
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
                      {guestLoginLabel}
                    </PanelButton>
                    <PanelButton
                      onClick={() => {
                        setMenuOpen(false);
                        handleRegister();
                      }}
                      variant="primary"
                      className="w-full h-10 text-sm"
                    >
                      {guestRegisterLabel}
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
