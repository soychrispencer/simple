'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useToast } from '@simple/ui/panel';
import { OPEN_ORDER_STATUSES, restoOrderingApi, type RestoApiError, type RestoOrder, type RestoTable } from '@/lib/resto-api';

type Connection = 'connecting' | 'live' | 'polling';

type LiveOrdersValue = {
    status: 'loading' | 'ready' | 'error';
    error: RestoApiError | null;
    tables: RestoTable[];
    orders: RestoOrder[];
    newOrders: number;
    connection: Connection;
    refresh: () => Promise<void>;
    /** Aplica la respuesta de un command sin esperar al stream. */
    upsertOrder: (order: RestoOrder) => void;
    upsertTable: (table: RestoTable) => void;
    removeTable: (tableId: string) => void;
};

const Ctx = createContext<LiveOrdersValue | null>(null);

const POLL_MS = 15_000;
const RECONNECT_MS = 5_000;

/**
 * Pedidos y mesas del local en vivo (ADR-018): el stream SSE avisa que algo
 * cambió y aquí se vuelve a leer por la API (el evento solo trae metadatos).
 * Si el stream se corta, se consulta cada 15 s hasta que vuelva.
 */
export function LiveOrdersProvider({ locationId, children }: { locationId: string; children: ReactNode }) {
    const { toast } = useToast();
    const [tables, setTables] = useState<RestoTable[]>([]);
    const [orders, setOrders] = useState<RestoOrder[]>([]);
    const [status, setStatus] = useState<LiveOrdersValue['status']>('loading');
    const [error, setError] = useState<RestoApiError | null>(null);
    const [connection, setConnection] = useState<Connection>('connecting');
    const knownOrderIds = useRef<Set<string> | null>(null);
    const inflight = useRef<Promise<void> | null>(null);
    const again = useRef(false);

    const fetchAll = useCallback(async () => {
        const [tablesResult, ordersResult] = await Promise.all([
            restoOrderingApi.tables(locationId),
            restoOrderingApi.orders(locationId),
        ]);
        if (!tablesResult.ok || !ordersResult.ok) {
            const failure = !tablesResult.ok ? tablesResult.error : !ordersResult.ok ? ordersResult.error : null;
            setError(failure);
            setStatus((current) => (current === 'ready' ? current : 'error'));
            return;
        }
        const fresh = ordersResult.data;
        // Avisa de pedidos nuevos solo después de la primera carga.
        if (knownOrderIds.current) {
            for (const order of fresh) {
                if (!knownOrderIds.current.has(order.id) && order.status === 'received') {
                    toast(`Nuevo pedido #${order.number}${order.table ? ` · ${order.table.name}` : ''}`, 'info');
                }
            }
        }
        knownOrderIds.current = new Set(fresh.map((order) => order.id));
        setTables(tablesResult.data);
        setOrders(fresh);
        setError(null);
        setStatus('ready');
    }, [locationId, toast]);

    /** Junta ráfagas de eventos: como máximo una lectura en curso y una pendiente. */
    const refresh = useCallback(async () => {
        if (inflight.current) {
            again.current = true;
            return inflight.current;
        }
        inflight.current = (async () => {
            do {
                again.current = false;
                await fetchAll();
            } while (again.current);
        })().finally(() => {
            inflight.current = null;
        });
        return inflight.current;
    }, [fetchAll]);

    useEffect(() => {
        knownOrderIds.current = null;
        setStatus('loading');
        void refresh();
    }, [refresh]);

    useEffect(() => {
        let source: EventSource | null = null;
        let pollTimer: ReturnType<typeof setInterval> | null = null;
        let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
        let closed = false;

        const startPolling = () => {
            setConnection('polling');
            if (!pollTimer) pollTimer = setInterval(() => void refresh(), POLL_MS);
        };
        const stopPolling = () => {
            if (pollTimer) clearInterval(pollTimer);
            pollTimer = null;
        };
        const connect = () => {
            if (closed || typeof EventSource === 'undefined') {
                startPolling();
                return;
            }
            source = new EventSource(restoOrderingApi.streamUrl(locationId), { withCredentials: true });
            source.addEventListener('ready', () => {
                setConnection('live');
                stopPolling();
                // Lo que pasó mientras no había conexión.
                void refresh();
            });
            source.addEventListener('domain', (event) => {
                try {
                    const message = JSON.parse((event as MessageEvent).data) as { aggregateType?: string };
                    if (message.aggregateType === 'order' || message.aggregateType === 'table') void refresh();
                } catch {
                    void refresh();
                }
            });
            source.onerror = () => {
                source?.close();
                source = null;
                startPolling();
                if (!closed) reconnectTimer = setTimeout(connect, RECONNECT_MS);
            };
        };
        connect();
        return () => {
            closed = true;
            source?.close();
            stopPolling();
            if (reconnectTimer) clearTimeout(reconnectTimer);
        };
    }, [locationId, refresh]);

    const upsertOrder = useCallback((order: RestoOrder) => {
        knownOrderIds.current?.add(order.id);
        setOrders((current) => (current.some((item) => item.id === order.id)
            ? current.map((item) => (item.id === order.id ? order : item))
            : [order, ...current]));
        // El estado de la mesa se deriva en el servidor.
        void refresh();
    }, [refresh]);

    const upsertTable = useCallback((table: RestoTable) => {
        setTables((current) => (current.some((item) => item.id === table.id)
            ? current.map((item) => (item.id === table.id ? table : item))
            : [...current, table].sort((a, b) => a.position - b.position)));
    }, []);

    const removeTable = useCallback((tableId: string) => {
        setTables((current) => current.filter((item) => item.id !== tableId));
    }, []);

    const value = useMemo<LiveOrdersValue>(() => ({
        status,
        error,
        tables,
        orders,
        newOrders: orders.filter((order) => order.status === 'received').length,
        connection,
        refresh,
        upsertOrder,
        upsertTable,
        removeTable,
    }), [connection, error, orders, refresh, removeTable, status, tables, upsertOrder, upsertTable]);

    return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLiveOrders(): LiveOrdersValue {
    const value = useContext(Ctx);
    if (!value) throw new Error('useLiveOrders debe usarse dentro de LiveOrdersProvider');
    return value;
}

/** Igual que `useLiveOrders`, pero null si el módulo no está activo en el local. */
export function useOptionalLiveOrders(): LiveOrdersValue | null {
    return useContext(Ctx);
}

export function isOpenOrder(order: RestoOrder): boolean {
    return OPEN_ORDER_STATUSES.includes(order.status);
}
