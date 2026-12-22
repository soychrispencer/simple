import { API_BASE } from '@simple/config';
import {
    uploadBrandImage,
    type AgendaServiceKind,
    type AgendaGroupSessionStatus,
    type AgendaGroupAttendeeStatus,
    type AgendaPreconsultField,
    type AgendaPreconsultFieldType,
    type OperatorSiteLandingBrief,
    type OperatorSiteLandingAppearance,
    type OperatorSiteLandingConfig,
    type OperatorSiteProfileDraft,
    type OperatorSiteLandingContent,
    type OperatorSiteLandingGenerationTarget,
} from '@simple/utils';

async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
    const res = await fetch(`${API_BASE}${path}`, {
        ...options,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...options?.headers },
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` })) as { error?: string };
        throw new Error(err.error ?? `HTTP ${res.status}`);
    }
    const data = await res.json() as T;
    return data;
}

/** Mutaciones agenda: no lanza en errores HTTP; devuelve `{ ok: false, error }`. */
async function agendaMutation<T extends { ok: boolean }>(
    path: string,
    options?: RequestInit,
): Promise<T & { error?: string }> {
    try {
        const res = await fetch(`${API_BASE}${path}`, {
            ...options,
            credentials: 'include',
            headers: { 'Content-Type': 'application/json', ...options?.headers },
        });
        const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` })) as T & { error?: string };
        if (!res.ok) {
            return { ...data, ok: false as T['ok'], error: data.error ?? `HTTP ${res.status}` };
        }
        return data;
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Error desconocido' } as T & { error?: string };
    }
}

export function notifyAgendaSetupChanged(): void {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new Event('simple:agenda-setup-changed'));
}

export type AgendaPlanId = 'free' | 'pro' | 'pro_plus';

import { isPlatformLaunchActive } from '@simple/utils';

export function hasAgendaFullAccess(profile: { plan: string; planExpiresAt: string | null }): boolean {
    if (isPlatformLaunchActive('agenda')) return true;
    if (profile.plan === 'pro' || profile.plan === 'pro_plus') {
        return !profile.planExpiresAt || new Date(profile.planExpiresAt) >= new Date();
    }
    if (profile.plan === 'free') {
        return Boolean(profile.planExpiresAt && new Date(profile.planExpiresAt) >= new Date());
    }
    return false;
}

/** Dominio propio: incluido en Pro y Negocios pagados (no en la prueba). Igual que en la API. */
export function hasAgendaProPlusAccess(profile: { plan: string; planExpiresAt: string | null }): boolean {
    if (isPlatformLaunchActive('agenda')) return true;
    if (profile.plan !== 'pro' && profile.plan !== 'pro_plus' && profile.plan !== 'enterprise') return false;
    return !profile.planExpiresAt || new Date(profile.planExpiresAt) >= new Date();
}

export function isAgendaTrialPeriod(profile: { plan: string; planExpiresAt: string | null }): boolean {
    return profile.plan === 'free' && hasAgendaFullAccess(profile);
}

export function agendaTrialDaysRemaining(profile: { planExpiresAt: string | null }): number | null {
    if (!profile.planExpiresAt) return null;
    const days = Math.ceil((new Date(profile.planExpiresAt).getTime() - Date.now()) / 86_400_000);
    return Math.max(0, days);
}

// ── Profile ──────────────────────────────────────────────────────────────────

import type { AgendaSiteExtras, BankTransferData } from '@simple/utils';

export type { BankTransferData };

export type AgendaProfile = {
    id: string;
    userId: string;
    slug: string;
    isPublished: boolean;
    plan: string;
    planExpiresAt: string | null;
    monthlyBookingsUsed?: number;
    monthlyBookingsLimit?: number;
    whatsappRemindersEnabled?: boolean;
    whatsappQuota?: {
        used: number;
        planLimit: number;
        extraCredits: number;
        totalLimit: number;
        remaining: number;
        enabled: boolean;
        cloudConfigured: boolean;
    };
    acceptsTransfer: boolean;
    acceptsMp: boolean;
    acceptsPaymentLink: boolean;
    /** Efectivo en la consulta. */
    acceptsCash?: boolean;
    profession: string | null;
    accountKind?: 'individual' | 'independent' | 'company' | null;
    operatorSubtype?: string | null;
    displayName: string | null;
    headline: string | null;
    bio: string | null;
    avatarUrl: string | null;
    coverUrl: string | null;
    publicEmail: string | null;
    publicPhone: string | null;
    publicWhatsapp: string | null;
    city: string | null;
    region: string | null;
    address: string | null;
    countryCode?: string | null;
    regionId?: string | null;
    localityId?: string | null;
    serviceLocalities?: string[];
    servesOnline?: boolean;
    servesPresential?: boolean;
    operatingLocation?: {
        countryCode: string;
        regionId: string | null;
        regionName: string | null;
        localityId: string | null;
        localityName: string | null;
    };
    currency: string;
    timezone: string;
    bookingWindowDays: number;
    minNoticeHours?: number;
    acceptingBookings?: boolean;
    cancellationHours: number;
    confirmationMode: string;
    allowsRecurrentBooking: boolean;
    encuadre: string | null;
    bookingTermsText?: string | null;
    requiresAdvancePayment: boolean;
    advancePaymentInstructions: string | null;
    googleCalendarId: string | null;
    googleCalendarConnected?: boolean;
    mpConnected?: boolean;
    /** Sala fija de videollamada para citas online sin Google Meet. */
    defaultMeetingUrl?: string | null;
    /** Plantillas propias de notas de sesión. */
    noteTemplates?: AgendaNoteTemplate[];
    /** Pago anticipado: el total o solo un abono. */
    advancePaymentMode?: 'full' | 'deposit';
    depositType?: 'percent' | 'fixed';
    depositValue?: number;
    /** Qué pasa con el abono si no llegan o cancelan tarde. */
    depositNoShowPolicy?: DepositNoShowPolicy;
    /** RUT del profesional para certificados y comprobantes. */
    professionalRut?: string | null;
    /** Avisos automáticos (Configuración › Avisos). */
    reminder24hEnabled?: boolean;
    reminder30minEnabled?: boolean;
    surveyAutoEnabled?: boolean;
    surveyDelayHours?: number;
    autoMessages?: AgendaAutoMessages;
    /** Meta del mes (Inicio › Tu mes) y resumen semanal por correo. */
    monthlyGoalKind?: AgendaMonthGoalKind | null;
    monthlyGoalTarget?: number | null;
    weeklySummaryEnabled?: boolean;
    listedInDirectory?: boolean;
    paymentLinkUrl: string | null;
    bankTransferData: BankTransferData | null;
    websiteUrl: string | null;
    instagramUrl: string | null;
    facebookUrl: string | null;
    linkedinUrl: string | null;
    tiktokUrl: string | null;
    youtubeUrl: string | null;
    twitterUrl: string | null;
    operatorSiteLayout?: string | null;
    operatorSiteColorMode?: string | null;
    operatorSiteAccentColor?: string | null;
    operatorSiteLandingConfig?: OperatorSiteLandingConfig | null;
    siteExtras?: AgendaSiteExtras | null;
    customDomain?: string | null;
    customDomainStatus?: 'none' | 'pending' | 'verified' | 'error';
    customDomainVerifiedAt?: string | null;
    createdAt: string;
    updatedAt: string;
};

export async function fetchAgendaProfile(): Promise<AgendaProfile | null> {
    try {
        const data = await apiFetch<{ ok: boolean; profile: AgendaProfile | null }>('/api/agenda/profile');
        return data.profile;
    } catch (err) {
        if (err instanceof Error && /no encontrado|not found|404/i.test(err.message)) {
            return null;
        }
        throw err;
    }
}

/** `siteExtras` es parcial: la API solo reemplaza las claves que se envían. */
export type AgendaProfilePatch = Omit<Partial<AgendaProfile>, 'siteExtras'> & {
    siteExtras?: Partial<AgendaSiteExtras> | null;
    /** null quita la meta. */
    monthlyGoal?: { kind: AgendaMonthGoalKind; target: number } | null;
};

export async function saveAgendaProfile(body: AgendaProfilePatch): Promise<{ ok: boolean; profile?: AgendaProfile; error?: string }> {
    return apiFetch('/api/agenda/profile', { method: 'PATCH', body: JSON.stringify(body) });
}

type AgendaLandingMutationContext = {
    profileId: string;
    revision: string | null;
};

export async function generateAgendaLandingPage(
    brief: OperatorSiteLandingBrief,
    appearance: OperatorSiteLandingAppearance,
    context: AgendaLandingMutationContext,
    content: OperatorSiteLandingContent,
    target: OperatorSiteLandingGenerationTarget,
): Promise<{
    ok: boolean;
    config?: OperatorSiteLandingConfig;
    /** Lo que escribió la IA (en Gratis no se guarda en el borrador: lo aplica el editor). */
    generated?: OperatorSiteLandingContent;
    error?: string;
}> {
    return agendaMutation('/api/agenda/site-page/generate', {
        method: 'POST',
        body: JSON.stringify({ brief, appearance, content, target, ...context }),
    });
}

/** Guarda el borrador de Mi página. En Gratis la API solo toma `profile`. */
export async function saveAgendaPageDraft(
    draft: {
        brief?: OperatorSiteLandingBrief;
        content?: OperatorSiteLandingContent | null;
        appearance?: OperatorSiteLandingAppearance | null;
        profile?: OperatorSiteProfileDraft | null;
    },
    context: AgendaLandingMutationContext,
): Promise<{ ok: boolean; config?: OperatorSiteLandingConfig; error?: string }> {
    return agendaMutation('/api/agenda/site-page/draft', {
        method: 'PATCH',
        body: JSON.stringify({ ...draft, ...context }),
    });
}

/** Vuelve a lo publicado y borra el borrador. */
export async function discardAgendaPageDraft(context: AgendaLandingMutationContext): Promise<{ ok: boolean; config?: OperatorSiteLandingConfig; error?: string }> {
    return agendaMutation('/api/agenda/site-page/discard', {
        method: 'POST',
        body: JSON.stringify(context),
    });
}

export async function publishAgendaLandingDraft(context: AgendaLandingMutationContext): Promise<{
    ok: boolean;
    config?: OperatorSiteLandingConfig;
    appearance?: OperatorSiteLandingAppearance;
    isPublished?: boolean;
    profile?: AgendaProfile;
    error?: string;
}> {
    return agendaMutation('/api/agenda/site-page/publish', {
        method: 'POST',
        body: JSON.stringify(context),
    });
}

export async function checkSlugAvailable(slug: string): Promise<{ available: boolean; error?: string }> {
    const data = await apiFetch<{ ok: boolean; available: boolean; error?: string }>(`/api/agenda/slug-available?slug=${encodeURIComponent(slug)}`);
    return { available: data.available, error: data.error };
}

export type AgendaCustomDomainState = {
    customDomain: string | null;
    customDomainStatus: 'none' | 'pending' | 'verified' | 'error';
    customDomainVerifiedAt: string | null;
    targetHost: string;
    targetIp?: string | null;
    proPlusEligible: boolean;
};

export async function fetchAgendaCustomDomain(): Promise<AgendaCustomDomainState> {
    return apiFetch('/api/agenda/custom-domain');
}

export async function saveAgendaCustomDomain(domain: string): Promise<{
    ok: boolean;
    customDomain?: string | null;
    customDomainStatus?: 'none' | 'pending' | 'verified' | 'error';
    customDomainVerifiedAt?: string | null;
    targetHost?: string;
    targetIp?: string | null;
    error?: string;
}> {
    return agendaMutation('/api/agenda/custom-domain', {
        method: 'PUT',
        body: JSON.stringify({ domain }),
    });
}

export async function verifyAgendaCustomDomain(): Promise<{
    ok: boolean;
    customDomain?: string | null;
    customDomainStatus?: 'none' | 'pending' | 'verified' | 'error';
    customDomainVerifiedAt?: string | null;
    method?: 'cname' | 'a' | 'none';
    coolifySynced?: boolean;
    error?: string;
}> {
    return agendaMutation('/api/agenda/custom-domain/verify', {
        method: 'POST',
    });
}

export async function deleteAgendaCustomDomain(): Promise<{ ok: boolean; error?: string }> {
    return agendaMutation('/api/agenda/custom-domain', {
        method: 'DELETE',
    });
}

export async function uploadAvatar(
    file: File,
    purpose: 'avatar' | 'logo' | 'cover' = 'avatar',
): Promise<{ ok: boolean; url?: string; error?: string }> {
    return uploadBrandImage(file, purpose);
}

// ── Services ─────────────────────────────────────────────────────────────────

export type PreconsultFieldType = AgendaPreconsultFieldType;
export type PreconsultField = AgendaPreconsultField;

export type AgendaService = {
    id: string;
    professionalId: string;
    name: string;
    description: string | null;
    durationMinutes: number;
    price: string | null;
    currency: string;
    isOnline: boolean;
    isPresential: boolean;
    color: string | null;
    imageUrl: string | null;
    isActive: boolean;
    position: number;
    kind?: AgendaServiceKind;
    capacity?: number | null;
    startsAt?: string | null;
    sessionDates?: string[] | null;
    sessionRepeatWeekly?: boolean;
    /** Próxima fecha de una sesión grupal (solo en el listado del panel). */
    nextSessionAt?: string | null;
    location?: string | null;
    meetingUrl?: string | null;
    sessionStatus?: AgendaGroupSessionStatus | null;
    attendeeCount?: number;
    preconsultFields?: PreconsultField[];
    /** Texto del consentimiento informado que se firma al reservar (null = no se pide). */
    consentText?: string | null;
};

export type AgendaNoteTemplate = { id: string; name: string; body: string };

export type PreconsultResponse = { label: string; value: string };

export async function fetchAgendaServices(): Promise<AgendaService[]> {
    const data = await apiFetch<{ ok: boolean; services: AgendaService[] }>('/api/agenda/services');
    return data.services ?? [];
}

/** Una fecha de una sesión grupal: quienes reservaron en línea y quienes se anotaron a mano. */
export type AgendaGroupSession = {
    startsAt: string;
    past: boolean;
    bookings: Array<{ id: string; clientName: string | null; clientEmail: string | null; clientPhone: string | null; status: string; paymentStatus: string }>;
    attendees: AgendaGroupAttendee[];
};

export async function fetchAgendaService(id: string): Promise<{ service: AgendaService; attendees: AgendaGroupAttendee[]; sessions: AgendaGroupSession[] } | null> {
    try {
        const data = await apiFetch<{ ok: boolean; service: AgendaService; attendees: AgendaGroupAttendee[]; sessions?: AgendaGroupSession[] }>(`/api/agenda/services/${id}`);
        return { service: data.service, attendees: data.attendees ?? [], sessions: data.sessions ?? [] };
    } catch {
        return null;
    }
}

export async function createAgendaService(body: Partial<AgendaService>): Promise<{ ok: boolean; service?: AgendaService; error?: string }> {
    return apiFetch('/api/agenda/services', { method: 'POST', body: JSON.stringify(body) });
}

export async function updateAgendaService(id: string, body: Partial<AgendaService>): Promise<{ ok: boolean; service?: AgendaService; error?: string }> {
    return apiFetch(`/api/agenda/services/${id}`, { method: 'PUT', body: JSON.stringify(body) });
}

export async function deleteAgendaService(id: string): Promise<{ ok: boolean }> {
    return apiFetch(`/api/agenda/services/${id}`, { method: 'DELETE' });
}

// ── Availability ─────────────────────────────────────────────────────────────

export type AvailabilityRule = {
    id: string;
    professionalId: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    breakStart: string | null;
    breakEnd: string | null;
    isActive: boolean;
    /** 'both' (por defecto), 'online' o 'presential'. */
    modality?: string;
};

export type BlockedSlot = {
    id: string;
    professionalId: string;
    startsAt: string;
    endsAt: string;
    reason: string | null;
};

export async function fetchAgendaAvailability(): Promise<{
    rules: AvailabilityRule[];
    blockedSlots: BlockedSlot[];
    alwaysOpen: boolean;
    scheduleNote: string | null;
}> {
    const data = await apiFetch<{
        ok: boolean;
        rules: AvailabilityRule[];
        blockedSlots: BlockedSlot[];
        alwaysOpen?: boolean;
        scheduleNote?: string | null;
    }>('/api/agenda/availability');
    return {
        rules: data.rules ?? [],
        blockedSlots: data.blockedSlots ?? [],
        alwaysOpen: Boolean(data.alwaysOpen),
        scheduleNote: data.scheduleNote ?? null,
    };
}

export async function createAvailabilityRule(body: Partial<AvailabilityRule>): Promise<{ ok: boolean; rule?: AvailabilityRule; error?: string }> {
    return agendaMutation('/api/agenda/availability/rules', { method: 'POST', body: JSON.stringify(body) });
}

export async function updateAvailabilityRule(id: string, body: Partial<AvailabilityRule>): Promise<{ ok: boolean; rule?: AvailabilityRule; error?: string }> {
    return agendaMutation(`/api/agenda/availability/rules/${id}`, { method: 'PUT', body: JSON.stringify(body) });
}

export async function deleteAvailabilityRule(id: string): Promise<{ ok: boolean; error?: string }> {
    return agendaMutation(`/api/agenda/availability/rules/${id}`, { method: 'DELETE' });
}

export async function replaceAgendaAvailability(
    rules: Partial<AvailabilityRule>[],
    options?: { alwaysOpen?: boolean; scheduleNote?: string | null },
): Promise<{
    ok: boolean;
    rules?: AvailabilityRule[];
    alwaysOpen?: boolean;
    scheduleNote?: string | null;
    error?: string;
}> {
    return agendaMutation('/api/agenda/availability', {
        method: 'PUT',
        body: JSON.stringify({ rules, ...options }),
    });
}

export async function createBlockedSlot(body: { startsAt: string; endsAt: string; reason?: string }): Promise<{ ok: boolean; slot?: BlockedSlot; error?: string }> {
    return agendaMutation('/api/agenda/availability/blocked-slots', { method: 'POST', body: JSON.stringify(body) });
}

export async function deleteBlockedSlot(id: string): Promise<{ ok: boolean; error?: string }> {
    return agendaMutation(`/api/agenda/availability/blocked-slots/${id}`, { method: 'DELETE' });
}

// ── Lista de espera ───────────────────────────────────────────────────────────

export type WaitlistPreferredTime = 'any' | 'morning' | 'afternoon' | 'evening';
export type WaitlistStatus = 'waiting' | 'contacted' | 'booked' | 'removed';

export type WaitlistEntry = {
    id: string;
    professionalId: string;
    clientId: string | null;
    clientName: string;
    clientPhone: string | null;
    serviceId: string | null;
    /** 0 = domingo … 6 = sábado; vacío = cualquier día. */
    preferredDays: number[];
    preferredTime: WaitlistPreferredTime;
    notes: string | null;
    status: WaitlistStatus;
    contactedAt: string | null;
    createdAt: string;
    updatedAt: string;
};

export type WaitlistInput = {
    clientId?: string | null;
    clientName: string;
    clientPhone?: string | null;
    serviceId?: string | null;
    preferredDays?: number[];
    preferredTime?: WaitlistPreferredTime;
    notes?: string | null;
};

export async function fetchWaitlist(): Promise<WaitlistEntry[]> {
    const data = await apiFetch<{ ok: boolean; entries?: WaitlistEntry[] }>('/api/agenda/waitlist');
    return data.entries ?? [];
}

export async function createWaitlistEntry(body: WaitlistInput): Promise<{ ok: boolean; entry?: WaitlistEntry; error?: string }> {
    return agendaMutation('/api/agenda/waitlist', { method: 'POST', body: JSON.stringify(body) });
}

export async function updateWaitlistEntry(id: string, body: Partial<WaitlistInput> & { status?: WaitlistStatus }): Promise<{ ok: boolean; entry?: WaitlistEntry; error?: string }> {
    return agendaMutation(`/api/agenda/waitlist/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
}

export async function deleteWaitlistEntry(id: string): Promise<{ ok: boolean; error?: string }> {
    return agendaMutation(`/api/agenda/waitlist/${id}`, { method: 'DELETE' });
}

// ── Locations (consulting rooms) ──────────────────────────────────────────────

export type AgendaLocation = {
    id: string;
    professionalId: string;
    name: string;
    addressLine: string;
    city: string | null;
    region: string | null;
    notes: string | null;
    googleMapsUrl: string | null;
    isDefault: boolean;
    isActive: boolean;
    position: number;
    createdAt: string;
    updatedAt: string;
};

export async function fetchAgendaLocations(): Promise<AgendaLocation[]> {
    const data = await apiFetch<{ ok: boolean; locations: AgendaLocation[] }>('/api/agenda/locations');
    return data.locations ?? [];
}

export async function createAgendaLocation(body: Partial<AgendaLocation>): Promise<{ ok: boolean; location?: AgendaLocation; error?: string }> {
    return apiFetch('/api/agenda/locations', { method: 'POST', body: JSON.stringify(body) });
}

export async function updateAgendaLocation(id: string, body: Partial<AgendaLocation>): Promise<{ ok: boolean; location?: AgendaLocation; error?: string }> {
    return apiFetch(`/api/agenda/locations/${id}`, { method: 'PUT', body: JSON.stringify(body) });
}

export async function deleteAgendaLocation(id: string): Promise<{ ok: boolean }> {
    return apiFetch(`/api/agenda/locations/${id}`, { method: 'DELETE' });
}

// ── Clients ───────────────────────────────────────────────────────────────────

export type AgendaAcquisitionSource = 'instagram' | 'google' | 'referral' | 'my_page' | 'other';
export type AgendaHealthInsurance = 'fonasa' | 'isapre' | 'particular';

export const AGENDA_ACQUISITION_SOURCE_LABELS: Record<AgendaAcquisitionSource, string> = {
    instagram: 'Instagram',
    google: 'Google',
    referral: 'Recomendación',
    my_page: 'Mi página',
    other: 'Otro',
};

export const AGENDA_HEALTH_INSURANCE_LABELS: Record<AgendaHealthInsurance, string> = {
    fonasa: 'Fonasa',
    isapre: 'Isapre',
    particular: 'Particular',
};

export type ClientTag = {
    id: string;
    name: string;
    color: string | null;
};

export type AgendaClient = {
    id: string;
    professionalId: string;
    firstName: string;
    lastName: string | null;
    email: string | null;
    phone: string | null;
    whatsapp: string | null;
    rut: string | null;
    dateOfBirth: string | null;
    gender: string | null;
    occupation: string | null;
    address: string | null;
    city: string | null;
    emergencyContactName: string | null;
    emergencyContactPhone: string | null;
    referredBy: string | null;
    referredByClientId?: string | null;
    /** Cómo llegó: instagram | google | referral | my_page | other */
    acquisitionSource?: AgendaAcquisitionSource | null;
    /** Previsión de salud: fonasa | isapre | particular */
    healthInsurance?: AgendaHealthInsurance | null;
    /** Pago anticipado al reservar: required | exempt | null (regla general). */
    advancePayment?: AgendaClientAdvancePayment | null;
    internalNotes: string | null;
    status: string;
    createdAt: string;
    updatedAt: string;
    // Solo en la lista: datos para los filtros rápidos.
    nextAppointmentAt?: string | null;
    lastVisitAt?: string | null;
    pendingPayments?: number;
    activePacks?: number;
    // Populated by list endpoint (IDs only) and detail endpoint (full tag objects).
    tagIds?: string[];
    tags?: ClientTag[];
};

export async function fetchAgendaClients(): Promise<AgendaClient[]> {
    const data = await apiFetch<{ ok: boolean; clients: AgendaClient[] }>('/api/agenda/clients');
    return data.clients ?? [];
}

export async function createAgendaClient(body: Partial<AgendaClient>): Promise<{ ok: boolean; client?: AgendaClient; error?: string }> {
    return apiFetch('/api/agenda/clients', { method: 'POST', body: JSON.stringify(body) });
}

export async function fetchAgendaClient(id: string): Promise<{ client: AgendaClient; appointments: AgendaAppointment[] } | null> {
    const data = await apiFetch<{ ok: boolean; client?: AgendaClient; appointments?: AgendaAppointment[] }>(`/api/agenda/clients/${id}`);
    if (!data.ok || !data.client) return null;
    return { client: data.client, appointments: data.appointments ?? [] };
}

export type AgendaTimelineEvent = {
    id: string;
    type: string;
    occurredAt: string;
    actor: string;
    subjectKind: string;
    subjectId: string;
    payload: Record<string, unknown> | null;
};

export async function fetchAgendaClientTimeline(clientId: string): Promise<AgendaTimelineEvent[]> {
    const data = await apiFetch<{ ok: boolean; events?: AgendaTimelineEvent[] }>(`/api/agenda/clients/${clientId}/timeline`);
    return data?.ok ? (data.events ?? []) : [];
}

// ── Client tags ───────────────────────────────────────────────────────────────

export type AgendaClientTag = {
    id: string;
    professionalId: string;
    name: string;
    color: string | null;
    position: number;
    createdAt: string;
    updatedAt: string;
};

export async function fetchClientTags(): Promise<AgendaClientTag[]> {
    try {
        const res = await apiFetch<{ ok: boolean; tags: AgendaClientTag[] }>('/api/agenda/client-tags');
        return res.ok ? (res.tags ?? []) : [];
    } catch {
        return [];
    }
}

export async function createClientTag(body: { name: string; color?: string | null }): Promise<{ ok: boolean; tag?: AgendaClientTag; error?: string }> {
    return apiFetch('/api/agenda/client-tags', { method: 'POST', body: JSON.stringify(body) });
}

export async function updateClientTag(id: string, body: { name?: string; color?: string | null; position?: number }): Promise<{ ok: boolean; tag?: AgendaClientTag; error?: string }> {
    return apiFetch(`/api/agenda/client-tags/${id}`, { method: 'PUT', body: JSON.stringify(body) });
}

export async function deleteClientTag(id: string): Promise<{ ok: boolean; error?: string }> {
    return apiFetch(`/api/agenda/client-tags/${id}`, { method: 'DELETE' });
}

export async function assignTagToClient(clientId: string, tagId: string): Promise<{ ok: boolean; error?: string }> {
    return apiFetch(`/api/agenda/clients/${clientId}/tags`, { method: 'POST', body: JSON.stringify({ tagId }) });
}

export async function unassignTagFromClient(clientId: string, tagId: string): Promise<{ ok: boolean; error?: string }> {
    return apiFetch(`/api/agenda/clients/${clientId}/tags/${tagId}`, { method: 'DELETE' });
}

export async function updateAgendaClient(id: string, body: Partial<AgendaClient>): Promise<{ ok: boolean; client?: AgendaClient; error?: string }> {
    return apiFetch(`/api/agenda/clients/${id}`, { method: 'PUT', body: JSON.stringify(body) });
}

/** Borra los datos personales del cliente; sus citas y pagos quedan sin nombre para tus cuentas. */
export async function deleteAgendaClient(id: string): Promise<{ ok: boolean; summary?: AgendaClientEraseSummary; error?: string }> {
    return apiFetch(`/api/agenda/clients/${id}`, { method: 'DELETE' });
}

export type AgendaClientEraseSummary = { appointments: number; payments: number; sessionNotes: number; attachments: number; consents: number };

/** Todo lo que SimpleAgenda guarda de un cliente, en JSON. */
export async function exportAgendaClientData(id: string): Promise<Record<string, unknown>> {
    return apiFetch(`/api/agenda/clients/${id}/export`);
}

// ── Client attachments ────────────────────────────────────────────────────────

export type AttachmentKind = 'document' | 'image' | 'prescription' | 'other';

export type ClientAttachment = {
    id: string;
    professionalId: string;
    clientId: string;
    name: string;
    url: string;
    mimeType: string | null;
    sizeBytes: number | null;
    kind: AttachmentKind;
    uploadedAt: string;
};

export async function uploadClientFile(file: File, fileType: 'image' | 'document'): Promise<{ ok: boolean; url?: string; error?: string }> {
    try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('fileType', fileType);
        formData.append('purpose', 'private_attachment');
        const res = await fetch(`${API_BASE}/api/media/upload`, {
            method: 'POST',
            credentials: 'include',
            body: formData,
        });
        const data = await res.json().catch(() => null) as { ok?: boolean; result?: { publicUrl: string }; error?: string } | null;
        if (!res.ok || !data?.ok) return { ok: false, error: data?.error ?? 'Error al subir el archivo' };
        return { ok: true, url: data.result?.publicUrl };
    } catch {
        return { ok: false, error: 'Error de conexión al subir el archivo.' };
    }
}

export async function fetchClientAttachments(clientId: string): Promise<ClientAttachment[]> {
    const data = await apiFetch<{ ok: boolean; attachments: ClientAttachment[] }>(`/api/agenda/clients/${clientId}/attachments`);
    return data.attachments ?? [];
}

export async function createClientAttachment(
    clientId: string,
    body: { name: string; url: string; mimeType?: string | null; sizeBytes?: number | null; kind: AttachmentKind },
): Promise<{ ok: boolean; attachment?: ClientAttachment; error?: string }> {
    return apiFetch(`/api/agenda/clients/${clientId}/attachments`, { method: 'POST', body: JSON.stringify(body) });
}

export async function deleteClientAttachment(clientId: string, attachmentId: string): Promise<{ ok: boolean; error?: string }> {
    return apiFetch(`/api/agenda/clients/${clientId}/attachments/${attachmentId}`, { method: 'DELETE' });
}

// ── Appointments ──────────────────────────────────────────────────────────────

export type AgendaAppointment = {
    id: string;
    professionalId: string;
    serviceId: string | null;
    clientId: string | null;
    clientName: string | null;
    clientEmail: string | null;
    clientPhone: string | null;
    startsAt: string;
    endsAt: string;
    durationMinutes: number;
    modality: string;
    meetingUrl: string | null;
    location: string | null;
    status: string;
    /** not_required | pending | partial (abono pagado) | paid | refunded | waived (no se cobra). */
    paymentStatus?: string | null;
    /** Cómo eligió pagar al reservar: mp | link | transfer | cash | manual. */
    bookingPaymentMethod?: string | null;
    /** Enlace de checkout de Mercado Pago si aplica. */
    mpCheckoutUrl?: string | null;
    /** Abono pedido al reservar, si se pidió solo una parte. */
    depositAmount?: string | null;
    price: string | null;
    currency: string;
    internalNotes: string | null;
    clientNotes: string | null;
    cancelledAt: string | null;
    cancelledBy: string | null;
    cancellationReason: string | null;
    whatsappReminderSentAt?: string | null;
    whatsappReminderOptIn?: boolean;
    clientConfirmedAt?: string | null;
    clientConfirmedVia?: string | null;
    seriesId: string | null;
    recurrenceFrequency: string | null;
    clientPackId: string | null;
    createdAt: string;
    updatedAt: string;
    sessionNote?: string | null;
    service?: AgendaService;
    client?: AgendaClient;
    preconsultResponses?: PreconsultResponse[] | null;
};

export async function fetchAgendaAppointments(from?: string, to?: string): Promise<AgendaAppointment[]> {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const data = await apiFetch<{ ok: boolean; appointments: AgendaAppointment[] }>(`/api/agenda/appointments${qs}`);
    return data.appointments ?? [];
}

export type RecurrenceFrequency = 'weekly' | 'biweekly' | 'monthly';

export async function createAgendaAppointment(body: Partial<AgendaAppointment> & {
    repeatWeekly?: number;
    recurrenceFrequency?: RecurrenceFrequency;
    recurrenceCount?: number;
}): Promise<{ ok: boolean; appointment?: AgendaAppointment; appointments?: AgendaAppointment[]; error?: string }> {
    return apiFetch('/api/agenda/appointments', { method: 'POST', body: JSON.stringify(body) });
}

export async function patchAppointmentStatus(id: string, status: string, cancellationReason?: string): Promise<{ ok: boolean; appointment?: AgendaAppointment; error?: string }> {
    return apiFetch(`/api/agenda/appointments/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, cancellationReason }),
    });
}

export async function cancelAppointmentSeries(id: string, scope: 'future' | 'all', cancellationReason?: string): Promise<{ ok: boolean; count?: number; error?: string }> {
    return apiFetch(`/api/agenda/appointments/${id}/cancel-series`, {
        method: 'POST',
        body: JSON.stringify({ scope, cancellationReason }),
    });
}

// ── Payments ──────────────────────────────────────────────────────────────────

export type AgendaPayment = {
    id: string;
    professionalId: string;
    appointmentId: string | null;
    clientId: string | null;
    amount: string;
    currency: string;
    method: string | null;
    status: string;
    paidAt: string | null;
    boletaIssuedAt?: string | null;
    boletaNumber?: string | null;
    notes: string | null;
    createdAt: string;
};

export async function fetchAgendaPayments(): Promise<AgendaPayment[]> {
    const data = await apiFetch<{ ok: boolean; payments: AgendaPayment[] }>('/api/agenda/payments');
    return data.payments ?? [];
}

export async function createAgendaPayment(body: Partial<AgendaPayment>): Promise<{ ok: boolean; payment?: AgendaPayment; error?: string }> {
    return apiFetch('/api/agenda/payments', { method: 'POST', body: JSON.stringify(body) });
}

export async function patchAgendaPayment(id: string, body: Partial<AgendaPayment>): Promise<{ ok: boolean; payment?: AgendaPayment; error?: string }> {
    return apiFetch(`/api/agenda/payments/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
}

export async function deleteAgendaPayment(id: string): Promise<{ ok: boolean; error?: string }> {
    return apiFetch(`/api/agenda/payments/${id}`, { method: 'DELETE' });
}

export type AgendaBoletaData = {
    paymentId: string;
    status: string;
    amount: string;
    currency: string;
    paidAt: string | null;
    issuedAt: string | null;
    number: string | null;
    professionalRut: string | null;
    client: { id: string | null; name: string | null; rut: string | null; address: string | null; city: string | null; email: string | null };
    serviceName: string | null;
    appointmentStartsAt: string | null;
};

export async function fetchAgendaPaymentBoleta(id: string): Promise<AgendaBoletaData> {
    const data = await apiFetch<{ ok: boolean; boleta: AgendaBoletaData }>(`/api/agenda/payments/${id}/boleta`);
    return data.boleta;
}

export async function setAgendaPaymentBoleta(id: string, body: { issued: boolean; number?: string }): Promise<{ ok: boolean; payment?: AgendaPayment; error?: string }> {
    return apiFetch(`/api/agenda/payments/${id}/boleta`, { method: 'PUT', body: JSON.stringify(body) });
}

export type AgendaPaymentMethod = 'cash' | 'transfer' | 'link' | 'card' | 'mercadopago' | 'other';

export async function markAppointmentPaid(
    appointmentId: string,
    body: { method: AgendaPaymentMethod; amount?: number; notes?: string; scope?: 'deposit' | 'balance' },
): Promise<{ ok: boolean; appointment?: AgendaAppointment; error?: string }> {
    return agendaMutation(`/api/agenda/appointments/${encodeURIComponent(appointmentId)}/mark-paid`, {
        method: 'POST',
        body: JSON.stringify(body),
    });
}

/** «No cobrar» una cita (o deshacerlo con undo). */
export async function waiveAppointmentPayment(
    appointmentId: string,
    undo = false,
): Promise<{ ok: boolean; appointment?: AgendaAppointment; error?: string }> {
    return agendaMutation(`/api/agenda/appointments/${encodeURIComponent(appointmentId)}/waive-payment`, {
        method: 'POST',
        body: JSON.stringify({ undo }),
    });
}

/** 'refund' | 'forfeit' | 'credit' | 'keep:NN' (ver @simple/utils agenda-no-show). */
export type AgendaClientAdvancePayment = 'required' | 'exempt';

export const AGENDA_CLIENT_ADVANCE_PAYMENT_LABELS: Record<AgendaClientAdvancePayment, string> = {
    required: 'Siempre pedir pago anticipado',
    exempt: 'No pedirle pago anticipado',
};

export type DepositNoShowPolicy = string;

/**
 * confirm = pago anticipado por confirmar (transferencia, link, a coordinar);
 * online = esperando Mercado Pago; balance = saldo de una cita ya atendida;
 * manual = cobro registrado a mano.
 */
export type AgendaReceivable = {
    kind: 'confirm' | 'online' | 'balance' | 'manual';
    appointmentId: string | null;
    paymentId: string | null;
    clientId: string | null;
    clientName: string | null;
    clientPhone: string | null;
    clientEmail?: string | null;
    transferNotifiedAt?: string | null;
    serviceName: string | null;
    startsAt: string | null;
    status: string | null;
    bookingPaymentMethod: string | null;
    price: number;
    depositAmount: number | null;
    paidSoFar: number;
    amountDue: number;
    currency: string;
    createdAt: string;
};

export async function fetchAgendaReceivables(): Promise<{ items: AgendaReceivable[]; windowDays: number }> {
    const data = await apiFetch<{ ok: boolean; items?: AgendaReceivable[]; windowDays?: number; error?: string }>('/api/agenda/payments/receivables');
    if (!data.ok) throw new Error(data.error ?? 'No se pudo cargar lo que tienes por cobrar.');
    return { items: data.items ?? [], windowDays: data.windowDays ?? 60 };
}

// ── Avisos automáticos ───────────────────────────────────────────────────────

export type AgendaAutoMessageKind = 'birthday' | 'winback' | 'packEnding';
export type AgendaAutoMessages = {
    birthday: { enabled: boolean; text: string };
    winback: { enabled: boolean; days: number; text: string };
    packEnding: { enabled: boolean; text: string };
};
export type AgendaAutoNoticesSummary = Record<AgendaAutoMessageKind | 'survey', number>;

/** Cuántos avisos automáticos salieron en los últimos 30 días. */
export async function fetchAgendaAutoNoticesSummary(): Promise<AgendaAutoNoticesSummary | null> {
    const data = await apiFetch<{ ok: boolean; summary?: AgendaAutoNoticesSummary }>('/api/agenda/auto-notices/summary').catch(() => null);
    return data?.ok && data.summary ? data.summary : null;
}

// ── Session notes ─────────────────────────────────────────────────────────────

export type AgendaSessionNote = {
    id: string;
    appointmentId: string;
    professionalId: string;
    clientId: string | null;
    content: string;
    createdAt: string;
    updatedAt: string;
};

export type AgendaPreviousNote = {
    appointmentId: string;
    startsAt: string;
    content: string;
};

export async function fetchAgendaNote(appointmentId: string): Promise<AgendaSessionNote | null> {
    const data = await apiFetch<{ ok: boolean; note: AgendaSessionNote | null }>(`/api/agenda/notes/${appointmentId}`);
    return data.note;
}

export async function fetchAgendaNoteWithHistory(
    appointmentId: string,
): Promise<{ note: AgendaSessionNote | null; previousNotes: AgendaPreviousNote[] }> {
    const data = await apiFetch<{
        ok: boolean;
        note: AgendaSessionNote | null;
        previousNotes?: AgendaPreviousNote[];
    }>(`/api/agenda/notes/${appointmentId}`);
    return {
        note: data.note ?? null,
        previousNotes: data.previousNotes ?? [],
    };
}

export async function saveAgendaNote(appointmentId: string, content: string): Promise<{ ok: boolean; note?: AgendaSessionNote; error?: string }> {
    return apiFetch('/api/agenda/notes', { method: 'POST', body: JSON.stringify({ appointmentId, content }) });
}

// ── Dashboard stats ───────────────────────────────────────────────────────────

export type AgendaWeekDay = {
    label: string;   // 'L', 'M', 'X', 'J', 'V', 'S', 'D'
    date: string;    // 'YYYY-MM-DD'
    count: number;
    isToday: boolean;
};

export type AgendaStats = {
    todayCount: number;
    activeClients: number;
    pendingPayments: number;
    nextAppointment: AgendaAppointment | null;
    weeklyData: AgendaWeekDay[];
    thisMonthRevenue: number;
    lastMonthRevenue: number;
    thisMonthAppointments: number;
    hasServices: boolean;
    hasRules: boolean;
    hasLocations: boolean;
    /** null si no hay meta para el mes. */
    monthGoal?: AgendaMonthGoal | null;
};

export type AgendaMonthGoalKind = 'revenue' | 'appointments';

export type AgendaMonthGoal = {
    kind: AgendaMonthGoalKind;
    target: number;
    /** Meta de ingresos con plan Gratis: queda guardada, pero no se calcula. */
    locked: boolean;
    current: number;
    /** Solo ingresos: citas agendadas que faltan este mes y aún no se pagan. */
    scheduled: number;
    day: number;
    daysInMonth: number;
};

/** Manda ahora el resumen semanal al correo del profesional. */
export async function sendAgendaWeeklySummaryNow(): Promise<{ ok: boolean; error?: string }> {
    try {
        return await apiFetch<{ ok: boolean; error?: string }>('/api/agenda/weekly-summary/send', { method: 'POST' });
    } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'No pudimos enviar el correo.' };
    }
}

async function publicFetchJson<T extends { ok: boolean; error?: string }>(url: string, init?: RequestInit): Promise<T> {
    try {
        const res = await fetch(url, init);
        const contentType = res.headers.get('content-type') ?? '';
        if (contentType.includes('application/json')) {
            return await res.json() as T;
        }
        return {
            ok: false,
            error: res.status === 429
                ? 'Demasiadas solicitudes. Espera un momento e inténtalo de nuevo.'
                : 'No pudimos conectar con el servidor. Intenta nuevamente.',
        } as T;
    } catch {
        return {
            ok: false,
            error: 'Error de conexión. Revisa tu internet e intenta nuevamente.',
        } as T;
    }
}

export async function cancelPublicAppointment(appointmentId: string, reason?: string): Promise<{ ok: boolean; error?: string }> {
    return publicFetchJson(`${API_BASE}/api/public/agenda/appointments/${appointmentId}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reason ?? '' }),
    });
}


const EMPTY_STATS: AgendaStats = {
    todayCount: 0,
    activeClients: 0,
    pendingPayments: 0,
    nextAppointment: null,
    weeklyData: [],
    thisMonthRevenue: 0,
    lastMonthRevenue: 0,
    thisMonthAppointments: 0,
    hasServices: false,
    hasRules: false,
    hasLocations: false,
};

export async function fetchAgendaStats(): Promise<AgendaStats> {
    try {
        const data = await apiFetch<{ ok: boolean; stats: AgendaStats }>('/api/agenda/stats');
        return data.stats ?? EMPTY_STATS;
    } catch {
        return EMPTY_STATS;
    }
}

// ── Update appointment ────────────────────────────────────────────────────────

export async function updateAgendaAppointment(id: string, body: Partial<AgendaAppointment>): Promise<{ ok: boolean; appointment?: AgendaAppointment; error?: string }> {
    return apiFetch(`/api/agenda/appointments/${id}`, { method: 'PUT', body: JSON.stringify(body) });
}

export async function createAppointmentMeetingLink(id: string, meetingUrl?: string): Promise<{ ok: boolean; meetingUrl?: string; error?: string }> {
    return apiFetch(`/api/agenda/appointments/${id}/meeting-link`, {
        method: 'POST',
        body: JSON.stringify(meetingUrl ? { meetingUrl } : {}),
    });
}

export async function resendAppointmentReminderEmail(
    id: string,
    email?: string | null,
): Promise<{ ok: boolean; email?: string; delivered?: boolean; appointment?: AgendaAppointment; error?: string }> {
    return apiFetch(`/api/agenda/appointments/${id}/resend-reminder`, {
        method: 'POST',
        body: JSON.stringify(email ? { email } : {}),
    });
}

// ── Google Calendar ───────────────────────────────────────────────────────────

export async function fetchGoogleCalendarStatus(): Promise<{ connected: boolean; calendarId: string | null }> {
    const data = await apiFetch<{ ok: boolean; connected: boolean; calendarId: string | null }>('/api/agenda/google-calendar/status');
    return { connected: data.connected ?? false, calendarId: data.calendarId ?? null };
}

export function getGoogleCalendarAuthUrl(): string {
    return `${API_BASE}/api/agenda/google-calendar/auth`;
}

export async function disconnectGoogleCalendar(): Promise<{ ok: boolean }> {
    return apiFetch('/api/agenda/google-calendar/disconnect', { method: 'DELETE' });
}

export type NotificationEvent = {
    id: string;
    channel: 'email' | 'whatsapp' | 'push' | 'sms';
    eventType: 'confirmation' | 'reminder_24h' | 'reminder_30min' | 'reminder_manual' | 'cancellation' | 'test' | 'professional_new_booking' | 'reschedule'
        | 'survey' | 'auto_birthday' | 'auto_winback' | 'auto_packEnding';
    recipient: string | null;
    status: 'sent' | 'failed' | 'skipped';
    errorMessage: string | null;
    createdAt: string;
};

export async function fetchNotificationHistory(limit = 20): Promise<NotificationEvent[]> {
    try {
        const res = await apiFetch<{ ok: boolean; events: NotificationEvent[] }>(
            `/api/agenda/notifications/history?limit=${limit}`,
        );
        return res.ok ? (res.events ?? []) : [];
    } catch {
        return [];
    }
}

// ── MercadoPago OAuth ─────────────────────────────────────────────────────────

export type PaymentMethods = {
    requiresAdvancePayment: boolean;
    acceptsTransfer?: boolean;
    /** Efectivo en la consulta. */
    acceptsCash?: boolean;
    mpConnected: boolean;
    paymentLinkUrl: string | null;
    bankTransferData: BankTransferData | null;
};

export async function fetchMercadoPagoStatus(): Promise<{ connected: boolean; userId: string | null }> {
    const data = await apiFetch<{ ok: boolean; connected: boolean; userId: string | null }>('/api/agenda/mercadopago/status');
    return { connected: data.connected ?? false, userId: data.userId ?? null };
}

export function getMercadoPagoAuthUrl(): string {
    return `${API_BASE}/api/agenda/mercadopago/auth`;
}

export async function disconnectMercadoPago(): Promise<{ ok: boolean }> {
    return apiFetch('/api/agenda/mercadopago/disconnect', { method: 'DELETE' });
}

// ── Public booking slots ──────────────────────────────────────────────────────

export type TimeSlot = { startsAt: string; endsAt: string };

export async function joinPublicWaitlist(slug: string, body: { clientName: string; clientPhone: string; serviceId?: string; preferredTime: WaitlistPreferredTime }): Promise<{ ok: boolean; error?: string }> {
    try {
        const res = await fetch(`${API_BASE}/api/public/agenda/${slug}/waitlist`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => null) as { ok?: boolean; error?: string } | null;
        return { ok: res.ok && data?.ok === true, error: data?.error };
    } catch {
        return { ok: false, error: 'No pudimos enviar tus datos. Inténtalo de nuevo.' };
    }
}

export async function fetchPublicSlots(slug: string, date: string, serviceId?: string): Promise<TimeSlot[]> {
    const params = new URLSearchParams({ date });
    if (serviceId) params.set('serviceId', serviceId);
    const res = await fetch(`${API_BASE}/api/public/agenda/${slug}/slots?${params.toString()}`, { cache: 'no-store' });
    if (!res.ok) {
        throw new Error('No pudimos consultar los horarios.');
    }
    const data = await res.json() as { ok: boolean; slots?: TimeSlot[] };
    if (!data.ok) {
        throw new Error('No pudimos consultar los horarios.');
    }
    return data.slots ?? [];
}

/** Si a quien reserva se le pide pago anticipado (regla general o la de su ficha). null si no se pudo consultar. */
export async function fetchPublicPaymentRequirement(slug: string, contact: { email: string; phone: string }): Promise<boolean | null> {
    try {
        const res = await fetch(`${API_BASE}/api/public/agenda/${encodeURIComponent(slug)}/payment-requirement`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(contact),
            cache: 'no-store',
        });
        if (!res.ok) return null;
        const data = await res.json() as { ok?: boolean; requiresAdvancePayment?: boolean };
        return data.ok && typeof data.requiresAdvancePayment === 'boolean' ? data.requiresAdvancePayment : null;
    } catch {
        return null;
    }
}

export type PublicAvailableDay = { date: string; count: number; firstSlot: TimeSlot };

/** Días con horarios libres entre `from` y `to` (YYYY-MM-DD). Devuelve null si no se pudo consultar. */
export async function fetchPublicAvailableDays(
    slug: string,
    serviceId: string,
    from: string,
    to: string,
): Promise<PublicAvailableDay[] | null> {
    const params = new URLSearchParams({ serviceId, from, to });
    try {
        const res = await fetch(`${API_BASE}/api/public/agenda/${slug}/available-days?${params.toString()}`, { cache: 'no-store' });
        if (!res.ok) return null;
        const data = await res.json() as { ok: boolean; days?: PublicAvailableDay[] };
        return data.ok ? data.days ?? [] : null;
    } catch {
        return null;
    }
}

export type PublicRescheduleAvailability = {
    ok: boolean;
    status?: string;
    clientConfirmedAt?: string | null;
    clientConfirmedVia?: string | null;
    startsAt?: string;
    endsAt?: string;
    durationMinutes?: number;
    professionalName?: string | null;
    modality?: string | null;
    location?: string | null;
    meetingUrl?: string | null;
    paymentStatus?: string | null;
    bookingPaymentMethod?: string | null;
    price?: string | null;
    currency?: string;
    depositAmount?: string | null;
    bankTransferData?: BankTransferData | null;
    paymentLinkUrl?: string | null;
    mpCheckoutUrl?: string | null;
    timezone?: string;
    minimumDate?: string;
    maximumDate?: string;
    slots?: TimeSlot[];
    error?: string;
};

function publicRescheduleUrl(slug: string, appointmentId: string) {
    return `${API_BASE}/api/public/agenda/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(appointmentId)}/reschedule`;
}

export async function fetchPublicRescheduleAvailability(slug: string, appointmentId: string, date?: string): Promise<PublicRescheduleAvailability> {
    const query = date ? `?${new URLSearchParams({ date })}` : '';
    return publicFetchJson(publicRescheduleUrl(slug, appointmentId) + query, { cache: 'no-store' });
}

export async function reschedulePublicAppointment(slug: string, appointmentId: string, expectedStartsAt: string, startsAt: string): Promise<{ ok: boolean; startsAt?: string; timezone?: string; error?: string }> {
    return publicFetchJson(publicRescheduleUrl(slug, appointmentId), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedStartsAt, startsAt }),
    });
}

export async function confirmPublicAppointment(
    slug: string,
    appointmentId: string,
): Promise<{ ok: boolean; clientConfirmedAt?: string; error?: string }> {
    return publicFetchJson(
        `${API_BASE}/api/public/agenda/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(appointmentId)}/confirm`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' },
    );
}

export async function notifyPublicTransferSent(
    slug: string,
    appointmentId: string,
): Promise<{ ok: boolean; error?: string }> {
    return publicFetchJson(
        `${API_BASE}/api/public/agenda/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(appointmentId)}/notify-transfer`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' },
    );
}

// ── Notifications ─────────────────────────────────────────────────────────────

export type AgendaNotification = {
    id: string;
    type: 'new_booking' | 'cancellation' | 'today' | string;
    title: string;
    body: string;
    createdAt: number;
};

export async function fetchNotifications(): Promise<{ items: AgendaNotification[]; lastSeenAt: number | null }> {
    const data = await apiFetch<{ ok: boolean; items?: AgendaNotification[]; lastSeenAt?: number | null }>('/api/agenda/notifications');
    return { items: data.items ?? [], lastSeenAt: data.lastSeenAt ?? null };
}

export async function markNotificationsSeen(): Promise<void> {
    await apiFetch('/api/agenda/notifications/seen', { method: 'POST' });
}

// ── Consentimiento informado ──────────────────────────────────────────────────

export type AgendaConsentStatus = 'pending' | 'signed' | 'revoked';

export type AgendaConsent = {
    id: string;
    title: string;
    body: string;
    status: AgendaConsentStatus;
    serviceId: string | null;
    appointmentId: string | null;
    signerName: string | null;
    signerRut: string | null;
    signedAt: string | null;
    createdAt: string;
    /** Solo mientras falta la firma: arma el enlace /consentimiento/{token}. */
    token: string | null;
};

export async function fetchClientConsents(clientId: string): Promise<AgendaConsent[]> {
    const data = await apiFetch<{ ok: boolean; consents?: AgendaConsent[] }>(`/api/agenda/clients/${clientId}/consents`);
    return data.consents ?? [];
}

export async function requestClientConsent(
    clientId: string,
    body: { serviceId: string; appointmentId?: string } | { title: string; body: string; appointmentId?: string },
): Promise<{ ok: boolean; consent?: AgendaConsent; error?: string }> {
    return agendaMutation(`/api/agenda/clients/${clientId}/consents`, { method: 'POST', body: JSON.stringify(body) });
}

export async function deleteClientConsent(consentId: string): Promise<{ ok: boolean; deleted?: boolean; consent?: AgendaConsent; error?: string }> {
    return agendaMutation(`/api/agenda/consents/${consentId}`, { method: 'DELETE' });
}

export function consentSignUrl(token: string): string {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://simpleagenda.app';
    return `${origin}/consentimiento/${token}`;
}

export type PublicConsent = {
    title: string;
    body: string;
    status: AgendaConsentStatus;
    signerName: string | null;
    signedAt: string | null;
    suggestedName: string;
    professional: { displayName: string; profession: string | null; avatarUrl: string | null; slug: string } | null;
};

export async function fetchPublicConsent(token: string): Promise<{ ok: boolean; consent?: PublicConsent; error?: string }> {
    return publicFetchJson(`${API_BASE}/api/public/agenda/consent/${encodeURIComponent(token)}`);
}

export async function signPublicConsent(token: string, body: { accepted: boolean; signerName: string; signerRut?: string }): Promise<{ ok: boolean; consent?: PublicConsent; error?: string }> {
    return publicFetchJson(`${API_BASE}/api/public/agenda/consent/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
}

// ── Registro de accesos a la ficha ────────────────────────────────────────────

export type AgendaClientAccessAction = 'view' | 'note_update' | 'certificate' | 'consent_request' | 'consent_signed' | 'consent_revoked' | 'export' | string;

export type AgendaClientAccessEvent = {
    id: string;
    action: AgendaClientAccessAction;
    metadata: Record<string, unknown>;
    createdAt: string;
    isMe: boolean;
    userName: string | null;
    userEmail: string | null;
};

export async function fetchClientAccessLog(clientId: string): Promise<AgendaClientAccessEvent[]> {
    const data = await apiFetch<{ ok: boolean; events?: AgendaClientAccessEvent[] }>(`/api/agenda/clients/${clientId}/access-log`);
    return data.events ?? [];
}

// ── Certificado de atención ───────────────────────────────────────────────────

export type AgendaCertificate = {
    appointmentId: string;
    status: string;
    startsAt: string;
    endsAt: string;
    durationMinutes: number;
    modality: string;
    location: string | null;
    serviceName: string | null;
    clientId: string | null;
    clientName: string;
    clientRut: string | null;
    professional: {
        displayName: string;
        profession: string | null;
        rut: string | null;
        registryNumber: string | null;
        address: string | null;
        city: string | null;
        publicEmail: string | null;
        publicPhone: string | null;
        avatarUrl: string | null;
        timezone: string;
    };
};

export async function fetchAppointmentCertificate(appointmentId: string): Promise<AgendaCertificate> {
    const data = await apiFetch<{ ok: boolean; certificate: AgendaCertificate }>(`/api/agenda/appointments/${appointmentId}/certificate`);
    return data.certificate;
}

// ── Public booking ────────────────────────────────────────────────────────────

export async function bookAppointment(slug: string, body: {
    serviceId?: string;
    clientName: string;
    clientEmail?: string;
    clientPhone?: string;
    whatsappReminderOptIn?: boolean;
    clientNotes?: string;
    startsAt: string;
    modality?: string;
    locationId?: string;
    policyAgreed?: boolean;
    consent?: { accepted: boolean; signerName: string; signerRut?: string };
    recurrenceFrequency?: RecurrenceFrequency;
    recurrenceCount?: number;
    preconsultResponses?: Record<string, string | boolean>;
    promotionCode?: string;
    paymentMethod?: 'mp' | 'link' | 'transfer' | 'manual';
}): Promise<{ ok: boolean; appointment?: { id: string; status: string; startsAt: string; paymentStatus: string; modality?: string | null; meetingUrl?: string | null; location?: string | null }; appointments?: Array<{ id: string; startsAt: string }>; seriesId?: string | null; checkoutUrl?: string | null; paymentMethods?: PaymentMethods; error?: string }> {
    return publicFetchJson(`${API_BASE}/api/public/agenda/${encodeURIComponent(slug)}/book`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, adRef: rememberedAdRef(slug) }),
    });
}

export async function retryPublicBookingCheckout(slug: string, appointmentId: string): Promise<{ ok: boolean; checkoutUrl?: string; error?: string }> {
    return publicFetchJson(`${API_BASE}/api/public/agenda/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(appointmentId)}/checkout`, {
        method: 'POST',
    });
}

export async function fetchPublicBookingPaymentStatus(slug: string, appointmentId: string): Promise<{
    ok: boolean;
    status?: string;
    paymentStatus?: string;
    startsAt?: string;
    endsAt?: string;
    modality?: string | null;
    meetingUrl?: string | null;
    location?: string | null;
    bookingPaymentMethod?: string | null;
    error?: string;
}> {
    return publicFetchJson(`${API_BASE}/api/public/agenda/${encodeURIComponent(slug)}/bookings/${encodeURIComponent(appointmentId)}/payment-status`, {
        cache: 'no-store',
    });
}

// ── Analytics ────────────────────────────────────────────────────────────────

export type AnalyticsData = {
    monthly: Array<{ month: string; label: string; revenue: number }>;
    byService: Array<{ serviceId: string | null; serviceName: string; count: number; revenue: number }>;
    topClients: Array<{ clientId: string | null; clientName: string; count: number }>;
    noShowRate: number;
    totalCompleted: number;
    totalCancelled: number;
    totalNoShow: number;
    nps: { avg: number | null; promoters: number; passives: number; detractors: number; count: number; score: number | null };
};

export async function fetchAgendaAnalytics(): Promise<AnalyticsData | null> {
    try {
        const data = await apiFetch<{ ok: boolean; analytics: AnalyticsData }>('/api/agenda/analytics');
        return data.analytics ?? null;
    } catch { return null; }
}

// ── NPS ──────────────────────────────────────────────────────────────────────

export type NpsResponseRow = {
    id: string;
    score: number | null;
    ratingStars?: number | null;
    comment: string | null;
    publicConsent?: boolean;
    isPublic?: boolean;
    submittedAt: string | null;
    sentAt: string;
    appointmentId: string;
    clientName: string | null;
};

export async function fetchNpsResponses(): Promise<NpsResponseRow[]> {
    try {
        const data = await apiFetch<{ ok: boolean; responses: NpsResponseRow[] }>('/api/agenda/nps');
        return data.responses ?? [];
    } catch { return []; }
}

export async function toggleNpsReviewVisibility(id: string, isPublic: boolean): Promise<{ ok: boolean; isPublic?: boolean; error?: string }> {
    return agendaMutation(`/api/agenda/nps/${encodeURIComponent(id)}/visibility`, {
        method: 'PATCH',
        body: JSON.stringify({ isPublic }),
    });
}

export async function createNpsTokenForAppointment(appointmentId: string): Promise<string | null> {
    try {
        const data = await apiFetch<{ ok: boolean; token: string | null }>('/api/agenda/nps/for-appointment', {
            method: 'POST', body: JSON.stringify({ appointmentId }),
        });
        return data.token ?? null;
    } catch { return null; }
}

export type PublicNpsContext = {
    alreadySubmitted: boolean;
    professional: { displayName: string; slug: string; avatarUrl: string | null; googleReviewUrl?: string | null } | null;
    appointment: { startsAt: string; clientName: string | null } | null;
    response: { score: number | null; comment: string | null } | null;
};

export async function fetchPublicNpsContext(token: string): Promise<PublicNpsContext | null> {
    try {
        const res = await fetch(`${API_BASE}/api/public/agenda/nps/${encodeURIComponent(token)}`);
        if (!res.ok) return null;
        const data = await res.json() as { ok: boolean } & PublicNpsContext;
        return data.ok ? data : null;
    } catch { return null; }
}

export async function submitPublicNps(
    token: string,
    ratingStars: number,
    comment?: string,
    publicConsent?: boolean,
): Promise<{ ok: boolean; error?: string }> {
    return publicFetchJson(`${API_BASE}/api/public/agenda/nps/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ratingStars, comment, publicConsent: Boolean(publicConsent) }),
    });
}

// ── Referidos ────────────────────────────────────────────────────────────────

export type ReferralStatus = 'pending' | 'converted' | 'rewarded' | 'cancelled';

export type AgendaReferral = {
    id: string;
    referrerClientId: string;
    refereeClientId: string | null;
    refereeName: string | null;
    refereePhone: string | null;
    status: ReferralStatus;
    rewardNote: string | null;
    createdAt: string;
    convertedAt: string | null;
    rewardedAt: string | null;
    referrerFirstName: string | null;
    referrerLastName: string | null;
};

export type ReferralStats = {
    total: number;
    pending: number;
    converted: number;
    rewarded: number;
};

export async function fetchAgendaReferrals(): Promise<{ referrals: AgendaReferral[]; stats: ReferralStats }> {
    try {
        const data = await apiFetch<{ ok: boolean; referrals: AgendaReferral[]; stats: ReferralStats }>('/api/agenda/referrals');
        return { referrals: data.referrals ?? [], stats: data.stats ?? { total: 0, pending: 0, converted: 0, rewarded: 0 } };
    } catch {
        return { referrals: [], stats: { total: 0, pending: 0, converted: 0, rewarded: 0 } };
    }
}

export async function createAgendaReferral(body: {
    referrerClientId: string;
    refereeName?: string;
    refereePhone?: string;
    refereeClientId?: string | null;
    rewardNote?: string;
}): Promise<{ ok: boolean; error?: string; referral?: AgendaReferral }> {
    try {
        return await apiFetch('/api/agenda/referrals', { method: 'POST', body: JSON.stringify(body) });
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Error desconocido' };
    }
}

export async function patchAgendaReferral(
    id: string,
    body: Partial<{ status: ReferralStatus; rewardNote: string; refereeClientId: string | null }>,
): Promise<{ ok: boolean; error?: string; referral?: AgendaReferral }> {
    try {
        return await apiFetch(`/api/agenda/referrals/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Error desconocido' };
    }
}

export async function deleteAgendaReferral(id: string): Promise<{ ok: boolean; error?: string }> {
    try {
        return await apiFetch(`/api/agenda/referrals/${id}`, { method: 'DELETE' });
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Error desconocido' };
    }
}

// ── Promociones / cupones ────────────────────────────────────────────────────

export type PromotionDiscountType = 'percent' | 'fixed';
export type PromotionAppliesTo = 'all' | 'services';

export type AgendaPromotion = {
    id: string;
    code: string | null;
    label: string;
    description: string | null;
    discountType: PromotionDiscountType;
    discountValue: string; // decimal string
    appliesTo: PromotionAppliesTo;
    serviceIds: string[];
    minAmount: string | null;
    maxUses: number | null;
    usesCount: number;
    startsAt: string | null;
    endsAt: string | null;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
};

export type PromotionInput = {
    code?: string | null;
    label: string;
    description?: string | null;
    discountType: PromotionDiscountType;
    discountValue: number;
    appliesTo: PromotionAppliesTo;
    serviceIds?: string[];
    minAmount?: number | null;
    maxUses?: number | null;
    startsAt?: string | null;
    endsAt?: string | null;
    isActive?: boolean;
};

export async function fetchAgendaPromotions(): Promise<AgendaPromotion[]> {
    try {
        const data = await apiFetch<{ ok: boolean; promotions: AgendaPromotion[] }>('/api/agenda/promotions');
        return data.promotions ?? [];
    } catch {
        return [];
    }
}

export async function createAgendaPromotion(body: PromotionInput): Promise<{ ok: boolean; error?: string; promotion?: AgendaPromotion }> {
    try {
        return await apiFetch('/api/agenda/promotions', { method: 'POST', body: JSON.stringify(body) });
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Error desconocido' };
    }
}

export async function patchAgendaPromotion(id: string, body: Partial<PromotionInput>): Promise<{ ok: boolean; error?: string; promotion?: AgendaPromotion }> {
    try {
        return await apiFetch(`/api/agenda/promotions/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Error desconocido' };
    }
}

export async function deleteAgendaPromotion(id: string): Promise<{ ok: boolean; error?: string }> {
    try {
        return await apiFetch(`/api/agenda/promotions/${id}`, { method: 'DELETE' });
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Error desconocido' };
    }
}

export type PromoValidationResult = {
    ok: boolean;
    error?: string;
    promotion?: {
        id: string;
        code: string | null;
        label: string;
        discountType: PromotionDiscountType;
        discountValue: string;
    };
    originalPrice?: number;
    discountAmount?: number;
    finalPrice?: number;
};

export async function validatePublicPromo(slug: string, params: {
    code: string;
    serviceId?: string | null;
    basePrice?: number | null;
}): Promise<PromoValidationResult> {
    return publicFetchJson(`${API_BASE}/api/public/agenda/${encodeURIComponent(slug)}/validate-promo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
    });
}

// ── Packs / bonos ────────────────────────────────────────────────────────────

export type PackAppliesTo = 'all' | 'services';
export type ClientPackStatus = 'active' | 'expired' | 'completed' | 'refunded' | 'cancelled';
export type PackKind = 'pack' | 'membership';

export type AgendaPack = {
    id: string;
    professionalId: string;
    name: string;
    description: string | null;
    sessionsCount: number;
    price: string;
    currency: string;
    serviceIds: string[];
    appliesTo: PackAppliesTo;
    validityDays: number | null;
    /** membership = sesiones que se renuevan cada mes. */
    kind?: PackKind;
    isActive: boolean;
    position: number;
    createdAt: string;
    updatedAt: string;
};

export type PackInput = {
    name: string;
    description?: string | null;
    sessionsCount: number;
    price: number;
    currency?: string;
    serviceIds?: string[];
    appliesTo?: PackAppliesTo;
    validityDays?: number | null;
    kind?: PackKind;
    isActive?: boolean;
    position?: number;
};

export type AgendaClientPack = {
    id: string;
    professionalId: string;
    packId: string | null;
    clientId: string;
    name: string;
    sessionsTotal: number;
    sessionsUsed: number;
    pricePaid: string | null;
    currency: string;
    serviceIds: string[];
    appliesTo: PackAppliesTo;
    purchasedAt: string;
    expiresAt: string | null;
    status: ClientPackStatus;
    kind?: PackKind;
    monthlyPrice?: string | null;
    periodStartedAt?: string | null;
    renewsAt?: string | null;
    notes: string | null;
    createdAt: string;
    updatedAt: string;
};

export type ClientPackInput = {
    clientId: string;
    packId?: string | null;
    name?: string;
    sessionsTotal?: number;
    pricePaid?: number | null;
    currency?: string;
    serviceIds?: string[];
    appliesTo?: PackAppliesTo;
    expiresAt?: string | null;
    notes?: string | null;
};

export async function fetchAgendaPacks(): Promise<AgendaPack[]> {
    try {
        const data = await apiFetch<{ ok: boolean; packs: AgendaPack[] }>('/api/agenda/packs');
        return data.packs ?? [];
    } catch {
        return [];
    }
}

export async function createAgendaPack(body: PackInput): Promise<{ ok: boolean; error?: string; pack?: AgendaPack }> {
    try {
        return await apiFetch('/api/agenda/packs', { method: 'POST', body: JSON.stringify(body) });
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Error desconocido' };
    }
}

export async function patchAgendaPack(id: string, body: Partial<PackInput>): Promise<{ ok: boolean; error?: string; pack?: AgendaPack }> {
    try {
        return await apiFetch(`/api/agenda/packs/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Error desconocido' };
    }
}

export async function deleteAgendaPack(id: string): Promise<{ ok: boolean; error?: string }> {
    try {
        return await apiFetch(`/api/agenda/packs/${id}`, { method: 'DELETE' });
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Error desconocido' };
    }
}

export async function fetchClientPacks(params?: { clientId?: string; status?: ClientPackStatus }): Promise<AgendaClientPack[]> {
    try {
        const qs = new URLSearchParams();
        if (params?.clientId) qs.set('clientId', params.clientId);
        if (params?.status) qs.set('status', params.status);
        const suffix = qs.toString() ? `?${qs.toString()}` : '';
        const data = await apiFetch<{ ok: boolean; clientPacks: AgendaClientPack[] }>(`/api/agenda/client-packs${suffix}`);
        return data.clientPacks ?? [];
    } catch {
        return [];
    }
}

export async function createClientPack(body: ClientPackInput): Promise<{ ok: boolean; error?: string; clientPack?: AgendaClientPack }> {
    try {
        return await apiFetch('/api/agenda/client-packs', { method: 'POST', body: JSON.stringify(body) });
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Error desconocido' };
    }
}

export async function patchClientPack(id: string, body: Partial<ClientPackInput> & { status?: ClientPackStatus }): Promise<{ ok: boolean; error?: string; clientPack?: AgendaClientPack }> {
    try {
        return await apiFetch(`/api/agenda/client-packs/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Error desconocido' };
    }
}

export async function deleteClientPack(id: string): Promise<{ ok: boolean; error?: string }> {
    try {
        return await apiFetch(`/api/agenda/client-packs/${id}`, { method: 'DELETE' });
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Error desconocido' };
    }
}

// ── Asistentes (servicios group_event) ──────────────────────────────────────

export type { AgendaGroupAttendeeStatus, AgendaGroupSessionStatus } from '@simple/utils';

export type AgendaGroupAttendee = {
    id: string;
    sessionId: string;
    professionalId: string;
    clientId: string | null;
    clientName: string;
    clientEmail: string | null;
    clientPhone: string | null;
    status: AgendaGroupAttendeeStatus;
    pricePaid: string | null;
    paidAt: string | null;
    notes: string | null;
    registeredAt: string;
    createdAt: string;
    updatedAt: string;
    /** Fecha a la que se inscribió; las antiguas no la guardaban. */
    sessionStartsAt?: string | null;
};

export type GroupAttendeeInput = {
    clientId?: string | null;
    clientName: string;
    clientEmail?: string | null;
    clientPhone?: string | null;
    pricePaid?: number | null;
    notes?: string | null;
    sessionStartsAt?: string;
};

export async function addServiceAttendee(serviceId: string, body: GroupAttendeeInput): Promise<{ ok: boolean; error?: string; attendee?: AgendaGroupAttendee }> {
    try {
        return await apiFetch(`/api/agenda/services/${serviceId}/attendees`, { method: 'POST', body: JSON.stringify(body) });
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Error desconocido' };
    }
}

export async function patchGroupAttendee(id: string, body: Partial<GroupAttendeeInput> & { status?: AgendaGroupAttendeeStatus }): Promise<{ ok: boolean; error?: string; attendee?: AgendaGroupAttendee }> {
    try {
        return await apiFetch(`/api/agenda/group-attendees/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Error desconocido' };
    }
}

export async function deleteGroupAttendee(id: string): Promise<{ ok: boolean; error?: string }> {
    try {
        return await apiFetch(`/api/agenda/group-attendees/${id}`, { method: 'DELETE' });
    } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Error desconocido' };
    }
}

export type ClientImportResult = {
    ok: boolean;
    error?: string;
    dryRun?: boolean;
    toCreate?: number;
    created?: number;
    duplicates?: number;
    invalidCount?: number;
    invalid?: Array<{ row: number; reason: string }>;
};

/** Importa pacientes desde otra agenda. Con dryRun solo cuenta lo que se crearía. */
export async function importClients(body: { source: string; rows: unknown[]; dryRun?: boolean }): Promise<ClientImportResult> {
    return apiFetch('/api/agenda/clients/import', { method: 'POST', body: JSON.stringify(body) });
}

// ── Publicidad en Instagram y Facebook (Simple publica por el profesional) ───────

export type MetaAdCampaignStatus =
    | 'draft' | 'pending_payment' | 'paid' | 'launching' | 'in_review' | 'active' | 'paused'
    | 'completed' | 'rejected' | 'failed' | 'cancelled';

export type AdChannel = 'meta' | 'google';

export type AdChannelResult = { channel: AdChannel; status: string | null; spendClp: number; impressions: number; clicks: number };

export type GoogleAdPreview = { headlines: string[]; descriptions: string[]; keywords: string[] };

export function previewGoogleAd(body: { serviceId: string | null; primaryText: string; offerPercent: number | null }): Promise<{ ok: boolean; error?: string; assets?: GoogleAdPreview }> {
    return agendaMutation('/api/agenda/meta-ads/google-preview', { method: 'POST', body: JSON.stringify(body) });
}

export type MetaAdCampaignView = {
    channelResults?: AdChannelResult[];
    channels?: AdChannel[];
    waitingGoogleAccount?: boolean;
    id: string;
    status: MetaAdCampaignStatus;
    paymentStatus: string;
    headline: string;
    primaryText: string;
    imageUrl: string | null;
    geo: MetaAdAudience;
    dailyBudgetClp: number;
    durationDays: number;
    budgetClp: number;
    feeClp: number;
    chargeClp: number;
    feePercent: number | null;
    vatClp: number;
    vatPercent: number | null;
    creditAppliedClp: number;
    serviceId: string | null;
    offerPercent: number | null;
    startAt: string | null;
    endAt: string | null;
    spendClp: number;
    impressions: number;
    clicks: number;
    bookings: number;
    bookedAmountClp: number;
    lastError: string | null;
    createdAt: string | null;
};

export type MetaAdAudience = { mode?: 'local' | 'country'; city?: string | null; radiusKm?: number | null; ageMin?: number | null; ageMax?: number | null };

export type MetaAdsOverview = {
    ok: boolean;
    error?: string;
    configured: boolean;
    googleConfigured?: boolean;
    canPromote: boolean;
    canAdvertise?: boolean;
    profile: { displayName: string | null; slug: string; city: string | null; profession?: string | null; adInterests?: { label: string; interests: Array<{ id: string; name: string }> } | null; servesPresential: boolean; servesOnline: boolean; imageUrl: string | null };
    pricing: { minDailyClp: number; maxDailyClp: number; minDays: number; maxDays: number; feePercent: number; freePlanFeePercent: number; paidPlanFeePercent: number; vatPercent: number; paidPlan: boolean; offerOptions: number[] };
    creditBalanceClp: number;
    creditReservedClp?: number;
    services: Array<{ id: string; name: string; price: number | null }>;
    campaigns: MetaAdCampaignView[];
};

export function fetchMetaAdsOverview(): Promise<MetaAdsOverview> {
    return apiFetch('/api/agenda/meta-ads');
}

export function suggestMetaAdCopy(serviceId?: string | null): Promise<{ ok: boolean; error?: string; copy?: { headline: string; primaryText: string; source: 'ai' | 'fallback' }; services?: Array<{ id: string; name: string }> }> {
    return agendaMutation('/api/agenda/meta-ads/suggest-copy', { method: 'POST', body: JSON.stringify({ serviceId: serviceId ?? null }) });
}

export function createMetaAdCampaign(body: { channels?: AdChannel[]; headline: string; primaryText: string; dailyBudgetClp: number; durationDays: number; imageUrl?: string | null; instagramReelUrl?: string | null; serviceId?: string | null; offerPercent?: number | null; audience: { mode: 'local' | 'country'; city: string | null; radiusKm: number; ageMin: number; ageMax: number } }): Promise<{ ok: boolean; error?: string; campaign?: MetaAdCampaignView }> {
    return agendaMutation('/api/agenda/meta-ads/campaigns', { method: 'POST', body: JSON.stringify(body) });
}

export type MetaAdBilling = {
    ok: boolean;
    error?: string;
    balanceClp: number;
    refundRequestedAt: string | null;
    movements: Array<{ id: string; amountClp: number; reason: string; createdAt: string; campaignHeadline: string | null }>;
    payments: Array<{ campaignId: string; headline: string; channels: AdChannel[]; paidAt: string; budgetClp: number; feeClp: number; vatClp: number; chargeClp: number; creditAppliedClp: number; paidClp: number }>;
};

export function fetchMetaAdBilling(): Promise<MetaAdBilling> {
    return apiFetch('/api/agenda/meta-ads/billing');
}

export function requestMetaAdRefund(): Promise<{ ok: boolean; error?: string }> {
    return agendaMutation('/api/agenda/meta-ads/refund-request', { method: 'POST' });
}

export function discardMetaAdCampaign(id: string): Promise<{ ok: boolean; error?: string }> {
    return agendaMutation(`/api/agenda/meta-ads/campaigns/${encodeURIComponent(id)}/discard`, { method: 'POST' });
}

export function setMetaAdCampaignRunning(id: string, action: 'pause' | 'resume'): Promise<{ ok: boolean; error?: string }> {
    return agendaMutation(`/api/agenda/meta-ads/campaigns/${encodeURIComponent(id)}/${action}`, { method: 'POST' });
}

export type MetaAdsEstimate = { audienceMin: number | null; audienceMax: number | null; dailyReach: number | null; dailyClicks: number | null };

export function estimateMetaAds(body: { dailyBudgetClp: number; audience: MetaAdAudience }): Promise<{ ok: boolean; error?: string; estimate?: MetaAdsEstimate | null }> {
    return agendaMutation('/api/agenda/meta-ads/estimate', { method: 'POST', body: JSON.stringify(body) });
}

export function startMetaAdsCheckout(campaignId: string, returnUrl: string): Promise<{ ok: boolean; error?: string; orderId?: string | null; checkoutUrl?: string | null; paidWithCredit?: boolean }> {
    return agendaMutation('/api/payments/checkout', {
        method: 'POST',
        body: JSON.stringify({ kind: 'meta_ads', vertical: 'agenda', returnUrl, metaAds: { campaignId } }),
    });
}

/** Guarda la referencia del anuncio (?ref=sa-…) para atribuir la reserva aunque la persona navegue por la página. */
const AD_REF_KEY = 'simple:adRef';
export function rememberAdRefFromUrl(slug: string): void {
    if (typeof window === 'undefined') return;
    const ref = new URLSearchParams(window.location.search).get('ref');
    if (ref && /^sa-[0-9a-f-]{36}$/i.test(ref)) {
        try { window.sessionStorage.setItem(AD_REF_KEY, JSON.stringify({ slug, ref })); } catch { /* sin almacenamiento */ }
    }
}
function rememberedAdRef(slug: string): string | undefined {
    if (typeof window === 'undefined') return undefined;
    try {
        const saved = JSON.parse(window.sessionStorage.getItem(AD_REF_KEY) ?? 'null') as { slug?: string; ref?: string } | null;
        return saved?.slug === slug ? saved.ref : undefined;
    } catch {
        return undefined;
    }
}
