'use client';

import type { ComponentType, ReactNode } from 'react';
import { IconDots } from '@tabler/icons-react';

export type SimpleBarItem = {
    href: string;
    label: string;
    icon: ComponentType<{ size?: number; stroke?: number }>;
    active?: boolean;
    /** Cuántos hay, sobre el ícono: productos en el carro. */
    count?: number;
};

export type SimpleBarProps = {
    items: SimpleBarItem[];
    LinkComponent: ComponentType<{
        href: string;
        className?: string;
        children: ReactNode;
        'aria-current'?: 'page' | undefined;
        'data-active'?: true | undefined;
    }>;
    onMoreClick?: () => void;
    moreLabel?: string;
    moreActive?: boolean;
    ariaLabel?: string;
};

/**
 * Barra de abajo de las apps: cápsula flotante; el punto se desliza hasta la sección activa.
 * Entre 3 y 5 lugares contando «Más». Estilos en theme-simple.css.
 */
export function SimpleBar({
    items,
    LinkComponent,
    onMoreClick,
    moreLabel = 'Más',
    moreActive = false,
    ariaLabel = 'Navegación principal',
}: SimpleBarProps) {
    const activeIndex = moreActive ? items.length : items.findIndex((item) => item.active);

    return (
        <nav className="simple-bar" aria-label={ariaLabel} data-items={items.length + (onMoreClick ? 1 : 0)} data-active={activeIndex}>
            {items.map(({ href, label, icon: Icon, count = 0 }, index) => {
                const active = index === activeIndex;
                return (
                    <LinkComponent
                        key={href}
                        href={href}
                        className="simple-bar__item"
                        aria-current={active ? 'page' : undefined}
                        data-active={active || undefined}
                    >
                        <span className="relative">
                            <Icon size={22} stroke={active ? 2 : 1.6} />
                            {count > 0 ? <span className="simple-count simple-count--bar">{count > 99 ? '99+' : count}</span> : null}
                        </span>
                        <span>{label}</span>
                    </LinkComponent>
                );
            })}
            {onMoreClick ? (
                <button type="button" onClick={onMoreClick} className="simple-bar__item" data-active={moreActive || undefined}>
                    <IconDots size={22} stroke={moreActive ? 2 : 1.6} />
                    <span>{moreLabel}</span>
                </button>
            ) : null}
            <i className="simple-bar__dot" aria-hidden />
        </nav>
    );
}
