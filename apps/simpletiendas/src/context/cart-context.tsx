'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { TiendaProductCardView } from '@simple/types';
import { LOCATION_COMMUNES } from '@simple/utils';
import { useAuth } from '@simple/auth';
import { trackAddToCart } from '@/lib/analytics';
import { tiendasFetch } from '@/lib/tiendas-api';

export type CartItem = {
    key: string; // `${productId}:${variantId ?? 'base'}`
    storeId: string;
    storeSlug: string;
    storeName: string;
    storeIsVerified: boolean;
    storeRegionId?: string | null;
    storeFreeShippingOverClp?: number | null;
    storeLocalRateClp?: number;
    storeNationalRateClp?: number;
    productId: string;
    productSlug: string;
    variantId: string | null;
    title: string;
    variantTitle: string | null;
    imageUrl: string | null;
    unitPriceClp: number;
    compareAtPriceClp?: number | null;
    quantity: number;
    maxStock: number;
};

export type StoreCartGroup = {
    storeId: string;
    storeSlug: string;
    storeName: string;
    storeIsVerified: boolean;
    storeRegionId: string | null;
    freeShippingOverClp: number | null;
    localRateClp: number;
    nationalRateClp: number;
    items: CartItem[];
    subtotalClp: number;
    totalUnits: number;
};

export type DeliveryLocationPref = {
    regionId: string;
    regionName: string;
    communeId: string;
    communeName: string;
};

type CartContextValue = {
    items: CartItem[];
    groupsByStore: StoreCartGroup[];
    totalCount: number;
    totalSubtotalClp: number;
    drawerOpen: boolean;
    openDrawer: () => void;
    closeDrawer: () => void;
    addItem: (item: Omit<CartItem, 'key'>, options?: { openDrawer?: boolean }) => void;
    updateQuantity: (key: string, quantity: number) => void;
    removeItem: (key: string) => void;
    clearStoreCart: (storeId: string) => void;
    clearAll: () => void;
    deliveryLocation: DeliveryLocationPref;
    setDeliveryLocation: (loc: DeliveryLocationPref) => void;
    recentlyViewed: TiendaProductCardView[];
    recordRecentlyViewed: (product: TiendaProductCardView) => void;
    favoriteIds: Set<string>;
    favoritesCount: number;
    isFavorite: (productId: string) => boolean;
    toggleFavorite: (productId: string) => Promise<boolean>;
    savedCouponsByStore: Record<string, string>;
    saveCouponForStore: (storeId: string, code: string) => void;
};

const STORAGE_KEY = 'simpletiendas.cart.v2';
const LOCATION_KEY = 'simpletiendas.location.v2';
const RECENT_KEY = 'simpletiendas.recent.v1';
const COUPONS_KEY = 'simpletiendas.coupons.v1';

const DEFAULT_LOCATION: DeliveryLocationPref = {
    regionId: 'cl-13',
    regionName: 'Región Metropolitana',
    communeId: 'rm-providencia',
    communeName: 'Providencia',
};

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
    const { isLoggedIn, openAuth } = useAuth();
    const [items, setItems] = useState<CartItem[]>([]);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [deliveryLocation, setDeliveryLocationState] = useState<DeliveryLocationPref>(DEFAULT_LOCATION);
    const [recentlyViewed, setRecentlyViewed] = useState<TiendaProductCardView[]>([]);
    const [favoriteIdsList, setFavoriteIdsList] = useState<string[]>([]);
    const [savedCouponsByStore, setSavedCouponsByStore] = useState<Record<string, string>>({});
    const [hydrated, setHydrated] = useState(false);

    useEffect(() => {
        try {
            const raw = window.localStorage.getItem(STORAGE_KEY) ?? window.localStorage.getItem('simpletiendas.cart.v1');
            if (raw) {
                const parsed = JSON.parse(raw) as CartItem[];
                if (Array.isArray(parsed)) setItems(parsed);
            }
            const rawLoc = window.localStorage.getItem(LOCATION_KEY);
            if (rawLoc) {
                const parsedLoc = JSON.parse(rawLoc) as DeliveryLocationPref;
                // Las ubicaciones con un código antiguo que ya no existe vuelven a la inicial.
                if (parsedLoc?.communeName && LOCATION_COMMUNES.some((commune) => commune.id === parsedLoc.communeId && commune.regionId === parsedLoc.regionId)) {
                    setDeliveryLocationState(parsedLoc);
                }
            }
            const rawRecent = window.localStorage.getItem(RECENT_KEY);
            if (rawRecent) {
                const parsedRecent = JSON.parse(rawRecent) as TiendaProductCardView[];
                if (Array.isArray(parsedRecent)) setRecentlyViewed(parsedRecent.slice(0, 8));
            }
            const rawCoupons = window.localStorage.getItem(COUPONS_KEY);
            if (rawCoupons) {
                const parsedCoupons = JSON.parse(rawCoupons) as Record<string, string>;
                if (parsedCoupons && typeof parsedCoupons === 'object') setSavedCouponsByStore(parsedCoupons);
            }
        } catch {
            /* ignore corrupted storage */
        } finally {
            setHydrated(true);
        }
    }, []);

    // Sincronizar favoritos reales desde PostgreSQL cuando hay sesión activa
    useEffect(() => {
        if (!isLoggedIn) {
            setFavoriteIdsList([]);
            return;
        }
        void tiendasFetch<{ items: TiendaProductCardView[] }>('/api/tiendas/favorites').then((res) => {
            if (res.ok && res.data?.items) {
                setFavoriteIdsList(res.data.items.map((p) => p.id));
            }
        });
    }, [isLoggedIn]);

    useEffect(() => {
        if (!hydrated) return;
        try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
        } catch {
            /* storage quota */
        }
    }, [hydrated, items]);

    const setDeliveryLocation = useCallback((loc: DeliveryLocationPref) => {
        setDeliveryLocationState(loc);
        try {
            window.localStorage.setItem(LOCATION_KEY, JSON.stringify(loc));
        } catch {
            /* ignore */
        }
    }, []);

    const saveCouponForStore = useCallback((storeId: string, code: string) => {
        const clean = code.trim().toUpperCase();
        setSavedCouponsByStore((prev) => {
            const next = { ...prev };
            if (clean) next[storeId] = clean;
            else delete next[storeId];
            try {
                window.localStorage.setItem(COUPONS_KEY, JSON.stringify(next));
            } catch {
                /* ignore */
            }
            return next;
        });
    }, []);

    const recordRecentlyViewed = useCallback((product: TiendaProductCardView) => {
        setRecentlyViewed((prev) => {
            const next = [product, ...prev.filter((p) => p.id !== product.id)].slice(0, 8);
            try {
                window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
            } catch {
                /* ignore */
            }
            return next;
        });
    }, []);

    const favoriteIds = useMemo(() => new Set(favoriteIdsList), [favoriteIdsList]);

    const isFavorite = useCallback((productId: string) => favoriteIds.has(productId), [favoriteIds]);

    const toggleFavorite = useCallback(
        async (productId: string): Promise<boolean> => {
            if (!isLoggedIn) {
                openAuth('login', {
                    contextLabel: 'Inicia sesión con tu Cuenta Simple para guardar productos en tu colección.',
                });
                return false;
            }
            const wasSaved = favoriteIds.has(productId);
            setFavoriteIdsList((prev) =>
                wasSaved ? prev.filter((id) => id !== productId) : [...prev, productId],
            );
            const res = await tiendasFetch<{ saved: boolean }>(`/api/tiendas/favorites/${productId}/toggle`, {
                method: 'POST',
            });
            if (!res.ok || !res.data) {
                // revert on error
                setFavoriteIdsList((prev) =>
                    wasSaved ? [...prev, productId] : prev.filter((id) => id !== productId),
                );
                return wasSaved;
            }
            const nowSaved = res.data.saved;
            setFavoriteIdsList((prev) => {
                const without = prev.filter((id) => id !== productId);
                return nowSaved ? [...without, productId] : without;
            });
            return nowSaved;
        },
        [favoriteIds, isLoggedIn, openAuth],
    );

    const openDrawer = useCallback(() => setDrawerOpen(true), []);
    const closeDrawer = useCallback(() => setDrawerOpen(false), []);

    const addItem = useCallback((incoming: Omit<CartItem, 'key'>, options?: { openDrawer?: boolean }) => {
        trackAddToCart({
            id: incoming.productId,
            name: incoming.title,
            priceClp: incoming.unitPriceClp,
            quantity: incoming.quantity,
            storeName: incoming.storeName,
        });
        const key = `${incoming.productId}:${incoming.variantId ?? 'base'}`;
        setItems((prev) => {
            const existing = prev.find((i) => i.key === key);
            if (existing) {
                const nextQty = Math.min(incoming.maxStock || 99, existing.quantity + incoming.quantity);
                return prev.map((i) => (i.key === key ? { ...i, ...incoming, key, quantity: nextQty } : i));
            }
            return [
                ...prev,
                {
                    ...incoming,
                    key,
                    quantity: Math.min(incoming.maxStock || 99, Math.max(1, incoming.quantity)),
                },
            ];
        });
        if (options?.openDrawer !== false) {
            setDrawerOpen(true);
        }
    }, []);

    const updateQuantity = useCallback((key: string, quantity: number) => {
        setItems((prev) => {
            if (quantity <= 0) return prev.filter((i) => i.key !== key);
            return prev.map((i) =>
                i.key === key ? { ...i, quantity: Math.min(i.maxStock || 99, Math.max(1, quantity)) } : i,
            );
        });
    }, []);

    const removeItem = useCallback((key: string) => {
        setItems((prev) => prev.filter((i) => i.key !== key));
    }, []);

    const clearStoreCart = useCallback((storeId: string) => {
        setItems((prev) => prev.filter((i) => i.storeId !== storeId));
    }, []);

    const clearAll = useCallback(() => setItems([]), []);

    const groupsByStore = useMemo<StoreCartGroup[]>(() => {
        const map = new Map<string, StoreCartGroup>();
        for (const item of items) {
            const group = map.get(item.storeId) ?? {
                storeId: item.storeId,
                storeSlug: item.storeSlug,
                storeName: item.storeName,
                storeIsVerified: item.storeIsVerified,
                storeRegionId: item.storeRegionId ?? null,
                freeShippingOverClp: item.storeFreeShippingOverClp ?? null,
                localRateClp: item.storeLocalRateClp ?? 3490,
                nationalRateClp: item.storeNationalRateClp ?? 5490,
                items: [],
                subtotalClp: 0,
                totalUnits: 0,
            };
            group.items.push(item);
            group.subtotalClp += item.unitPriceClp * item.quantity;
            group.totalUnits += item.quantity;
            map.set(item.storeId, group);
        }
        return Array.from(map.values());
    }, [items]);

    const totalCount = useMemo(() => items.reduce((acc, item) => acc + item.quantity, 0), [items]);
    const totalSubtotalClp = useMemo(
        () => items.reduce((acc, item) => acc + item.unitPriceClp * item.quantity, 0),
        [items],
    );

    const value = useMemo(
        () => ({
            items,
            groupsByStore,
            totalCount,
            totalSubtotalClp,
            drawerOpen,
            openDrawer,
            closeDrawer,
            addItem,
            updateQuantity,
            removeItem,
            clearStoreCart,
            clearAll,
            deliveryLocation,
            setDeliveryLocation,
            recentlyViewed,
            recordRecentlyViewed,
            favoriteIds,
            favoritesCount: favoriteIdsList.length,
            isFavorite,
            toggleFavorite,
            savedCouponsByStore,
            saveCouponForStore,
        }),
        [
            addItem,
            clearAll,
            clearStoreCart,
            closeDrawer,
            deliveryLocation,
            drawerOpen,
            favoriteIds,
            favoriteIdsList.length,
            groupsByStore,
            isFavorite,
            items,
            openDrawer,
            recentlyViewed,
            recordRecentlyViewed,
            removeItem,
            saveCouponForStore,
            savedCouponsByStore,
            setDeliveryLocation,
            toggleFavorite,
            totalCount,
            totalSubtotalClp,
            updateQuantity,
        ],
    );

    return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
    const ctx = useContext(CartContext);
    if (!ctx) throw new Error('useCart must be used within CartProvider');
    return ctx;
}
