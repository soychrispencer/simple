// ─────────────────────────────────────────────────────────────────────────────
// SimpleTiendas — tipos y helpers compartidos (0% comisión, login obligatorio)
// ─────────────────────────────────────────────────────────────────────────────

export type TiendaPlanId = 'free' | 'pro' | 'enterprise';

export type TiendaProductCondition = 'new' | 'used' | 'refurbished';

export type TiendaProductStatus = 'draft' | 'active' | 'paused' | 'archived';

export type TiendaPaymentMethod = 'mercadopago' | 'bank_transfer' | 'cash_on_pickup';

export type TiendaDeliveryMethod = 'shipping' | 'pickup';

export type TiendaOrderStatus =
    | 'pending_payment'
    | 'awaiting_transfer_review'
    | 'paid'
    | 'preparing'
    | 'shipped'
    | 'ready_for_pickup'
    | 'delivered'
    | 'cancelled'
    | 'refunded';

export type TiendaReportTargetType = 'product' | 'store' | 'order';

export type TiendaReportStatus = 'open' | 'reviewing' | 'resolved' | 'dismissed';

export type TiendaBankTransferDetails = {
    bankName: string;
    accountType: string;
    accountNumber: string;
    holderName: string;
    holderTaxId: string;
    notificationEmail?: string | null;
    instructions?: string | null;
};

export type TiendaShippingConfig = {
    pickupEnabled: boolean;
    pickupAddressLabel?: string | null;
    pickupCommuneName?: string | null;
    pickupRegionName?: string | null;
    pickupInstructions?: string | null;
    shippingEnabled: boolean;
    localRateClp: number;
    nationalRateClp: number;
    freeShippingOverClp: number | null;
    estimatedDaysLabel?: string | null;
};

export type TiendaCategoryView = {
    id: string;
    slug: string;
    name: string;
    description?: string | null;
    iconName?: string | null;
    sortOrder: number;
    productCount?: number;
};

export type TiendaCollectionView = {
    id: string;
    storeId: string;
    slug: string;
    name: string;
    description?: string | null;
    sortOrder: number;
    productCount?: number;
};

export type TiendaPublicCouponPreview = {
    code: string;
    discountType: 'percent' | 'fixed';
    discountValue: number;
    minOrderClp: number;
};

export type TiendaStoreSummaryView = {
    id: string;
    slug: string;
    displayName: string;
    bio?: string | null;
    logoUrl?: string | null;
    bannerUrl?: string | null;
    whatsapp?: string | null;
    communeId?: string | null;
    communeName?: string | null;
    regionId?: string | null;
    regionName?: string | null;
    isVerified: boolean;
    verifiedTaxIdMasked?: string | null;
    mpConnected: boolean;
    acceptsBankTransfer: boolean;
    acceptsCashOnPickup: boolean;
    shippingConfig: TiendaShippingConfig;
    ratingAvg: number;
    ratingCount: number;
    completedOrdersCount: number;
    responseRatePct?: number | null;
    answeredQuestionsCount?: number;
    activeCoupons?: TiendaPublicCouponPreview[];
    createdAt: string;
};

export type TiendaFeaturedStoreCardView = TiendaStoreSummaryView & {
    productCount: number;
    previewProducts: Array<{
        id: string;
        slug: string;
        title: string;
        priceClp: number;
        compareAtPriceClp?: number | null;
        primaryImageUrl?: string | null;
    }>;
};

export type TiendaProductVariantView = {
    id: string;
    productId: string;
    title: string;
    options: Record<string, string>;
    sku?: string | null;
    priceClp?: number | null;
    stock: number;
    imageUrl?: string | null;
    isActive: boolean;
};

export type TiendaProductCardView = {
    id: string;
    storeId: string;
    slug: string;
    title: string;
    condition: TiendaProductCondition;
    status: TiendaProductStatus;
    priceClp: number;
    compareAtPriceClp?: number | null;
    stock: number;
    hasVariants: boolean;
    primaryImageUrl?: string | null;
    images: string[];
    categorySlug?: string | null;
    categoryName?: string | null;
    freeShippingEligible: boolean;
    pickupAvailable: boolean;
    salesCount?: number;
    isBoosted?: boolean;
    boostedUntil?: string | null;
    store: {
        id: string;
        slug: string;
        displayName: string;
        logoUrl?: string | null;
        communeName?: string | null;
        regionId?: string | null;
        regionName?: string | null;
        isVerified: boolean;
        mpConnected?: boolean;
        acceptsBankTransfer?: boolean;
        acceptsCashOnPickup?: boolean;
        freeShippingOverClp?: number | null;
        localRateClp?: number;
        nationalRateClp?: number;
        ratingAvg: number;
        ratingCount: number;
    };
};

export type TiendaProductQuestionView = {
    id: string;
    productId: string;
    authorName: string;
    question: string;
    answer?: string | null;
    answeredAt?: string | null;
    createdAt: string;
};

export type TiendaReviewView = {
    id: string;
    orderId: string;
    orderNumber?: string;
    storeId: string;
    buyerName: string;
    rating: number;
    comment?: string | null;
    sellerReply?: string | null;
    repliedAt?: string | null;
    createdAt: string;
};

export type TiendaOrderMessageView = {
    id: string;
    orderId: string;
    senderUserId: string;
    senderName: string;
    senderRole: 'buyer' | 'seller';
    body: string;
    createdAt: string;
};

export type TiendaProductDetailView = TiendaProductCardView & {
    description: string;
    sku?: string | null;
    videoUrl?: string | null;
    collectionId?: string | null;
    attributes: Record<string, string>;
    variants: TiendaProductVariantView[];
    questions: TiendaProductQuestionView[];
    storeDetail: TiendaStoreSummaryView;
    viewsCount: number;
    salesCount: number;
    storeProducts?: TiendaProductCardView[];
    relatedProducts?: TiendaProductCardView[];
    storeReviews?: TiendaReviewView[];
};

export type TiendaCouponView = {
    id: string;
    storeId: string;
    code: string;
    discountType: 'percent' | 'fixed';
    discountValue: number;
    minOrderClp: number;
    maxUses?: number | null;
    usedCount: number;
    startsAt?: string | null;
    endsAt?: string | null;
    isActive: boolean;
};

export type TiendaOrderItemView = {
    id: string;
    productId?: string | null;
    variantId?: string | null;
    productSlug?: string | null;
    titleSnapshot: string;
    variantSnapshot?: string | null;
    imageSnapshot?: string | null;
    unitPriceClp: number;
    quantity: number;
    lineTotalClp: number;
};

export type TiendaOrderShippingAddress = {
    recipientName: string;
    recipientPhone: string;
    regionId?: string | null;
    regionName: string;
    communeId?: string | null;
    communeName: string;
    addressLine1: string;
    addressLine2?: string | null;
    reference?: string | null;
};

export type TiendaOrderBillingDocument = {
    type: 'boleta' | 'factura';
    taxId?: string | null;
    legalName?: string | null;
    giro?: string | null;
    folio?: string | null;
    documentUrl?: string | null;
};

export type TiendaOrderView = {
    id: string;
    orderNumber: string;
    storeId: string;
    storeSlug: string;
    storeName: string;
    storeIsVerified: boolean;
    buyerUserId: string;
    buyerName: string;
    buyerEmail: string;
    buyerPhone?: string | null;
    buyerTaxId?: string | null;
    billingDocument?: TiendaOrderBillingDocument | null;
    status: TiendaOrderStatus;
    paymentMethod: TiendaPaymentMethod;
    paymentStatus: string;
    mpCheckoutUrl?: string | null;
    bankTransferDetails?: TiendaBankTransferDetails | null;
    transferReference?: string | null;
    transferReceiptUrl?: string | null;
    deliveryMethod: TiendaDeliveryMethod;
    shippingAddress?: TiendaOrderShippingAddress | null;
    pickupDetails?: {
        addressLabel?: string | null;
        communeName?: string | null;
        regionName?: string | null;
        instructions?: string | null;
    } | null;
    courierName?: string | null;
    trackingCode?: string | null;
    trackingUrl?: string | null;
    subtotalClp: number;
    discountClp: number;
    shippingCostClp: number;
    platformFeeClp: 0;
    totalClp: number;
    couponCode?: string | null;
    buyerNotes?: string | null;
    sellerNotes?: string | null;
    hasReview: boolean;
    items: TiendaOrderItemView[];
    createdAt: string;
    updatedAt: string;
    paidAt?: string | null;
    shippedAt?: string | null;
    deliveredAt?: string | null;
};

export type TiendaPlanCatalogItem = {
    id: TiendaPlanId;
    name: string;
    description: string;
    priceMonthlyClp: number;
    maxActiveProducts: number | null;
    maxImagesPerProduct: number;
    variantsEnabled: boolean;
    couponsEnabled: boolean;
    csvImportEnabled: boolean;
    analyticsEnabled: boolean;
    verifiedBadgeEligible: boolean;
    freeBoostsPerMonth: number | null;
    recommended?: boolean;
    features: string[];
};
