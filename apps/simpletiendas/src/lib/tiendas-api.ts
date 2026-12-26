import { API_BASE } from '@simple/config';
import type { BusinessInsights, InsightPeriod } from '@simple/utils';
import type {
    TiendaCategoryView,
    TiendaCollectionView,
    TiendaCouponView,
    TiendaDeliveryMethod,
    TiendaFeaturedStoreCardView,
    TiendaOrderBillingDocument,
    TiendaOrderShippingAddress,
    TiendaOrderStatus,
    TiendaOrderView,
    TiendaPaymentMethod,
    TiendaPlanCatalogItem,
    TiendaProductCardView,
    TiendaReviewView,
    TiendaStoreSummaryView,
} from '@simple/types';

export async function tiendasFetch<T>(
    path: string,
    init?: RequestInit,
): Promise<{ ok: boolean; status: number; data: T | null; error?: string; code?: string }> {
    try {
        const isFormData = typeof FormData !== 'undefined' && init?.body instanceof FormData;
        const response = await fetch(`${API_BASE}${path}`, {
            ...init,
            credentials: 'include',
            headers: {
                'X-Simple-App': 'simpletiendas',
                ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
                ...(init?.headers ?? {}),
            },
        });
        const json = (await response.json().catch(() => null)) as (T & { ok?: boolean; error?: string; code?: string }) | null;
        if (!response.ok || json?.ok === false) {
            return {
                ok: false,
                status: response.status,
                data: null,
                error: json?.error || 'No pudimos completar la solicitud.',
                code: json?.code,
            };
        }
        return { ok: true, status: response.status, data: json };
    } catch {
        return {
            ok: false,
            status: 0,
            data: null,
            error: 'Error de conexión con el servidor. Revisa que el API esté activo.',
        };
    }
}

export type TiendasHomeResponse = {
    categories: TiendaCategoryView[];
    latestProducts: TiendaProductCardView[];
    dealsProducts: TiendaProductCardView[];
    bestSellers: TiendaProductCardView[];
    under30kProducts: TiendaProductCardView[];
    featuredStores: TiendaFeaturedStoreCardView[];
};

export type TiendasStoresListResponse = {
    stores: TiendaFeaturedStoreCardView[];
};

export type TiendasSuggestResponse = {
    stores: TiendaStoreSummaryView[];
    categories: Array<{ id: string; slug: string; name: string; sortOrder: number }>;
    products: TiendaProductCardView[];
};

export type TiendasNotificationsResponse = {
    notifications: Array<{
        id: string;
        type: 'message_thread' | 'activity';
        title: string;
        time: string;
        href: string;
        createdAt: number;
        categoryLabel?: string;
    }>;
};

export type TiendasProductsSearchResponse = {
    items: TiendaProductCardView[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
};

export type TiendaPublicStoreResponse = {
    store: TiendaStoreSummaryView;
    collections: TiendaCollectionView[];
    reviews: TiendaReviewView[];
    products: TiendaProductCardView[];
};

export type TiendaCheckoutQuoteResponse = {
    quote: {
        subtotalClp: number;
        discountClp: number;
        shippingCostClp: number;
        platformFeeClp: 0;
        totalClp: number;
        couponCode: string | null;
        lines: Array<{
            productId: string;
            variantId: string | null;
            productSlug: string;
            title: string;
            variantTitle: string | null;
            imageUrl: string | null;
            unitPriceClp: number;
            quantity: number;
            lineTotalClp: number;
        }>;
    };
};

export async function uploadTiendaImage(file: File, purpose: 'cover' | 'logo' = 'cover') {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('purpose', purpose);
    return tiendasFetch<{ url: string; fileId: string }>('/api/tiendas/media/upload', {
        method: 'POST',
        body: formData,
    });
}

export async function createTiendaOrderRequest(payload: {
    storeId: string;
    items: Array<{ productId: string; variantId?: string | null; quantity: number }>;
    paymentMethod: TiendaPaymentMethod;
    deliveryMethod: TiendaDeliveryMethod;
    shippingAddress?: TiendaOrderShippingAddress | null;
    buyerPhone?: string | null;
    buyerTaxId?: string | null;
    billingDocument?: TiendaOrderBillingDocument | null;
    couponCode?: string | null;
    buyerNotes?: string | null;
}) {
    return tiendasFetch<{ order: TiendaOrderView }>('/api/tiendas/orders', {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

export type TiendaInsights = BusinessInsights<'revenue' | 'orders' | 'units' | 'averageOrder' | 'newBuyers' | 'visits', 'products' | 'visited' | 'methods' | 'places'>;

export const fetchTiendaInsights = async (period: InsightPeriod) =>
    (await tiendasFetch<{ insights: TiendaInsights }>(`/api/tiendas/panel/insights?period=${period}`)).data?.insights ?? null;

export type SellerOverviewResponse = {
    store: TiendaStoreSummaryView;
    plan: TiendaPlanCatalogItem;
    month: TiendaInsights;
    metrics: {
        activeProducts: number;
        maxActiveProducts: number | null;
        totalViews: number;
        totalUnitsSold: number;
        revenueClp: number;
        paidOrdersCount: number;
        deliveredOrdersCount?: number;
        averageTicketClp?: number;
        pendingActionCount: number;
        unansweredQuestionsCount: number;
        platformCommissionSavedClp: number;
    };
    lowStockProducts: Array<{ id: string; title: string; stock: number; slug: string }>;
};

export type TiendaCustomerSort = 'recent' | 'spent' | 'orders';
export type TiendaCustomer = { id: string; name: string; email: string; phone: string | null; ordersCount: number; spentClp: number; lastOrderAt: string };
export type TiendaCustomersResponse = { items: TiendaCustomer[]; total: number };
export type TiendaCustomerOrder = { id: string; orderNumber: string; status: TiendaOrderStatus; totalClp: number; createdAt: string; items: Array<{ title: string; quantity: number }> };

export type TiendaFinancePeriod = 'month' | 'last_month' | 'year' | 'all';
export type TiendaFinanceResponse = {
    period: TiendaFinancePeriod;
    receivedClp: number;
    ordersCount: number;
    shippingClp: number;
    discountClp: number;
    refundedClp: number;
    owedClp: number;
    owedCount: number;
    toRefundClp: number;
    toRefundCount: number;
    isEmpty: boolean;
    methods: Array<{ paymentMethod: string; ordersCount: number; receivedClp: number }>;
    payments: Array<{ id: string; orderNumber: string; buyerName: string; paymentMethod: string; totalClp: number; paidAt: string }>;
};

export const customersExportUrl = `${API_BASE}/api/tiendas/panel/customers/export`;
export const financeExportUrl = (period: TiendaFinancePeriod) => `${API_BASE}/api/tiendas/panel/finance/export?period=${period}`;

export type SellerCouponsResponse = { coupons: TiendaCouponView[] };
