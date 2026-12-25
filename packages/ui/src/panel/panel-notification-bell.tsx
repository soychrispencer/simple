'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
    IconBell, IconCalendar, IconCalendarCancel, IconCash, IconMessage, IconPackage, IconTag, IconUsers,
} from '@tabler/icons-react';
import { fmtTimeAgo } from '@simple/utils';

const ICONS = {
    message: IconMessage,
    calendar: IconCalendar,
    cancel: IconCalendarCancel,
    order: IconPackage,
    payment: IconCash,
    price: IconTag,
    people: IconUsers,
    other: IconBell,
};

export type PanelNotificationItem = {
    id: string;
    kind: keyof typeof ICONS;
    title: string;
    body?: string;
    /** De qué se trata, junto a la hora («Mis compras»). */
    label?: string;
    createdAt: number;
    href?: string | null;
    unread: boolean;
};

export type PanelNotificationBellProps = {
    items: PanelNotificationItem[];
    /** Si no se entrega, cuenta las no leídas de la lista. */
    unreadCount?: number;
    /** Al abrir la lista (p. ej. para darlas por vistas). */
    onOpen?: () => void;
    onItemOpened?: (id: string) => void;
    onMarkAllRead?: () => void;
    prefetch?: boolean;
};

/** Campana y lista de notificaciones: la misma en todas las apps. */
export function PanelNotificationBell({ items, unreadCount, onOpen, onItemOpened, onMarkAllRead, prefetch }: PanelNotificationBellProps) {
    const pathname = usePathname();
    const [open, setOpen] = useState(false);
    // Las que estaban sin leer al abrir siguen marcadas mientras la lista está a la vista.
    const [fresh, setFresh] = useState<string[]>([]);
    const ref = useRef<HTMLDivElement>(null);
    const unread = unreadCount ?? items.filter((item) => item.unread).length;

    useEffect(() => setOpen(false), [pathname]);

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

    const toggle = () => {
        if (!open) {
            setFresh(items.filter((item) => item.unread).map((item) => item.id));
            onOpen?.();
        }
        setOpen(!open);
    };

    return (
        <div className="relative" ref={ref}>
            <button
                type="button"
                onClick={toggle}
                className="header-icon-chip relative"
                aria-label={unread > 0 ? `Notificaciones, ${unread} sin leer` : 'Notificaciones'}
                aria-expanded={open}
            >
                <IconBell size={20} stroke={1.8} aria-hidden />
                {unread > 0 ? <span className="simple-count" aria-hidden>{unread > 9 ? '9+' : unread}</span> : null}
            </button>

            {open ? (
                <div className="header-popover header-popover--wide simple-notifications animate-slide-down">
                    <div className="simple-notifications__head">
                        <p className="text-xl font-semibold tracking-tight">Notificaciones</p>
                        {onMarkAllRead && unread > 0 ? (
                            <button type="button" className="simple-link text-sm" onClick={() => { setFresh([]); onMarkAllRead(); }}>Marcar leídas</button>
                        ) : null}
                    </div>
                    {items.length === 0 ? (
                        <p className="px-3 pb-3 text-(--fg-muted)">Sin novedades por ahora.</p>
                    ) : (
                        <ul className="simple-notifications__list">
                            {items.map((item) => {
                                const Icon = ICONS[item.kind];
                                const isUnread = item.unread || fresh.includes(item.id);
                                const content = (
                                    <>
                                        <span className="simple-notifications__icon"><Icon size={18} stroke={1.8} aria-hidden /></span>
                                        <span className="min-w-0 flex-1">
                                            <span className="line-clamp-2 block font-medium">{item.title}</span>
                                            {item.body ? <span className="line-clamp-2 block text-sm text-(--fg-muted)">{item.body}</span> : null}
                                            <span className="block text-sm text-(--fg-muted)">
                                                {item.label ? `${item.label}, ${fmtTimeAgo(item.createdAt).toLowerCase()}` : fmtTimeAgo(item.createdAt)}
                                            </span>
                                        </span>
                                        {isUnread ? <span className="simple-notifications__dot"><span className="sr-only">Sin leer</span></span> : null}
                                    </>
                                );
                                return (
                                    <li key={item.id}>
                                        {item.href ? (
                                            <Link
                                                href={item.href}
                                                prefetch={prefetch}
                                                onClick={() => { onItemOpened?.(item.id); setOpen(false); }}
                                                className="simple-notifications__item"
                                            >
                                                {content}
                                            </Link>
                                        ) : (
                                            <div className="simple-notifications__item">{content}</div>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>
            ) : null}
        </div>
    );
}
