'use client';

import Link from 'next/link';
import { IconArrowUpRight, IconLayoutDashboard, IconLogout, IconMoon, IconSettings, IconSun } from '@tabler/icons-react';
import { useThemeToggle } from '../theme-provider';

export type PanelAccountActionsProps = {
    /** Desde el sitio: entrar al panel. */
    panelHref?: string | null;
    /** Desde el panel: volver al sitio. */
    siteHref?: string | null;
    siteLabel?: string;
    settingsHref?: string | null;
    onLogout?: () => void;
    onNavigate?: () => void;
    /** «phone»: el modo claro u oscuro solo sale en el teléfono, porque en computador su botón está al lado. */
    theme?: 'always' | 'phone';
};

/** Lo que se hace con la cuenta: las mismas opciones en el menú del avatar y en el completo del teléfono. */
export function PanelAccountActions({ panelHref, siteHref, siteLabel = 'Volver al sitio', settingsHref, onLogout, onNavigate, theme = 'always' }: PanelAccountActionsProps) {
    const { isDark, toggle } = useThemeToggle();
    const ThemeIcon = isDark ? IconSun : IconMoon;

    return (
        <>
            {panelHref ? (
                <Link href={panelHref} onClick={onNavigate} className="simple-side__item">
                    <IconLayoutDashboard size={20} stroke={1.8} aria-hidden />
                    Ir a mi panel
                </Link>
            ) : null}
            {siteHref ? (
                <Link href={siteHref} onClick={onNavigate} className="simple-side__item">
                    <IconArrowUpRight size={20} stroke={1.8} aria-hidden />
                    {siteLabel}
                </Link>
            ) : null}
            {settingsHref ? (
                <Link href={settingsHref} onClick={onNavigate} className="simple-side__item">
                    <IconSettings size={20} stroke={1.8} aria-hidden />
                    Configuración
                </Link>
            ) : null}
            <button type="button" onClick={toggle} className={`simple-side__item ${theme === 'phone' ? 'sm:hidden' : ''}`}>
                <ThemeIcon size={20} stroke={1.8} aria-hidden />
                {isDark ? 'Modo claro' : 'Modo oscuro'}
            </button>
            {onLogout ? (
                <button type="button" onClick={() => { onNavigate?.(); onLogout(); }} className="simple-side__item">
                    <IconLogout size={20} stroke={1.8} aria-hidden />
                    Cerrar sesión
                </button>
            ) : null}
        </>
    );
}
