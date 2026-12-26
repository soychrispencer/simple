'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { restoApi, type RestoApiError, type RestoContext, type RestoLocation } from '@/lib/resto-api';

export const ACTIVE_LOCATION_KEY = 'simpleresto:active-location';

type RestoContextState =
    | { status: 'loading' }
    | { status: 'error'; error: RestoApiError }
    | { status: 'ready'; context: RestoContext };

type RestoContextValue = {
    state: RestoContextState;
    activeLocation: RestoLocation | null;
    setActiveLocationId: (id: string) => void;
    /** Reemplaza un local con la versión que devolvió el backend (fuente de verdad). */
    upsertLocation: (location: RestoLocation) => void;
    reload: () => Promise<void>;
    can: (permission: string) => boolean;
};

const Ctx = createContext<RestoContextValue | null>(null);

export function RestoProvider({ children }: { children: ReactNode }) {
    const [state, setState] = useState<RestoContextState>({ status: 'loading' });
    const [activeId, setActiveId] = useState<string | null>(null);

    const reload = useCallback(async () => {
        const result = await restoApi.context();
        if (result.ok) setState({ status: 'ready', context: result.data });
        else setState({ status: 'error', error: result.error });
    }, []);

    useEffect(() => {
        try {
            setActiveId(window.localStorage.getItem(ACTIVE_LOCATION_KEY));
        } catch {
            // almacenamiento no disponible: se usa el primer local
        }
        void reload();
    }, [reload]);

    const setActiveLocationId = useCallback((id: string) => {
        setActiveId(id);
        try {
            window.localStorage.setItem(ACTIVE_LOCATION_KEY, id);
        } catch {
            // sin persistencia
        }
    }, []);

    const upsertLocation = useCallback((location: RestoLocation) => {
        setState((prev) => {
            if (prev.status !== 'ready') return prev;
            const exists = prev.context.locations.some((item) => item.id === location.id);
            const locations = exists
                ? prev.context.locations.map((item) => (item.id === location.id ? location : item))
                : [...prev.context.locations, location];
            return { status: 'ready', context: { ...prev.context, locations } };
        });
    }, []);

    const value = useMemo<RestoContextValue>(() => {
        const locations = state.status === 'ready' ? state.context.locations : [];
        const activeLocation = locations.find((item) => item.id === activeId) ?? locations[0] ?? null;
        const permissions = state.status === 'ready' ? state.context.permissions : [];
        return {
            state,
            activeLocation,
            setActiveLocationId,
            upsertLocation,
            reload,
            can: (permission: string) => permissions.includes(permission),
        };
    }, [activeId, reload, setActiveLocationId, state, upsertLocation]);

    return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useResto(): RestoContextValue {
    const value = useContext(Ctx);
    if (!value) throw new Error('useResto debe usarse dentro de RestoProvider');
    return value;
}
