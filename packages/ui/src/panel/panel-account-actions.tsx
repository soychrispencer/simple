'use client';

import Link from 'next/link';
import { IconArrowUpRight, IconLogout, IconMoon, IconSun, IconUser } from '@tabler/icons-react';
import { useThemeToggle } from '../theme-provider';

export type PanelAccountActionsProps = {
    accountHref?: string | null;
    accountLabel?: string;
    siteHref?: string | null;
    siteLabel?: string;
    onLogout?: () => void;
    onNavigate?: () => void;
};

/** Lo que se hace con la cuenta: mismas opciones en el menú de computador y en el del celular. */
export function PanelAccountActions({ accountHref, accountLabel = 'Mi cuenta', siteHref, siteLabel = 'Ver el sitio', onLogout, onNavigate }: PanelAccountActionsProps) {
    const { isDark, toggle } = useThemeToggle();
    const ThemeIcon = isDark ? IconSun : IconMoon;

    return (
        <>
            {accountHref ? (
                <Link href={accountHref} onClick={onNavigate} className="simple-side__item">
                    <IconUser size={20} stroke={1.8} aria-hidden />
                    {accountLabel}
                </Link>
            ) : null}
            {siteHref ? (
                <Link href={siteHref} onClick={onNavigate} className="simple-side__item">
                    <IconArrowUpRight size={20} stroke={1.8} aria-hidden />
                    {siteLabel}
                </Link>
            ) : null}
            <button type="button" onClick={toggle} className="simple-side__item">
                <ThemeIcon size={20} stroke={1.8} aria-hidden />
                {isDark ? 'Modo claro' : 'Modo oscuro'}
            </button>
            {onLogout ? (
                <button type="button" onClick={onLogout} className="simple-side__item">
                    <IconLogout size={20} stroke={1.8} aria-hidden />
                    Cerrar sesión
                </button>
            ) : null}
        </>
    );
}
