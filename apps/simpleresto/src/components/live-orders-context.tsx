'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useToast } from '@simple/ui/panel';
import { courseLabel, orderPlace } from '@/components/orders/order-place';
import { useQueuedSales } from '@/lib/offline-queue';
import { OPEN_ORDER_STATUSES, restoOrderingApi, type RestoApiError, type RestoOrder, type RestoOrderStatus, type RestoTable, type RestoTableCall } from '@/lib/resto-api';

type Connection = 'connecting' | 'live' | 'polling';

type LiveOrdersValue = {
    status: 'loading' | 'ready' | 'error';
    error: RestoApiError | null;
    tables: RestoTable[];
    orders: RestoOrder[];
    /** Mesas que llaman, de la que más espera a la más nueva. */
    calls: RestoTableCall[];
    attendCalls: (tableId: string) => Promise<void>;
    newOrders: number;
    readyOrders: number;
    connection: Connection;
    /** Cambia con cada lectura; quien muestre la caja la usa para volver a leer. */
    revision: number;
    /** Pantalla de cobro abierta por estos pedidos: ella avisa del pago, no un toast. */
    watchPayment: (orderIds: string[]) => () => void;
    refresh: () => Promise<void>;
    /** Aplica la respuesta de un command sin esperar al stream. */
    upsertOrder: (order: RestoOrder) => void;
    upsertTable: (table: RestoTable) => void;
    removeTable: (tableId: string) => void;
};

const Ctx = createContext<LiveOrdersValue | null>(null);

const POLL_MS = 15_000;
const RECONNECT_MS = 5_000;

/** Un tiempo en espera no es un pedido nuevo hasta que lo marchan. */
const stageOf = (order: RestoOrder) => (order.held ? 'held' : order.status);

/**
 * Pedidos y mesas del local en vivo (ADR-018): el stream SSE avisa que algo
 * cambió y aquí se vuelve a leer por la API (el evento solo trae metadatos).
 * Si el stream se corta, se consulta cada 15 s hasta que vuelva.
 */
export function LiveOrdersProvider({ locationId, children }: { locationId: string; children: ReactNode }) {
    const { toast } = useToast();
    const [tables, setTables] = useState<RestoTable[]>([]);
    const [serverOrders, setOrders] = useState<RestoOrder[]>([]);
    const queued = useQueuedSales();
    /** Lo cobrado en efectivo sin internet se ve pagado, para no cobrarlo dos veces. */
    const orders = useMemo(() => {
        const paid = new Map(queued.filter((sale) => !sale.error).flatMap((sale) => (sale.payment?.body.orderIds ?? []).map((id) => [id, sale.createdAt] as const)));
        return paid.size === 0 ? serverOrders : serverOrders.map((order) => (paid.has(order.id) && !order.paidAt ? { ...order, paidAt: paid.get(order.id)!, paidMinor: order.totalMinor, dueMinor: 0 } : order));
    }, [queued, serverOrders]);
    const [calls, setCalls] = useState<RestoTableCall[]>([]);
    const knownCalls = useRef<Set<string> | null>(null);
    const [status, setStatus] = useState<LiveOrdersValue['status']>('loading');
    const [error, setError] = useState<RestoApiError | null>(null);
    const [connection, setConnection] = useState<Connection>('connecting');
    /** Último estado visto de cada pedido, para avisar solo de lo que cambió en otro dispositivo. */
    const knownStatus = useRef<Map<string, RestoOrderStatus | 'held'> | null>(null);
    const knownPaid = useRef<Set<string>>(new Set());
    const watched = useRef<string[][]>([]);
    const [revision, setRevision] = useState(0);
    const inflight = useRef<Promise<void> | null>(null);
    const again = useRef(false);

    const fetchAll = useCallback(async () => {
        const [tablesResult, ordersResult, callsResult] = await Promise.all([
            restoOrderingApi.tables(locationId),
            restoOrderingApi.orders(locationId),
            restoOrderingApi.calls(locationId),
        ]);
        if (!tablesResult.ok || !ordersResult.ok) {
            const failure = !tablesResult.ok ? tablesResult.error : !ordersResult.ok ? ordersResult.error : null;
            setError(failure);
            setStatus((current) => (current === 'ready' ? current : 'error'));
            return;
        }
        const fresh = ordersResult.data;
        // Avisa solo después de la primera carga.
        const known = knownStatus.current;
        if (known) {
            for (const order of fresh) {
                const before = known.get(order.id);
                if (before === stageOf(order)) continue;
                const label = `#${order.number} · ${orderPlace(order)}`;
                if (before === 'held' && order.status !== 'cancelled') toast(`A marchar: ${label} · ${courseLabel(order.course)}`, 'info');
                else if (!before && stageOf(order) === 'received') toast(`Nuevo pedido ${label}`, 'info');
                else if (before && order.status === 'ready') toast(`Listo para llevar: ${label}`, 'success');
                else if (before && order.status === 'cancelled') toast(`Pedido anulado: ${label}`, 'error');
            }
        }
        if (callsResult.ok) {
            for (const call of callsResult.data) {
                if (!knownCalls.current || knownCalls.current.has(call.id)) continue;
                const table = tablesResult.data.find((item) => item.id === call.tableId);
                toast(`${table?.name ?? 'Una mesa'} ${call.kind === 'bill' ? 'pide la cuenta' : 'llama al garzón'}`, 'info');
            }
            knownCalls.current = new Set(callsResult.data.map((call) => call.id));
            setCalls(callsResult.data);
        }
        knownStatus.current = new Map(fresh.map((order) => [order.id, stageOf(order)]));
        knownPaid.current = new Set(fresh.filter((order) => order.paidAt).map((order) => order.id));
        setTables(tablesResult.data);
        setOrders(fresh);
        setError(null);
        setStatus('ready');
        setRevision((current) => current + 1);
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
        knownStatus.current = null;
        knownCalls.current = null;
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
                    if (['order', 'table', 'payment', 'shift', 'delivery', 'fiscal_document'].includes(message.aggregateType ?? '')) void refresh();
                    // No cambian pedidos ni mesas: solo avisan a la pantalla que las muestra.
                    else if (['chat', 'reservation', 'feedback', 'customer'].includes(message.aggregateType ?? '')) setRevision((current) => current + 1);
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
        knownStatus.current?.set(order.id, order.status);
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

    const attendCalls = useCallback(async (tableId: string) => {
        const result = await restoOrderingApi.attendCalls(locationId, tableId);
        if (result.ok) setCalls(result.data);
        else toast(result.error.message, 'error');
    }, [locationId, toast]);

    const watchPayment = useCallback((orderIds: string[]) => {
        watched.current.push(orderIds);
        return () => {
            watched.current = watched.current.filter((ids) => ids !== orderIds);
        };
    }, []);

    const value = useMemo<LiveOrdersValue>(() => ({
        status,
        error,
        tables,
        orders,
        calls,
        attendCalls,
        newOrders: orders.filter((order) => order.status === 'received' && !order.held).length,
        readyOrders: orders.filter((order) => order.status === 'ready').length,
        connection,
        revision,
        watchPayment,
        refresh,
        upsertOrder,
        upsertTable,
        removeTable,
    }), [attendCalls, calls, connection, error, orders, refresh, removeTable, revision, status, tables, upsertOrder, upsertTable, watchPayment]);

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
