'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { IconMoon, IconPlus, IconSun } from '@tabler/icons-react';
import { ThemeToggleButton } from '../theme-toggle-button';
import { PanelAccountMenu, type PanelAccountMenuProps } from './panel-account-menu';

/** El botón grande de la app: uno solo, el mismo en todas las secciones. */
export type PanelPrimaryAction = { label: string; /** Sin el signo «+», cuando no crea algo. */ plain?: boolean } & ({ href: string; onClick?: never } | { href?: never; onClick: () => void });

function PrimaryButton({ label, plain, href, onClick }: PanelPrimaryAction) {
    // En su propia página no hace falta, pero guarda su lugar para que nada se mueva.
    const here = usePathname() === href;
    const className = `simple-chip simple-chip--ink ${here ? 'invisible' : ''}`;
    const content = <>{plain ? null : <IconPlus size={18} aria-hidden />} {label}</>;
    return href !== undefined
        ? <Link href={href} className={className}>{content}</Link>
        : <button type="button" onClick={onClick} className={className}>{content}</button>;
}

/**
 * Arriba a la derecha del panel, igual en todas las secciones: avisos, claro u oscuro, cuenta y el botón
 * grande de la app. Lo propio de cada sección va más abajo, en `PanelSectionBar`.
 */
export function PanelFrameTools({ notificationSlot, primary, ...account }: PanelAccountMenuProps & { notificationSlot?: ReactNode; primary?: PanelPrimaryAction | null }) {
    const ref = useRef<HTMLDivElement>(null);

    // El título necesita saber cuánto espacio dejarles.
    useLayoutEffect(() => {
        const node = ref.current;
        const frame = node?.closest<HTMLElement>('.simple-frame');
        if (!node || !frame) return;
        const observer = new ResizeObserver(() => {
            if (node.offsetWidth > 0) frame.style.setProperty('--tools', `${node.offsetWidth + 16}px`);
        });
        observer.observe(node);
        return () => observer.disconnect();
    }, []);

    return (
        <div className="simple-frame__tools">
            <div ref={ref} className="simple-frame__tools-row">
                {notificationSlot}
                <ThemeToggleButton SunIcon={IconSun} MoonIcon={IconMoon} />
                <PanelAccountMenu {...account} />
                {primary ? <PrimaryButton {...primary} /> : null}
            </div>
        </div>
    );
}
