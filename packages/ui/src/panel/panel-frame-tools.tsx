'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IconMoon, IconSun } from '@tabler/icons-react';
import { ThemeToggleButton } from '../theme-toggle-button';
import { PanelAccountActions, type PanelAccountActionsProps } from './panel-account-actions';

type PanelFrameToolsProps = Pick<PanelAccountActionsProps, 'accountHref' | 'accountLabel' | 'siteHref' | 'siteLabel' | 'onLogout'> & {
    notificationSlot?: ReactNode;
    /** Foto o ícono de quien está dentro. */
    avatar: ReactNode;
    userName: string;
    roleLabel: string;
    /** Con qué perfil o espacio se trabaja. */
    context?: ReactNode;
    /** Controles propios de la app. */
    tools?: ReactNode;
    /** Visita sin cuenta: en vez de sus datos, cómo entrar. */
    guestSlot?: ReactNode;
};

/** Arriba a la derecha del panel, en el mismo lugar y orden que en el encabezado del sitio: avisos, claro u oscuro y cuenta. */
export function PanelFrameTools({ notificationSlot, avatar, userName, roleLabel, context, tools, guestSlot, ...account }: PanelFrameToolsProps) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const onPointerDown = (event: PointerEvent) => {
            if (!ref.current?.contains(event.target as Node)) setOpen(false);
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            setOpen(false);
            ref.current?.querySelector('button')?.focus();
        };
        document.addEventListener('pointerdown', onPointerDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [open]);

    return (
        <div className="simple-frame__tools">
            {notificationSlot}
            <ThemeToggleButton SunIcon={IconSun} MoonIcon={IconMoon} />
            <div className="relative" ref={ref}>
                <button
                    type="button"
                    onClick={() => setOpen((current) => !current)}
                    className="header-icon-chip header-icon-chip--person overflow-hidden"
                    aria-label={guestSlot ? 'Entrar' : `Tu cuenta, ${userName}`}
                    aria-expanded={open}
                >
                    {avatar}
                </button>
                {open ? (
                    <div className="header-popover simple-account animate-slide-down">
                        {guestSlot ?? (
                            <div className="simple-account__who">
                                <p className="truncate font-semibold">{userName}</p>
                                <p className="truncate text-sm text-(--fg-muted)">{roleLabel}</p>
                            </div>
                        )}
                        {context ? <div className="mb-2">{context}</div> : null}
                        {guestSlot ? null : <PanelAccountActions {...account} theme={false} onNavigate={() => setOpen(false)} />}
                        {tools ? <div className="mt-2 flex">{tools}</div> : null}
                    </div>
                ) : null}
            </div>
        </div>
    );
}
