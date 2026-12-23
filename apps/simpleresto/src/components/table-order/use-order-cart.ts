'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { PublicMenu, PublicMenuProduct } from '@/lib/public-menu';
import { createIdempotencyKey } from '@/lib/resto-api';

export const MAX_QUANTITY = 20;
export const MAX_LINES = 30;

export type CartLine = { id: string; productId: string; optionIds: string[]; quantity: number; note: string | null };

/** Línea del carrito contrastada con la carta vigente. */
export type ResolvedLine = CartLine & {
    name: string;
    options: string[];
    /** Estimación para mostrar: el precio definitivo lo calcula el servidor al pedir. */
    estimateMinor: number;
    available: boolean;
};

type Stored = {
    lines: CartLine[];
    /** Clave del último envío: sobrevive a una recarga para no duplicar el pedido. */
    attempt: { body: string; key: string } | null;
    lastOrder: { trackingToken: string; number: number } | null;
};

const orderTableKey = (trackingToken: string) => `simpleresto:pedido:${trackingToken}`;

/** Token de mesa con que este teléfono hizo el pedido; el servidor no lo devuelve en el seguimiento. */
export function readOrderTableToken(trackingToken: string): string | null {
    try {
        return sessionStorage.getItem(orderTableKey(trackingToken));
    } catch {
        return null;
    }
}

const EMPTY: Stored = { lines: [], attempt: null, lastOrder: null };

function read(storageKey: string): Stored {
    try {
        const parsed = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') as Partial<Stored> | null;
        return parsed && Array.isArray(parsed.lines) ? { ...EMPTY, ...parsed } : EMPTY;
    } catch {
        return EMPTY;
    }
}

function write(storageKey: string, value: Stored) {
    try {
        sessionStorage.setItem(storageKey, JSON.stringify(value));
    } catch {
        // Sin almacenamiento (modo privado): el carrito vive solo en memoria.
    }
}

/** Identidad de una línea: mismo producto, opciones y nota se juntan. */
export const lineId = (productId: string, optionIds: string[], note: string | null) => JSON.stringify([productId, [...optionIds].sort(), note]);

/** `tableToken` null: el pedido va a domicilio y el carrito es del local, no de una mesa. `scope` separa el carrito del equipo. */
export function useOrderCart(tableToken: string | null, menu: PublicMenu, scope?: string) {
    const storageKey = scope ? `simpleresto:${scope}:${menu.location.slug}` : tableToken ? `simpleresto:mesa:${tableToken}` : `simpleresto:delivery:${menu.location.slug}`;
    const [stored, setStored] = useState<Stored>(EMPTY);
    const [ready, setReady] = useState(false);

    // Se lee después de montar para que el HTML del servidor y el del navegador coincidan.
    useEffect(() => {
        setStored(read(storageKey));
        setReady(true);
    }, [storageKey]);
    useEffect(() => {
        if (ready) write(storageKey, stored);
    }, [ready, storageKey, stored]);

    const products = useMemo(
        () => new Map<string, PublicMenuProduct>(menu.categories.flatMap((category) => category.products).map((product) => [product.id, product])),
        [menu.categories],
    );

    const lines: ResolvedLine[] = useMemo(() => stored.lines.map((line) => {
        const product = products.get(line.productId);
        const options = product?.modifierGroups.flatMap((group) => group.options) ?? [];
        const chosen = line.optionIds.map((id) => options.find((option) => option.id === id));
        const unit = (product?.price.amountMinor ?? 0) + chosen.reduce((sum, option) => sum + (option?.priceDeltaMinor ?? 0), 0);
        return {
            ...line,
            name: product?.name ?? 'Producto fuera de carta',
            options: chosen.flatMap((option) => (option ? [option.name] : [])),
            estimateMinor: unit * line.quantity,
            available: Boolean(product?.available) && chosen.every((option) => option && option.available !== false),
        };
    }), [products, stored.lines]);

    const quantities = useMemo(() => {
        const result = new Map<string, number>();
        for (const line of stored.lines) result.set(line.productId, (result.get(line.productId) ?? 0) + line.quantity);
        return result;
    }, [stored.lines]);

    const add = useCallback((item: Omit<CartLine, 'id'>) => {
        const id = lineId(item.productId, item.optionIds, item.note);
        setStored((current) => {
            const existing = current.lines.find((line) => line.id === id);
            if (!existing && current.lines.length >= MAX_LINES) return current;
            return {
                ...current,
                lines: existing
                    ? current.lines.map((line) => (line.id === id ? { ...line, quantity: Math.min(MAX_QUANTITY, line.quantity + item.quantity) } : line))
                    : [...current.lines, { ...item, id }],
            };
        });
    }, []);

    /** Cantidad 0 quita la línea. */
    const setQuantity = useCallback((id: string, quantity: number) => {
        setStored((current) => ({
            ...current,
            lines: quantity <= 0
                ? current.lines.filter((line) => line.id !== id)
                : current.lines.map((line) => (line.id === id ? { ...line, quantity: Math.min(MAX_QUANTITY, quantity) } : line)),
        }));
    }, []);

    /** Cambia la nota de una línea; si queda igual a otra, se juntan. */
    const setNote = useCallback((id: string, note: string | null) => {
        setStored((current) => {
            const line = current.lines.find((item) => item.id === id);
            if (!line || line.note === note) return current;
            const nextId = lineId(line.productId, line.optionIds, note);
            const twin = current.lines.find((item) => item.id === nextId);
            return {
                ...current,
                lines: twin
                    ? current.lines.filter((item) => item.id !== id).map((item) => (item.id === nextId ? { ...item, quantity: Math.min(MAX_QUANTITY, item.quantity + line.quantity) } : item))
                    : current.lines.map((item) => (item.id === id ? { ...item, id: nextId, note } : item)),
            };
        });
    }, []);

    /** Misma clave mientras el pedido no cambie, aunque se recargue la página. */
    const keyFor = useCallback((body: unknown): string => {
        const serialized = JSON.stringify(body);
        if (stored.attempt?.body === serialized) return stored.attempt.key;
        const attempt = { body: serialized, key: createIdempotencyKey('order') };
        const next = { ...stored, attempt };
        write(storageKey, next);
        setStored(next);
        return attempt.key;
    }, [storageKey, stored]);

    const complete = useCallback((order: { trackingToken: string; number: number }) => {
        const next: Stored = { lines: [], attempt: null, lastOrder: { trackingToken: order.trackingToken, number: order.number } };
        write(storageKey, next);
        try {
            if (tableToken) sessionStorage.setItem(orderTableKey(order.trackingToken), tableToken);
        } catch {
            // Sin almacenamiento: para pedir más se escanea el QR otra vez.
        }
        setStored(next);
    }, [storageKey, tableToken]);

    /** Vacía el pedido y olvida el anterior: el tótem lo usa entre un cliente y otro. */
    const clear = useCallback(() => setStored(EMPTY), []);

    return {
        lines,
        quantities,
        full: stored.lines.length >= MAX_LINES,
        count: stored.lines.reduce((sum, line) => sum + line.quantity, 0),
        estimateMinor: lines.reduce((sum, line) => sum + (line.available ? line.estimateMinor : 0), 0),
        lastOrder: stored.lastOrder,
        add,
        setQuantity,
        setNote,
        keyFor,
        complete,
        clear,
    };
}
