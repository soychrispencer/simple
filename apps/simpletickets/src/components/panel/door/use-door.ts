'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { TicketAccessOverviewResponse, TicketCheckinInput, TicketCheckinView, TicketOfflineManifest } from '@simple/types';
import { checkOffline, deleteManifest, isMovement, loadManifest, loadQueue, storeManifest, storeQueue, type QueuedCheckin } from '@/lib/door-offline';
import { getOrCreateScannerDeviceId } from '@/lib/format';
import { fetchAccessOverview, submitTicketCheckin, TicketsApiError } from '@/lib/tickets-api';
import { fetchManifest } from '@/lib/tickets-panel-api';

const SERVER_WAIT_MS = 6_000;
/** Falló la red o el servidor; no es una respuesta sobre la entrada. */
const isUnreachable = (err: unknown) => !(err instanceof TicketsApiError) || err.status >= 500;
const withTimeout = <T,>(promise: Promise<T>) => Promise.race([promise, new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error('Sin respuesta')), SERVER_WAIT_MS))]);

export type DoorScan = { view: TicketCheckinView; offline: boolean };

export function useDoor(eventId: string, accessPointId: string) {
    const [overview, setOverview] = useState<TicketAccessOverviewResponse | null>(null);
    const [online, setOnline] = useState(true);
    const [pending, setPending] = useState(0);
    const [copyAt, setCopyAt] = useState<string | null>(null);
    const [conflicts, setConflicts] = useState<string[]>([]);
    const manifest = useRef<TicketOfflineManifest | null>(null);
    const queue = useRef<QueuedCheckin[]>([]);
    const flushing = useRef<Promise<void> | null>(null);
    const ready = useRef<Promise<void>>(Promise.resolve());

    const flush = useCallback((): Promise<void> => {
        flushing.current ??= (async () => {
            await ready.current;
            while (queue.current.length) {
                const item = queue.current[0]!;
                try {
                    const view = await withTimeout(submitTicketCheckin(item.eventId, item.payload));
                    if (!isMovement(view.result)) setConflicts((prev) => [...prev, `${item.label}: ${view.result === 'already_used' ? 'ya había entrado por otra puerta' : 'el servidor no la reconoció'}`]);
                    setOnline(true);
                } catch (err) {
                    // Sin red o sin sesión se conserva la cola; otro rechazo se informa y se quita.
                    if (isUnreachable(err)) return setOnline(false);
                    if (err instanceof TicketsApiError && [401, 403, 429].includes(err.status)) return;
                    setConflicts((prev) => [...prev, `${item.label}: ${(err as Error).message}`]);
                }
                queue.current = queue.current.slice(1);
                setPending(queue.current.length);
                await storeQueue(queue.current).catch(() => {});
            }
        })().finally(() => { flushing.current = null; });
        return flushing.current;
    }, []);

    const refresh = useCallback(async () => {
        if (!eventId) return;
        await flush();
        try {
            const data = await withTimeout(fetchAccessOverview(eventId));
            setOnline(true);
            setOverview(data);
            // Con ingresos sin enviar, la copia local sabe más que el servidor.
            if (queue.current.length) return;
            const fresh = await fetchManifest(eventId);
            if (queue.current.length) return;
            manifest.current = fresh;
            setCopyAt(fresh.generatedAt);
            await storeManifest(fresh).catch(() => {});
        } catch (err) {
            if (isUnreachable(err)) setOnline(false);
        }
    }, [eventId, flush]);

    useEffect(() => {
        if (!eventId) return;
        let active = true;
        manifest.current = null;
        setOverview(null);
        setCopyAt(null);
        ready.current = (async () => {
            const [saved, items] = await Promise.all([loadManifest(eventId).catch(() => undefined), loadQueue().catch(() => [])]);
            if (!active) return;
            manifest.current = saved ?? null;
            setCopyAt(saved?.generatedAt ?? null);
            if (!queue.current.length) queue.current = items;
            setPending(queue.current.length);
        })();
        void ready.current.then(() => { if (active) void refresh(); });
        const timer = window.setInterval(() => void refresh(), 30_000);
        const onOnline = () => void refresh();
        const onOffline = () => setOnline(false);
        window.addEventListener('online', onOnline);
        window.addEventListener('offline', onOffline);
        return () => { active = false; window.clearInterval(timer); window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline); };
    }, [eventId, refresh]);

    const scan = useCallback(async (qrPayload: string, source: 'camera' | 'manual' | 'attendee_list', direction: 'in' | 'out'): Promise<DoorScan> => {
        const at = Date.now();
        const payload: TicketCheckinInput = { qrPayload: qrPayload.trim(), deviceId: getOrCreateScannerDeviceId(), accessPointId: accessPointId || null, idempotencyKey: `chk-${crypto.randomUUID()}`, scannedAt: new Date(at).toISOString(), source, direction };
        await ready.current;
        if (navigator.onLine) {
            try {
                if (queue.current.length) await flush();
                const view = await withTimeout(submitTicketCheckin(eventId, payload));
                setOnline(true);
                const entry = manifest.current?.tickets.find((t) => t.code === view.ticket?.code);
                if (entry && isMovement(view.result)) { entry.status = 'used'; entry.inside = view.result !== 'checked_out'; }
                void fetchAccessOverview(eventId).then(setOverview).catch(() => {});
                return { view, offline: false };
            } catch (err) {
                if (!isUnreachable(err)) throw err;
            }
        }
        setOnline(false);
        const copy = manifest.current;
        if (!copy) throw new Error('No hay conexión y este teléfono todavía no tiene la lista del evento.');
        const view = await checkOffline(copy, { qrPayload, camera: source === 'camera', direction, idempotencyKey: payload.idempotencyKey, at });
        if (isMovement(view.result)) {
            manifest.current = copy;
            // Misma clave que el intento en línea: si el servidor alcanzó a recibirlo, no se cuenta dos veces.
            queue.current = [...queue.current, { eventId, label: view.ticket?.attendeeName || view.ticket?.code || 'Entrada', payload: { ...payload, source: 'offline_queue' } }];
            setPending(queue.current.length);
            await Promise.all([storeQueue(queue.current), storeManifest(copy)]);
        }
        return { view, offline: true };
    }, [eventId, accessPointId, flush]);

    const forget = useCallback(async () => {
        await deleteManifest(eventId);
        manifest.current = null;
        setCopyAt(null);
    }, [eventId]);

    return { overview, online, pending, copyAt, conflicts, clearConflicts: () => setConflicts([]), scan, refresh, forget };
}
