'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { PanelNotificationBell, type PanelNotificationItem } from '@simple/ui/panel';
import { fetchNotifications, markNotificationsSeen, type AgendaNotification } from '@/lib/agenda-api';

const POLL_INTERVAL_MS = 2 * 60 * 1000;

/** Reservas, cancelaciones y citas de hoy. Al abrir la lista se dan por vistas. */
export function NotificationBell() {
    const [notifications, setNotifications] = useState<AgendaNotification[]>([]);
    const [lastSeenAt, setLastSeenAt] = useState<number | null>(null);

    const load = useCallback(async () => {
        try {
            const result = await fetchNotifications();
            setNotifications(result.items);
            setLastSeenAt(result.lastSeenAt);
        } catch {
            // Se reintenta en la próxima consulta.
        }
    }, []);

    useEffect(() => {
        void load();
        const interval = setInterval(() => void load(), POLL_INTERVAL_MS);
        return () => clearInterval(interval);
    }, [load]);

    const items = useMemo<PanelNotificationItem[]>(() => notifications.map((item) => ({
        id: item.id,
        kind: item.type === 'cancellation' ? 'cancel' : 'calendar',
        title: item.title,
        body: item.body,
        createdAt: item.createdAt,
        href: '/panel/agenda',
        unread: lastSeenAt === null || item.createdAt > lastSeenAt,
    })), [lastSeenAt, notifications]);

    const markSeen = () => {
        if (!items.some((item) => item.unread)) return;
        setLastSeenAt(Date.now());
        void markNotificationsSeen().catch(() => undefined);
    };

    return <PanelNotificationBell items={items} onOpen={markSeen} />;
}
