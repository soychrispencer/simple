// ─────────────────────────────────────────────────────────────────────────────
// SimpleTickets — tipos y helpers compartidos
// ─────────────────────────────────────────────────────────────────────────────

export type TicketEventStatus =
    | 'draft'
    | 'scheduled'
    | 'published'
    | 'sales_paused'
    | 'sold_out'
    | 'cancelled'
    | 'completed';

export type TicketEventVisibility = 'public' | 'private' | 'invite_only';

export type TicketEventModality = 'in_person' | 'online' | 'hybrid';

export type TicketOnlineAccessMode = 'after_purchase' | 'url';

export type TicketTypeKind = 'paid' | 'free' | 'invitation' | 'courtesy' | 'access' | 'consumption' | 'combo';

export type TicketTypeVisibility = 'public' | 'hidden' | 'code_only';

export type TicketMinAge = number | null;

export type TicketEventCategory = string;

export type TicketPaymentMethod = 'mercadopago' | 'bank_transfer' | 'free' | 'cash' | 'card' | 'courtesy';

export type TicketOrderChannel = 'online' | 'box_office' | 'courtesy' | 'resale' | 'addons';

export type TicketOrderStatus =
    | 'pending'
    | 'awaiting_payment'
    | 'paid'
    | 'payment_pending'
    | 'payment_review'
    | 'refund_pending'
    | 'failed'
    | 'expired'
    | 'partially_refunded'
    | 'refunded'
    | 'cancelled';

export type TicketRefundStatus = 'processing' | 'approved' | 'review' | 'review_required' | 'failed';

export type TicketSalesStatusFilter = 'all' | 'paid' | 'pending' | 'review' | 'refunded' | 'failed';

export type TicketSalesPeriod = 'all' | '7d' | '30d' | '90d';

export type TicketCheckinResult = 'admitted' | 'readmitted' | 'checked_out' | 'not_inside' | 'already_used' | 'invalid' | 'void' | 'wrong_event';

export type TicketCheckinSource = 'camera' | 'manual' | 'offline_queue' | 'attendee_list';

export type TicketAttendeeStatus = 'all' | 'pending' | 'admitted' | 'void';

/** Etapa de precio: rige hasta su fecha o hasta vender su cupo; después aplica la siguiente. */
export type TicketPricePhase = {
    id: string;
    name: string;
    price: number;
    endsAt: string | null;
    /** Vendidas acumuladas del tipo hasta las que rige esta etapa. */
    maxSold: number | null;
};

export type TicketQuestionType = 'text' | 'select' | 'checkbox';

export type TicketEventQuestion = {
    id: string;
    label: string;
    type: TicketQuestionType;
    options: string[];
    required: boolean;
    scope: 'order' | 'attendee';
};

export type TicketEventSettings = {
    requireAttendeeNames: boolean;
    allowTransfers: boolean;
    allowResale: boolean;
    allowReentry: boolean;
    dynamicQr: boolean;
    refundRequestsEnabled: boolean;
    refundDeadlineHours: number;
    autoWaitlist: boolean;
    abandonedRecovery: boolean;
    certificateEnabled: boolean;
    queueEnabled: boolean;
    queueMaxActive: number;
    /** Máximo de entradas por correo sumando todas sus compras. */
    maxPerBuyer: number | null;
    /** Horas antes del inicio en que se muestra el QR; null = de inmediato. */
    qrReleaseHours: number | null;
    preventOrphanSeats: boolean;
    donationsEnabled: boolean;
    donationLabel: string;
    referralEnabled: boolean;
    referralFriendPercent: number;
    referralGoal: number;
    referralReward: string;
    showAttendeeCount: boolean;
    cashlessEnabled: boolean;
    videoUrl: string | null;
    questions: TicketEventQuestion[];
    program: Array<{ id: string; time: string; title: string; description: string }>;
    faqs: Array<{ id: string; question: string; answer: string }>;
};

export const DEFAULT_TICKET_EVENT_SETTINGS: TicketEventSettings = {
    requireAttendeeNames: false,
    allowTransfers: true,
    allowResale: false,
    allowReentry: false,
    dynamicQr: false,
    refundRequestsEnabled: true,
    refundDeadlineHours: 48,
    autoWaitlist: true,
    abandonedRecovery: true,
    certificateEnabled: false,
    queueEnabled: false,
    queueMaxActive: 50,
    maxPerBuyer: null,
    qrReleaseHours: null,
    preventOrphanSeats: false,
    donationsEnabled: false,
    donationLabel: 'Apoya este evento',
    referralEnabled: false,
    referralFriendPercent: 0,
    referralGoal: 3,
    referralReward: '',
    showAttendeeCount: false,
    cashlessEnabled: false,
    videoUrl: null,
    questions: [],
    program: [],
    faqs: [],
};

export type TicketAnswerMap = Record<string, string | boolean>;

export type TicketTicketTypeView = {
    id: string;
    name: string;
    description: string;
    kind?: TicketTypeKind;
    /** Precio vigente (considera la etapa actual). */
    price: number;
    /** Precio final, cuando ya no rige ninguna etapa. */
    basePrice?: number;
    pricePhases?: TicketPricePhase[];
    currentPhase?: { name: string; endsAt: string | null; remaining: number | null } | null;
    /** Personas que entran con cada unidad (packs y mesas). */
    admitsPerUnit?: number;
    /** El comprador puede pagar más que el precio mínimo. */
    flexiblePrice?: boolean;
    requiresApproval?: boolean;
    /** Otros eventos a los que da acceso (abonos). */
    passEvents?: Array<{ id: string; title: string; slug: string; startsAt: string }>;
    quantity: number;
    sold: number;
    reserved: number;
    available?: number;
    minPerOrder: number;
    maxPerOrder: number;
    salesStartAt?: string | null;
    salesEndAt?: string | null;
    visibility?: TicketTypeVisibility;
    sortOrder?: number;
    isActive?: boolean;
};

export type TicketOrganizerView = {
    id?: string;
    displayName: string;
    slug?: string;
    bio?: string | null;
    logoUrl?: string | null;
    contactEmail?: string | null;
    supportEmail?: string | null;
    contactPhone?: string | null;
    whatsapp?: string | null;
    legalName?: string | null;
    taxId?: string | null;
    timezone?: string | null;
    isDefault?: boolean;
    mpConnected?: boolean;
    mpUserId?: string | null;
    acceptsBankTransfer?: boolean;
    bankTransferInstructions?: string | null;
    metaPixelId?: string | null;
    gaMeasurementId?: string | null;
    rating?: { average: number; count: number } | null;
    followers?: number;
};

export type CreateOrganizerBrandInput = {
    displayName: string;
    slug?: string;
    bio?: string | null;
    contactEmail?: string | null;
    supportEmail?: string | null;
    contactPhone?: string | null;
    whatsapp?: string | null;
    legalName?: string | null;
    taxId?: string | null;
};

export type TicketEventView = {
    id: string;
    slug: string;
    title: string;
    description: string | null;
    attendeeInfo?: string | null;
    refundPolicyText?: string | null;
    status: TicketEventStatus;
    visibility?: TicketEventVisibility;
    modality: TicketEventModality;
    coverImageUrl: string | null;
    secondaryImageUrl?: string | null;
    galleryImageUrls?: string[] | null;
    videoUrl?: string | null;
    startsAt: string;
    endsAt: string;
    timezone: string;
    salesStartAt: string | null;
    salesEndAt: string | null;
    venueName: string;
    venueAddress: string;
    venueCommune: string | null;
    venueRegion?: string | null;
    capacity: number | null;
    maxTicketsPerOrder?: number;
    minAge: TicketMinAge;
    categories: TicketEventCategory[];
    currency: string;
    onlineAccessMode: TicketOnlineAccessMode | null;
    onlineAccessUrl: string | null;
    ticketsSold: number;
    grossSales: number;
    ticketTypes: TicketTicketTypeView[];
    organizer?: TicketOrganizerView | null;
    seatMap?: TicketSeatMapView | null;
    settings?: TicketEventSettings;
    addons?: TicketAddonView[];
    seriesId?: string | null;
    otherDates?: Array<{ slug: string; startsAt: string; status: TicketEventStatus }>;
    resale?: TicketResaleListingView[];
    hasInviteCode?: boolean;
};

export type TicketAddonView = {
    id: string;
    name: string;
    description: string;
    price: number;
    stock: number | null;
    available: number | null;
    sold: number;
    maxPerOrder: number;
    /** Si no está vacío, solo se vende junto a estos tipos de entrada. */
    ticketTypeIds: string[];
    sortOrder: number;
    isActive: boolean;
};

export type TicketAddonInput = {
    ticketTypeIds?: string[];
    name: string;
    description?: string;
    price: number;
    stock?: number | null;
    maxPerOrder?: number;
    sortOrder?: number;
    isActive?: boolean;
};

export type TicketResaleListingView = {
    id: string;
    ticketTypeName: string;
    seatLabel: string | null;
    price: number;
};

export type TicketSeatView = {
    id: string;
    ticketTypeId: string | null;
    section: string;
    rowLabel: string;
    seatNumber: string;
    label: string;
    posX: number;
    posY: number;
    status: 'available' | 'reserved' | 'sold' | 'blocked';
};

export type TicketSeatMapView = {
    id: string;
    name: string;
    stageLabel: string;
    sections: Array<{
        id: string;
        name: string;
        color: string;
        rows: number;
        cols: number;
        ticketTypeId?: string | null;
    }>;
    seats: TicketSeatView[];
};

export type SaveTicketSeatMapInput = {
    name: string;
    stageLabel?: string;
    sections: Array<{
        id: string;
        name: string;
        color: string;
        rows: number;
        cols: number;
        ticketTypeId?: string | null;
    }>;
};

export type TicketPublicEventsResponse = {
    ok: boolean;
    events: TicketEventView[];
};

export type TicketTicketTypeInput = {
    id?: string;
    name: string;
    description?: string;
    kind?: TicketTypeKind;
    price: number;
    quantity: number;
    minPerOrder?: number;
    maxPerOrder?: number;
    salesStartAt?: string | null;
    salesEndAt?: string | null;
    visibility?: TicketTypeVisibility;
    sortOrder?: number;
    isActive?: boolean;
    pricePhases?: TicketPricePhase[];
    admitsPerUnit?: number;
    flexiblePrice?: boolean;
    requiresApproval?: boolean;
    passEventIds?: string[];
};

export type CreateTicketEventInput = {
    organizerId?: string | null;
    title: string;
    description?: string | null;
    attendeeInfo?: string | null;
    refundPolicyText?: string | null;
    coverImageUrl?: string | null;
    secondaryImageUrl?: string | null;
    galleryImageUrls?: string[] | null;
    videoUrl?: string | null;
    modality: TicketEventModality;
    visibility?: TicketEventVisibility;
    onlineAccessMode?: TicketOnlineAccessMode | null;
    onlineAccessUrl?: string | null;
    startsAt: string;
    endsAt: string;
    timezone: string;
    salesStartAt?: string | null;
    salesEndAt?: string | null;
    venueName: string;
    venueAddress: string;
    venueCommune?: string | null;
    venueRegion?: string | null;
    capacity?: number | null;
    maxTicketsPerOrder?: number;
    minAge?: TicketMinAge;
    categories?: TicketEventCategory[];
    currency?: string;
    status?: 'draft' | 'scheduled' | 'published';
    ticketTypes: TicketTicketTypeInput[];
    settings?: Partial<TicketEventSettings>;
    /** Código para eventos solo con invitación. Se guarda cifrado; no se puede volver a leer. */
    inviteCode?: string | null;
};

export type UpdateTicketEventInput = Omit<Partial<CreateTicketEventInput>, 'status'> & {
    salesPaused?: boolean;
    status?: TicketEventStatus;
};

export type CancelTicketEventInput = {
    reason: string;
    confirm: true;
    refundPaidOrders: boolean;
};

export type TicketEventCancelSummary = {
    refundsApproved: number;
    freeOrdersVoided: number;
    pendingOrdersCancelled: number;
    refundsReview: number;
    skipped: unknown[];
};

export type TicketEventCancelResponse = {
    ok: true;
    event: TicketEventView;
    summary: TicketEventCancelSummary;
};

export type TicketsOverviewResponse = {
    ok: true;
    events: TicketEventView[];
    organizer: TicketOrganizerView;
    payment: { connected: boolean };
    runtime: { blockers: string[]; readyForPaidSales: boolean };
};

export type UpdateTicketOrganizerInput = Partial<{
    displayName: string;
    slug: string;
    bio: string | null;
    logoUrl: string | null;
    contactEmail: string | null;
    supportEmail: string | null;
    contactPhone: string | null;
    whatsapp: string | null;
    legalName: string | null;
    taxId: string | null;
    timezone: string | null;
    acceptsBankTransfer: boolean;
    bankTransferInstructions: string | null;
    metaPixelId: string | null;
    gaMeasurementId: string | null;
}>;

export type CreateTicketCheckoutInput = {
    buyerFirstName?: string;
    buyerLastName?: string;
    buyerName: string;
    buyerEmail: string;
    buyerPhone?: string | null;
    couponCode?: string | null;
    promoterCode?: string | null;
    marketingOptIn?: boolean;
    acceptTerms?: boolean;
    idempotencyKey: string;
    items: Array<{ ticketTypeId: string; quantity: number; customPrice?: number }>;
    seatIds?: string[];
    paymentMethod?: 'mercadopago' | 'bank_transfer';
    donationAmount?: number;
    giftCardCode?: string | null;
    referralCode?: string | null;
    /** Pase entregado al aprobar una solicitud de acceso. */
    accessPass?: string | null;
    /** Compra una entrada publicada en la reventa oficial. */
    resaleListingId?: string | null;
    /** Compra solo adicionales para una orden ya pagada. */
    parentOrder?: { publicId: string; token: string } | null;
    transferReference?: string | null;
    addons?: Array<{ addonId: string; quantity: number }>;
    answers?: TicketAnswerMap;
    attendees?: TicketCheckoutAttendee[];
    inviteCode?: string | null;
    queueToken?: string | null;
    /** Total que vio el comprador: si cambió, la compra se detiene y se le avisa. */
    expectedTotal?: number;
    trafficSource?: string | null;
};

export type TicketCheckoutAttendee = {
    ticketTypeId: string;
    firstName: string;
    lastName: string;
    email?: string | null;
    answers?: TicketAnswerMap;
};

export type TicketCheckoutResponse = {
    ok: true;
    checkoutUrl?: string | null;
    order: { publicId: string; accessToken: string; expiresAt?: string | null };
};

export type TicketCheckoutQuote = {
    ok: true;
    ticketsAmount: number;
    addonsAmount: number;
    donationAmount: number;
    discountAmount: number;
    discountLabel: string | null;
    giftCardAmount: number;
    total: number;
    /** Avisos sobre códigos que no se pudieron aplicar. */
    couponError: string | null;
    giftCardError: string | null;
    referralError: string | null;
};

/** Entrada individual que abre quien la recibió, sin ver el resto de la compra. */
export type TicketSinglePublicView = {
    event: TicketOrderPublicView['event'];
    ticket: TicketOrderPublicView['tickets'][number];
    qrReleaseAt: string | null;
    actions: { transfer: boolean; certificate: boolean };
};

export type TicketOrderPublicView = {
    publicId: string;
    status: TicketOrderStatus;
    buyerName: string;
    buyerEmail?: string;
    subtotal: number;
    discountAmount?: number;
    platformFee?: number;
    total: number;
    currency: string;
    paymentMethod?: TicketPaymentMethod;
    transferReference?: string | null;
    bankTransferInstructions?: string | null;
    expiresAt?: string | null;
    paidAt?: string | null;
    event: {
        title: string;
        slug: string;
        timezone: string;
        startsAt: string;
        endsAt?: string;
        venueName: string;
        venueAddress?: string;
        coverImageUrl?: string | null;
        organizerName?: string;
        supportEmail?: string | null;
        refundPolicyText?: string | null;
        attendeeInfo?: string | null;
        modality?: TicketEventModality;
        /** Solo se entrega a órdenes pagadas. */
        onlineAccessUrl?: string | null;
        cancelled?: boolean;
        ended?: boolean;
        dynamicQr?: boolean;
    };
    refundedAmount?: number;
    donationAmount?: number;
    giftCardAmount?: number;
    /** Hora en que se liberan los códigos QR, si todavía no están disponibles. */
    qrReleaseAt?: string | null;
    referral?: { code: string; url: string; friendPercent: number; goal: number; reward: string; friends: number } | null;
    addons?: Array<{ id: string; name: string; quantity: number; redeemed: number; subtotal: number; status: string }>;
    actions?: { transfer: boolean; resale: boolean; refundRequest: boolean; review: boolean; certificate: boolean; googleWallet: boolean };
    refundRequest?: { status: 'pending' | 'processing' | 'approved' | 'rejected'; note: string | null; createdAt: string } | null;
    review?: { rating: number; comment: string } | null;
    tickets: Array<{
        id?: string;
        code: string;
        status?: 'valid' | 'used' | 'voided' | 'refunded' | 'transferred';
        ticketTypeName: string;
        attendeeName?: string | null;
        attendeeEmail?: string | null;
        seatLabel?: string | null;
        qrPayload?: string | null;
        qrDataUrl?: string | null;
        /** Clave con la que el teléfono genera el QR que cambia solo. */
        dynamicKey?: string | null;
        walletBalance?: number | null;
        price?: number;
        transferredTo?: string | null;
        resale?: { id: string; status: 'active' | 'reserved'; price: number } | null;
    }>;
};

export type TransferTicketInput = {
    toName: string;
    toEmail: string;
    token?: string | null;
};

export type TicketWaitlistEntryView = {
    id: string;
    eventId: string;
    ticketTypeId: string | null;
    ticketTypeName: string | null;
    email: string;
    fullName: string;
    phone: string | null;
    quantity: number;
    status: 'waiting' | 'notified' | 'converted' | 'cancelled';
    notifiedAt: string | null;
    createdAt: string;
};

export type JoinTicketWaitlistInput = {
    ticketTypeId?: string | null;
    email: string;
    fullName: string;
    phone?: string | null;
    quantity?: number;
};

export type TicketApiKeyView = {
    id: string;
    name: string;
    keyPrefix: string;
    scopes: string[];
    isActive: boolean;
    lastUsedAt: string | null;
    createdAt: string;
};

export type TicketWebhookEndpointView = {
    id: string;
    url: string;
    events: string[];
    isActive: boolean;
    lastStatusCode: number | null;
    lastDeliveredAt: string | null;
    createdAt: string;
};

export type TicketWebhookDeliveryView = {
    id: string;
    endpointId: string;
    eventName: string;
    responseStatus: number | null;
    status: string;
    errorMessage: string | null;
    deliveredAt: string;
};

export type TicketSalesQuery = {
    q?: string;
    status?: TicketSalesStatusFilter;
    period?: TicketSalesPeriod;
    eventId?: string | null;
    cursor?: string | null;
    limit?: number;
};

export type TicketSaleOrderView = {
    publicId: string;
    createdAt: string;
    paidAt?: string | null;
    buyerName: string;
    buyerEmail: string;
    status: TicketOrderStatus;
    ticketCount: number;
    total: number;
    currency: string;
    paymentMethod?: TicketPaymentMethod;
    transferReference?: string | null;
    providerFee?: number | null;
    netAmount?: number | null;
    providerPaymentId?: string | null;
    channel?: TicketOrderChannel;
    refundedAmount?: number;
    event: { title: string };
};

export type TicketSaleOrderDetail = TicketSaleOrderView & {
    buyerPhone?: string | null;
    platformFee: number;
    /** Lo que realmente pagó la persona; puede diferir del total si la orden está en revisión. */
    receivedAmount?: number | null;
    refundedAt?: string | null;
    items: Array<{
        id: string;
        name: string;
        quantity: number;
        unitPrice: number;
        subtotal: number;
    }>;
    addons?: Array<{ id: string; name: string; quantity: number; redeemed: number; subtotal: number; status: string }>;
    tickets?: Array<{ id: string; code: string; typeName: string; attendeeName: string; seatLabel: string | null; status: string; refundable: number }>;
    answers?: Array<{ label: string; value: string }>;
    refunds: Array<{
        id: string;
        amount: number;
        currency: string;
        reason: string;
        status: TicketRefundStatus;
        requestedAt: string;
        attempts: number;
        providerRefundId?: string | null;
        error?: string | null;
    }>;
    refundEligibility: {
        allowed: boolean;
        action?: 'retry' | string;
        reason?: string;
    };
    deliveries: Array<{
        id: string;
        recipient: string;
        createdAt: string;
        error?: string | null;
        reason: 'resend' | 'refund' | string;
        status: 'sent' | 'skipped' | 'failed';
    }>;
};

export type TicketSalesResponse = {
    ok: true;
    orders: TicketSaleOrderView[];
    nextCursor: string | null;
    summary: {
        paidGross: number;
        providerFees: number;
        netCollected: number;
        refundedTotal: number;
        paidOrders: number;
        paidTickets: number;
        reviewOrders: number;
        unknownProviderFeeOrders: number;
    };
};

export type TicketSaleOrderResponse = {
    ok: true;
    order: TicketSaleOrderDetail;
};

export type RefundTicketOrderInput = {
    reason: string;
    confirm: true;
    /** Devuelve como saldo en una tarjeta de regalo en vez de dinero. */
    asCredit?: boolean;
    ticketIds?: string[];
};

export type TicketRefundOrderResponse = {
    ok: true;
    order: TicketSaleOrderDetail;
    refund: { status: TicketRefundStatus };
};

export type TicketAccessPointView = {
    id: string;
    name: string;
    status: 'active' | 'inactive';
};

export type CreateTicketAccessPointInput = {
    name: string;
};

export type UpdateTicketAccessPointInput = {
    name?: string;
    status?: 'active' | 'inactive';
};

export type TicketCheckinInput = {
    qrPayload: string;
    deviceId: string;
    accessPointId: string | null;
    idempotencyKey: string;
    scannedAt: string;
    source: TicketCheckinSource;
    direction?: 'in' | 'out';
};

export type TicketCheckinView = {
    result: TicketCheckinResult;
    idempotencyKey: string;
    ticket: {
        attendeeName: string | null;
        ticketTypeName: string;
        code: string;
        seatLabel?: string | null;
        checkedInAt?: string | null;
    } | null;
    addons?: Array<{ id: string; name: string; quantity: number; redeemed: number }>;
};

/** Copia local para seguir controlando el acceso sin conexión. */
export type TicketOfflineManifest = {
    ok: true;
    eventId: string;
    generatedAt: string;
    allowReentry: boolean;
    dynamicQr: boolean;
    tickets: Array<{
        code: string;
        tokenHash: string | null;
        dynamicKey: string | null;
        name: string;
        typeName: string;
        seatLabel: string | null;
        status: 'valid' | 'used' | 'void';
        inside: boolean;
    }>;
};

export type TicketAccessOverviewResponse = {
    ok: true;
    event: { startsAt: string; venueName: string };
    totals: { issued: number; admitted: number; remaining: number; inside: number };
    allowReentry: boolean;
    recent: Array<{
        id: string;
        result: TicketCheckinResult;
        receivedAt: string;
        attendeeName?: string | null;
        code?: string | null;
        ticketTypeName?: string | null;
        accessPointName?: string | null;
    }>;
    accessPoints: TicketAccessPointView[];
};

export type TicketAttendeeView = {
    id: string;
    code: string;
    ticketTypeName: string;
    status: 'pending' | 'admitted' | 'void';
    attendeeName?: string | null;
    attendeeEmail?: string | null;
    checkedInAt?: string | null;
    seatLabel?: string | null;
    answers?: Array<{ label: string; value: string }>;
};

export type TicketAttendeesResponse = {
    ok: true;
    attendees: TicketAttendeeView[];
    nextCursor: string | null;
};

export type TicketAttendeeCheckinInput = {
    deviceId: string;
    accessPointId: string | null;
    idempotencyKey: string;
    scannedAt: string;
    source: 'attendee_list';
};

export type TicketStaffRole = 'organizer_admin' | 'producer' | 'finance' | 'access' | 'marketing';

export type TicketStaffMemberView = {
    id: string;
    userId: string;
    name: string;
    email: string;
    workspaceRole: string;
    ticketRole: TicketStaffRole;
    eventId: string | null;
    eventTitle: string | null;
    source: 'workspace_owner' | 'ticket_assignment';
    createdAt: string;
};

export type AssignTicketStaffInput = {
    email: string;
    role: TicketStaffRole;
    eventId?: string | null;
};

export type TicketCouponDiscountType = 'percent' | 'fixed';

export type TicketCouponView = {
    id: string;
    eventId: string | null;
    eventTitle: string | null;
    code: string;
    description: string | null;
    discountType: TicketCouponDiscountType;
    discountValue: number;
    maxUses: number | null;
    usedCount: number;
    minOrderAmount: number;
    applicableTicketTypeIds: string[];
    startsAt: string | null;
    endsAt: string | null;
    isActive: boolean;
    createdAt: string;
};

export type CreateTicketCouponInput = {
    eventId?: string | null;
    code: string;
    description?: string | null;
    discountType: TicketCouponDiscountType;
    discountValue: number;
    maxUses?: number | null;
    minOrderAmount?: number;
    applicableTicketTypeIds?: string[];
    startsAt?: string | null;
    endsAt?: string | null;
    isActive?: boolean;
};

export type UpdateTicketCouponInput = Partial<CreateTicketCouponInput>;

export type TicketCouponPreviewRequest = {
    couponCode: string;
    items: Array<{ ticketTypeId: string; quantity: number }>;
};

export type TicketCouponPreviewResponse = {
    ok: true;
    code: string;
    discountType: TicketCouponDiscountType;
    discountValue: number;
    subtotalAmount: number;
    discountAmount: number;
    totalAmount: number;
    description?: string | null;
};

export type TicketReportsResponse = {
    ok: true;
    rangeDays: number;
    eventId: string | null;
    summary: {
        grossRevenue: number;
        providerFees: number;
        netRevenue: number;
        refundedAmount: number;
        paidOrders: number;
        totalTicketsSold: number;
        admittedTickets: number;
        attendanceRate: number;
        discountTotal: number;
    };
    byDay: Array<{
        date: string;
        orders: number;
        tickets: number;
        grossRevenue: number;
        netRevenue: number;
    }>;
    byTicketType: Array<{
        ticketTypeId: string;
        eventId: string;
        eventTitle: string;
        name: string;
        kind: TicketTypeKind;
        price: number;
        sold: number;
        quota: number | null;
        revenue: number;
    }>;
    byCoupon: Array<{
        couponId: string;
        code: string;
        discountType: TicketCouponDiscountType;
        discountValue: number;
        orders: number;
        discountTotal: number;
        revenueGenerated: number;
    }>;
    byPromoter?: Array<{
        promoterId: string;
        name: string;
        code: string;
        orders: number;
        ticketsSold: number;
        revenueGenerated: number;
        estimatedCommission: number;
    }>;
};

export type TicketPromoterCommissionType = 'percent' | 'fixed';

export type TicketPromoterView = {
    id: string;
    eventId: string;
    eventTitle: string;
    eventSlug: string;
    name: string;
    email: string | null;
    code: string;
    commissionType: TicketPromoterCommissionType | null;
    commissionValue: number;
    isActive: boolean;
    ordersCount: number;
    ticketsSold: number;
    revenueGenerated: number;
    estimatedCommission: number;
    createdAt: string;
};

export type CreateTicketPromoterInput = {
    eventId: string;
    name: string;
    email?: string | null;
    code: string;
    commissionType?: TicketPromoterCommissionType | null;
    commissionValue?: number;
    isActive?: boolean;
};

export type UpdateTicketPromoterInput = Partial<Omit<CreateTicketPromoterInput, 'eventId'>>;

export type TicketPlanId = 'free' | 'event' | 'pro' | 'producer';

export type TicketPlanLimitsConfig = {
    maxActiveEvents?: number | null;
    maxTicketsPerEvent?: number | null;
    maxTicketTypesPerEvent?: number | null;
    maxAccessPointsPerEvent?: number | null;
    maxOrganizersPerAccount?: number | null;
    maxStaffMembers?: number | null;
    customBranding?: boolean;
    customBrandingEnabled?: boolean;
    couponsEnabled?: boolean;
    promotersEnabled?: boolean;
    teamEnabled?: boolean;
    csvExportEnabled?: boolean;
    prioritySupport?: boolean;
};

export type TicketBillingOverviewResponse = {
    ok: true;
    enforcementActive: boolean;
    activePlanId: TicketPlanId;
    activePlanName: string;
    activeBillingMode: string;
    subscriptionExpiresAt: string | null;
    limits: TicketPlanLimitsConfig;
    usage: {
        activeEvents: number;
        organizersCount: number;
        staffCount: number;
    };
    availableEventLicenses: number;
    plans: TicketAdminPlanConfigView[];
    licenses: Array<{
        id: string;
        planId: string;
        eventId: string | null;
        eventTitle: string | null;
        status: string;
        grantedAt: string;
        expiresAt: string | null;
    }>;
};

export type CreateTicketBillingCheckoutInput = {
    planId: 'event' | 'pro' | 'producer';
    eventId?: string | null;
};

export type TicketBillingCheckoutResponse = {
    ok: true;
    paymentOrderId: string;
    checkoutUrl: string | null;
    activated?: boolean;
};

export type TicketAdminPlanConfigView = {
    id: string;
    planId: string;
    name: string;
    billingMode: string;
    priceClp: number;
    currency: string;
    isHypothesis: boolean;
    isActive: boolean;
    limits: TicketPlanLimitsConfig;
};

export type TicketAdminOverviewResponse = {
    ok: true;
    metrics: {
        organizersCount: number;
        mpConnectedCount: number;
        eventsCount: number;
        publishedEventsCount: number;
        paidOrdersCount: number;
        paidGrossAmount: number;
        platformFeeAmount: number;
        webhookIncidentsCount: number;
        pendingRefundsCount: number;
    };
    organizers: Array<{
        id: string;
        accountId: string;
        slug: string;
        displayName: string;
        contactEmail: string | null;
        mpConnected: boolean;
        mpUserId: string | null;
        eventsCount: number;
        paidOrdersCount: number;
        paidGrossAmount: number;
        createdAt: string;
    }>;
    events: Array<{
        id: string;
        slug: string;
        title: string;
        organizerName: string;
        status: TicketEventStatus;
        startsAt: string;
        venueName: string;
        ticketsSold: number;
        grossRevenue: number;
    }>;
    incidents: Array<{
        id: string;
        source: 'webhook' | 'order_review' | 'refund';
        reference: string;
        status: string;
        detail: string | null;
        createdAt: string;
    }>;
    auditLogs: Array<{
        id: string;
        accountId: string | null;
        eventId: string | null;
        entityType: string;
        entityId: string;
        action: string;
        actorEmail: string | null;
        createdAt: string;
        metadata: Record<string, unknown>;
    }>;
    plans: TicketAdminPlanConfigView[];
};

// ── Funciones modernas ───────────────────────────────────────────────────────

export type TicketBoxOfficeInput = {
    buyerName: string;
    buyerEmail?: string | null;
    buyerPhone?: string | null;
    paymentMethod: 'cash' | 'card' | 'bank_transfer' | 'courtesy';
    items: Array<{ ticketTypeId: string; quantity: number }>;
    addons?: Array<{ addonId: string; quantity: number }>;
    seatIds?: string[];
    note?: string | null;
    idempotencyKey: string;
    admitNow?: boolean;
};

export type TicketBoxOfficeResponse = {
    ok: true;
    publicId: string;
    orderUrl: string;
    total: number;
    ticketCount: number;
};

export type TicketCourtesyInput = {
    ticketTypeId: string;
    note?: string | null;
    guests: Array<{ name: string; email: string }>;
};

export type TicketCourtesyResponse = {
    ok: true;
    created: number;
    failed: Array<{ email: string; error: string }>;
};

export type TicketRefundRequestView = {
    id: string;
    orderPublicId: string;
    eventTitle: string;
    buyerName: string;
    buyerEmail: string;
    reason: string;
    ticketCount: number;
    amount: number;
    status: 'pending' | 'processing' | 'approved' | 'rejected';
    responseNote: string | null;
    createdAt: string;
};

export type TicketCampaignAudience = 'all' | 'admitted' | 'not_admitted' | 'subscribers' | 'followers';

export type TicketCampaignView = {
    id: string;
    eventTitle: string | null;
    kind: 'attendees' | 'marketing' | 'new_event';
    audience: TicketCampaignAudience;
    subject: string;
    status: 'sending' | 'sent';
    recipients: number;
    sent: number;
    failed: number;
    skipped: number;
    createdAt: string;
};

export type CreateTicketCampaignInput = {
    eventId: string;
    audience: Exclude<TicketCampaignAudience, 'followers'>;
    subject: string;
    body: string;
};

export type TicketQueueStatus = {
    ok: true;
    token: string;
    status: 'waiting' | 'admitted';
    ahead: number;
    admittedUntil: string | null;
};

export type TicketReviewView = {
    id: string;
    eventTitle: string;
    authorName: string;
    rating: number;
    comment: string;
    reply: string | null;
    createdAt: string;
};

export type TicketGiftCardView = {
    id: string;
    code: string;
    initialAmount: number;
    balance: number;
    recipientName: string | null;
    recipientEmail: string | null;
    note: string | null;
    source: 'manual' | 'refund' | 'reward';
    isActive: boolean;
    expiresAt: string | null;
    createdAt: string;
};

export type CreateTicketGiftCardInput = {
    amount: number;
    recipientName?: string | null;
    recipientEmail?: string | null;
    note?: string | null;
    expiresAt?: string | null;
    sendEmail?: boolean;
};

export type TicketAccessRequestView = {
    id: string;
    eventId: string;
    ticketTypeName: string;
    fullName: string;
    email: string;
    message: string;
    quantity: number;
    status: 'pending' | 'approved' | 'rejected' | 'used';
    createdAt: string;
};

export type TicketWalletView = {
    ok: true;
    ticketId: string;
    code: string;
    attendeeName: string;
    balance: number;
    movements: Array<{ id: string; kind: 'load' | 'charge' | 'refund'; amount: number; description: string; createdAt: string }>;
};

export type TicketCashlessSummary = {
    ok: true;
    loaded: number;
    charged: number;
    refunded: number;
    outstanding: number;
    activeWallets: number;
    byProduct: Array<{ description: string; count: number; total: number }>;
};

export type TicketEventAiDraft = {
    title: string;
    description: string;
    attendeeInfo: string;
    category: string;
    startsAt: string | null;
    endsAt: string | null;
    venueName: string | null;
    venueAddress: string | null;
    ticketTypes: Array<{ name: string; description: string; price: number; quantity: number }>;
    faqs: Array<{ question: string; answer: string }>;
};

export type TicketFunnelResponse = {
    ok: true;
    views: number;
    checkoutStarts: number;
    orders: number;
    paidOrders: number;
    conversionRate: number;
    /** Estimación simple a partir del ritmo de los últimos 7 días. */
    forecast: { perDay: number; projectedTotal: number; capacity: number; sellOutDate: string | null } | null;
    bySource: Array<{ source: string; views: number; checkoutStarts: number; paidOrders: number; revenue: number }>;
};

export const TICKET_STAFF_ROLE_OPTIONS: Array<{ value: TicketStaffRole; label: string; description: string }> = [
    { value: 'organizer_admin', label: 'Admin organizador', description: 'Control total de eventos, ventas, devoluciones, cupones y equipo.' },
    { value: 'producer', label: 'Productor', description: 'Crea y edita eventos, tipos de entrada y operación general.' },
    { value: 'finance', label: 'Finanzas', description: 'Consulta ventas, reportes, exporta CSV y aprueba devoluciones.' },
    { value: 'access', label: 'Control de acceso', description: 'Escanea códigos QR, revisa asistentes y gestiona puertas.' },
    { value: 'marketing', label: 'Marketing y promos', description: 'Administra cupones, códigos e invitaciones.' },
];

export const TICKET_EVENT_CATEGORY_OPTIONS: Array<{ value: TicketEventCategory; label: string }> = [
    { value: 'music', label: 'Música' },
    { value: 'party', label: 'Fiesta' },
    { value: 'theater', label: 'Teatro' },
    { value: 'comedy', label: 'Comedia' },
    { value: 'sports', label: 'Deporte' },
    { value: 'conference', label: 'Conferencia' },
    { value: 'workshop', label: 'Taller' },
    { value: 'festival', label: 'Festival' },
    { value: 'other', label: 'Otro' },
];

export const TICKET_MIN_AGE_PRESETS: Array<{ value: TicketMinAge; label: string }> = [
    { value: null, label: 'Libre' },
    { value: 14, label: '14+' },
    { value: 16, label: '16+' },
    { value: 18, label: '18+' },
    { value: 21, label: '21+' },
];

const CATEGORY_LABELS = Object.fromEntries(
    TICKET_EVENT_CATEGORY_OPTIONS.map((option) => [option.value, option.label]),
) as Record<string, string>;

export function formatTicketMinAge(minAge: TicketMinAge): string {
    if (minAge == null || minAge <= 0) return 'Sin restricción';
    return `${minAge}+`;
}

export function formatTicketEventCategories(categories: TicketEventCategory[] | null | undefined): string[] {
    if (!categories?.length) return [];
    return categories.map((value) => CATEGORY_LABELS[value] ?? value);
}

export function formatTicketCapacity(capacity: number | null | undefined): string {
    if (capacity == null) return 'Sin límite';
    return `${capacity} cupos`;
}

export type OrphanSeat = { id: string; section: string; rowLabel: string; posX: number; label: string; status: string };

/**
 * Detecta si una compra deja una butaca libre aislada. No molesta cuando es inevitable:
 * si en el tramo solo sobra una butaca, cualquier elección contigua la dejaría sola.
 */
export function findOrphanSeat(seats: OrphanSeat[], selectedIds: Set<string>): string | null {
    const rows = new Map<string, OrphanSeat[]>();
    for (const seat of seats) {
        const key = `${seat.section}|${seat.rowLabel}`;
        rows.set(key, [...(rows.get(key) ?? []), seat]);
    }
    for (const row of rows.values()) {
        row.sort((a, b) => a.posX - b.posX);
        const runs: OrphanSeat[][] = [];
        row.forEach((seat, i) => {
            if (seat.status !== 'available') return;
            const prev = row[i - 1];
            const joins = prev && prev.status === 'available' && prev.posX === seat.posX - 1;
            if (joins) runs[runs.length - 1]!.push(seat);
            else runs.push([seat]);
        });
        for (const run of runs) {
            const chosen = run.filter((s) => selectedIds.has(s.id)).length;
            if (chosen === 0 || run.length - chosen <= 1) continue;
            const lonely = run.find((s, i) => !selectedIds.has(s.id)
                && (i === 0 || selectedIds.has(run[i - 1]!.id))
                && (i === run.length - 1 || selectedIds.has(run[i + 1]!.id)));
            if (lonely) return lonely.label;
        }
    }
    return null;
}
