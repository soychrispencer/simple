'use client';

import type { ComponentType } from 'react';
import {
    BOTTOM_NAV_ITEM_CLASS,
    BOTTOM_NAV_ITEM_COMPACT_CLASS,
    BOTTOM_NAV_LABEL_CLASS,
} from './bottom-nav-styles';

type TablerIconProps = {
    size?: number;
    strokeWidth?: number;
    stroke?: number;
    className?: string;
};

export type BottomNavPrimaryActionProps = {
    icon: ComponentType<TablerIconProps>;
    label: string;
    active?: boolean;
    boxShadow?: string;
    labelClassName?: string;
};

export function BottomNavPrimaryAction({
    icon: Icon,
    label,
    active: _active = false,
    boxShadow,
    labelClassName = BOTTOM_NAV_LABEL_CLASS,
}: BottomNavPrimaryActionProps) {
    return (
        <>
            <div
                className="flex h-11 w-11 items-center justify-center rounded-button bg-(--button-primary-bg) text-(--button-primary-color) shadow-(--button-primary-shadow)"
                style={boxShadow ? { boxShadow } : undefined}
            >
                <Icon size={18} strokeWidth={2.5} stroke={2.5} />
            </div>
            <span className={`${labelClassName} text-(--fg)`}>
                {label}
            </span>
        </>
    );
}

export type BottomNavStandardItemProps = {
    icon: ComponentType<TablerIconProps>;
    label: string;
    active?: boolean;
    labelClassName?: string;
};

export function BottomNavStandardItem({
    icon: Icon,
    label,
    active = false,
    labelClassName = BOTTOM_NAV_LABEL_CLASS,
}: BottomNavStandardItemProps) {
    const colorClass = active ? 'text-(--accent-ink)' : 'text-(--fg-muted)';

    return (
        <>
            <Icon size={20} strokeWidth={active ? 2 : 1.6} stroke={active ? 2 : 1.6} className={colorClass} />
            <span className={`${labelClassName} ${colorClass} ${active ? 'font-semibold' : 'font-medium'}`}>
                {label}
            </span>
        </>
    );
}

export function bottomNavItemClassName(active: boolean, compact: boolean): string {
    const base = compact ? BOTTOM_NAV_ITEM_COMPACT_CLASS : BOTTOM_NAV_ITEM_CLASS;
    return active ? `${base} bottom-nav-item--active` : base;
}
