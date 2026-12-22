import { API_BASE } from '@simple/config';

export type AdminSessionUser = {
    id: string;
    email: string;
    name: string;
    role: 'admin' | 'superadmin';
    status?: 'active' | 'verified' | 'suspended';
    primaryVertical?: 'autos' | 'propiedades' | 'agenda' | null;
    avatar?: string | null;
};

export type AdminVertical = 'autos' | 'propiedades' | 'agenda' | 'serenatas' | 'fans';
export type AdminUserRole = 'user' | 'admin' | 'superadmin';
export type AdminUserStatus = 'active' | 'verified' | 'suspended';

export type AdminVerticalSignal = {
    vertical: AdminVertical;
    source: string;
    label: string;
    count: number;
    firstSeenAt: number | null;
    lastSeenAt: number | null;
};

export type AdminPlatformAccess = {
    app: 'simpleagenda' | 'simpleautos' | 'simplepropiedades' | 'simpleserenatas' | 'simplefans';
    label: string;
    vertical: AdminVertical;
    role: string;
    status: string;
    origin: string | null;
    firstSeenAt: number | null;
    activatedAt: number | null;
    lastLoginAt: number | null;
};

export type AdminSubscriptionStatus = 'active' | 'cancelled' | 'expired' | 'free' | 'trial';

export type AdminUserSubscriptions = {
    agenda?: { plan: 'free' | 'pro' | 'pro_plus' | 'enterprise'; status: AdminSubscriptionStatus; expiresAt: string | null; providerStatus?: string | null; billingCycle?: string | null };
    autos?: { planId: string | null; planName: string | null; status: AdminSubscriptionStatus; expiresAt: string | null; providerStatus?: string | null; billingCycle?: string | null };
    propiedades?: { planId: string | null; planName: string | null; status: AdminSubscriptionStatus; expiresAt: string | null; providerStatus?: string | null; billingCycle?: string | null };
    serenatas?: { planId: string | null; planName: string | null; status: AdminSubscriptionStatus; expiresAt: string | null; providerStatus?: string | null; billingCycle?: string | null };
    serenatasProvider?: { planId: string | null; planName: string | null; status: AdminSubscriptionStatus; expiresAt: string | null; providerStatus?: string | null; billingCycle?: string | null };
    serenatasMusician?: { planId: string | null; planName: string | null; status: AdminSubscriptionStatus; expiresAt: string | null; providerStatus?: string | null; billingCycle?: string | null };
    fans?: { planId: string | null; planName: string | null; status: AdminSubscriptionStatus; expiresAt: string | null; providerStatus?: string | null; billingCycle?: string | null };
};

export type AdminAccountSnapshot = {
    id: string;
    name: string;
    type: string;
    isPersonal: boolean;
    role: string;
    isDefault: boolean;
    subscriptions?: AdminUserSubscriptions;
};

export type AdminAgendaSubscription = {
    profileId: string;
    userId: string;
    userName: string;
    userEmail: string;
    displayName: string;
    slug: string;
    plan: 'free' | 'pro' | 'pro_plus' | 'enterprise';
    planExpiresAt: string | null;
    isPublished: boolean;
    whatsappExtraCredits?: number;
    status: 'active' | 'expired' | 'trial' | 'free';
    providerStatus?: string | null;
    createdAt: string;
};

export type AdminUserSnapshot = {
    id: string;
    name: string;
    email: string;
    phone?: string | null;
    rut?: string | null;
    role: AdminUserRole;
    status: AdminUserStatus;
    primaryVertical: 'autos' | 'propiedades' | 'agenda' | null;
    provider: string | null;
    signupApp: string | null;
    signupOrigin: string | null;
    signupSourceLabel: string;
    createdAt: number;
    lastLoginAt: number | null;
    totalListings: number;
    agendaListings: number;
    autosListings: number;
    propiedadesListings: number;
    likelySignupVertical: AdminVertical | null;
    verticalConfidence: 'direct' | 'inferred' | 'unknown';
    verticalSignals: AdminVerticalSignal[];
    platformAccesses: AdminPlatformAccess[];
    primaryPlatform: AdminPlatformAccess | null;
    accounts: AdminAccountSnapshot[];
    realness: {
        label: string;
        score: number;
        reasons: string[];
    };
    subscriptions?: AdminUserSubscriptions;
    agendaProfile?: {
        id: string;
        slug: string;
        displayName: string | null;
        isPublished: boolean;
        customDomain: string | null;
        customDomainStatus: string;
        whatsappExtraCredits: number;
        monthlyBookingsUsed?: number;
        monthlyWhatsappUsed?: number;
        teamAgendasCount?: number;
    } | null;
    serenatas?: {
        client: boolean;
        musician: boolean;
        owner: boolean;
        instrument: string | null;
        ownerStatus: string | null;
        trialEndsAt: string | null;
        musicianTrialEndsAt: string | null;
    };
};

type ApiEnvelope<T> = { ok?: boolean; error?: string } & T;

async function apiRequest<T>(path: string, init?: RequestInit): Promise<{ response: Response; data: ApiEnvelope<T> | null }> {
    const response = await fetch(`${API_BASE}${path}`, {
        credentials: 'include',
        headers: {
            'Content-Type': 'application/json',
            ...(init?.headers ?? {}),
        },
        ...init,
    });
    const data = (await response.json().catch(() => null)) as ({ ok?: boolean; error?: string } & T) | null;
    return { response, data };
}

async function expectOk<T>(path: string, init?: RequestInit): Promise<ApiEnvelope<T>> {
    const { response, data } = await apiRequest<T>(path, init);
    if (!response.ok || data?.ok === false) {
        throw new Error(data?.error || 'No se pudo completar la operación');
    }
    if (!data) throw new Error('Respuesta vacía del servidor');
    return data;
}

export type AdminUsersSummary = {
    total: number;
    withPlatform: number;
    withActiveSubscription: number;
    suspended: number;
};

export type AdminUsersPage = {
    items: AdminUserSnapshot[];
    summary: AdminUsersSummary;
    page: number;
    pageSize: number;
    total: number;
    pageCount: number;
};

export async function fetchAdminUsers(input: {
    query?: string;
    status?: 'all' | AdminUserStatus;
    vertical?: 'all' | AdminVertical;
    plan?: 'all' | 'paid' | 'trial' | 'free';
    page?: number;
    pageSize?: number;
} = {}): Promise<AdminUsersPage> {
    const params = new URLSearchParams();
    if (input.query?.trim()) params.set('q', input.query.trim());
    if (input.status && input.status !== 'all') params.set('status', input.status);
    if (input.vertical && input.vertical !== 'all') params.set('vertical', input.vertical);
    if (input.plan && input.plan !== 'all') params.set('plan', input.plan);
    params.set('page', String(input.page ?? 1));
    params.set('pageSize', String(input.pageSize ?? 25));
    const data = await expectOk<Partial<AdminUsersPage>>(`/api/admin/users?${params.toString()}`);
    const items = (data.items ?? []).map((user) => ({
        ...user,
        platformAccesses: user.platformAccesses ?? [],
        primaryPlatform: user.primaryPlatform ?? null,
        accounts: user.accounts ?? [],
    }));
    return {
        items,
        summary: data.summary ?? { total: items.length, withPlatform: 0, withActiveSubscription: 0, suspended: 0 },
        page: data.page ?? 1,
        pageSize: data.pageSize ?? 25,
        total: data.total ?? items.length,
        pageCount: data.pageCount ?? 1,
    };
}

export async function deleteAdminAgendaProfile(profileId: string, confirmSlug: string): Promise<void> {
    await expectOk(`/api/admin/agenda/profiles/${encodeURIComponent(profileId)}`, {
        method: 'DELETE',
        body: JSON.stringify({ confirmSlug }),
    });
}

export async function fetchAdminAgendaSubscriptions(): Promise<AdminAgendaSubscription[]> {
    const data = await expectOk<{ subscriptions?: AdminAgendaSubscription[] }>('/api/admin/agenda/subscriptions');
    return data.subscriptions ?? [];
}

export type AdminOverviewResponse = {
    stats: {
        usersTotal: number;
        usersRealActive: number;
        withActiveSubscription: number;
        agendaProfilesTotal: number;
        agendaPaidTotal: number;
        agendaTrialTotal: number;
        estimatedMrrNetClp: number;
        agendaMrrMpNetClp: number;
        agendaPaidBillingUnits: number;
        agendaPaidMpUnits: number;
        autosListingsTotal: number;
        propiedadesListingsTotal: number;
    };
    expiringSoon: Array<{
        id: string;
        name: string;
        email: string;
        plan: string;
        status: string;
        expiresAt: string | null;
    }>;
    recentUsers: AdminUserSnapshot[];
};

export async function fetchAdminOverview(): Promise<AdminOverviewResponse> {
    return expectOk<AdminOverviewResponse>('/api/admin/overview');
}

export type AdminWhatsAppConnectionStatus = {
    configured: boolean;
    remindersEnabled: boolean;
    connected: boolean;
    webhookConfigured: boolean;
    phoneNumber: string | null;
    verifiedName: string | null;
    accountMode: string | null;
    platformType: string | null;
    businessAppConnected: boolean | null;
    qualityRating: string | null;
    checkedAt: string | null;
    error: 'missing_configuration' | 'meta_unavailable' | null;
};

export async function fetchAdminWhatsAppConnectionStatus(): Promise<AdminWhatsAppConnectionStatus> {
    const data = await expectOk<{ status: AdminWhatsAppConnectionStatus }>('/api/admin/whatsapp/platform-status');
    return data.status;
}

export async function completeAdminWhatsAppCoexistence(input: {
    code: string;
    wabaId: string;
    phoneNumberId?: string;
}): Promise<{ subscribed: boolean; connection: AdminWhatsAppConnectionStatus }> {
    const data = await expectOk<{ subscribed: boolean; connection: AdminWhatsAppConnectionStatus }>('/api/admin/whatsapp/coexistence/complete', {
        method: 'POST',
        body: JSON.stringify(input),
    });
    return { subscribed: data.subscribed, connection: data.connection };
}

export async function updateAdminUser(userId: string, input: {
    name?: string;
    phone?: string | null;
    rut?: string | null;
    primaryVertical?: 'autos' | 'propiedades' | 'agenda' | null;
    role?: AdminUserRole;
    status?: AdminUserStatus;
}): Promise<void> {
    await expectOk(`/api/admin/users/${encodeURIComponent(userId)}`, {
        method: 'PUT',
        body: JSON.stringify(input),
    });
}

export async function updateAdminUserSubscriptions(userId: string, accountId: string | null, subscriptions: Record<string, unknown>): Promise<void> {
    await expectOk(`/api/admin/users/${encodeURIComponent(userId)}/subscriptions`, {
        method: 'PATCH',
        body: JSON.stringify({ accountId, subscriptions }),
    });
}

export async function updateAdminUserRole(userId: string, role: AdminUserRole): Promise<void> {
    await expectOk(`/api/admin/users/${encodeURIComponent(userId)}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
    });
}

export async function updateAdminUserStatus(userId: string, status: AdminUserStatus): Promise<void> {
    await expectOk(`/api/admin/users/${encodeURIComponent(userId)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
    });
}

export async function deleteAdminUser(userId: string): Promise<void> {
    await expectOk(`/api/admin/users/${encodeURIComponent(userId)}`, { method: 'DELETE' });
}

export async function sendAdminUserEmail(userId: string, input: { subject: string; message: string; actionUrl?: string; actionLabel?: string; brandVertical?: string | null }): Promise<void> {
    await expectOk(`/api/admin/users/${encodeURIComponent(userId)}/email`, {
        method: 'POST',
        body: JSON.stringify(input),
    });
}

export async function sendAdminBulkEmail(input: { userIds: string[]; subject: string; message: string; actionUrl?: string; actionLabel?: string; brandVertical?: string | null }): Promise<void> {
    await expectOk('/api/admin/users/email-bulk', {
        method: 'POST',
        body: JSON.stringify(input),
    });
}

export async function updateSerenatasProfile(userId: string, input: { profileType: 'client' | 'musician' | 'owner'; note?: string }): Promise<void> {
    await expectOk(`/api/admin/users/${encodeURIComponent(userId)}/serenatas-profile`, {
        method: 'PATCH',
        body: JSON.stringify(input),
    });
}

export async function logoutAdmin(): Promise<void> {
    try {
        await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
        // Best effort.
    }
}

export async function completeAdminGoogleCallback(input: { code: string; state: string | null }): Promise<void> {
    await expectOk('/api/auth/google/callback', {
        method: 'POST',
        body: JSON.stringify(input),
    });
}

export async function confirmAdminPasswordReset(input: { token: string; password: string }): Promise<void> {
    await expectOk('/api/auth/password-reset/confirm', {
        method: 'POST',
        body: JSON.stringify(input),
    });
}

export type AdminConversationItem = {
    threadId: string;
    channel: string;
    status: 'pending' | 'done';
    phone: string | null;
    name: string | null;
    email: string | null;
    company: string | null;
    lastMessage: string | null;
    sourceVertical: string | null;
    purpose: string | null;
    campaignName: string | null;
    activities: AdminConversationActivity[];
    capturedByUserId: string | null;
    occurredAt: string;
    pendingSince: string;
    hoursPending: number;
    overdue24h: boolean;
    eventCount: number;
};

export type AdminConversationActivity = {
    id: string;
    direction: 'inbound' | 'outbound' | 'status';
    channel: string | null;
    message: string | null;
    sourceVertical: string | null;
    purpose: string | null;
    campaignName: string | null;
    occurredAt: string;
};

export type AdminConversationsSummary = {
    pendingCount: number;
    overdueCount: number;
    doneCount: number;
};

export async function fetchAdminConversations(
    status: 'pending' | 'done' | 'all' = 'pending',
    vertical = 'all',
): Promise<{
    items: AdminConversationItem[];
    summary: AdminConversationsSummary;
}> {
    const data = await expectOk<{
        items?: AdminConversationItem[];
        summary?: AdminConversationsSummary;
    }>(`/api/admin/conversations?status=${encodeURIComponent(status)}&vertical=${encodeURIComponent(vertical)}`);
    return {
        items: data.items ?? [],
        summary: data.summary ?? { pendingCount: 0, overdueCount: 0, doneCount: 0 },
    };
}

export async function captureAdminConversationResponse(input: {
    channel: 'whatsapp_personal' | 'whatsapp_business' | 'email';
    phone?: string;
    email?: string;
    name?: string;
    message: string;
    sourceVertical: 'agenda' | 'propiedades' | 'autos' | 'serenatas' | 'platform' | 'general';
    purpose: 'alliance' | 'app_invitation' | 'client_prospecting' | 'follow_up' | 'support' | 'other';
    campaignName?: string;
}): Promise<{ threadId: string }> {
    const data = await expectOk<{ threadId?: string }>('/api/admin/conversations/inbound-manual', {
        method: 'POST',
        body: JSON.stringify(input),
    });
    if (!data.threadId) throw new Error('No se recibió el hilo creado');
    return { threadId: data.threadId };
}

export async function recordAdminOutboundMessage(input: {
    channel: 'whatsapp_personal' | 'whatsapp_business' | 'email';
    phone?: string;
    email?: string;
    name?: string;
    company?: string;
    message: string;
    sourceVertical: 'agenda' | 'propiedades' | 'autos' | 'serenatas' | 'platform' | 'general';
    purpose: 'alliance' | 'app_invitation' | 'client_prospecting' | 'follow_up' | 'support' | 'other';
    campaignName?: string;
}): Promise<{ threadId: string }> {
    const data = await expectOk<{ threadId?: string }>('/api/admin/conversations/outbound-manual', {
        method: 'POST',
        body: JSON.stringify(input),
    });
    if (!data.threadId) throw new Error('No se recibió el hilo creado');
    return { threadId: data.threadId };
}

export async function updateAdminConversationStatus(
    threadId: string,
    input: { status: 'pending' | 'done'; note?: string },
): Promise<void> {
    await expectOk(`/api/admin/conversations/${encodeURIComponent(threadId)}/status`, {
        method: 'PATCH',
        body: JSON.stringify(input),
    });
}

export type AdminAuditLogItem = {
    id: string;
    actorUserId: string;
    actorName: string | null;
    actorEmail: string | null;
    action: string;
    entityType: string;
    entityId: string;
    payload: Record<string, unknown>;
    createdAt: string | null;
};

export async function fetchAdminUserAuditLogs(userId: string, limit = 30): Promise<AdminAuditLogItem[]> {
    const data = await expectOk<{ items?: AdminAuditLogItem[] }>(
        `/api/admin/users/${encodeURIComponent(userId)}/audit-logs?limit=${encodeURIComponent(String(limit))}`,
    );
    return data.items ?? [];
}

export type AdminWhatsAppLogItem = {
    id: string;
    professionalId: string | null;
    professionalName: string | null;
    professionalSlug: string | null;
    professionalUserId: string | null;
    eventType: string;
    recipient: string | null;
    status: 'sent' | 'failed' | 'skipped' | string;
    errorMessage: string | null;
    createdAt: string | null;
};

export type AdminWhatsAppLogsResponse = {
    summary: {
        sent7d: number;
        failed7d: number;
        skipped7d: number;
        total7d: number;
    };
    items: AdminWhatsAppLogItem[];
};

export async function fetchAdminWhatsAppLogs(status: 'all' | 'sent' | 'failed' | 'skipped' = 'all', limit = 40): Promise<AdminWhatsAppLogsResponse> {
    const data = await expectOk<Partial<AdminWhatsAppLogsResponse>>(
        `/api/admin/whatsapp/logs?status=${encodeURIComponent(status)}&limit=${encodeURIComponent(String(limit))}`,
    );
    return {
        summary: data.summary ?? { sent7d: 0, failed7d: 0, skipped7d: 0, total7d: 0 },
        items: data.items ?? [],
    };
}

export type AdminListingStatus = 'draft' | 'active' | 'published' | 'paused' | 'archived' | 'sold' | 'rented';

export type AdminListingSnapshot = {
    id: string;
    title: string;
    vertical: 'autos' | 'propiedades';
    section: string;
    status: AdminListingStatus;
    ownerId: string;
    ownerName: string;
    ownerEmail: string;
    price: string | null;
    href: string | null;
    createdAt: number;
    updatedAt: number;
};

export async function fetchAdminListings(): Promise<AdminListingSnapshot[]> {
    const data = await expectOk<{ items?: AdminListingSnapshot[] }>('/api/admin/listings');
    return data.items ?? [];
}

export async function updateAdminListingStatus(
    listingId: string,
    status: 'draft' | 'active' | 'paused' | 'sold' | 'archived',
): Promise<{ id: string; status: AdminListingStatus }> {
    const data = await expectOk<{ id?: string; status?: AdminListingStatus }>(
        `/api/admin/listings/${encodeURIComponent(listingId)}/status`,
        {
            method: 'PATCH',
            body: JSON.stringify({ status }),
        },
    );
    return {
        id: data.id ?? listingId,
        status: data.status ?? status,
    };
}

export type AdminFansOverviewResponse = {
    summary: {
        totalCreators: number;
        humanCreators: number;
        aiCreators: number;
        pendingKycCount: number;
        pendingPostsCount: number;
        openReportsCount: number;
        totalGrossLedgerUnits: number;
        totalSimpleCommissionUnits: number;
    };
    verifications: Array<{
        id: string;
        profileId: string;
        kind: string;
        fullLegalName: string;
        birthDate: string;
        documentCountry: string;
        documentLast4: string | null;
        livenessSelfieConfirmed: boolean;
        likenessContractAccepted: boolean;
        twinRealPersonEmail: string | null;
        evidenceNotes: string | null;
        status: string;
        handle: string;
        displayName: string;
        creatorKind: string;
        contentLane: string;
        applicantEmail: string | null;
        documentFrontUrl?: string | null;
        selfieUrl?: string | null;
        autoChecksJson?: AdminFansKycAutoChecks | null;
    }>;
    postsInReview: Array<{
        id: string;
        caption: string;
        postType: string;
        visibility: string;
        contentLane: string;
        moderationStatus: string;
        handle: string;
        displayName: string;
        creatorKind: string;
    }>;
    reports: Array<{
        id: string;
        reason: string;
        details: string | null;
        status: string;
        resolutionNote: string | null;
        targetProfileId: string;
        targetPostId: string | null;
        targetHandle: string;
        targetDisplayName: string;
        targetCreatorKind: string;
        reporterEmail: string | null;
    }>;
    profiles: Array<{
        id: string;
        handle: string;
        displayName: string;
        creatorKind: string;
        contentLane: string;
        verificationStatus: string;
        saasPlan: string;
        saasStatus?: string;
        saasExpiresAt?: string | null;
        saasTrialEndsAt?: string | null;
        billingState?: {
            effectiveStatus: string;
            daysRemaining: number | null;
        };
        isPublished: boolean;
        followersCount: number;
        subscribersCount: number;
    }>;
    plans?: Array<{
        id: 'starter' | 'creator' | 'studio';
        name: string;
        priceMonthlyUsd: number;
        storageQuotaBytes: number;
        maxFileSizeBytes: number;
        maxProfiles: number;
        maxCollabsPerPost: number;
        maxAgencyMembers: number;
        trialDays: number;
        graceDays: number;
        customDomainAllowed: boolean;
        coStreamingAllowed: boolean;
    }>;
};

export async function updateAdminFansPlan(
    planId: 'starter' | 'creator' | 'studio',
    input: {
        name?: string;
        priceMonthlyUsd?: number;
        storageQuotaGb?: number;
        maxProfiles?: number;
        trialDays?: number;
        graceDays?: number;
    },
): Promise<void> {
    await expectOk(`/api/admin/fans/plans/${encodeURIComponent(planId)}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
    });
}

export async function fetchAdminFansOverview(): Promise<AdminFansOverviewResponse> {
    return expectOk<AdminFansOverviewResponse>('/api/admin/fans/overview');
}

/** Ayudas automáticas de verificación (señales para el revisor; no deciden). */
export type AdminFansKycAutoChecks = {
    ranAt: string;
    overall: 'ok' | 'review' | 'alert';
    date: { status: 'match' | 'not_found' | 'no_text' | 'error'; declared: string; foundDates: string[]; declaredIsMinor: boolean };
    face: {
        status: 'same_person' | 'unsure' | 'different' | 'no_face_document' | 'no_face_selfie' | 'error';
        similarity: number | null;
        selfieRealScore: number | null;
        selfieFaces: number;
    };
    duplicates: { sameImageForBoth: boolean; reusedInOtherProfiles: number };
};

export async function runAdminFansVerificationAutoChecks(verificationId: string): Promise<void> {
    await expectOk(`/api/admin/fans/verifications/${encodeURIComponent(verificationId)}/auto-checks`, { method: 'POST' });
}

export async function decideAdminFansVerification(
    verificationId: string,
    input: { decision: 'approve' | 'reject'; reason?: string; unlockAdultLane?: boolean },
): Promise<void> {
    await expectOk(`/api/admin/fans/verifications/${encodeURIComponent(verificationId)}/decision`, {
        method: 'POST',
        body: JSON.stringify(input),
    });
}

export async function decideAdminFansPost(
    postId: string,
    input: { status: 'published' | 'rejected'; reason?: string },
): Promise<void> {
    await expectOk(`/api/admin/fans/posts/${encodeURIComponent(postId)}/decision`, {
        method: 'POST',
        body: JSON.stringify(input),
    });
}

export async function resolveAdminFansReport(
    reportId: string,
    input: { action: 'dismiss' | 'warn_hide_post' | 'suspend_and_refund'; resolutionNote?: string },
): Promise<void> {
    await expectOk(`/api/admin/fans/reports/${encodeURIComponent(reportId)}/resolve`, {
        method: 'POST',
        body: JSON.stringify(input),
    });
}

export type AdminFansPlatformPayment = {
    id: string;
    orderKind: string;
    status: 'pending' | 'approved' | 'declined' | string;
    amount: number;
    currency: string;
    reference: string;
    local: { localAmount: number; localCurrency: string } | null;
    payerName: string;
    payerEmail: string;
    creatorHandle: string | null;
    title: string;
    hasProof: boolean;
    proofSubmittedAt: string | null;
    rejectionReason: string | null;
    reviewedAt: string | null;
    createdAt: string;
};

/** Pagos de planes SimpleFans por transferencia a la cuenta de la plataforma. */
export async function fetchAdminFansPlatformPayments(): Promise<AdminFansPlatformPayment[]> {
    const res = await expectOk<{ orders: AdminFansPlatformPayment[] }>('/api/admin/fans/platform-payments');
    return res.orders ?? [];
}

export function adminFansPlatformPaymentProofUrl(orderId: string): string {
    return `${API_BASE}/api/admin/fans/platform-payments/${encodeURIComponent(orderId)}/proof`;
}

export async function reviewAdminFansPlatformPayment(
    orderId: string,
    input: { decision: 'approve' | 'reject'; reason?: string },
): Promise<void> {
    await expectOk(`/api/admin/fans/platform-payments/${encodeURIComponent(orderId)}/review`, {
        method: 'POST',
        body: JSON.stringify(input),
    });
}

export async function setAdminFansProfileStatus(
    profileId: string,
    input: { isPublished: boolean; verificationStatus?: 'verified' | 'suspended' | 'pending' },
): Promise<void> {
    await expectOk(`/api/admin/fans/profiles/${encodeURIComponent(profileId)}/status`, {
        method: 'POST',
        body: JSON.stringify(input),
    });
}

export type AdminSystemStatusResponse = {
    status: Record<string, unknown>;
};

export async function fetchAdminSystemStatus(): Promise<Record<string, unknown>> {
    const res = await expectOk<AdminSystemStatusResponse>('/api/admin/system-status');
    return res.status ?? {};
}

export type AdminGlobalAuditLogItem = {
    id: string;
    actorUserId: string | null;
    action: string;
    entityType: string | null;
    entityId: string | null;
    payload: Record<string, unknown>;
    createdAt: string | null;
};

export async function fetchAdminGlobalAuditLogs(limit = 40): Promise<AdminGlobalAuditLogItem[]> {
    const res = await expectOk<{ items?: AdminGlobalAuditLogItem[] }>(`/api/admin/audit-logs?limit=${limit}`);
    return res.items ?? [];
}

export type AdminTicketsOverview = {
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
        status: string;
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
    plans: Array<{
        id: string;
        planId: string;
        name: string;
        billingMode: string;
        priceClp: number;
        currency: string;
        isHypothesis: boolean;
        isActive: boolean;
        limits: {
            maxActiveEvents?: number | null;
            maxStaffMembers?: number | null;
        };
    }>;
};

export async function fetchAdminTicketsOverview(): Promise<AdminTicketsOverview> {
    return expectOk<AdminTicketsOverview>('/api/admin/tickets/overview');
}

export async function updateAdminTicketPlan(
    planId: string,
    input: { priceClp?: number; isActive?: boolean; isHypothesis?: boolean },
): Promise<void> {
    await expectOk(`/api/admin/tickets/plans/${encodeURIComponent(planId)}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
    });
}

export async function grantAdminTicketOrganizerLicense(
    accountId: string,
    input: { planId: 'event' | 'pro' | 'producer'; durationDays?: number | null },
): Promise<void> {
    await expectOk(`/api/admin/tickets/organizers/${encodeURIComponent(accountId)}/grant-license`, {
        method: 'POST',
        body: JSON.stringify(input),
    });
}

export type AdminTiendasOverview = {
    stores: Array<{
        id: string;
        slug: string;
        displayName: string;
        legalName: string | null;
        taxId: string | null;
        isVerified: boolean;
        verificationStatus: string;
        isSuspended: boolean;
        suspendedReason: string | null;
        mpConnected: boolean;
        completedOrdersCount: number;
        ratingAvg: number;
        createdAt: string;
    }>;
    reports: Array<{
        id: string;
        targetType: string;
        storeId: string | null;
        storeName: string | null;
        productId: string | null;
        orderId: string | null;
        reporterEmail: string;
        reason: string;
        details: string | null;
        status: string;
        resolutionNotes: string | null;
        createdAt: string;
    }>;
};

export async function fetchAdminTiendasOverview(): Promise<AdminTiendasOverview> {
    return expectOk<AdminTiendasOverview>('/api/admin/tiendas/overview');
}

export async function moderateAdminTiendaStoreRequest(
    storeId: string,
    input: {
        isVerified?: boolean;
        verificationStatus?: 'none' | 'pending' | 'verified' | 'rejected';
        isSuspended?: boolean;
        suspendedReason?: string | null;
    },
): Promise<void> {
    await expectOk(`/api/admin/tiendas/stores/${encodeURIComponent(storeId)}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
    });
}

export async function resolveAdminTiendaReportRequest(
    reportId: string,
    input: { status: 'resolved' | 'dismissed'; resolutionNotes?: string | null },
): Promise<void> {
    await expectOk(`/api/admin/tiendas/reports/${encodeURIComponent(reportId)}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
    });
}
