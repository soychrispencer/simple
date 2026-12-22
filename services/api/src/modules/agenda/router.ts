import { isGoogleConnectionExpired } from './runtime-support.js';
import { MAX_SESSION_DATES, bookedForSession, normalizeSessionDates, sessionStarts } from './group-sessions.js';
import { Hono } from 'hono';
import { bookingEmailPolicies } from '../../lib/booking-email.js';
import { applyMinNotice, parseMinNoticeHours } from './min-notice.js';
import { MAX_PUBLIC_WAITLIST, publicWaitlistSchema, samePhone } from './public-waitlist.js';
import { clientRequiresAdvancePayment, parseClientAdvancePayment } from './client-advance-payment.js';
import type { Context } from 'hono';
import { canManageAccountRole } from '../accounts/permissions.js';
import { runAccountManagerWrite, runAccountMemberWrite } from '../accounts/write-access.js';
import { gt, ilike, isNotNull, ne, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { cleanupReplacedMediaUrl, isOwnedStorageUrl, toProtectedMediaUrl, unwrapProtectedMediaUrl } from '../media/stored-object.js';
import { getPaymentById, verifyMercadoPagoWebhookSignature } from '../mercadopago/service.js';
import { refreshMercadoPagoOperatorOAuthToken } from '../mercadopago/operator-oauth.js';
import { ensureAgendaProfileTrial, getAgendaMonthlyBookingCount, getAgendaWhatsappMonthlyLimit, getAgendaWhatsappQuota, hasAgendaProPlusAccess } from './plan-limits.js';
import { boletaDataForPayment, collectClientData, eraseClientData } from './client-data.js';
import { autoMessagesSummary, normalizeAutoMessages, parseAutoNoticesPatch, sendAppointmentSurvey, verifyAutoMessageUnsubscribeToken } from './auto-notices.js';
import { buildWeeklySummary, monthGoalProgress, parseMonthGoalPatch } from './month-goal.js';
import { addOneMonth, renewDueMemberships } from './memberships.js';
import { sendAgendaWeeklySummaryEmail } from '../../lib/agenda-weekly-summary-email.js';
import {
    extractWhatsAppButtonActions,
    extractWhatsAppOptOuts,
    getWhatsAppWebhookVerifyToken,
    isWhatsAppCloudConfigured,
    isWhatsAppWebhookForConfiguredAssets,
    isWhatsAppWebhookConfigured,
    normalizeWhatsAppRecipient,
    verifyWhatsAppWebhookSignature,
} from '../../lib/whatsapp-cloud.js';
import { insertPlatformNotifications } from '../platform/notifications-service.js';
import {
    getCustomDomainTargetHost,
    getCustomDomainTargetIp,
    normalizeCustomDomain,
    syncCustomDomainWithCoolify,
    verifyCustomDomainDns,
} from './custom-domain.js';
import { buildAgendaOAuthState, verifyAgendaOAuthState } from './oauth-state.js';
import { statusPatchAfterPayment } from './payment-confirmation.js';
import { resolveAgendaProfessionalTimezone } from '../../lib/sync-user-timezone.js';
import { agendaAuditEvents, agendaConsentSignatures, agendaWaitlistEntries } from '../../db/schema.js';
import { isTeamAgendaPaused } from './business-upgrade.js';
import { generateAgendaLandingPageContent } from './generate-landing-page.js';
import { recurringBookingStart } from './recurrence.js';
import { ruleModality, rulesForModalities, serviceModalities } from './day-modality.js';
import {
    getPublishedAppearance,
    landingAppearanceSchema,
    landingBriefSchema,
    landingContentSchema,
    landingGenerationTargetSchema,
    landingMutationContextSchema,
    landingProfileDraftSchema,
    mergeGeneratedLandingContent,
    normalizeLandingConfig,
} from './site-page-config.js';
import { agendaOperatingPatchFromBody, operatingLocationFromAgendaProfile } from '../../lib/structured-location.js';
import {
    filterAgendaMarketplaceProfiles,
    mapAgendaProfileToMarketplaceItem,
} from './marketplace.js';
import {
    expandWeeklyRulesToDaySegments,
    BUSINESS_SCHEDULE_ALWAYS_OPEN_RULES,
    resolveBookingModality,
    bookingTermsFromRecord,
    serializeBookingTermsWrite,
    normalizeOperatorSiteLayout,
    normalizeOperatorSiteColorMode,
    OPERATOR_SITE_LAYOUTS,
    OPERATOR_SITE_COLOR_MODES,
    isValidOperatorSiteAccentStorage,
    normalizeOperatorSiteAccentHex,
    parseDateTimeInTimezone,
    AGENDA_PRICING,
    addChileVat,
    formatRut,
    validateRut,
    parseClpDigits,
    normalizeAgendaSiteExtras,
    validateAgendaNoShowPolicy,
    type OperatorSiteLandingBrief,
    type OperatorSiteLandingConfig,
    type OperatorSiteLandingContent,
    type OperatorSiteProfileDraft,
    OPERATOR_SITE_PROFILE_DRAFT_KEYS,
} from '@simple/utils';
import {
    agendaBusiness,
    agendaClientPerson,
    emitTimelineEvent,
} from '../platform/timeline-events.js';
import {
    accountVerticalSettings,
    accounts,
    accountUsers,
    accountListingAssignments,
    accountRelationshipAssignments,
    agendaAccountVisits,
    agendaAccountTrials,
    agendaWhatsappOptOuts,
    listings,
    messageThreads,
    platformNotifications,
    publicProfiles,
    subscriptions,
} from '../../db/schema.js';

export interface AgendaRouterDeps {
    authUser: (c: Context) => Promise<any>;
    requireVerifiedSession: any;
    asString: (v: any) => string;
    randomUUID: () => string;
    randomBytes: (n: number) => Buffer;
    SESSION_SECRET: string;
    db: any;
    sql: any;
    tables: {
        agendaProfessionalProfiles: any;
        agendaServices: any;
        agendaAvailabilityRules: any;
        agendaBlockedSlots: any;
        agendaLocations: any;
        agendaClients: any;
        agendaClientTags: any;
        agendaClientTagAssignments: any;
        agendaClientAttachments: any;
        agendaAppointments: any;
        agendaSessionNotes: any;
        agendaPayments: any;
        agendaPromotions: any;
        agendaPacks: any;
        agendaClientPacks: any;
        agendaGroupAttendees: any;
        agendaNpsResponses: any;
        agendaReferrals: any;
        agendaNotificationEvents: any;
        pushSubscriptions: any;
        users: any;
        timelineEvents: any;
    };
    dbHelpers: { eq: any; and: any; or: any; asc: any; desc: any; gte: any; lte: any; lt: any; inArray: any; isNull: any };
    getAgendaProfile: (userId: string, accountId: string | null) => Promise<any>;
    getPrimaryAccountIdForUser: (userId: string) => Promise<string | null>;
    getAccountMembershipsForUser: (userId: string) => any[];
    getAccountMembershipFromDb?: (userId: string, accountId?: string) => Promise<{ accountId: string; role: string } | null>;
    cancelActiveSubscriptionForUser: (userId: string, vertical: 'agenda', accountId?: string | null) => void;
    ensureAgendaProfile: (user: any) => Promise<any>;
    isFreePlan: (profile: any) => boolean;
    checkClientLimit: (profileId: string, additionalClients?: number, queryable?: any) => Promise<string | null>;
    checkAppointmentLimit: (profileId: string, additionalAppointments?: number, queryable?: any) => Promise<string | null>;
    generateSlots: (rules: any[], duration: number, dayStart: Date, existing: any[], blocked: any[], tz: string) => any[];
    isValidSlug: (slug: string) => { ok: boolean; error?: string };
    RESERVED_SLUGS: Set<string>;
    logAudit: (opts: any) => Promise<void>;
    logNotification: (opts: any) => Promise<void>;
    syncToGoogleCalendar: (profile: any, appt: any, action: 'create' | 'update' | 'delete', options?: { persistMeetingUrl?: boolean; throwOnError?: boolean }) => Promise<any>;
    syncPropertyVisitToGoogleCalendar: (input: {
        visit: {
            id: string;
            accountId: string;
            visitType: string;
            startsAt: Date;
            durationMinutes: number;
            contactName: string;
            location: string | null;
            googleEventId: string | null;
            googleCalendarOwnerUserId: string | null;
        };
        listingTitle: string | null;
        targetUserId: string | null;
        action: 'upsert' | 'delete';
    }) => Promise<{ ok: boolean; eventId: string | null; ownerUserId: string | null; connected: boolean }>;
    sendPushToUser: (userId: string, payload: any) => Promise<void>;
    sendBookingConfirmationEmail: (email: string, opts: any) => Promise<void>;
    sendAppointmentReminderEmail: (email: string, opts: any) => Promise<boolean>;
    ensureNpsForAppointment: (professionalId: string, appointmentId: string, clientId: string | null) => Promise<{ token: string } | null>;
    createCheckoutPreference: (opts: any) => Promise<{ initPoint: string | null; [key: string]: any }>;
    google: any;
    VAPID_PUBLIC_KEY: string | undefined;
    VAPID_PRIVATE_KEY: string | undefined;
    webpush: any;
    rateLimit: (opts: any) => any;
}

type PreconsultFieldType = 'text' | 'textarea' | 'select' | 'checkbox' | 'number';
type PreconsultField = { id: string; label: string; type: PreconsultFieldType; required: boolean; placeholder?: string; options?: string[] };

const AGENDA_PRO_REQUIRED_MESSAGE = `Esta función está incluida en Pro (${AGENDA_PRICING.proMonthlyNetClp.toLocaleString('es-CL')} + IVA al mes).`;
const AGENDA_PRO_PLUS_REQUIRED_MESSAGE = `El dominio propio está incluido en Pro (${AGENDA_PRICING.proMonthlyNetClp.toLocaleString('es-CL')} + IVA al mes).`;

function matchesLandingRevision(config: OperatorSiteLandingConfig, revision: string | null | undefined): boolean {
    return revision === undefined || revision === (config.draftRevision ?? null);
}

const PAGE_DRAFT_CONFLICT = 'El espacio o el borrador cambió. Actualiza la página para continuar.';

const AGENDA_PROFILE_FIELDS = [
    'id', 'accountId', 'userId', 'slug', 'isPublished', 'plan', 'planExpiresAt',
    'profession', 'accountKind', 'operatorSubtype', 'displayName', 'headline', 'bio', 'avatarUrl', 'coverUrl',
    'publicEmail', 'publicPhone', 'publicWhatsapp', 'city', 'region', 'address',
    'countryCode', 'regionId', 'localityId', 'serviceLocalities', 'servesOnline', 'servesPresential',
    'currency', 'timezone', 'bookingWindowDays', 'minNoticeHours', 'acceptingBookings', 'cancellationHours', 'confirmationMode', 'allowsRecurrentBooking',
    'alwaysOpen', 'scheduleNote', 'encuadre', 'requiresAdvancePayment', 'advancePaymentInstructions',
    'acceptsTransfer', 'acceptsMp', 'acceptsPaymentLink', 'acceptsCash', 'paymentLinkUrl', 'bankTransferData',
    'websiteUrl', 'instagramUrl', 'facebookUrl', 'linkedinUrl', 'tiktokUrl', 'youtubeUrl', 'twitterUrl',
    'operatorSiteLayout', 'operatorSiteColorMode', 'operatorSiteAccentColor',
    'customDomain', 'customDomainStatus', 'customDomainVerifiedAt',
    'notificationsLastSeenAt', 'defaultMeetingUrl', 'noteTemplates',
    'advancePaymentMode', 'depositType', 'depositValue', 'depositNoShowPolicy', 'professionalRut',
    'reminder24hEnabled', 'reminder30minEnabled', 'surveyAutoEnabled', 'surveyDelayHours',
    'monthlyGoalKind', 'monthlyGoalTarget', 'weeklySummaryEnabled', 'listedInDirectory',
    'createdAt', 'updatedAt',
] as const;

function serializeAgendaProfile(profile: Record<string, unknown>) {
    return {
        ...Object.fromEntries(AGENDA_PROFILE_FIELDS.map((field) => [field, profile[field]])),
        operatorSiteLandingConfig: normalizeLandingConfig(profile.operatorSiteLandingConfig),
        siteExtras: normalizeAgendaSiteExtras(profile.siteExtras),
        autoMessages: normalizeAutoMessages(profile.autoMessages as any),
        mpConnected: Boolean(profile.mpAccessToken),
        googleCalendarConnected: Boolean(profile.googleCalendarId && profile.googleAccessToken),
    };
}

const NOTE_TEMPLATE_LIMITS = { count: 20, name: 60, body: 4000 } as const;
const CONSENT_TEXT_MAX = 20_000;

/** Plantillas propias de notas de sesión: [{ id, name, body }], sin vacías ni repetidas. */
function normalizeNoteTemplates(raw: unknown, randomUUID: () => string): Array<{ id: string; name: string; body: string }> {
    if (!Array.isArray(raw)) return [];
    const out: Array<{ id: string; name: string; body: string }> = [];
    const seen = new Set<string>();
    for (const item of raw) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, NOTE_TEMPLATE_LIMITS.name) : '';
        const body = typeof rec.body === 'string' ? rec.body.replace(/\r\n/g, '\n').trim().slice(0, NOTE_TEMPLATE_LIMITS.body) : '';
        if (!name || !body) continue;
        const id = typeof rec.id === 'string' && /^[a-zA-Z0-9-]{6,40}$/.test(rec.id) && !seen.has(rec.id) ? rec.id : randomUUID();
        seen.add(id);
        out.push({ id, name, body });
        if (out.length >= NOTE_TEMPLATE_LIMITS.count) break;
    }
    return out;
}

/** Sala fija de videollamada: solo https, sin espacios. Vacío = sin sala. */
function normalizeMeetingUrl(raw: unknown): { ok: true; value: string | null } | { ok: false } {
    if (raw === null || raw === undefined) return { ok: true, value: null };
    if (typeof raw !== 'string') return { ok: false };
    const value = raw.trim();
    if (!value) return { ok: true, value: null };
    if (value.length > 500 || /\s/.test(value)) return { ok: false };
    try {
        const url = new URL(value);
        if (url.protocol !== 'https:') return { ok: false };
        return { ok: true, value: url.toString() };
    } catch {
        return { ok: false };
    }
}

/** Texto del consentimiento informado de un servicio (null = no se pide). */
function normalizeConsentText(raw: unknown): string | null {
    if (typeof raw !== 'string') return null;
    const value = raw.replace(/\r\n/g, '\n').trim().slice(0, CONSENT_TEXT_MAX);
    return value || null;
}

/** RUT opcional del firmante: vacío = null; inválido = error. */
function parseSignerRut(raw: unknown): { ok: true; value: string | null } | { ok: false } {
    if (raw === null || raw === undefined) return { ok: true, value: null };
    if (typeof raw !== 'string') return { ok: false };
    if (!raw.trim()) return { ok: true, value: null };
    const value = formatRut(raw).toUpperCase();
    return validateRut(value) ? { ok: true, value } : { ok: false };
}

/** Firma del consentimiento: aceptar + nombre completo (y RUT opcional). */
function parseConsentSignature(raw: unknown): { ok: true; signerName: string; signerRut: string | null } | { ok: false; error: string } {
    const rec = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
    if (rec.accepted !== true) return { ok: false, error: 'Debes leer y aceptar el consentimiento informado.' };
    const signerName = typeof rec.signerName === 'string' ? rec.signerName.trim().replace(/\s+/g, ' ').slice(0, 160) : '';
    if (signerName.length < 3) return { ok: false, error: 'Escribe tu nombre completo para firmar el consentimiento.' };
    const rut = parseSignerRut(rec.signerRut);
    if (!rut.ok) return { ok: false, error: 'El RUT no es válido.' };
    return { ok: true, signerName, signerRut: rut.value };
}

/** Por cobrar mira las citas de los últimos 60 días (y las futuras con pago anticipado). */
const RECEIVABLES_WINDOW_DAYS = 60;
const ADVANCE_PAYMENT_MODES = ['full', 'deposit'] as const;
const DEPOSIT_TYPES = ['percent', 'fixed'] as const;

type DepositConfig = {
    advancePaymentMode?: string | null;
    depositType?: string | null;
    depositValue?: number | null;
};

/**
 * Monto que se pide al reservar: el total o solo el abono. Si el abono calculado
 * no es menor que el precio, se pide el total (no tiene sentido un «abono» igual al precio).
 */
function advanceAmountFor(profile: DepositConfig, price: number): { amount: number; isDeposit: boolean } {
    if (!Number.isFinite(price) || price <= 0) return { amount: 0, isDeposit: false };
    if (profile.advancePaymentMode !== 'deposit') return { amount: price, isDeposit: false };
    const value = Math.max(0, Number(profile.depositValue ?? 0));
    const raw = profile.depositType === 'fixed'
        ? value
        : Math.round((price * Math.min(value, 100)) / 100);
    const deposit = Math.min(Math.round(raw), price);
    if (deposit <= 0 || deposit >= price) return { amount: price, isDeposit: false };
    return { amount: deposit, isDeposit: true };
}

/** Valida la configuración de abono que llega del panel. */
function parseDepositPatch(body: Record<string, unknown>): { ok: true; patch: Record<string, unknown> } | { ok: false; error: string } {
    const patch: Record<string, unknown> = {};
    if ('advancePaymentMode' in body) {
        if (!ADVANCE_PAYMENT_MODES.includes(body.advancePaymentMode as typeof ADVANCE_PAYMENT_MODES[number])) {
            return { ok: false, error: 'Elige si cobras el total o un abono.' };
        }
        patch.advancePaymentMode = body.advancePaymentMode;
    }
    if ('depositType' in body) {
        if (!DEPOSIT_TYPES.includes(body.depositType as typeof DEPOSIT_TYPES[number])) {
            return { ok: false, error: 'Elige si el abono es un porcentaje o un monto fijo.' };
        }
        patch.depositType = body.depositType;
    }
    if ('depositValue' in body) {
        const value = Number(body.depositValue);
        if (!Number.isFinite(value) || !Number.isInteger(value) || value <= 0) {
            return { ok: false, error: 'El abono debe ser un número entero mayor que cero.' };
        }
        const type = (patch.depositType ?? body.depositType) as string | undefined;
        if (type === 'percent' && (value < 5 || value > 90)) {
            return { ok: false, error: 'El abono debe estar entre 5% y 90% del precio.' };
        }
        if (value > 100_000_000) return { ok: false, error: 'El monto del abono es demasiado alto.' };
        patch.depositValue = value;
    }
    if ('depositNoShowPolicy' in body) {
        const policy = validateAgendaNoShowPolicy(body.depositNoShowPolicy);
        if (!policy.ok) return { ok: false, error: policy.error };
        patch.depositNoShowPolicy = policy.value;
    }
    return { ok: true, patch };
}

/** Estado de pago de una cita según lo pagado y el abono pedido. */
function settledPaymentStatus(price: number, paidTotal: number, depositAmount: number | null): 'paid' | 'partial' | null {
    if (!Number.isFinite(price) || price <= 0) return null;
    if (paidTotal >= price) return 'paid';
    if (depositAmount !== null && depositAmount > 0 && paidTotal >= depositAmount) return 'partial';
    if (paidTotal > 0) return 'partial';
    return null;
}

function requestIp(c: Context): string | null {
    const xff = c.req.header('x-forwarded-for');
    if (xff) return xff.split(',')[0]!.trim().slice(0, 60) || null;
    return c.req.header('x-real-ip')?.trim().slice(0, 60) || null;
}

function normalizePreconsultFields(raw: unknown, randomUUID: () => string): PreconsultField[] {
    if (!Array.isArray(raw)) return [];
    const allowed: PreconsultFieldType[] = ['text', 'textarea', 'select', 'checkbox', 'number'];
    const out: PreconsultField[] = [];
    for (const item of raw) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const label = typeof rec.label === 'string' ? rec.label.trim().slice(0, 200) : '';
        if (!label) continue;
        const type = allowed.includes(rec.type as PreconsultFieldType) ? rec.type as PreconsultFieldType : 'text';
        const id = typeof rec.id === 'string' && rec.id ? rec.id : randomUUID();
        const field: PreconsultField = { id, label, type, required: rec.required === true };
        if (typeof rec.placeholder === 'string') field.placeholder = rec.placeholder.slice(0, 200);
        if (type === 'select' && Array.isArray(rec.options)) {
            field.options = rec.options.map((o) => String(o).slice(0, 100)).filter(Boolean).slice(0, 20);
        }
        out.push(field);
        if (out.length >= 20) break;
    }
    return out;
}

function normalizePreconsultResponses(raw: unknown, fields: PreconsultField[]): Array<{ label: string; value: string }> | null {
    if (!fields.length) return null;
    const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    return fields.map((field) => {
        const v = input[field.id];
        let value = '';
        if (field.type === 'checkbox') value = v === true || v === 'true' ? 'Sí' : 'No';
        else if (v !== undefined && v !== null) value = String(v).slice(0, 2000);
        return { label: field.label, value };
    });
}

function normalizePromoCode(raw: unknown): string | null {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim().toUpperCase();
    if (!trimmed) return null;
    return trimmed.length > 40 ? trimmed.slice(0, 40) : trimmed;
}

function parseOptionalNumber(raw: unknown): number | null {
    if (raw === null || raw === undefined || raw === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
}

function parseOptionalDate(raw: unknown): Date | null {
    if (typeof raw !== 'string' || !raw) return null;
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
}

function addDays(date: Date, days: number): Date {
    const d = new Date(date);
    d.setDate(d.getDate() + days);
    return d;
}

function applyPromotionToPrice(promotion: any, basePrice: number, serviceId: string | null, now: Date = new Date()): any {
    if (!promotion.isActive) return { ok: false, error: 'inactive', message: 'Este cupón está desactivado.' };
    if (promotion.startsAt && now < promotion.startsAt) return { ok: false, error: 'not_started', message: 'Este cupón aún no está vigente.' };
    if (promotion.endsAt && now > promotion.endsAt) return { ok: false, error: 'expired', message: 'Este cupón ya expiró.' };
    if (promotion.maxUses !== null && promotion.maxUses !== undefined && promotion.usesCount >= promotion.maxUses) return { ok: false, error: 'max_uses_reached', message: 'Este cupón alcanzó su límite de usos.' };
    if (promotion.appliesTo === 'services') {
        const list = Array.isArray(promotion.serviceIds) ? promotion.serviceIds : [];
        if (!serviceId || !list.includes(serviceId)) return { ok: false, error: 'service_not_eligible', message: 'Este cupón no aplica al servicio elegido.' };
    }
    if (!Number.isFinite(basePrice) || basePrice <= 0) return { ok: false, error: 'no_price', message: 'Este servicio no tiene precio, no se puede aplicar un cupón.' };
    const minAmount = promotion.minAmount ? Number(promotion.minAmount) : null;
    if (minAmount !== null && basePrice < minAmount) return { ok: false, error: 'min_amount_not_reached', message: `Monto mínimo para este cupón: ${minAmount.toLocaleString('es-CL')}.` };
    const value = Number(promotion.discountValue);
    let discountAmount = promotion.discountType === 'percent' ? Math.round((basePrice * value) / 100) : Math.round(value);
    if (discountAmount < 0) discountAmount = 0;
    if (discountAmount > basePrice) discountAmount = basePrice;
    return { ok: true, promotion, discountAmount, finalPrice: Math.max(0, basePrice - discountAmount), originalPrice: basePrice };
}

function isPublicAgendaPromotionVisible(promotion: {
    isActive: boolean;
    startsAt: Date | null;
    endsAt: Date | null;
    maxUses: number | null;
    usesCount: number;
}, now: Date = new Date()) {
    if (!promotion.isActive) return false;
    if (promotion.startsAt && now < promotion.startsAt) return false;
    if (promotion.endsAt && now > promotion.endsAt) return false;
    if (promotion.maxUses !== null && promotion.maxUses !== undefined && promotion.usesCount >= promotion.maxUses) return false;
    return true;
}

function mapPublicAgendaProfile(
    profile: Record<string, any>,
    input: {
        services: any[];
        locations: any[];
        rules: any[];
        packs: any[];
        promotions: any[];
        operationalTz: string;
        operatingLocation: ReturnType<typeof operatingLocationFromAgendaProfile>;
    },
) {
    const { services, locations, rules, packs, promotions, operationalTz, operatingLocation } = input;
    return {
        slug: profile.slug,
        displayName: profile.displayName,
        profession: profile.profession,
        accountKind: profile.accountKind,
        operatorSubtype: profile.operatorSubtype,
        headline: profile.headline,
        bio: profile.bio,
        avatarUrl: profile.avatarUrl,
        coverUrl: profile.coverUrl ?? null,
        city: operatingLocation.localityName ?? profile.city,
        countryCode: operatingLocation.countryCode,
        region: operatingLocation.regionName ?? profile.region,
        regionId: profile.regionId,
        operatingLocation,
        publicEmail: profile.publicEmail ?? null,
        publicPhone: profile.publicPhone ?? null,
        publicWhatsapp: profile.publicWhatsapp,
        websiteUrl: profile.websiteUrl ?? null,
        instagramUrl: profile.instagramUrl ?? null,
        facebookUrl: profile.facebookUrl ?? null,
        linkedinUrl: profile.linkedinUrl ?? null,
        tiktokUrl: profile.tiktokUrl ?? null,
        youtubeUrl: profile.youtubeUrl ?? null,
        twitterUrl: profile.twitterUrl ?? null,
        timezone: operationalTz,
        servesOnline: profile.servesOnline,
        servesPresential: profile.servesPresential,
        serviceLocalities: profile.serviceLocalities ?? [],
        bookingWindowDays: profile.bookingWindowDays,
        allowsRecurrentBooking: profile.allowsRecurrentBooking,
        encuadre: profile.encuadre,
        bookingTermsText: bookingTermsFromRecord(profile),
        cancellationHours: profile.cancellationHours ?? 24,
        requiresAdvancePayment: profile.requiresAdvancePayment,
        advancePaymentInstructions: profile.advancePaymentInstructions,
        deposit: profile.advancePaymentMode === 'deposit' ? {
            type: profile.depositType === 'fixed' ? 'fixed' : 'percent',
            value: Number(profile.depositValue ?? 0),
            noShowPolicy: profile.depositNoShowPolicy ?? 'forfeit',
            cancellationHours: profile.cancellationHours ?? 24,
        } : null,
        // Regla de inasistencia: aplica a lo pagado por adelantado (total o abono).
        noShowPolicy: profile.requiresAdvancePayment ? {
            policy: profile.depositNoShowPolicy ?? 'forfeit',
            cancellationHours: profile.cancellationHours ?? 24,
        } : null,
        whatsappRemindersEnabled: Boolean(profile.whatsappRemindersEnabled ?? true),
        paymentMethods: {
            requiresAdvancePayment: profile.requiresAdvancePayment,
            acceptsMp: !!profile.acceptsMp,
            acceptsTransfer: Boolean(profile.acceptsTransfer && profile.bankTransferData),
            acceptsCash: Boolean(profile.acceptsCash),
            acceptsPaymentLink: !!profile.acceptsPaymentLink,
            mpConnected: !!(profile.acceptsMp && profile.mpAccessToken),
            paymentLinkUrl: profile.acceptsPaymentLink ? (profile.paymentLinkUrl ?? null) : null,
            bankTransferData: profile.acceptsTransfer ? (profile.bankTransferData ?? null) : null,
        },
        customDomain: profile.customDomain && profile.customDomainStatus === 'verified' ? profile.customDomain : null,
        schedule: {
            alwaysOpen: Boolean(profile.alwaysOpen),
            scheduleNote: profile.scheduleNote ?? null,
            rules: rules.map((rule) => ({
                dayOfWeek: rule.dayOfWeek,
                startTime: rule.startTime,
                endTime: rule.endTime,
                breakStart: rule.breakStart ?? null,
                breakEnd: rule.breakEnd ?? null,
                isActive: rule.isActive !== false,
                modality: ruleModality(rule.modality),
            })),
        },
        services,
        packs: packs.map((pack) => ({
            id: pack.id,
            name: pack.name,
            description: pack.description ?? null,
            sessionsCount: pack.sessionsCount,
            price: String(pack.price),
            currency: pack.currency,
            validityDays: pack.validityDays ?? null,
            kind: pack.kind === 'membership' ? 'membership' : 'pack',
        })),
        promotions: promotions.map((promo) => ({
            id: promo.id,
            label: promo.label,
            description: promo.description ?? null,
            discountType: promo.discountType,
            discountValue: String(promo.discountValue),
            code: promo.code ?? null,
        })),
        locations: locations.map((loc) => ({
            id: loc.id,
            name: loc.name,
            addressLine: loc.addressLine,
            city: loc.city,
            region: loc.region,
            notes: loc.notes,
            googleMapsUrl: loc.googleMapsUrl,
        })),
        appearance: {
            layout: normalizeOperatorSiteLayout(profile.operatorSiteLayout),
            colorMode: normalizeOperatorSiteColorMode(profile.operatorSiteColorMode),
            accentColor: profile.operatorSiteAccentColor,
        },
        // Only the explicitly approved content crosses the public boundary.
        landingPage: normalizeLandingConfig(profile.operatorSiteLandingConfig).published,
        siteExtras: normalizeAgendaSiteExtras(profile.siteExtras),
    };
}

const PROMOTION_DISCOUNT_TYPES = new Set(['percent', 'fixed']);
const PROMOTION_APPLIES_TO = new Set(['all', 'services']);
const PACK_APPLIES_TO = new Set(['all', 'services']);
const CLIENT_PACK_STATUS = new Set(['active', 'expired', 'completed', 'refunded', 'cancelled']);
const PACK_KINDS = new Set(['pack', 'membership']);
const REFERRAL_STATUSES = ['pending', 'converted', 'rewarded', 'cancelled'] as const;
const GROUP_ATTENDEE_STATUS = new Set(['registered', 'attended', 'no_show', 'cancelled']);
const AGENDA_SERVICE_KINDS = new Set(['appointment', 'group_event']);
const GROUP_SESSION_STATUS = new Set(['scheduled', 'completed', 'cancelled']);
const ATTACHMENT_KINDS = ['document', 'image', 'prescription', 'other'] as const;
const AGENDA_ACQUISITION_SOURCES = ['instagram', 'google', 'referral', 'my_page', 'other'] as const;
const AGENDA_HEALTH_INSURANCES = ['fonasa', 'isapre', 'particular'] as const;
const WAITLIST_PREFERRED_TIMES = ['any', 'morning', 'afternoon', 'evening'] as const;
const WAITLIST_STATUSES = ['waiting', 'contacted', 'booked', 'removed'] as const;
const ACCOUNT_VISIT_STATUSES = ['scheduled', 'confirmed', 'cancelled', 'completed', 'no_show'] as const;
const ACCOUNT_VISIT_TYPES = ['property_visit', 'brokerage_meeting'] as const;

const accountVisitCreateSchema = z.object({
    visitType: z.enum(ACCOUNT_VISIT_TYPES).default('property_visit'),
    listingId: z.string().uuid().nullable().optional(),
    contactUserId: z.string().uuid().nullable().optional(),
    contactName: z.string().max(160).optional(),
    contactPhone: z.string().max(30).optional(),
    assignedUserId: z.string().uuid().nullable().optional(),
    startsAt: z.string().min(1),
    durationMinutes: z.coerce.number().int().min(15).max(240).default(30),
    location: z.string().max(255).optional(),
    internalNotes: z.string().max(2000).optional(),
}).refine((value) => value.visitType !== 'property_visit' || Boolean(value.listingId), {
    path: ['listingId'],
    message: 'Elige una propiedad o proyecto para esta visita.',
});

const accountVisitPatchSchema = z.object({
    startsAt: z.string().min(1).optional(),
    durationMinutes: z.coerce.number().int().min(15).max(240).optional(),
    assignedUserId: z.string().uuid().nullable().optional(),
    status: z.enum(ACCOUNT_VISIT_STATUSES).optional(),
    location: z.string().max(255).nullable().optional(),
    internalNotes: z.string().max(2000).nullable().optional(),
}).refine((value) => Object.keys(value).length > 0);

function publicAccountVisit(visit: any) {
    if (!visit) return visit;
    const response = { ...visit };
    delete response.googleEventId;
    delete response.googleCalendarOwnerUserId;
    return response;
}

type PropertyVisitTeamContext = {
    accountId: string;
    accountName: string;
    isPersonal: boolean;
    ownerUserId: string;
    accountKind: string | null;
    enabled: boolean;
    teamMode: boolean;
    role: string;
    canManage: boolean;
};

const ACCOUNT_VISIT_MEMBER_PAGE_SIZE = 50;

function formatPublicReviewAuthor(rawName?: string | null): string {
    const parts = (rawName ?? '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'Paciente verificado';
    if (parts.length === 1) return parts[0];
    return `${parts[0]} ${parts[1][0]?.toUpperCase() ?? ''}.`;
}

function resolveStarsFromNps(row: { ratingStars?: number | null; score?: number | null }): number {
    if (typeof row.ratingStars === 'number' && row.ratingStars >= 1 && row.ratingStars <= 5) {
        return Math.round(row.ratingStars);
    }
    const score = typeof row.score === 'number' ? row.score : 10;
    return Math.max(1, Math.min(5, Math.round(score / 2)));
}

function resolvePublicProfileUrls(profile: any) {
    const agendaAppUrl = (typeof process.env.AGENDA_APP_URL === 'string' && process.env.AGENDA_APP_URL.trim()) || 'https://simpleagenda.app';
    const hasVerifiedDomain = Boolean(
        profile?.customDomain
        && profile?.customDomainStatus === 'verified'
        && hasAgendaProPlusAccess(profile),
    );
    const baseUrl = hasVerifiedDomain ? `https://${profile.customDomain}` : agendaAppUrl;
    const bookingUrl = hasVerifiedDomain ? baseUrl : `${baseUrl}/${encodeURIComponent(profile.slug)}`;
    return { agendaAppUrl, baseUrl, bookingUrl };
}

async function refreshAgendaMpToken(db: any, agendaProfessionalProfiles: any, eq: any, profile: any): Promise<string | null> {
    if (!profile?.mpRefreshToken) return null;
    const refreshed = await refreshMercadoPagoOperatorOAuthToken(String(profile.mpRefreshToken));
    if (!refreshed?.accessToken) return null;
    await db.update(agendaProfessionalProfiles).set({
        mpAccessToken: refreshed.accessToken,
        mpRefreshToken: refreshed.refreshToken ?? profile.mpRefreshToken,
        ...(refreshed.publicKey ? { mpPublicKey: refreshed.publicKey } : {}),
        updatedAt: new Date(),
    }).where(eq(agendaProfessionalProfiles.id, profile.id));
    profile.mpAccessToken = refreshed.accessToken;
    profile.mpRefreshToken = refreshed.refreshToken ?? profile.mpRefreshToken;
    return refreshed.accessToken;
}

export function createAgendaRouter(deps: AgendaRouterDeps) {
    const {
        authUser, requireVerifiedSession, asString, randomUUID, randomBytes, SESSION_SECRET,
        db, sql, tables, dbHelpers: { eq, and, or, asc, desc, gte, lte, lt, inArray, isNull },
        getAgendaProfile: getAgendaProfileForAccount, getPrimaryAccountIdForUser,
        ensureAgendaProfile, isFreePlan, checkClientLimit, checkAppointmentLimit, generateSlots,
        isValidSlug, logAudit, logNotification, syncToGoogleCalendar, syncPropertyVisitToGoogleCalendar, sendPushToUser,
        sendBookingConfirmationEmail, sendAppointmentReminderEmail,
        ensureNpsForAppointment, createCheckoutPreference,
        google, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, webpush, rateLimit,
    } = deps;

    const {
        agendaProfessionalProfiles, agendaServices, agendaAvailabilityRules, agendaBlockedSlots,
        agendaLocations, agendaClients, agendaClientTags, agendaClientTagAssignments,
        agendaClientAttachments, agendaAppointments, agendaSessionNotes, agendaPayments,
        agendaPromotions, agendaPacks, agendaClientPacks, agendaGroupAttendees,
        agendaNpsResponses, agendaReferrals, agendaNotificationEvents, pushSubscriptions, users,
        timelineEvents,
    } = tables;

    const proGateError = (profile: any) =>
        isFreePlan(profile) ? AGENDA_PRO_REQUIRED_MESSAGE : null;
    const proPlusGateError = (profile: any) =>
        hasAgendaProPlusAccess(profile) ? null : AGENDA_PRO_PLUS_REQUIRED_MESSAGE;

    async function areProfileAppointmentServices(profileId: string, serviceIds: string[], queryable: any = db) {
        const uniqueIds = [...new Set(serviceIds)];
        if (uniqueIds.some((id) => !id)) return false;
        if (uniqueIds.length === 0) return true;
        const rows = await queryable.select({ id: agendaServices.id })
            .from(agendaServices)
            .where(and(
                eq(agendaServices.professionalId, profileId),
                eq(agendaServices.kind, 'appointment'),
                inArray(agendaServices.id, uniqueIds),
            ));
        return rows.length === uniqueIds.length;
    }

    async function getCurrentAgendaProfile(userId: string) {
        const membership = deps.getAccountMembershipFromDb
            ? await deps.getAccountMembershipFromDb(userId)
            : null;
        const accountId = deps.getAccountMembershipFromDb
            ? membership?.accountId ?? null
            : await getPrimaryAccountIdForUser(userId);
        if (!accountId) return null;
        return getAgendaProfileForAccount(userId, accountId);
    }

    async function withCurrentAgendaProfileWrite<T>(
        userId: string,
        profile: any,
        write: (tx: any, current: any) => Promise<T>,
    ): Promise<T | null> {
        const accountId = typeof profile?.accountId === 'string' ? profile.accountId : null;
        if (!accountId) return null;
        const result = await runAccountMemberWrite(db, { userId, accountId }, async (tx) => {
            const [current] = await tx.select().from(agendaProfessionalProfiles)
                .where(and(
                    eq(agendaProfessionalProfiles.id, profile.id),
                    eq(agendaProfessionalProfiles.userId, userId),
                    eq(agendaProfessionalProfiles.accountId, accountId),
                ))
                .limit(1)
                .for('update');
            if (!current) return { found: false as const };
            return { found: true as const, value: await write(tx, current) };
        });
        if (!result.ok || !result.value.found) return null;
        return result.value.value;
    }

    async function getAgendaPublishMissing(
        executor: typeof db,
        profile: { id: string; displayName?: string | null; profession?: string | null; slug?: string | null; alwaysOpen?: boolean },
    ): Promise<string[]> {
        const missing: string[] = [];
        if (!profile.displayName?.trim()) missing.push('nombre público');
        if (!profile.profession?.trim()) missing.push('actividad');
        if (!profile.slug?.trim()) missing.push('enlace público');

        const [service] = await executor
            .select({ id: agendaServices.id })
            .from(agendaServices)
            .where(and(
                eq(agendaServices.professionalId, profile.id),
                eq(agendaServices.isActive, true),
                eq(agendaServices.kind, 'appointment'),
            ))
            .limit(1);
        if (!service) missing.push('un servicio reservable');

        if (!profile.alwaysOpen) {
            const rules: Array<{ startTime: string; endTime: string }> = await executor
                .select({ startTime: agendaAvailabilityRules.startTime, endTime: agendaAvailabilityRules.endTime })
                .from(agendaAvailabilityRules)
                .where(and(
                    eq(agendaAvailabilityRules.professionalId, profile.id),
                    eq(agendaAvailabilityRules.isActive, true),
                ));
            if (!rules.some((rule) => rule.startTime && rule.endTime)) missing.push('un horario');
        }
        return missing;
    }

    async function getAgendaOAuthProfile(context: {
        profileId: string;
        userId: string;
        accountId: string | null;
    }) {
        const profile = await db.query.agendaProfessionalProfiles.findFirst({
            where: and(
                eq(agendaProfessionalProfiles.id, context.profileId),
                eq(agendaProfessionalProfiles.userId, context.userId),
            ),
        });
        if (!profile || (profile.accountId ?? null) !== context.accountId) return null;

        if (context.accountId) {
            const [membership] = await db.select({ id: accountUsers.id })
                .from(accountUsers)
                .where(and(
                    eq(accountUsers.accountId, context.accountId),
                    eq(accountUsers.userId, context.userId),
                ))
                .limit(1);
            if (!membership) return null;
        }

        return profile;
    }

    async function saveAgendaOAuthProfileTokens(
        context: { profileId: string; userId: string; accountId: string | null },
        tokens: Partial<typeof agendaProfessionalProfiles.$inferInsert>,
    ): Promise<boolean> {
        return db.transaction(async (tx: any) => {
            if (context.accountId) {
                const [membership] = await tx.select({ id: accountUsers.id })
                    .from(accountUsers)
                    .where(and(
                        eq(accountUsers.accountId, context.accountId),
                        eq(accountUsers.userId, context.userId),
                    ))
                    .limit(1)
                    .for('update');
                if (!membership) return false;
            }

            const [updated] = await tx.update(agendaProfessionalProfiles)
                .set({ ...tokens, updatedAt: new Date() })
                .where(and(
                    eq(agendaProfessionalProfiles.id, context.profileId),
                    eq(agendaProfessionalProfiles.userId, context.userId),
                    context.accountId
                        ? eq(agendaProfessionalProfiles.accountId, context.accountId)
                        : isNull(agendaProfessionalProfiles.accountId),
                ))
                .returning({ id: agendaProfessionalProfiles.id });
            return Boolean(updated);
        });
    }

    async function hasPropertyVisitSchedulingConflict(input: {
        accountId: string;
        userId: string | null;
        startsAt: Date;
        durationMinutes: number;
        excludeVisitId?: string;
    }, queryable: any = db): Promise<boolean> {
        if (!input.userId) return false;
        const endsAt = new Date(input.startsAt.getTime() + input.durationMinutes * 60_000);

        // Las citas privadas solo bloquean el horario; la respuesta no expone sus datos.
        const [privateAppointment] = await queryable.select({ id: agendaAppointments.id })
            .from(agendaAppointments)
            .innerJoin(agendaProfessionalProfiles, eq(agendaAppointments.professionalId, agendaProfessionalProfiles.id))
            .where(and(
                eq(agendaProfessionalProfiles.userId, input.userId),
                eq(agendaAppointments.status, 'confirmed'),
                lt(agendaAppointments.startsAt, endsAt),
                sql`${agendaAppointments.endsAt} > ${input.startsAt}`,
            ))
            .limit(1);
        if (privateAppointment) return true;

        const visitConditions: SQL[] = [
            eq(agendaAccountVisits.accountId, input.accountId),
            eq(agendaAccountVisits.assignedUserId, input.userId),
            inArray(agendaAccountVisits.status, ['scheduled', 'confirmed']),
            lt(agendaAccountVisits.startsAt, endsAt),
            sql`(${agendaAccountVisits.startsAt} + ${agendaAccountVisits.durationMinutes} * interval '1 minute') > ${input.startsAt}`,
        ];
        if (input.excludeVisitId) {
            visitConditions.push(sql`${agendaAccountVisits.id} <> ${input.excludeVisitId}`);
        }
        const [teamVisit] = await queryable.select({ id: agendaAccountVisits.id })
            .from(agendaAccountVisits)
            .where(and(...visitConditions))
            .limit(1);
        return Boolean(teamVisit);
    }

    function getGoogleOAuth2Client() {
        return new google.auth.OAuth2(
            process.env.GOOGLE_CLIENT_ID,
            process.env.GOOGLE_CLIENT_SECRET,
            `${process.env.API_BASE_URL ?? 'http://localhost:4000'}/api/agenda/google-calendar/callback`,
        );
    }

    const app = new Hono();

    async function resolvePropertyVisitContext(userId: string): Promise<PropertyVisitTeamContext | null> {
        const membership = deps.getAccountMembershipFromDb
            ? await deps.getAccountMembershipFromDb(userId)
            : null;
        const accountId = deps.getAccountMembershipFromDb
            ? membership?.accountId ?? null
            : await deps.getPrimaryAccountIdForUser(userId);
        const currentMembership = membership?.accountId === accountId
            ? membership
            : accountId
                ? deps.getAccountMembershipsForUser(userId).find((item: any) => item.accountId === accountId) ?? null
                : null;
        if (!accountId || !currentMembership) return null;

        const [account] = await db
            .select({ id: accounts.id, name: accounts.name, isPersonal: accounts.isPersonal, ownerUserId: accounts.ownerUserId })
            .from(accounts)
            .where(eq(accounts.id, accountId))
            .limit(1);
        const [workspace] = await db
            .select({ accountKind: accountVerticalSettings.accountKind })
            .from(accountVerticalSettings)
            .where(and(
                eq(accountVerticalSettings.accountId, accountId),
                eq(accountVerticalSettings.vertical, 'propiedades'),
            ))
            .limit(1);

        const profileScope = account?.isPersonal && account.ownerUserId === userId
            ? or(
                eq(publicProfiles.accountId, accountId),
                and(eq(publicProfiles.userId, userId), isNull(publicProfiles.accountId)),
            )!
            : eq(publicProfiles.accountId, accountId);
        const [profile] = account
            ? await db.select({ accountKind: publicProfiles.accountKind })
                .from(publicProfiles)
                .where(and(
                    eq(publicProfiles.vertical, 'propiedades'),
                    profileScope,
                ))
                .limit(1)
            : [];
        const accountKind = account?.isPersonal === false
            ? workspace?.accountKind === 'company' || (!workspace?.accountKind && profile?.accountKind === 'company')
                ? 'company'
                : null
            : workspace?.accountKind ?? profile?.accountKind ?? null;
        const enabled = Boolean(account && accountKind);
        const teamMode = Boolean(enabled && account && !account.isPersonal && accountKind === 'company');
        if (!enabled) {
            return {
                accountId,
                accountName: account?.name ?? 'Simple',
                isPersonal: account?.isPersonal ?? true,
                ownerUserId: account?.ownerUserId ?? userId,
                accountKind,
                enabled: false,
                teamMode: false,
                role: currentMembership.role as string,
                canManage: false,
            };
        }

        return {
            accountId,
            accountName: account?.name ?? 'Simple',
            isPersonal: account?.isPersonal ?? true,
            ownerUserId: account?.ownerUserId ?? userId,
            accountKind,
            enabled: true,
            teamMode,
            role: currentMembership.role as string,
            canManage: canManageAccountRole(currentMembership.role),
        };
    }

    async function lockPropertyVisitWorkspace(tx: any, context: PropertyVisitTeamContext): Promise<boolean> {
        const [account] = await tx.select({
            id: accounts.id,
            isPersonal: accounts.isPersonal,
            ownerUserId: accounts.ownerUserId,
        })
            .from(accounts)
            .where(eq(accounts.id, context.accountId))
            .limit(1)
            .for('update');
        if (!account
            || account.isPersonal !== context.isPersonal
            || account.ownerUserId !== context.ownerUserId) return false;

        const [workspace] = await tx.select({ accountKind: accountVerticalSettings.accountKind })
            .from(accountVerticalSettings)
            .where(and(
                eq(accountVerticalSettings.accountId, context.accountId),
                eq(accountVerticalSettings.vertical, 'propiedades'),
            ))
            .limit(1)
            .for('update');
        let accountKind = account.isPersonal
            ? workspace?.accountKind ?? null
            : workspace?.accountKind === 'company' ? 'company' : null;
        if (!workspace?.accountKind) {
            const profileScope = account.isPersonal && account.ownerUserId === context.ownerUserId
                ? or(
                    eq(publicProfiles.accountId, context.accountId),
                    and(eq(publicProfiles.userId, context.ownerUserId), isNull(publicProfiles.accountId)),
                )!
                : eq(publicProfiles.accountId, context.accountId);
            const [profile] = await tx.select({ accountKind: publicProfiles.accountKind })
                .from(publicProfiles)
                .where(and(
                    eq(publicProfiles.vertical, 'propiedades'),
                    profileScope,
                ))
                .limit(1)
                .for('update');
            accountKind = account.isPersonal
                ? profile?.accountKind ?? null
                : profile?.accountKind === 'company' ? 'company' : null;
        }
        const teamMode = Boolean(!account.isPersonal && accountKind === 'company');
        return Boolean(accountKind && accountKind === context.accountKind && teamMode === context.teamMode);
    }

    async function getAssignedVisitListingIds(
        context: PropertyVisitTeamContext,
        userId: string,
        queryable: any = db,
        lockRows = false,
    ): Promise<string[]> {
        if (context.canManage) return [];
        const query = queryable.select({ listingId: accountListingAssignments.listingId })
            .from(accountListingAssignments)
            .where(and(
                eq(accountListingAssignments.accountId, context.accountId),
                eq(accountListingAssignments.vertical, 'propiedades'),
                eq(accountListingAssignments.assignedUserId, userId),
            ));
        const rows = lockRows ? await query.for('update') : await query;
        return rows.map((row: any) => row.listingId);
    }

    function propertyVisitListingScope(
        context: PropertyVisitTeamContext,
        userId: string,
        assignedListingIds: string[],
    ) {
        const accountScope = context.isPersonal
            ? or(
                eq(listings.accountId, context.accountId),
                and(eq(listings.ownerId, context.ownerUserId), isNull(listings.accountId)),
            )!
            : eq(listings.accountId, context.accountId);
        if (context.canManage) return accountScope;

        const allowedListingScopes: SQL[] = [eq(listings.ownerId, userId)];
        if (assignedListingIds.length) {
            allowedListingScopes.push(inArray(listings.id, assignedListingIds));
        }
        return and(accountScope, or(...allowedListingScopes)!);
    }

    function propertyVisitConversationScope(context: PropertyVisitTeamContext, userId: string) {
        const accountScope = eq(messageThreads.accountId, context.accountId);
        if (!context.isPersonal) return accountScope;
        return or(
            accountScope,
            and(eq(messageThreads.ownerUserId, userId), isNull(messageThreads.accountId)),
        )!;
    }

    async function canAccessVisitContact(
        context: PropertyVisitTeamContext,
        userId: string,
        personId: string,
        assignedListingIds: string[],
        queryable: any = db,
        lockRows = false,
    ): Promise<boolean> {
        if (context.canManage) return true;
        const relationshipQuery = queryable.select({ id: accountRelationshipAssignments.id })
            .from(accountRelationshipAssignments)
            .where(and(
                eq(accountRelationshipAssignments.accountId, context.accountId),
                eq(accountRelationshipAssignments.vertical, 'propiedades'),
                eq(accountRelationshipAssignments.personId, personId),
                eq(accountRelationshipAssignments.assignedUserId, userId),
            ))
            .limit(1);
        const [assignedRelationship] = lockRows
            ? await relationshipQuery.for('update')
            : await relationshipQuery;
        if (assignedRelationship) return true;

        const threadAccess: SQL[] = [eq(messageThreads.ownerUserId, userId)];
        if (assignedListingIds.length) {
            threadAccess.push(inArray(messageThreads.listingId, assignedListingIds));
        }
        const threadQuery = queryable.select({ id: messageThreads.id })
            .from(messageThreads)
            .where(and(
                propertyVisitConversationScope(context, userId),
                eq(messageThreads.vertical, 'propiedades'),
                eq(messageThreads.contextType, 'listing'),
                eq(messageThreads.buyerUserId, personId),
                or(...threadAccess)!,
            ))
            .limit(1);
        const [accessibleThread] = lockRows
            ? await threadQuery.for('update')
            : await threadQuery;
        return Boolean(accessibleThread);
    }

    async function syncPropertyVisitCalendar(
        visit: typeof agendaAccountVisits.$inferSelect,
        listingTitle: string | null,
        targetUserId: string | null,
        action: 'upsert' | 'delete',
    ) {
        try {
            const result = await syncPropertyVisitToGoogleCalendar({
                visit,
                listingTitle,
                targetUserId,
                action,
            });
            if (!result.ok) return visit;
            const [updatedVisit] = await db.update(agendaAccountVisits)
                .set({
                    googleEventId: result.eventId,
                    googleCalendarOwnerUserId: result.ownerUserId,
                })
                .where(and(
                    eq(agendaAccountVisits.id, visit.id),
                    eq(agendaAccountVisits.accountId, visit.accountId),
                ))
                .returning();
            return updatedVisit ?? {
                ...visit,
                googleEventId: result.eventId,
                googleCalendarOwnerUserId: result.ownerUserId,
            };
        } catch {
            console.warn('[agenda] property visit calendar sync did not complete', { visitId: visit.id });
            return visit;
        }
    }

    app.get('/account-visits/context', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const context = await resolvePropertyVisitContext(user.id);
        if (!context) return c.json({ ok: true, enabled: false });
        return c.json({
            ok: true,
            enabled: context.enabled,
            teamMode: context.teamMode,
            accountName: context.accountName,
            role: context.role,
            canManage: context.canManage,
        });
    });

    app.get('/account-visits', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const context = await resolvePropertyVisitContext(user.id);
        if (!context) return c.json({ ok: true, enabled: false, teamMode: false, visits: [], listings: [], contacts: [], members: [] });
        if (!context.enabled) {
            return c.json({ ok: true, enabled: false, teamMode: false, accountName: context.accountName, visits: [], listings: [], contacts: [], members: [] });
        }

        const now = Date.now();
        const windowStart = new Date(now - 30 * 24 * 60 * 60 * 1000);
        const windowEnd = new Date(now + 120 * 24 * 60 * 60 * 1000);
        const visitConditions: SQL[] = [
            eq(agendaAccountVisits.accountId, context.accountId),
            gte(agendaAccountVisits.startsAt, windowStart),
            lte(agendaAccountVisits.startsAt, windowEnd),
        ];
        if (!context.canManage) {
            visitConditions.push(or(
                eq(agendaAccountVisits.assignedUserId, user.id),
                eq(agendaAccountVisits.createdByUserId, user.id),
            )!);
        }
        const [assignedListingIds, assignedContactRows] = await Promise.all([
            getAssignedVisitListingIds(context, user.id),
            context.canManage
                ? Promise.resolve([])
                : db.select({ personId: accountRelationshipAssignments.personId })
                    .from(accountRelationshipAssignments)
                    .where(and(
                        eq(accountRelationshipAssignments.accountId, context.accountId),
                        eq(accountRelationshipAssignments.vertical, 'propiedades'),
                        eq(accountRelationshipAssignments.assignedUserId, user.id),
                    )),
        ]);
        const contactAccessScopes: SQL[] = [eq(messageThreads.ownerUserId, user.id)];
        if (assignedListingIds.length) {
            contactAccessScopes.push(inArray(messageThreads.listingId, assignedListingIds));
        }
        if (assignedContactRows.length) {
            contactAccessScopes.push(inArray(
                messageThreads.buyerUserId,
                assignedContactRows.map((row: any) => row.personId),
            ));
        }
        const contactConditions: SQL[] = [
            propertyVisitConversationScope(context, user.id),
            eq(messageThreads.vertical, 'propiedades'),
            eq(messageThreads.contextType, 'listing'),
        ];
        if (!context.canManage) contactConditions.push(or(...contactAccessScopes)!);

        const [visitRows, propertyRows, contactRows, memberRows] = await Promise.all([
            db.select({ visit: agendaAccountVisits, assignedUserName: users.name })
                .from(agendaAccountVisits)
                .leftJoin(accountUsers, and(
                    eq(accountUsers.accountId, context.accountId),
                    eq(accountUsers.userId, agendaAccountVisits.assignedUserId),
                ))
                .leftJoin(users, eq(users.id, accountUsers.userId))
                .where(and(...visitConditions))
                .orderBy(asc(agendaAccountVisits.startsAt))
                .limit(300),
            db.select({ id: listings.id, title: listings.title })
                .from(listings)
                .where(and(
                    propertyVisitListingScope(context, user.id, assignedListingIds),
                    eq(listings.vertical, 'propiedades'),
                    inArray(listings.status, ['active', 'paused']),
                ))
                .orderBy(asc(listings.title))
                .limit(300),
            db.selectDistinct({
                id: messageThreads.buyerUserId,
                name: users.name,
                email: users.email,
            })
                .from(messageThreads)
                .innerJoin(users, eq(messageThreads.buyerUserId, users.id))
                .where(and(...contactConditions))
                .orderBy(asc(users.name))
                .limit(300),
            context.canManage
                ? db.select({
                    userId: accountUsers.userId,
                    name: users.name,
                    role: accountUsers.role,
                })
                    .from(accountUsers)
                    .innerJoin(users, eq(accountUsers.userId, users.id))
                    .where(eq(accountUsers.accountId, context.accountId))
                    .orderBy(asc(users.name), asc(accountUsers.userId))
                    .limit(ACCOUNT_VISIT_MEMBER_PAGE_SIZE + 1)
                : Promise.resolve([]),
        ]);
        const visits = visitRows.map(({ visit, assignedUserName }: any) => ({
            ...publicAccountVisit(visit),
            assignedUserName: assignedUserName?.trim() || null,
        }));
        const membersHaveMore = memberRows.length > ACCOUNT_VISIT_MEMBER_PAGE_SIZE;
        const members = memberRows.slice(0, ACCOUNT_VISIT_MEMBER_PAGE_SIZE).map((member: any) => ({
            userId: member.userId,
            name: member.name?.trim() || 'Integrante',
            role: member.role,
        }));

        return c.json({
            ok: true,
            enabled: true,
            teamMode: context.teamMode,
            accountName: context.accountName,
            role: context.role,
            canManage: context.canManage,
            members,
            membersHaveMore,
            visits,
            listings: propertyRows,
            contacts: contactRows.map((contact: any) => ({
                id: contact.id,
                name: contact.name?.trim() || contact.email || 'Interesado',
                email: contact.email ?? null,
            })),
        });
    });

    app.get('/account-visits/members', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const context = await resolvePropertyVisitContext(user.id);
        if (!context?.enabled || !context.canManage) {
            return c.json({ ok: false, error: 'Solo quien administra el espacio puede buscar responsables.' }, 403);
        }

        const rawOffset = c.req.query('offset') ?? '0';
        const offset = Number(rawOffset);
        if (!Number.isSafeInteger(offset) || offset < 0) {
            return c.json({ ok: false, error: 'La página solicitada no es válida.' }, 400);
        }
        const query = (c.req.query('q') ?? '').trim().slice(0, 120);
        const conditions: SQL[] = [eq(accountUsers.accountId, context.accountId)];
        if (query) {
            const pattern = `%${query}%`;
            conditions.push(or(
                ilike(users.name, pattern),
                ilike(users.email, pattern),
            )!);
        }
        const rows = await db.select({
            userId: accountUsers.userId,
            name: users.name,
            role: accountUsers.role,
        })
            .from(accountUsers)
            .innerJoin(users, eq(accountUsers.userId, users.id))
            .where(and(...conditions))
            .orderBy(asc(users.name), asc(accountUsers.userId))
            .limit(ACCOUNT_VISIT_MEMBER_PAGE_SIZE + 1)
            .offset(offset);
        const hasMore = rows.length > ACCOUNT_VISIT_MEMBER_PAGE_SIZE;
        return c.json({
            ok: true,
            members: rows.slice(0, ACCOUNT_VISIT_MEMBER_PAGE_SIZE).map((member: any) => ({
                userId: member.userId,
                name: member.name?.trim() || 'Integrante',
                role: member.role,
            })),
            hasMore,
            nextOffset: offset + Math.min(rows.length, ACCOUNT_VISIT_MEMBER_PAGE_SIZE),
        });
    });

    app.post('/account-visits', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const payload = await c.req.json().catch(() => null);
        const parsed = accountVisitCreateSchema.safeParse(payload);
        if (!parsed.success) {
            const missingProperty = parsed.error.issues.some((issue) => issue.path[0] === 'listingId');
            return c.json({
                ok: false,
                error: missingProperty
                    ? 'Elige una propiedad o proyecto para esta visita.'
                    : 'Completa los datos de la visita o reunión.',
            }, 400);
        }

        const context = await resolvePropertyVisitContext(user.id);
        if (!context?.enabled) return c.json({ ok: false, error: 'Configura tu espacio en SimplePropiedades para coordinar visitas y reuniones.' }, 403);

        const startsAt = parseDateTimeInTimezone(parsed.data.startsAt, 'America/Santiago');
        if (!Number.isFinite(startsAt.getTime()) || startsAt.getTime() <= Date.now()) {
            return c.json({ ok: false, error: 'Elige una fecha y hora futuras.' }, 400);
        }

        const assignedListingIds = await getAssignedVisitListingIds(context, user.id);
        const visitType = parsed.data.visitType;
        const listingId = parsed.data.listingId ?? null;
        let listing: { id: string; title: string } | null = null;
        if (listingId) {
            const [matchedListing] = await db.select({ id: listings.id, title: listings.title })
                .from(listings)
                .where(and(
                    eq(listings.id, listingId),
                    propertyVisitListingScope(context, user.id, assignedListingIds),
                    eq(listings.vertical, 'propiedades'),
                    inArray(listings.status, ['active', 'paused']),
                ))
                .limit(1);
            listing = matchedListing ?? null;
            if (!listing) return c.json({ ok: false, error: 'La propiedad ya no está disponible en este espacio.' }, 400);
        }
        if (visitType === 'property_visit' && !listing) {
            return c.json({ ok: false, error: 'Elige una propiedad o proyecto para esta visita.' }, 400);
        }

        let contactName = parsed.data.contactName?.trim() ?? '';
        if (parsed.data.contactUserId) {
            const [conversation] = await db.select({ id: messageThreads.id })
                .from(messageThreads)
                .where(and(
                    propertyVisitConversationScope(context, user.id),
                    eq(messageThreads.vertical, 'propiedades'),
                    eq(messageThreads.contextType, 'listing'),
                    eq(messageThreads.buyerUserId, parsed.data.contactUserId),
                ))
                .limit(1);
            if (!conversation) return c.json({ ok: false, error: 'El contacto ya no pertenece a las consultas de este espacio.' }, 400);
            if (!await canAccessVisitContact(context, user.id, parsed.data.contactUserId, assignedListingIds)) {
                return c.json({ ok: false, error: 'Ese contacto no está asignado a tu cartera de trabajo.' }, 403);
            }
            const [contact] = await db.select({ name: users.name, email: users.email })
                .from(users)
                .where(eq(users.id, parsed.data.contactUserId))
                .limit(1);
            contactName ||= contact?.name?.trim() || contact?.email || '';
        }
        if (contactName.length < 2) return c.json({ ok: false, error: 'Indica quién asistirá a la visita.' }, 400);

        const assignedUserId = context.canManage ? (parsed.data.assignedUserId || user.id) : user.id;
        if (!context.canManage && parsed.data.assignedUserId && parsed.data.assignedUserId !== user.id) {
            return c.json({ ok: false, error: 'Solo quien administra el espacio puede asignar visitas a otras personas.' }, 403);
        }

        const creation = await db.transaction(async (tx: any) => {
            const [actorMembership] = await tx.select({ role: accountUsers.role, isDefault: accountUsers.isDefault })
                .from(accountUsers)
                .where(and(
                    eq(accountUsers.accountId, context.accountId),
                    eq(accountUsers.userId, user.id),
                ))
                .limit(1)
                .for('update');
            if (!actorMembership) {
                return { ok: false as const, error: 'Ya no perteneces a este espacio de trabajo.', status: 403 as const };
            }
            if (!actorMembership.isDefault) {
                return { ok: false as const, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.', status: 409 as const };
            }
            if (actorMembership.role !== context.role) {
                return { ok: false as const, error: 'Tus permisos cambiaron. Actualiza el espacio e inténtalo nuevamente.', status: 409 as const };
            }
            const canManageNow = canManageAccountRole(actorMembership.role);
            if (canManageNow !== context.canManage) {
                return { ok: false as const, error: 'Tus permisos cambiaron. Actualiza el espacio e inténtalo nuevamente.', status: 409 as const };
            }
            if (!await lockPropertyVisitWorkspace(tx, context)) {
                return { ok: false as const, error: 'Este espacio ya no tiene habilitada la actividad de Propiedades.', status: 409 as const };
            }

            if (assignedUserId !== user.id) {
                const [assigneeMembership] = await tx.select({ id: accountUsers.id })
                    .from(accountUsers)
                    .where(and(
                        eq(accountUsers.accountId, context.accountId),
                        eq(accountUsers.userId, assignedUserId),
                    ))
                    .limit(1)
                    .for('update');
                if (!assigneeMembership) {
                    return { ok: false as const, error: 'La persona asignada ya no pertenece a este equipo.', status: 400 as const };
                }
            }

            const currentAssignedListingIds = await getAssignedVisitListingIds(context, user.id, tx, true);
            let currentListingTitle: string | null = null;
            if (listingId) {
                const [currentListing] = await tx.select({ id: listings.id, title: listings.title })
                    .from(listings)
                    .where(and(
                        propertyVisitListingScope(context, user.id, currentAssignedListingIds),
                        eq(listings.id, listingId),
                        eq(listings.vertical, 'propiedades'),
                        inArray(listings.status, ['active', 'paused']),
                    ))
                    .limit(1)
                    .for('update');
                if (!currentListing) {
                    return { ok: false as const, error: 'La propiedad ya no está disponible en tu cartera de trabajo.', status: 403 as const };
                }
                currentListingTitle = currentListing.title;
            }

            if (parsed.data.contactUserId) {
                const [currentConversation] = await tx.select({ id: messageThreads.id })
                    .from(messageThreads)
                    .where(and(
                        propertyVisitConversationScope(context, user.id),
                        eq(messageThreads.vertical, 'propiedades'),
                        eq(messageThreads.contextType, 'listing'),
                        eq(messageThreads.buyerUserId, parsed.data.contactUserId),
                    ))
                    .limit(1)
                    .for('update');
                if (!currentConversation) {
                    return { ok: false as const, error: 'El contacto ya no pertenece a las consultas de este espacio.', status: 400 as const };
                }
                if (!await canAccessVisitContact(
                    context,
                    user.id,
                    parsed.data.contactUserId,
                    currentAssignedListingIds,
                    tx,
                    true,
                )) {
                    return { ok: false as const, error: 'Ese contacto ya no está asignado a tu cartera de trabajo.', status: 403 as const };
                }
            }

            if (await hasPropertyVisitSchedulingConflict({
                accountId: context.accountId,
                userId: assignedUserId,
                startsAt,
                durationMinutes: parsed.data.durationMinutes,
            }, tx)) {
                return { ok: false as const, error: 'Ese horario no está disponible para la persona responsable. Elige otro horario o responsable.', status: 409 as const };
            }

            const [visit] = await tx.insert(agendaAccountVisits).values({
                accountId: context.accountId,
                visitType,
                listingId,
                contactUserId: parsed.data.contactUserId ?? null,
                contactName: contactName.slice(0, 160),
                contactPhone: parsed.data.contactPhone?.trim().slice(0, 30) || null,
                assignedUserId,
                createdByUserId: user.id,
                startsAt,
                durationMinutes: parsed.data.durationMinutes,
                status: 'scheduled',
                location: parsed.data.location?.trim().slice(0, 255) || null,
                internalNotes: parsed.data.internalNotes?.trim().slice(0, 2000) || null,
                updatedAt: new Date(),
            }).returning();

            if (parsed.data.contactUserId && visitType === 'property_visit') {
                const [currentRelationship] = await tx.select({
                    assignedUserId: accountRelationshipAssignments.assignedUserId,
                    stage: accountRelationshipAssignments.stage,
                })
                    .from(accountRelationshipAssignments)
                    .where(and(
                        eq(accountRelationshipAssignments.accountId, context.accountId),
                        eq(accountRelationshipAssignments.vertical, 'propiedades'),
                        eq(accountRelationshipAssignments.personId, parsed.data.contactUserId),
                    ))
                    .limit(1)
                    .for('update');
                const currentStage = currentRelationship?.stage ?? 'new';
                const nextStage = ['new', 'contacted', 'visit_scheduled'].includes(currentStage)
                    ? 'visit_scheduled'
                    : currentStage;

                await tx.insert(accountRelationshipAssignments).values({
                    accountId: context.accountId,
                    vertical: 'propiedades',
                    personId: parsed.data.contactUserId,
                    assignedUserId: currentRelationship?.assignedUserId ?? assignedUserId,
                    assignedByUserId: user.id,
                    stage: nextStage,
                    updatedAt: new Date(),
                }).onConflictDoUpdate({
                    target: [
                        accountRelationshipAssignments.accountId,
                        accountRelationshipAssignments.vertical,
                        accountRelationshipAssignments.personId,
                    ],
                    set: { stage: nextStage, updatedAt: new Date() },
                });
            }

            return { ok: true as const, visit, assignedUserId, listingTitle: currentListingTitle };
        });
        if (!creation.ok) return c.json({ ok: false, error: creation.error }, creation.status);
        const {
            visit,
            assignedUserId: visitAssignedUserId,
            listingTitle: visitListingTitle,
        } = creation;

        if (parsed.data.contactUserId) {
            emitTimelineEvent(db, timelineEvents, {
                type: 'visit.scheduled',
                business: { vertical: 'propiedades', id: context.accountId },
                person: { id: parsed.data.contactUserId, kind: 'user' },
                subject: {
                    kind: visitType === 'brokerage_meeting' ? 'account_business_visit' : 'account_property_visit',
                    id: visit.id,
                },
                actor: 'team_member',
                payload: {
                    visitType,
                    listingId: listing?.id ?? null,
                    listingTitle: visitListingTitle,
                    startsAt: startsAt.toISOString(),
                    assignedUserId: visitAssignedUserId,
                    contactName: contactName.slice(0, 160),
                },
            });
        }

        const visitWithCalendar = await syncPropertyVisitCalendar(
            visit,
            visitListingTitle,
            visitAssignedUserId,
            'upsert',
        );
        return c.json({ ok: true, visit: publicAccountVisit(visitWithCalendar) }, 201);
    });

    app.patch('/account-visits/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const visitId = c.req.param('id');
        if (!z.string().uuid().safeParse(visitId).success) return c.json({ ok: false, error: 'Visita no válida.' }, 400);
        const payload = await c.req.json().catch(() => null);
        const parsed = accountVisitPatchSchema.safeParse(payload);
        if (!parsed.success) return c.json({ ok: false, error: 'No pudimos guardar esos cambios.' }, 400);

        const context = await resolvePropertyVisitContext(user.id);
        if (!context?.enabled) return c.json({ ok: false, error: 'No encontramos un espacio inmobiliario activo.' }, 403);
        const [visit] = await db.select().from(agendaAccountVisits)
            .where(and(
                eq(agendaAccountVisits.id, visitId),
                eq(agendaAccountVisits.accountId, context.accountId),
            ))
            .limit(1);
        if (!visit) return c.json({ ok: false, error: 'Visita no encontrada.' }, 404);
        if (!context.canManage && visit.assignedUserId !== user.id && visit.createdByUserId !== user.id) {
            return c.json({ ok: false, error: 'Esta visita no está asignada a tu trabajo.' }, 403);
        }
        if (!context.canManage && parsed.data.assignedUserId !== undefined) {
            return c.json({ ok: false, error: 'Solo quien administra el espacio puede cambiar la asignación.' }, 403);
        }

        const updates: Record<string, unknown> = { updatedAt: new Date() };
        if (parsed.data.startsAt !== undefined) {
            const startsAt = parseDateTimeInTimezone(parsed.data.startsAt, 'America/Santiago');
            if (!Number.isFinite(startsAt.getTime())) return c.json({ ok: false, error: 'La fecha y hora no son válidas.' }, 400);
            updates.startsAt = startsAt;
        }
        if (parsed.data.durationMinutes !== undefined) updates.durationMinutes = parsed.data.durationMinutes;
        if (parsed.data.status !== undefined) updates.status = parsed.data.status;
        if (parsed.data.location !== undefined) updates.location = parsed.data.location?.trim() || null;
        if (parsed.data.internalNotes !== undefined) updates.internalNotes = parsed.data.internalNotes?.trim() || null;
        if (parsed.data.assignedUserId !== undefined) updates.assignedUserId = parsed.data.assignedUserId;
        const nextStartsAt = parsed.data.startsAt === undefined ? visit.startsAt : new Date(parsed.data.startsAt);
        if (!Number.isFinite(nextStartsAt.getTime())) return c.json({ ok: false, error: 'La fecha y hora no son válidas.' }, 400);
        const nextDurationMinutes = parsed.data.durationMinutes ?? visit.durationMinutes;
        const nextAssignedUserId = parsed.data.assignedUserId === undefined
            ? visit.assignedUserId
            : parsed.data.assignedUserId;
        const nextStatus = parsed.data.status ?? visit.status;
        if (
            (parsed.data.startsAt !== undefined || parsed.data.status !== undefined)
            && ['scheduled', 'confirmed'].includes(nextStatus)
            && nextStartsAt.getTime() <= Date.now()
        ) {
            return c.json({ ok: false, error: 'Elige una fecha futura para mantener la visita agendada.' }, 400);
        }
        if (
            parsed.data.startsAt !== undefined
            || parsed.data.status !== undefined
            || parsed.data.assignedUserId !== undefined
        ) {
            updates.reminderSentAt = null;
        }

        const updateResult = await db.transaction(async (tx: any) => {
            const [actorMembership] = await tx.select({ role: accountUsers.role, isDefault: accountUsers.isDefault })
                .from(accountUsers)
                .where(and(
                    eq(accountUsers.accountId, context.accountId),
                    eq(accountUsers.userId, user.id),
                ))
                .limit(1)
                .for('update');
            if (!actorMembership) {
                return { ok: false as const, error: 'Ya no perteneces a este espacio de trabajo.', status: 403 as const };
            }
            if (!actorMembership.isDefault) {
                return { ok: false as const, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.', status: 409 as const };
            }
            if (actorMembership.role !== context.role) {
                return { ok: false as const, error: 'Tus permisos cambiaron. Actualiza el espacio e inténtalo nuevamente.', status: 409 as const };
            }
            const canManageNow = canManageAccountRole(actorMembership.role);
            if (canManageNow !== context.canManage) {
                return { ok: false as const, error: 'Tus permisos cambiaron. Actualiza el espacio e inténtalo nuevamente.', status: 409 as const };
            }
            if (!await lockPropertyVisitWorkspace(tx, context)) {
                return { ok: false as const, error: 'Este espacio ya no tiene habilitada la actividad de Propiedades.', status: 409 as const };
            }

            const candidateAssigneeUserId = parsed.data.assignedUserId === undefined
                ? visit.assignedUserId
                : parsed.data.assignedUserId;
            if (candidateAssigneeUserId) {
                const [assigneeMembership] = await tx.select({ id: accountUsers.id })
                    .from(accountUsers)
                    .where(and(
                        eq(accountUsers.accountId, context.accountId),
                        eq(accountUsers.userId, candidateAssigneeUserId),
                    ))
                    .limit(1)
                    .for('update');
                if (!assigneeMembership) {
                    return { ok: false as const, error: 'La persona asignada ya no pertenece a este equipo.', status: 400 as const };
                }
            }

            const [lockedVisit] = await tx.select().from(agendaAccountVisits)
                .where(and(
                    eq(agendaAccountVisits.id, visitId),
                    eq(agendaAccountVisits.accountId, context.accountId),
                ))
                .limit(1)
                .for('update');
            if (!lockedVisit) {
                return { ok: false as const, error: 'Visita no encontrada.', status: 404 as const };
            }
            if (lockedVisit.updatedAt.getTime() !== visit.updatedAt.getTime()) {
                return { ok: false as const, error: 'La visita cambió mientras la editabas. Recarga e inténtalo nuevamente.', status: 409 as const };
            }
            if (!canManageNow && lockedVisit.assignedUserId !== user.id && lockedVisit.createdByUserId !== user.id) {
                return { ok: false as const, error: 'Esta visita ya no está asignada a tu trabajo.', status: 403 as const };
            }
            if (!canManageNow && parsed.data.assignedUserId !== undefined) {
                return { ok: false as const, error: 'Solo quien administra el espacio puede cambiar la asignación.', status: 403 as const };
            }

            if (
                ['scheduled', 'confirmed'].includes(nextStatus)
                && await hasPropertyVisitSchedulingConflict({
                    accountId: context.accountId,
                    userId: nextAssignedUserId,
                    startsAt: nextStartsAt,
                    durationMinutes: nextDurationMinutes,
                    excludeVisitId: lockedVisit.id,
                }, tx)
            ) {
                return { ok: false as const, error: 'Ese horario no está disponible para la persona responsable. Elige otro horario o responsable.', status: 409 as const };
            }

            const [updated] = await tx.update(agendaAccountVisits)
                .set(updates)
                .where(and(
                    eq(agendaAccountVisits.id, visitId),
                    eq(agendaAccountVisits.accountId, context.accountId),
                ))
                .returning();
            if (
                parsed.data.startsAt !== undefined
                || parsed.data.status !== undefined
                || parsed.data.assignedUserId !== undefined
            ) {
                await tx.delete(platformNotifications).where(and(
                    eq(platformNotifications.vertical, 'agenda'),
                    inArray(platformNotifications.entityType, ['account_property_visit', 'account_business_visit']),
                    eq(platformNotifications.entityId, visitId),
                    sql`${platformNotifications.metadata}->>'accountId' = ${context.accountId}`,
                ));
            }
            return updated
                ? { ok: true as const, updated }
                : { ok: false as const, error: 'No pudimos guardar los cambios de la visita.', status: 409 as const };
        });
        if (!updateResult.ok) {
            return c.json({ ok: false, error: updateResult.error }, updateResult.status);
        }
        const { updated } = updateResult;
        let visitWithCalendar = updated;
        if (ACCOUNT_VISIT_STATUSES.includes(nextStatus as typeof ACCOUNT_VISIT_STATUSES[number])) {
            let listingTitle: string | null = null;
            if (updated.listingId) {
                const [listing] = await db.select({ title: listings.title })
                    .from(listings)
                    .where(and(
                        eq(listings.id, updated.listingId),
                        propertyVisitListingScope(context, user.id, await getAssignedVisitListingIds(context, user.id)),
                    ))
                    .limit(1);
                listingTitle = listing?.title ?? null;
            }
            visitWithCalendar = await syncPropertyVisitCalendar(
                updated,
                listingTitle,
                ['scheduled', 'confirmed'].includes(nextStatus) ? nextAssignedUserId : null,
                ['scheduled', 'confirmed'].includes(nextStatus) ? 'upsert' : 'delete',
            );
        }
        return c.json({ ok: true, visit: publicAccountVisit(visitWithCalendar) });
    });

    const requireProFeature = async (c: Context, next: () => Promise<void>) => {
        let blockedResponse: Response | undefined;
        const sessionResponse = await requireVerifiedSession(c, async () => {
            const user = await authUser(c);
            if (!user) {
                blockedResponse = c.json({ ok: false, error: 'No autenticado' }, 401);
                return;
            }
            const profile = await getCurrentAgendaProfile(user.id);
            const error = profile ? proGateError(profile) : null;
            if (error) {
                blockedResponse = c.json({ ok: false, error }, 403);
                return;
            }
            await next();
        });
        return blockedResponse ?? sessionResponse;
    };

    for (const path of ['/analytics', '/nps', '/referrals', '/promotions']) {
        app.use(path, requireProFeature);
        app.use(`${path}/*`, requireProFeature);
    }
    app.use('/services/:id/attendees', requireProFeature);

    // ── Profile ───────────────────────────────────────────────────────────────
    app.get('/profile', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        let profile = await ensureAgendaProfile(user);
        profile = await ensureAgendaProfileTrial(profile);
        const [operationalTz, monthlyBookingsUsed, whatsappQuota] = await Promise.all([
            resolveAgendaProfessionalTimezone(user.id, profile as Record<string, unknown>),
            getAgendaMonthlyBookingCount(profile.id),
            getAgendaWhatsappQuota(profile),
        ]);
        return c.json({
            ok: true,
            profile: {
                ...serializeAgendaProfile(profile),
                monthlyBookingsUsed,
                monthlyBookingsLimit: AGENDA_PRICING.free.monthlyBookings,
                whatsappQuota,
                bookingTermsText: bookingTermsFromRecord(profile),
                timezone: operationalTz,
                operatingLocation: operatingLocationFromAgendaProfile(profile),
            },
        });
    });

    app.post('/site-page/generate', requireVerifiedSession, rateLimit({
        name: 'agenda-landing-generation',
        limit: 20,
        windowMs: 60 * 60 * 1000,
    }), async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await ensureAgendaProfile(user);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        // Gratis: el asistente «Haz mi página» se puede usar una vez; rehacer es Pro.
        const freeFirstUse = isFreePlan(profile)
            && body.target === 'all'
            && !normalizeLandingConfig(profile.operatorSiteLandingConfig).aiWizardUsedAt;
        if (isFreePlan(profile) && !freeFirstUse) {
            return c.json({ ok: false, error: 'Rehacer tu página con IA está disponible desde Pro.' }, 403);
        }
        const briefResult = landingBriefSchema.safeParse(body.brief);
        const appearanceResult = landingAppearanceSchema.optional().safeParse(body.appearance);
        const context = landingMutationContextSchema.safeParse(body);
        const currentCopy = landingContentSchema.optional().safeParse(body.content);
        const target = landingGenerationTargetSchema.safeParse(body.target);
        if (!briefResult.success || !appearanceResult.success || !context.success || !currentCopy.success || !target.success) {
            return c.json({ ok: false, error: 'Revisa los datos para personalizar tu página.' }, 400);
        }
        if (context.data.profileId && context.data.profileId !== profile.id) {
            return c.json({ ok: false, error: PAGE_DRAFT_CONFLICT }, 409);
        }
        // Lo que está escribiendo ahora (borrador) pesa más que lo publicado.
        const pendingProfile = normalizeLandingConfig(profile.operatorSiteLandingConfig).draftProfile;
        const generationName = pendingProfile?.displayName?.trim() || profile.displayName?.trim() || '';
        if (!generationName || !profile.profession?.trim()) {
            return c.json({ ok: false, error: 'Completa primero el nombre y la actividad de tu negocio.' }, 400);
        }

        const services = await db.select({ name: agendaServices.name, description: agendaServices.description })
            .from(agendaServices)
            .where(and(
                eq(agendaServices.professionalId, profile.id),
                eq(agendaServices.isActive, true),
                eq(agendaServices.kind, 'appointment'),
            ));
        if (!services.length) return c.json({ ok: false, error: 'Agrega un servicio reservable antes de generar tu página.' }, 400);

        const generation = await generateAgendaLandingPageContent({
            displayName: generationName,
            profession: profile.profession,
            existingHeadline: pendingProfile ? pendingProfile.headline : profile.headline,
            existingBio: pendingProfile ? pendingProfile.bio : profile.bio,
            city: profile.city,
            servesOnline: profile.servesOnline,
            servesPresential: profile.servesPresential,
            services,
            brief: briefResult.data as OperatorSiteLandingBrief,
        });
        if (!generation.ok) return c.json({ ok: false, error: generation.error }, 503);

        const nextConfig = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const config = normalizeLandingConfig(current.operatorSiteLandingConfig);
            if (!matchesLandingRevision(config, context.data.revision)) return null;
            if (isFreePlan(current) && config.aiWizardUsedAt) return null;
            const usedAt = config.aiWizardUsedAt ?? new Date().toISOString();
            // En Gratis solo se marca el uso: los textos vuelven al editor y se guardan en tu perfil.
            const value: OperatorSiteLandingConfig = isFreePlan(current) ? {
                ...config,
                aiWizardUsedAt: usedAt,
                draftRevision: randomUUID(),
            } : {
                ...config,
                aiWizardUsedAt: target.data === 'all' ? usedAt : config.aiWizardUsedAt,
                brief: briefResult.data as OperatorSiteLandingBrief,
                draft: mergeGeneratedLandingContent(currentCopy.data ?? config.draft ?? config.published ?? undefined, generation.content, target.data),
                draftAppearance: appearanceResult.data ?? config.draftAppearance,
                draftRevision: randomUUID(),
            };
            const [updated] = await tx.update(agendaProfessionalProfiles)
                .set({ operatorSiteLandingConfig: value, updatedAt: new Date() })
                .where(and(
                    eq(agendaProfessionalProfiles.id, current.id),
                    eq(agendaProfessionalProfiles.userId, user.id),
                    eq(agendaProfessionalProfiles.accountId, current.accountId),
                ))
                .returning({ id: agendaProfessionalProfiles.id });
            return updated ? value : null;
        });
        if (!nextConfig) return c.json({ ok: false, error: PAGE_DRAFT_CONFLICT }, 409);
        return c.json({ ok: true, config: nextConfig, generated: generation.content });
    });

    /** Normaliza el borrador del perfil; en Gratis las fotos de la galería no cambian. */
    function sanitizeProfileDraft(
        draft: OperatorSiteProfileDraft,
        current: { siteExtras?: unknown },
        freePlan: boolean,
    ): OperatorSiteProfileDraft {
        const currentExtras = normalizeAgendaSiteExtras(current.siteExtras);
        const incoming = normalizeAgendaSiteExtras({ ...currentExtras, ...(draft.siteExtras && typeof draft.siteExtras === 'object' ? draft.siteExtras as Record<string, unknown> : {}) });
        return {
            ...draft,
            siteExtras: freePlan ? { ...incoming, gallery: currentExtras.gallery } : incoming,
        };
    }

    app.patch('/site-page/draft', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await ensureAgendaProfile(user);
        const freePlan = isFreePlan(profile);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const contentResult = landingContentSchema.nullable().optional().safeParse(body.content);
        const briefResult = landingBriefSchema.optional().safeParse(body.brief);
        const appearanceResult = landingAppearanceSchema.nullable().optional().safeParse(body.appearance);
        const profileResult = landingProfileDraftSchema.nullable().optional().safeParse(body.profile);
        const context = landingMutationContextSchema.safeParse(body);
        if (!contentResult.success || !briefResult.success || !appearanceResult.success || !profileResult.success || !context.success) {
            const issue = !profileResult.success ? profileResult.error.issues[0]?.message : null;
            return c.json({ ok: false, error: issue && issue !== 'Invalid input' ? `Revisa tus datos: ${issue}.` : 'Hay campos de la página que necesitan revisión.' }, 400);
        }
        if (context.data.profileId && context.data.profileId !== profile.id) {
            return c.json({ ok: false, error: PAGE_DRAFT_CONFLICT }, 409);
        }
        const nextConfig = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const config = normalizeLandingConfig(current.operatorSiteLandingConfig);
            if (!matchesLandingRevision(config, context.data.revision)) return null;
            const currentFree = isFreePlan(current);
            const value: OperatorSiteLandingConfig = {
                ...config,
                draftRevision: randomUUID(),
            };
            if (!currentFree) {
                if (briefResult.data) value.brief = briefResult.data as OperatorSiteLandingBrief;
                // null = igual a lo publicado.
                if (contentResult.data === null) value.draft = config.published;
                else if (contentResult.data) value.draft = contentResult.data as OperatorSiteLandingContent;
                if (appearanceResult.data === null) value.draftAppearance = undefined;
                else if (appearanceResult.data) value.draftAppearance = appearanceResult.data;
            }
            if (profileResult.data === null) value.draftProfile = undefined;
            else if (profileResult.data) value.draftProfile = sanitizeProfileDraft(profileResult.data as OperatorSiteProfileDraft, current, currentFree);
            const [updated] = await tx.update(agendaProfessionalProfiles)
                .set({ operatorSiteLandingConfig: value, updatedAt: new Date() })
                .where(and(
                    eq(agendaProfessionalProfiles.id, current.id),
                    eq(agendaProfessionalProfiles.userId, user.id),
                    eq(agendaProfessionalProfiles.accountId, current.accountId),
                ))
                .returning({ id: agendaProfessionalProfiles.id });
            return updated ? value : null;
        });
        if (!nextConfig) return c.json({ ok: false, error: PAGE_DRAFT_CONFLICT }, 409);
        return c.json({ ok: true, config: nextConfig });
    });

    app.post('/site-page/discard', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await ensureAgendaProfile(user);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const context = landingMutationContextSchema.safeParse(body);
        if (!context.success) return c.json({ ok: false, error: 'No pudimos descartar los cambios.' }, 400);
        if (context.data.profileId && context.data.profileId !== profile.id) {
            return c.json({ ok: false, error: PAGE_DRAFT_CONFLICT }, 409);
        }
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const config = normalizeLandingConfig(current.operatorSiteLandingConfig);
            if (!matchesLandingRevision(config, context.data.revision)) return null;
            const value: OperatorSiteLandingConfig = {
                ...config,
                draft: config.published,
                draftAppearance: undefined,
                draftProfile: undefined,
                draftRevision: randomUUID(),
            };
            const [updated] = await tx.update(agendaProfessionalProfiles)
                .set({ operatorSiteLandingConfig: value, updatedAt: new Date() })
                .where(and(
                    eq(agendaProfessionalProfiles.id, current.id),
                    eq(agendaProfessionalProfiles.userId, user.id),
                    eq(agendaProfessionalProfiles.accountId, current.accountId),
                ))
                .returning({ id: agendaProfessionalProfiles.id });
            return updated ? { value, discarded: config, current } : null;
        });
        if (!result) return c.json({ ok: false, error: PAGE_DRAFT_CONFLICT }, 409);
        // Imágenes subidas solo para el borrador: ya no las usa nadie.
        const { discarded, current } = result;
        const draftAvatar = discarded.draftProfile?.avatarUrl;
        if (draftAvatar && draftAvatar !== current.avatarUrl) await cleanupReplacedMediaUrl(draftAvatar, null);
        const draftCover = discarded.draftAppearance?.coverUrl;
        if (draftCover && draftCover !== current.coverUrl) await cleanupReplacedMediaUrl(draftCover, null);
        const liveGallery = new Set(normalizeAgendaSiteExtras(current.siteExtras).gallery.map((item) => item.url));
        for (const item of normalizeAgendaSiteExtras(discarded.draftProfile?.siteExtras).gallery) {
            if (!liveGallery.has(item.url)) await cleanupReplacedMediaUrl(item.url, null);
        }
        return c.json({ ok: true, config: result.value });
    });

    app.post('/site-page/publish', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await ensureAgendaProfile(user);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const context = landingMutationContextSchema.safeParse(body);
        if (!context.success) return c.json({ ok: false, error: 'Revisa el borrador antes de publicar.' }, 400);
        if (context.data.profileId && context.data.profileId !== profile.id) {
            return c.json({ ok: false, error: PAGE_DRAFT_CONFLICT }, 409);
        }
        const replacedMedia: Array<{ previousUrl: string | null | undefined; nextUrl: string | null }> = [];
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const config = normalizeLandingConfig(current.operatorSiteLandingConfig);
            if (!matchesLandingRevision(config, context.data.revision)) return null;
            const freePlan = isFreePlan(current);
            const draftProfile = config.draftProfile;
            const displayName = (draftProfile?.displayName ?? current.displayName ?? '').trim();
            if (!displayName) return { error: 'Escribe el nombre que verán en tu página.' };

            const publishedAppearance = getPublishedAppearance(current);
            const content = freePlan ? config.published : (config.draft ?? config.published);
            if (!freePlan && content && content.sections?.highlights !== false && content.highlights.some((item) => !item.title || !item.description)) {
                return { error: 'Completa el título y la descripción de cada punto destacado.' };
            }
            if (!freePlan && content && content.sections?.faq !== false && (content.faqs ?? []).some((item) => Boolean(item.question) !== Boolean(item.answer))) {
                return { error: 'Completa la pregunta y la respuesta de cada pregunta frecuente.' };
            }
            if (!current.isPublished) {
                const missing = await getAgendaPublishMissing(tx, { ...current, displayName });
                if (missing.length) return { error: `Para publicar tu página, completa: ${missing.join(', ')}.` };
            }

            const now = new Date();
            const patch: Record<string, unknown> = { isPublished: true, updatedAt: now };
            if (draftProfile) {
                for (const key of OPERATOR_SITE_PROFILE_DRAFT_KEYS) {
                    if (key === 'avatarUrl') continue;
                    patch[key] = key === 'displayName' ? displayName : draftProfile[key];
                }
                if ((draftProfile.avatarUrl ?? null) !== (current.avatarUrl ?? null)) {
                    replacedMedia.push({ previousUrl: current.avatarUrl, nextUrl: draftProfile.avatarUrl ?? null });
                    patch.avatarUrl = draftProfile.avatarUrl ?? null;
                }
                if (draftProfile.siteExtras !== undefined) {
                    const currentExtras = normalizeAgendaSiteExtras(current.siteExtras);
                    const nextExtras = normalizeAgendaSiteExtras(draftProfile.siteExtras);
                    if (freePlan) nextExtras.gallery = currentExtras.gallery;
                    const keep = new Set(nextExtras.gallery.map((item) => item.url));
                    for (const item of currentExtras.gallery) {
                        if (!keep.has(item.url)) replacedMedia.push({ previousUrl: item.url, nextUrl: null });
                    }
                    patch.siteExtras = nextExtras;
                }
            }

            const appearance = {
                ...(freePlan ? publishedAppearance : (config.draftAppearance ?? publishedAppearance)),
                avatarUrl: (patch.avatarUrl as string | null | undefined) ?? current.avatarUrl,
            };
            if (!freePlan) {
                if ((appearance.coverUrl ?? null) !== (current.coverUrl ?? null)) {
                    replacedMedia.push({ previousUrl: current.coverUrl, nextUrl: appearance.coverUrl ?? null });
                }
                patch.operatorSiteLayout = appearance.layout;
                patch.operatorSiteColorMode = appearance.colorMode;
                patch.operatorSiteAccentColor = appearance.accentColor;
                patch.coverUrl = appearance.coverUrl;
            }
            const value: OperatorSiteLandingConfig = {
                ...config,
                draft: content,
                draftAppearance: undefined,
                draftProfile: undefined,
                draftRevision: randomUUID(),
                published: content,
                previous: current.isPublished || config.publishedAt
                    ? { content: config.published, appearance: publishedAppearance }
                    : undefined,
                publishedAt: now.toISOString(),
            };
            patch.operatorSiteLandingConfig = value;
            const [updated] = await tx.update(agendaProfessionalProfiles)
                .set(patch)
                .where(and(
                    eq(agendaProfessionalProfiles.id, current.id),
                    eq(agendaProfessionalProfiles.userId, user.id),
                    eq(agendaProfessionalProfiles.accountId, current.accountId),
                ))
                .returning();
            return updated ? { config: value, appearance, profile: updated, wasPublished: Boolean(current.isPublished) } : null;
        });
        if (!result) return c.json({ ok: false, error: PAGE_DRAFT_CONFLICT }, 409);
        if ('error' in result) return c.json({ ok: false, error: result.error }, 400);
        for (const item of replacedMedia) {
            await cleanupReplacedMediaUrl(item.previousUrl, item.nextUrl);
        }
        await logAudit({ professionalId: profile.id, userId: user.id, entityType: 'profile', entityId: profile.id, action: 'publish', metadata: { source: 'site-page', firstPublish: !result.wasPublished }, ctx: c });
        return c.json({
            ok: true,
            config: result.config,
            appearance: result.appearance,
            isPublished: true,
            profile: serializeAgendaProfile(result.profile),
        });
    });

    app.patch('/profile', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await ensureAgendaProfile(user);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const pageAppearanceFields = [
            'coverUrl',
            'operatorSiteLayout',
            'operatorSiteColorMode',
            'operatorSiteAccentColor',
        ];
        if (pageAppearanceFields.some((field) => field in body) && isFreePlan(profile)) {
            return c.json({
                ok: false,
                error: 'La personalización visual de la página pública está disponible desde Pro.',
            }, 403);
        }
        if ('isPublished' in body && body.isPublished === true) {
            const missing = await getAgendaPublishMissing(db, {
                ...profile,
                displayName: typeof body.displayName === 'string' ? body.displayName : profile.displayName,
                slug: typeof body.slug === 'string' ? body.slug : profile.slug,
            });

            if (missing.length > 0) {
                return c.json({
                    ok: false,
                    error: `Para publicar tu agenda, completa: ${missing.join(', ')}.`,
                }, 400);
            }
        }
        const patch: Record<string, unknown> = { updatedAt: new Date() };
        const replacedMedia: Array<{ previousUrl: string | null | undefined; nextUrl: string | null }> = [];
        if ('bookingTermsText' in body) {
            patch.encuadre = serializeBookingTermsWrite(
                typeof body.bookingTermsText === 'string' ? body.bookingTermsText : null,
            ).bookingTermsText;
        }
        const allowed = ['displayName','headline','bio','avatarUrl','address','city','region','countryCode','regionId','localityId','serviceLocalities','servesOnline','servesPresential','publicEmail','publicPhone','publicWhatsapp','isPublished','slug','currency','bookingWindowDays','cancellationHours','confirmationMode','encuadre','requiresAdvancePayment','advancePaymentInstructions','whatsappRemindersEnabled','acceptsTransfer','acceptsMp','acceptsPaymentLink','acceptsCash','paymentLinkUrl','bankTransferData','coverUrl','websiteUrl','instagramUrl','facebookUrl','linkedinUrl','tiktokUrl','youtubeUrl','twitterUrl','allowsRecurrentBooking','operatorSiteLayout','operatorSiteColorMode','operatorSiteAccentColor'] as const;
        for (const key of allowed) {
            if (key === 'avatarUrl' || key === 'coverUrl') continue;
            if (key in body) patch[key] = body[key];
        }
        if ('acceptsCash' in body) patch.acceptsCash = body.acceptsCash === true;
        if ('acceptingBookings' in body) patch.acceptingBookings = body.acceptingBookings !== false;
        if ('minNoticeHours' in body) {
            const hours = parseMinNoticeHours(body.minNoticeHours);
            if (hours === null) return c.json({ ok: false, error: 'La anticipación mínima debe ser entre 0 y 168 horas.' }, 400);
            patch.minNoticeHours = hours;
        }
        if ('operatorSiteLayout' in body) {
            const layout = typeof body.operatorSiteLayout === 'string' ? body.operatorSiteLayout : '';
            if (!OPERATOR_SITE_LAYOUTS.includes(layout as typeof OPERATOR_SITE_LAYOUTS[number])) {
                return c.json({ ok: false, error: 'Estilo de página no válido.' }, 400);
            }
            patch.operatorSiteLayout = layout;
        }
        if ('operatorSiteColorMode' in body) {
            const colorMode = typeof body.operatorSiteColorMode === 'string' ? body.operatorSiteColorMode : '';
            if (!OPERATOR_SITE_COLOR_MODES.includes(colorMode as typeof OPERATOR_SITE_COLOR_MODES[number])) {
                return c.json({ ok: false, error: 'Modo de color no válido.' }, 400);
            }
            patch.operatorSiteColorMode = colorMode;
        }
        if ('operatorSiteAccentColor' in body) {
            const accent = typeof body.operatorSiteAccentColor === 'string' ? body.operatorSiteAccentColor.trim() : '';
            if (!isValidOperatorSiteAccentStorage(accent)) {
                return c.json({ ok: false, error: 'Color de acento no válido.' }, 400);
            }
            patch.operatorSiteAccentColor = normalizeOperatorSiteAccentHex(accent) ?? accent;
        }
        if ('defaultMeetingUrl' in body) {
            const meeting = normalizeMeetingUrl(body.defaultMeetingUrl);
            if (!meeting.ok) return c.json({ ok: false, error: 'El enlace de la sala debe empezar con https:// (por ejemplo, tu sala de Zoom o Meet).' }, 400);
            patch.defaultMeetingUrl = meeting.value;
        }
        if ('noteTemplates' in body) {
            patch.noteTemplates = normalizeNoteTemplates(body.noteTemplates, randomUUID);
        }
        // El tipo actual sirve para validar el valor si el panel solo manda el número.
        const depositPatch = parseDepositPatch('depositValue' in body && !('depositType' in body) ? { ...body, depositType: profile.depositType } : body);
        if (!depositPatch.ok) return c.json({ ok: false, error: depositPatch.error }, 400);
        Object.assign(patch, depositPatch.patch);
        if ('professionalRut' in body) {
            const rut = parseSignerRut(body.professionalRut);
            if (!rut.ok) return c.json({ ok: false, error: 'Tu RUT no es válido.' }, 400);
            patch.professionalRut = rut.value;
        }
        const noticesPatch = parseAutoNoticesPatch(body, profile.autoMessages);
        if (noticesPatch.error) return c.json({ ok: false, error: noticesPatch.error }, 400);
        Object.assign(patch, noticesPatch.updates);
        const goalPatch = parseMonthGoalPatch(body, profile);
        if (goalPatch.error) return c.json({ ok: false, error: goalPatch.error }, 400);
        Object.assign(patch, goalPatch.updates);
        if ('listedInDirectory' in body) {
            if (typeof body.listedInDirectory !== 'boolean') return c.json({ ok: false, error: 'Ajuste del directorio inválido.' }, 400);
            patch.listedInDirectory = body.listedInDirectory;
        }
        const operatingExtras = agendaOperatingPatchFromBody(body);
        for (const [key, value] of Object.entries(operatingExtras)) {
            if (key !== 'updatedAt') patch[key] = value;
        }
        if ('slug' in body && body.slug !== profile.slug) {
            const newSlug = String(body.slug ?? '').toLowerCase().trim();
            const validation = isValidSlug(newSlug);
            if (!validation.ok) return c.json({ ok: false, error: validation.error }, 400);
            const existing = await db.select({ id: agendaProfessionalProfiles.id }).from(agendaProfessionalProfiles).where(eq(agendaProfessionalProfiles.slug, newSlug)).limit(1);
            if (existing.length > 0 && existing[0].id !== profile.id) return c.json({ ok: false, error: 'Este link ya está en uso por otro profesional.' }, 409);
            patch.slug = newSlug;
        }
        if ('avatarUrl' in body) {
            const raw = body.avatarUrl;
            const nextAvatarUrl =
                raw === null
                    ? null
                    : typeof raw === 'string'
                      ? raw.trim() || null
                      : profile.avatarUrl ?? null;
            replacedMedia.push({ previousUrl: profile.avatarUrl, nextUrl: nextAvatarUrl });
            patch.avatarUrl = nextAvatarUrl;
        }
        if ('siteExtras' in body) {
            // Perfil (trayectoria) y Página web (fotos) guardan por separado: solo se
            // reemplazan las claves que llegan, el resto se conserva.
            const currentExtras = normalizeAgendaSiteExtras(profile.siteExtras);
            const incoming = body.siteExtras && typeof body.siteExtras === 'object' && !Array.isArray(body.siteExtras)
                ? body.siteExtras as Record<string, unknown>
                : {};
            const nextExtras = normalizeAgendaSiteExtras({ ...currentExtras, ...incoming });
            const nextGallery = new Set(nextExtras.gallery.map((item) => item.url));
            for (const item of currentExtras.gallery) {
                if (!nextGallery.has(item.url)) replacedMedia.push({ previousUrl: item.url, nextUrl: null });
            }
            patch.siteExtras = nextExtras;
        }
        if ('coverUrl' in body) {
            const raw = body.coverUrl;
            const nextCoverUrl =
                raw === null
                    ? null
                    : typeof raw === 'string'
                      ? raw.trim() || null
                      : profile.coverUrl ?? null;
            replacedMedia.push({ previousUrl: profile.coverUrl, nextUrl: nextCoverUrl });
            patch.coverUrl = nextCoverUrl;
        }
        const synced = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [updated] = await tx.update(agendaProfessionalProfiles)
                .set(patch)
                .where(and(
                    eq(agendaProfessionalProfiles.id, current.id),
                    eq(agendaProfessionalProfiles.userId, user.id),
                    eq(agendaProfessionalProfiles.accountId, current.accountId),
                ))
                .returning();
            return updated ?? null;
        });
        if (!synced) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        for (const item of replacedMedia) {
            await cleanupReplacedMediaUrl(item.previousUrl, item.nextUrl);
        }
        if ('isPublished' in body && body.isPublished !== profile.isPublished) await logAudit({ professionalId: profile.id, userId: user.id, entityType: 'profile', entityId: profile.id, action: body.isPublished ? 'publish' : 'unpublish', ctx: c });
        if ('slug' in body && patch.slug && patch.slug !== profile.slug) await logAudit({ professionalId: profile.id, userId: user.id, entityType: 'profile', entityId: profile.id, action: 'slug_change', metadata: { from: profile.slug, to: patch.slug }, ctx: c });
        const operationalTz = await resolveAgendaProfessionalTimezone(user.id, synced as Record<string, unknown>);
        return c.json({
            ok: true,
            profile: {
                ...serializeAgendaProfile(synced),
                timezone: operationalTz,
                operatingLocation: operatingLocationFromAgendaProfile(synced),
            },
        });
    });

    app.get('/slug-available', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const slug = (c.req.query('slug') ?? '').toLowerCase().trim();
        const validation = isValidSlug(slug);
        if (!validation.ok) return c.json({ ok: false, available: false, error: validation.error });
        const existing = await db.select({ id: agendaProfessionalProfiles.id }).from(agendaProfessionalProfiles).where(eq(agendaProfessionalProfiles.slug, slug)).limit(1);
        const profile = await getCurrentAgendaProfile(user.id);
        const isMine = profile && existing.length > 0 && existing[0].id === profile.id;
        return c.json({ ok: true, available: existing.length === 0 || isMine });
    });

    app.get('/custom-domain', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        let profile = await ensureAgendaProfile(user);
        profile = await ensureAgendaProfileTrial(profile);
        const targetHost = getCustomDomainTargetHost();
        const targetIp = await getCustomDomainTargetIp(targetHost);
        return c.json({
            ok: true,
            customDomain: profile.customDomain ?? null,
            customDomainStatus: profile.customDomainStatus ?? 'none',
            customDomainVerifiedAt: profile.customDomainVerifiedAt ?? null,
            targetHost,
            targetIp,
            proPlusEligible: hasAgendaProPlusAccess(profile),
        });
    });

    app.put('/custom-domain', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        let profile = await ensureAgendaProfile(user);
        profile = await ensureAgendaProfileTrial(profile);
        if (proPlusGateError(profile)) {
            return c.json({ ok: false, error: proPlusGateError(profile) }, 403);
        }

        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const rawDomain = typeof body.domain === 'string' ? body.domain : '';
        const normalized = normalizeCustomDomain(rawDomain);
        if (!normalized.ok) {
            return c.json({ ok: false, error: normalized.error }, 400);
        }

        const existing = await db.select({ id: agendaProfessionalProfiles.id })
            .from(agendaProfessionalProfiles)
            .where(eq(agendaProfessionalProfiles.customDomain, normalized.domain))
            .limit(1);
        if (existing.length > 0 && existing[0].id !== profile.id) {
            return c.json({ ok: false, error: 'Este dominio ya está conectado a otra cuenta.' }, 409);
        }

        if (profile.customDomain && profile.customDomain !== normalized.domain) {
            await syncCustomDomainWithCoolify({ action: 'remove', domain: profile.customDomain });
        }

        const [updated] = await db.update(agendaProfessionalProfiles)
            .set({
                customDomain: normalized.domain,
                customDomainStatus: 'pending',
                customDomainVerifiedAt: null,
                updatedAt: new Date(),
            })
            .where(eq(agendaProfessionalProfiles.id, profile.id))
            .returning();

        const targetHost = getCustomDomainTargetHost();
        const targetIp = await getCustomDomainTargetIp(targetHost);

        return c.json({
            ok: true,
            customDomain: updated.customDomain,
            customDomainStatus: updated.customDomainStatus,
            customDomainVerifiedAt: updated.customDomainVerifiedAt,
            targetHost,
            targetIp,
        });
    });

    app.post('/custom-domain/verify', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        let profile = await ensureAgendaProfile(user);
        profile = await ensureAgendaProfileTrial(profile);
        if (proPlusGateError(profile)) {
            return c.json({ ok: false, error: proPlusGateError(profile) }, 403);
        }
        if (!profile.customDomain) {
            return c.json({ ok: false, error: 'Primero guarda un dominio para verificarlo.' }, 400);
        }

        const dnsCheck = await verifyCustomDomainDns(profile.customDomain);
        if (!dnsCheck.verified) {
            await db.update(agendaProfessionalProfiles)
                .set({
                    customDomainStatus: 'error',
                    customDomainVerifiedAt: null,
                    updatedAt: new Date(),
                })
                .where(eq(agendaProfessionalProfiles.id, profile.id));
            return c.json({
                ok: false,
                error: dnsCheck.error ?? 'Aún no detectamos el registro DNS.',
                customDomainStatus: 'error',
                method: dnsCheck.method,
            }, 422);
        }

        const coolifySync = await syncCustomDomainWithCoolify({
            action: 'add',
            domain: profile.customDomain,
        });
        if (!coolifySync.ok) {
            return c.json({
                ok: false,
                error: coolifySync.error ?? 'No pudimos sincronizar el certificado SSL.',
            }, 502);
        }

        const verifiedAt = new Date();
        const [updated] = await db.update(agendaProfessionalProfiles)
            .set({
                customDomainStatus: 'verified',
                customDomainVerifiedAt: verifiedAt,
                updatedAt: verifiedAt,
            })
            .where(eq(agendaProfessionalProfiles.id, profile.id))
            .returning();

        return c.json({
            ok: true,
            customDomain: updated.customDomain,
            customDomainStatus: updated.customDomainStatus,
            customDomainVerifiedAt: updated.customDomainVerifiedAt,
            method: dnsCheck.method,
            coolifySynced: coolifySync.synced,
        });
    });

    app.delete('/custom-domain', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await ensureAgendaProfile(user);
        if (profile.customDomain) {
            await syncCustomDomainWithCoolify({ action: 'remove', domain: profile.customDomain });
        }
        await db.update(agendaProfessionalProfiles)
            .set({
                customDomain: null,
                customDomainStatus: 'none',
                customDomainVerifiedAt: null,
                updatedAt: new Date(),
            })
            .where(eq(agendaProfessionalProfiles.id, profile.id));
        return c.json({ ok: true });
    });

    // ── Services ──────────────────────────────────────────────────────────────
    app.get('/services', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: true, services: [] });
        const rows = await db.select().from(agendaServices).where(eq(agendaServices.professionalId, profile.id)).orderBy(asc(agendaServices.position), asc(agendaServices.createdAt));
        const timezone = profile.timezone ?? 'America/Santiago';
        const groups = rows.filter((row: { kind?: string }) => row.kind === 'group_event');
        const nextByService: Record<string, { startsAt: Date; booked: number } | null> = {};
        for (const row of groups) {
            const [next] = await panelGroupSessions(row, timezone);
            nextByService[row.id as string] = next ? { startsAt: next.startsAt, booked: next.bookings.length + next.attendees.length } : null;
        }
        return c.json({
            ok: true,
            services: rows.map((row: Record<string, unknown>) => {
                if (row.kind !== 'group_event') return row;
                const next = nextByService[row.id as string] ?? null;
                return { ...row, nextSessionAt: next?.startsAt ?? null, attendeeCount: next?.booked ?? 0 };
            }),
        });
    });

    /** Próximas fechas de una sesión grupal (y las pasadas con gente), con sus inscritos. */
    async function panelGroupSessions(service: any, timezone: string) {
        const [bookings, manual] = await Promise.all([
            db.select().from(agendaAppointments).where(and(
                eq(agendaAppointments.serviceId, service.id),
                sql`${agendaAppointments.status} NOT IN ('cancelled','no_show')`,
            )).orderBy(asc(agendaAppointments.createdAt)),
            db.select().from(agendaGroupAttendees).where(and(
                eq(agendaGroupAttendees.sessionId, service.id),
                sql`${agendaGroupAttendees.status} <> 'cancelled'`,
            )).orderBy(asc(agendaGroupAttendees.registeredAt)),
        ]);
        const now = Date.now();
        const upcoming = sessionStarts(service, timezone, new Date(now), new Date(now + 366 * 86_400_000))
            .slice(0, service.sessionRepeatWeekly ? 6 : MAX_SESSION_DATES);
        const times = new Map<number, Date>(upcoming.map((date: Date) => [date.getTime(), date]));
        for (const item of bookings) times.set(item.startsAt.getTime(), item.startsAt);
        for (const item of manual) {
            const date = item.sessionStartsAt ?? service.startsAt;
            if (date) times.set(date.getTime(), date);
        }
        const sessions = [...times.values()].sort((x, y) => x.getTime() - y.getTime()).map((startsAt) => ({
            startsAt,
            past: startsAt.getTime() < now,
            bookings: bookings.filter((item: { startsAt: Date }) => item.startsAt.getTime() === startsAt.getTime()),
            attendees: manual.filter((item: any) => (item.sessionStartsAt ?? service.startsAt)?.getTime() === startsAt.getTime()),
        }));
        // Primero lo que viene; lo pasado queda al final.
        return [...sessions.filter((item) => !item.past), ...sessions.filter((item) => item.past).reverse()];
    }

    app.get('/services/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const service = await db.query.agendaServices.findFirst({ where: and(eq(agendaServices.id, id), eq(agendaServices.professionalId, profile.id)) });
        if (!service) return c.json({ ok: false, error: 'Servicio no encontrado' }, 404);
        const isGroup = service.kind === 'group_event';
        const attendees = isGroup
            ? await db.select().from(agendaGroupAttendees).where(eq(agendaGroupAttendees.sessionId, id)).orderBy(asc(agendaGroupAttendees.registeredAt))
            : [];
        const sessions = isGroup ? await panelGroupSessions(service, profile.timezone ?? 'America/Santiago') : [];
        const next = sessions.find((item) => !item.past);
        return c.json({ ok: true, service: { ...service, attendeeCount: next ? next.bookings.length + next.attendees.length : 0 }, attendees, sessions });
    });

    app.post('/services', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        if (!body.name) return c.json({ ok: false, error: 'El nombre es requerido' }, 400);
        const kind = typeof body.kind === 'string' && AGENDA_SERVICE_KINDS.has(body.kind) ? body.kind : 'appointment';
        const durationMinutes = typeof body.durationMinutes === 'number' ? body.durationMinutes : 60;
        if (durationMinutes < 15) return c.json({ ok: false, error: 'La duración mínima es 15 minutos.' }, 400);
        let startsAt: Date | null = null;
        let capacity: number | null = null;
        let sessionStatus: string | null = null;
        const location: string | null = typeof body.location === 'string' ? body.location.trim() || null : null;
        const meetingUrl: string | null = typeof body.meetingUrl === 'string' ? body.meetingUrl.trim() || null : null;
        const isOnline = typeof body.isOnline === 'boolean' ? body.isOnline : true;
        const isPresential = body.isPresential === true;
        if (!isOnline && !isPresential) return c.json({ ok: false, error: 'Selecciona una modalidad.' }, 400);
        let sessionDates: string[] | null = null;
        if (kind === 'group_event') {
            sessionDates = 'sessionDates' in body ? normalizeSessionDates(body.sessionDates) : null;
            if ('sessionDates' in body && !sessionDates?.length) return c.json({ ok: false, error: 'Indica al menos una fecha válida.' }, 400);
            if (!sessionDates && !body.startsAt) return c.json({ ok: false, error: 'Indica fecha y hora de inicio.' }, 400);
            startsAt = parseDateTimeInTimezone(sessionDates ? sessionDates[0]! : String(body.startsAt), profile.timezone ?? 'America/Santiago');
            if (Number.isNaN(startsAt.getTime())) return c.json({ ok: false, error: 'Fecha inválida.' }, 400);
            const cap = parseOptionalNumber(body.capacity);
            if (cap === null || cap <= 0) return c.json({ ok: false, error: 'Cupo inválido.' }, 400);
            capacity = Math.floor(cap);
            sessionStatus = 'scheduled';
            if (isPresential && !location) return c.json({ ok: false, error: 'Indica la dirección del evento.' }, 400);
        }
        const writeResult = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            if (isFreePlan(current)) {
                if (kind === 'group_event') return { denied: AGENDA_PRO_REQUIRED_MESSAGE };
                const [activeServices] = await tx
                    .select({ count: sql<number>`count(*)::int` })
                    .from(agendaServices)
                    .where(and(eq(agendaServices.professionalId, current.id), eq(agendaServices.isActive, true)));
                if (Number(activeServices?.count ?? 0) >= AGENDA_PRICING.free.activeServices) {
                    return { denied: `Gratis permite hasta ${AGENDA_PRICING.free.activeServices} servicios activos. Activa Pro para agregar más.` };
                }
            }
            const [service] = await tx.insert(agendaServices).values({
                professionalId: current.id,
                name: String(body.name),
                description: typeof body.description === 'string' ? body.description : null,
                durationMinutes,
                price: parseClpDigits(body.price as string | number | null | undefined) || null,
                currency: typeof body.currency === 'string' ? body.currency : current.currency,
                isOnline,
                isPresential,
                color: typeof body.color === 'string' ? body.color : null,
                imageUrl: typeof body.imageUrl === 'string' && body.imageUrl.trim() ? body.imageUrl.trim() : null,
                position: typeof body.position === 'number' ? body.position : 0,
                preconsultFields: normalizePreconsultFields(body.preconsultFields, randomUUID),
                consentText: normalizeConsentText(body.consentText),
                sessionDates,
                sessionRepeatWeekly: kind === 'group_event' && body.sessionRepeatWeekly === true,
                kind,
                capacity,
                startsAt,
                location,
                meetingUrl,
                sessionStatus,
            }).returning();
            return { service };
        });
        if (!writeResult) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if ('denied' in writeResult) return c.json({ ok: false, error: writeResult.denied }, 403);
        const service = writeResult.service;
        await logAudit({ professionalId: profile.id, userId: user.id, entityType: 'service', entityId: service.id, action: 'create', metadata: { name: service.name, kind: service.kind }, ctx: c });
        return c.json({ ok: true, service });
    });

    app.put('/services/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const writeResult = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [existing] = await tx.select().from(agendaServices)
                .where(and(eq(agendaServices.id, id), eq(agendaServices.professionalId, current.id)))
                .limit(1)
                .for('update');
            if (!existing) return { missing: true as const };

            const patch: Record<string, unknown> = { updatedAt: new Date() };
            for (const key of ['name', 'description', 'durationMinutes', 'price', 'currency', 'isOnline', 'isPresential', 'color', 'position', 'isActive', 'capacity', 'location', 'meetingUrl', 'sessionStatus'] as const) {
                if (!(key in body)) continue;
                if (key === 'isOnline' || key === 'isPresential' || key === 'isActive') {
                    patch[key] = body[key] === true;
                } else if (key === 'price') {
                    const digits = parseClpDigits(body[key] as string | number | null | undefined);
                    patch[key] = digits || null;
                } else {
                    patch[key] = body[key] === '' ? null : body[key];
                }
            }
            if (typeof body.kind === 'string' && AGENDA_SERVICE_KINDS.has(body.kind)) patch.kind = body.kind;
            const nextKind = typeof patch.kind === 'string' ? patch.kind : (existing.kind ?? 'appointment');
            const nextIsActive = 'isActive' in patch ? patch.isActive === true : existing.isActive !== false;
            if (isFreePlan(current)) {
                if (nextKind === 'group_event') return { denied: AGENDA_PRO_REQUIRED_MESSAGE };
                if (nextIsActive && existing.isActive === false) {
                    const [activeServices] = await tx
                        .select({ count: sql<number>`count(*)::int` })
                        .from(agendaServices)
                        .where(and(eq(agendaServices.professionalId, current.id), eq(agendaServices.isActive, true)));
                    if (Number(activeServices?.count ?? 0) >= AGENDA_PRICING.free.activeServices) {
                        return { denied: `Gratis permite hasta ${AGENDA_PRICING.free.activeServices} servicios activos. Activa Pro para reactivar este servicio.` };
                    }
                }
            }
            if ('startsAt' in body) {
                if (!body.startsAt) patch.startsAt = null;
                else {
                    const d = new Date(String(body.startsAt));
                    if (Number.isNaN(d.getTime())) return { error: 'Fecha inválida.', status: 400 };
                    patch.startsAt = d;
                }
            }
            if ('sessionDates' in body && nextKind === 'group_event') {
                const dates = normalizeSessionDates(body.sessionDates);
                if (!dates?.length) return { error: 'Indica al menos una fecha válida.', status: 400 };
                patch.sessionDates = dates;
                patch.startsAt = parseDateTimeInTimezone(dates[0]!, current.timezone ?? 'America/Santiago');
            }
            if ('sessionRepeatWeekly' in body) patch.sessionRepeatWeekly = body.sessionRepeatWeekly === true;
            const imageChanged = 'imageUrl' in body;
            const nextImageUrl = imageChanged
                ? (typeof body.imageUrl === 'string' && body.imageUrl.trim() ? body.imageUrl.trim() : null)
                : existing.imageUrl;
            if (imageChanged) patch.imageUrl = nextImageUrl;
            if ('preconsultFields' in body) {
                patch.preconsultFields = normalizePreconsultFields(body.preconsultFields, randomUUID);
            }
            if ('consentText' in body) {
                patch.consentText = normalizeConsentText(body.consentText);
            }
            const nextOnline = 'isOnline' in patch ? patch.isOnline === true : existing.isOnline !== false;
            const nextPresential = 'isPresential' in patch ? patch.isPresential === true : existing.isPresential === true;
            if (!nextOnline && !nextPresential) return { error: 'Selecciona al menos una modalidad.', status: 400 };
            const nextLocation = 'location' in patch ? patch.location : existing.location;
            if (nextKind === 'group_event' && nextPresential && !nextLocation) {
                return { error: 'Indica la dirección del evento.', status: 400 };
            }
            const nextDuration = 'durationMinutes' in patch ? Number(patch.durationMinutes) : existing.durationMinutes;
            if (Number.isFinite(nextDuration) && nextDuration < 15) {
                return { error: 'La duración mínima es 15 minutos.', status: 400 };
            }
            const [updated] = await tx.update(agendaServices).set(patch)
                .where(and(eq(agendaServices.id, id), eq(agendaServices.professionalId, current.id)))
                .returning();
            return {
                updated: updated ?? null,
                previousImageUrl: imageChanged ? existing.imageUrl : null,
                nextImageUrl: imageChanged ? nextImageUrl : null,
            };
        });
        if (!writeResult) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if ('denied' in writeResult) return c.json({ ok: false, error: writeResult.denied }, 403);
        if ('error' in writeResult) return c.json({ ok: false, error: writeResult.error }, writeResult.status as 400);
        if ('missing' in writeResult) return c.json({ ok: false, error: 'Servicio no encontrado' }, 404);
        if (!writeResult.updated) return c.json({ ok: false, error: 'Servicio no encontrado' }, 404);
        if (writeResult.previousImageUrl !== null) {
            await cleanupReplacedMediaUrl(writeResult.previousImageUrl, writeResult.nextImageUrl);
        }
        const updated = writeResult.updated;
        await logAudit({ professionalId: profile.id, userId: user.id, entityType: 'service', entityId: updated.id, action: 'update', metadata: { fields: Object.keys(body) }, ctx: c });
        return c.json({ ok: true, service: updated });
    });

    app.delete('/services/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [updated] = await tx.update(agendaServices)
                .set({ isActive: false, updatedAt: new Date() })
                .where(and(eq(agendaServices.id, id), eq(agendaServices.professionalId, current.id)))
                .returning({ id: agendaServices.id });
            return Boolean(updated);
        });
        if (result === null) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (!result) return c.json({ ok: false, error: 'Servicio no encontrado' }, 404);
        await logAudit({ professionalId: profile.id, userId: user.id, entityType: 'service', entityId: id, action: 'delete', ctx: c });
        return c.json({ ok: true });
    });

    // ── Availability ──────────────────────────────────────────────────────────
    app.post('/availability/rules', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await ensureAgendaProfile(user);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const rule = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [created] = await tx.insert(agendaAvailabilityRules).values({
                professionalId: current.id,
                dayOfWeek: Number(body.dayOfWeek),
                startTime: String(body.startTime ?? '09:00'),
                endTime: String(body.endTime ?? '18:00'),
                breakStart: typeof body.breakStart === 'string' ? body.breakStart : null,
                breakEnd: typeof body.breakEnd === 'string' ? body.breakEnd : null,
                isActive: body.isActive !== false,
                modality: ruleModality(body.modality),
            }).returning();
            return created;
        });
        if (!rule) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        return c.json({ ok: true, rule });
    });

    app.put('/availability/rules/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await ensureAgendaProfile(user);
        const id = c.req.param('id') ?? '';
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const patch: Record<string, unknown> = { updatedAt: new Date() };
        for (const key of ['dayOfWeek','startTime','endTime','breakStart','breakEnd','isActive'] as const) { if (key in body) patch[key] = body[key] === '' ? null : body[key]; }
        if ('modality' in body) patch.modality = ruleModality(body.modality);
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [updated] = await tx.update(agendaAvailabilityRules).set(patch).where(and(
                eq(agendaAvailabilityRules.id, id),
                eq(agendaAvailabilityRules.professionalId, current.id),
            )).returning();
            return { rule: updated ?? null };
        });
        if (result === null) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (!result.rule) return c.json({ ok: false, error: 'Regla no encontrada' }, 404);
        return c.json({ ok: true, rule: result.rule });
    });

    app.delete('/availability/rules/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await ensureAgendaProfile(user);
        const id = c.req.param('id') ?? '';
        const deleted = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            await tx.delete(agendaAvailabilityRules).where(and(
                eq(agendaAvailabilityRules.id, id),
                eq(agendaAvailabilityRules.professionalId, current.id),
            ));
            return true;
        });
        if (deleted === null) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        return c.json({ ok: true });
    });

    app.post('/availability/blocked-slots', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await ensureAgendaProfile(user);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const profileTz = profile.timezone ?? 'America/Santiago';
        const blockStart = parseDateTimeInTimezone(String(body.startsAt), profileTz);
        const blockEnd = parseDateTimeInTimezone(String(body.endsAt), profileTz);
        if (Number.isNaN(blockStart.getTime()) || Number.isNaN(blockEnd.getTime())) {
            return c.json({ ok: false, error: 'Fecha u hora inválida.' }, 400);
        }
        if (blockEnd.getTime() <= blockStart.getTime()) {
            return c.json({ ok: false, error: 'La hora de término debe ser después de la de inicio.' }, 400);
        }
        const slot = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [created] = await tx.insert(agendaBlockedSlots).values({
                professionalId: current.id,
                startsAt: blockStart,
                endsAt: blockEnd,
                reason: typeof body.reason === 'string' ? body.reason.trim().slice(0, 160) || null : null,
            }).returning();
            return created;
        });
        if (!slot) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        return c.json({ ok: true, slot });
    });

    app.delete('/availability/blocked-slots/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await ensureAgendaProfile(user);
        const id = c.req.param('id') ?? '';
        const deleted = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            await tx.delete(agendaBlockedSlots).where(and(
                eq(agendaBlockedSlots.id, id),
                eq(agendaBlockedSlots.professionalId, current.id),
            ));
            return true;
        });
        if (deleted === null) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        return c.json({ ok: true });
    });

    app.put('/availability', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await ensureAgendaProfile(user);
        const body = await c.req.json().catch(() => ({})) as {
            rules?: unknown[];
            alwaysOpen?: boolean;
            scheduleNote?: string | null;
        };
        const rulesInput = Array.isArray(body.rules) ? body.rules : [];

        const saved = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            if (typeof body.alwaysOpen === 'boolean' || body.scheduleNote !== undefined) {
                await tx.update(agendaProfessionalProfiles).set({
                    ...(typeof body.alwaysOpen === 'boolean' ? { alwaysOpen: body.alwaysOpen } : {}),
                    ...(body.scheduleNote !== undefined
                        ? { scheduleNote: typeof body.scheduleNote === 'string' && body.scheduleNote.trim()
                            ? body.scheduleNote.trim().slice(0, 255)
                            : null }
                        : {}),
                    updatedAt: new Date(),
                }).where(and(
                    eq(agendaProfessionalProfiles.id, current.id),
                    eq(agendaProfessionalProfiles.userId, user.id),
                    eq(agendaProfessionalProfiles.accountId, current.accountId),
                ));
            }

            // Quien guarda el horario sin enviar la modalidad (p. ej. el asistente de «Mi página») no la borra.
            const previousRules: Array<{ dayOfWeek: number; modality?: string | null }> = await tx.select().from(agendaAvailabilityRules)
                .where(eq(agendaAvailabilityRules.professionalId, current.id));
            const previousModality = new Map(previousRules.map((rule) => [rule.dayOfWeek, rule.modality]));
            await tx.delete(agendaAvailabilityRules).where(eq(agendaAvailabilityRules.professionalId, current.id));
            if (rulesInput.length > 0) {
                await tx.insert(agendaAvailabilityRules).values(
                    rulesInput.map((raw) => {
                        const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
                        return {
                            professionalId: current.id,
                            dayOfWeek: Number(r.dayOfWeek),
                            startTime: String(r.startTime ?? '09:00'),
                            endTime: String(r.endTime ?? '18:00'),
                            breakStart: typeof r.breakStart === 'string' ? r.breakStart : null,
                            breakEnd: typeof r.breakEnd === 'string' ? r.breakEnd : null,
                            isActive: r.isActive !== false,
                            modality: ruleModality(r.modality ?? previousModality.get(Number(r.dayOfWeek))),
                        };
                    }),
                );
            }

            const [updatedProfile] = await tx
                .select({
                    alwaysOpen: agendaProfessionalProfiles.alwaysOpen,
                    scheduleNote: agendaProfessionalProfiles.scheduleNote,
                })
                .from(agendaProfessionalProfiles)
                .where(and(
                    eq(agendaProfessionalProfiles.id, current.id),
                    eq(agendaProfessionalProfiles.userId, user.id),
                    eq(agendaProfessionalProfiles.accountId, current.accountId),
                ))
                .limit(1);
            const rules = await tx
                .select()
                .from(agendaAvailabilityRules)
                .where(eq(agendaAvailabilityRules.professionalId, current.id))
                .orderBy(asc(agendaAvailabilityRules.dayOfWeek));
            return { updatedProfile, rules };
        });
        if (!saved) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        return c.json({
            ok: true,
            rules: saved.rules,
            alwaysOpen: Boolean(saved.updatedProfile?.alwaysOpen),
            scheduleNote: saved.updatedProfile?.scheduleNote ?? null,
        });
    });

    app.get('/availability', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: true, rules: [], blockedSlots: [], alwaysOpen: false, scheduleNote: null });
        const [rules, blockedSlots] = await Promise.all([
            db.select().from(agendaAvailabilityRules).where(eq(agendaAvailabilityRules.professionalId, profile.id)).orderBy(asc(agendaAvailabilityRules.dayOfWeek)),
            db.select().from(agendaBlockedSlots).where(and(eq(agendaBlockedSlots.professionalId, profile.id), gte(agendaBlockedSlots.endsAt, new Date()))).orderBy(asc(agendaBlockedSlots.startsAt)),
        ]);
        return c.json({
            ok: true,
            rules,
            blockedSlots,
            alwaysOpen: Boolean(profile.alwaysOpen),
            scheduleNote: profile.scheduleNote ?? null,
        });
    });

    // ── Locations ─────────────────────────────────────────────────────────────
    app.get('/locations', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: true, locations: [] });
        const locations = await db.select().from(agendaLocations).where(eq(agendaLocations.professionalId, profile.id)).orderBy(desc(agendaLocations.isDefault), asc(agendaLocations.position), asc(agendaLocations.createdAt));
        return c.json({ ok: true, locations });
    });

    app.post('/locations', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        const addressLine = typeof body.addressLine === 'string' ? body.addressLine.trim() : '';
        if (!name) return c.json({ ok: false, error: 'El nombre de la consulta es requerido.' }, 400);
        if (!addressLine) return c.json({ ok: false, error: 'La dirección es requerida.' }, 400);
        const isDefault = body.isDefault === true;
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            if (isFreePlan(current) && body.isActive !== false) {
                const [activeLocations] = await tx
                    .select({ count: sql<number>`count(*)::int` })
                    .from(agendaLocations)
                    .where(and(eq(agendaLocations.professionalId, current.id), eq(agendaLocations.isActive, true)));
                if (Number(activeLocations?.count ?? 0) >= AGENDA_PRICING.free.activeLocations) {
                    return { limitReached: true as const };
                }
            }
            if (isDefault) {
                await tx.update(agendaLocations).set({ isDefault: false, updatedAt: new Date() })
                    .where(eq(agendaLocations.professionalId, current.id));
            }
            const [location] = await tx.insert(agendaLocations).values({
                professionalId: current.id,
                name,
                addressLine,
                city: typeof body.city === 'string' ? body.city : null,
                region: typeof body.region === 'string' ? body.region : null,
                notes: typeof body.notes === 'string' ? body.notes : null,
                googleMapsUrl: typeof body.googleMapsUrl === 'string' ? body.googleMapsUrl : null,
                isDefault,
                isActive: body.isActive !== false,
            }).returning();
            return { limitReached: false as const, location };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (result.limitReached) {
            return c.json({ ok: false, error: `Gratis permite ${AGENDA_PRICING.free.activeLocations} ubicación. Activa Pro para agregar otra.` }, 403);
        }
        return c.json({ ok: true, location: result.location });
    });

    app.put('/locations/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const patch: Record<string, unknown> = { updatedAt: new Date() };
        if (typeof body.name === 'string') { const n = body.name.trim(); if (!n) return c.json({ ok: false, error: 'El nombre de la consulta es requerido.' }, 400); patch.name = n; }
        if (typeof body.addressLine === 'string') { const a = body.addressLine.trim(); if (!a) return c.json({ ok: false, error: 'La dirección es requerida.' }, 400); patch.addressLine = a; }
        for (const key of ['city','region','notes','googleMapsUrl'] as const) { if (key in body) patch[key] = body[key] === '' ? null : body[key]; }
        if ('isActive' in body) patch.isActive = body.isActive !== false;
        if (body.isDefault === true) patch.isDefault = true; else if (body.isDefault === false) patch.isDefault = false;
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [existing] = await tx.select().from(agendaLocations)
                .where(and(eq(agendaLocations.id, id), eq(agendaLocations.professionalId, current.id)))
                .limit(1);
            if (!existing) return { kind: 'missing' as const };
            if (isFreePlan(current) && patch.isActive === true && existing.isActive === false) {
                const [activeLocations] = await tx
                    .select({ count: sql<number>`count(*)::int` })
                    .from(agendaLocations)
                    .where(and(eq(agendaLocations.professionalId, current.id), eq(agendaLocations.isActive, true)));
                if (Number(activeLocations?.count ?? 0) >= AGENDA_PRICING.free.activeLocations) {
                    return { kind: 'limit' as const };
                }
            }
            if (body.isDefault === true) {
                await tx.update(agendaLocations).set({ isDefault: false, updatedAt: new Date() })
                    .where(and(eq(agendaLocations.professionalId, current.id), sql`${agendaLocations.id} <> ${id}`));
            }
            const [updated] = await tx.update(agendaLocations).set(patch).where(and(
                eq(agendaLocations.id, id),
                eq(agendaLocations.professionalId, current.id),
            )).returning();
            return updated ? { kind: 'updated' as const, location: updated } : { kind: 'missing' as const };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (result.kind === 'missing') return c.json({ ok: false, error: 'Consulta no encontrada.' }, 404);
        if (result.kind === 'limit') {
            return c.json({ ok: false, error: `Gratis permite ${AGENDA_PRICING.free.activeLocations} ubicación. Activa Pro para reactivar esta ubicación.` }, 403);
        }
        return c.json({ ok: true, location: result.location });
    });

    app.delete('/locations/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const deleted = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            await tx.delete(agendaLocations).where(and(
                eq(agendaLocations.id, id),
                eq(agendaLocations.professionalId, current.id),
            ));
            return true;
        });
        if (deleted === null) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        return c.json({ ok: true });
    });

    // ── Waitlist ──────────────────────────────────────────────────────────────
    /** Normaliza los campos de una entrada de la lista de espera; solo devuelve los enviados. */
    const readWaitlistFields = async (body: Record<string, unknown>, professionalId: string, partial: boolean): Promise<{ ok: true; fields: Record<string, unknown> } | { ok: false; error: string }> => {
        const fields: Record<string, unknown> = {};
        if ('clientName' in body || !partial) {
            const name = typeof body.clientName === 'string' ? body.clientName.trim().slice(0, 160) : '';
            if (!name) return { ok: false, error: 'Indica el nombre de la persona.' };
            fields.clientName = name;
        }
        if ('clientPhone' in body) {
            fields.clientPhone = typeof body.clientPhone === 'string' && body.clientPhone.trim() ? body.clientPhone.trim().slice(0, 30) : null;
        }
        if ('clientId' in body) {
            const value = body.clientId;
            if (value === null || value === '') fields.clientId = null;
            else {
                if (typeof value !== 'string' || !/^[0-9a-f-]{36}$/i.test(value)) return { ok: false, error: 'Cliente no válido.' };
                const client = await db.query.agendaClients.findFirst({ where: and(eq(agendaClients.id, value), eq(agendaClients.professionalId, professionalId)), columns: { id: true } });
                if (!client) return { ok: false, error: 'Cliente no encontrado.' };
                fields.clientId = value;
            }
        }
        if ('serviceId' in body) {
            const value = body.serviceId;
            if (value === null || value === '') fields.serviceId = null;
            else {
                if (typeof value !== 'string' || !(await areProfileAppointmentServices(professionalId, [value]))) return { ok: false, error: 'Servicio no válido.' };
                fields.serviceId = value;
            }
        }
        if ('preferredDays' in body) {
            if (!Array.isArray(body.preferredDays)) return { ok: false, error: 'Días preferidos no válidos.' };
            const days = [...new Set(body.preferredDays.map(Number))].filter((day) => Number.isInteger(day) && day >= 0 && day <= 6).sort();
            fields.preferredDays = days;
        }
        if ('preferredTime' in body) {
            if (!(WAITLIST_PREFERRED_TIMES as readonly unknown[]).includes(body.preferredTime)) return { ok: false, error: 'Horario preferido no válido.' };
            fields.preferredTime = body.preferredTime;
        }
        if ('notes' in body) {
            fields.notes = typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim().slice(0, 280) : null;
        }
        if ('status' in body) {
            if (!(WAITLIST_STATUSES as readonly unknown[]).includes(body.status)) return { ok: false, error: 'Estado no válido.' };
            fields.status = body.status;
            if (body.status === 'contacted') fields.contactedAt = new Date();
        }
        return { ok: true, fields };
    };

    app.get('/waitlist', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: true, entries: [] });
        const entries = await db.select().from(agendaWaitlistEntries)
            .where(and(eq(agendaWaitlistEntries.professionalId, profile.id), inArray(agendaWaitlistEntries.status, ['waiting', 'contacted'])))
            .orderBy(asc(agendaWaitlistEntries.createdAt));
        return c.json({ ok: true, entries });
    });

    app.post('/waitlist', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const parsed = await readWaitlistFields({ ...body, status: 'waiting' }, profile.id, false);
        if (!parsed.ok) return c.json({ ok: false, error: parsed.error }, 400);
        const entry = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [created] = await tx.insert(agendaWaitlistEntries).values({ ...parsed.fields, professionalId: current.id, createdAt: new Date(), updatedAt: new Date() } as any).returning();
            return created;
        });
        if (!entry) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        return c.json({ ok: true, entry });
    });

    app.patch('/waitlist/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const parsed = await readWaitlistFields(body, profile.id, true);
        if (!parsed.ok) return c.json({ ok: false, error: parsed.error }, 400);
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [updated] = await tx.update(agendaWaitlistEntries).set({ ...parsed.fields, updatedAt: new Date() }).where(and(
                eq(agendaWaitlistEntries.id, id),
                eq(agendaWaitlistEntries.professionalId, current.id),
            )).returning();
            return { entry: updated ?? null };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (!result.entry) return c.json({ ok: false, error: 'No encontramos a esa persona en la lista de espera.' }, 404);
        return c.json({ ok: true, entry: result.entry });
    });

    app.delete('/waitlist/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const deleted = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const rows = await tx.delete(agendaWaitlistEntries).where(and(
                eq(agendaWaitlistEntries.id, id),
                eq(agendaWaitlistEntries.professionalId, current.id),
            )).returning({ id: agendaWaitlistEntries.id });
            return rows.length;
        });
        if (deleted === null) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        return c.json({ ok: true });
    });

    // ── Clients ───────────────────────────────────────────────────────────────
    /** Valida «¿Cómo llegó?», quién lo recomendó y la previsión; solo devuelve los campos enviados. */
    const readClientOriginFields = async (body: Record<string, unknown>, professionalId: string): Promise<{ ok: true; fields: Record<string, unknown> } | { ok: false; error: string }> => {
        const fields: Record<string, unknown> = {};
        if ('acquisitionSource' in body) {
            const value = body.acquisitionSource;
            if (value === null || value === '') fields.acquisitionSource = null;
            else if (typeof value === 'string' && (AGENDA_ACQUISITION_SOURCES as readonly string[]).includes(value)) fields.acquisitionSource = value;
            else return { ok: false, error: 'Origen del cliente no válido.' };
        }
        if ('healthInsurance' in body) {
            const value = body.healthInsurance;
            if (value === null || value === '') fields.healthInsurance = null;
            else if (typeof value === 'string' && (AGENDA_HEALTH_INSURANCES as readonly string[]).includes(value)) fields.healthInsurance = value;
            else return { ok: false, error: 'Previsión no válida.' };
        }
        if ('advancePayment' in body) {
            const value = parseClientAdvancePayment(body.advancePayment);
            if (value === undefined) return { ok: false, error: 'Opción de pago anticipado no válida.' };
            fields.advancePayment = value;
        }
        if ('referredByClientId' in body) {
            const value = body.referredByClientId;
            if (value === null || value === '') fields.referredByClientId = null;
            else {
                if (typeof value !== 'string' || !/^[0-9a-f-]{36}$/i.test(value)) return { ok: false, error: 'Cliente que recomendó no válido.' };
                const referrer = await db.query.agendaClients.findFirst({ where: and(eq(agendaClients.id, value), eq(agendaClients.professionalId, professionalId)), columns: { id: true } });
                if (!referrer) return { ok: false, error: 'Cliente que recomendó no encontrado.' };
                fields.referredByClientId = value;
            }
        }
        return { ok: true, fields };
    };

    app.get('/clients', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: true, clients: [] });
        const clients = await db.select().from(agendaClients).where(eq(agendaClients.professionalId, profile.id)).orderBy(asc(agendaClients.firstName), asc(agendaClients.lastName));
        const clientIds = clients.map((c: any) => c.id);
        const tagsByClient: Record<string, string[]> = {};
        if (clientIds.length > 0) {
            const rows = await db.select({ clientId: agendaClientTagAssignments.clientId, tagId: agendaClientTagAssignments.tagId }).from(agendaClientTagAssignments).where(inArray(agendaClientTagAssignments.clientId, clientIds));
            for (const r of rows) { (tagsByClient[r.clientId] ??= []).push(r.tagId); }
        }
        // Datos para los filtros rápidos: próxima cita, última atención, pagos pendientes y packs activos.
        // Las horas se guardan en UTC sin zona; se comparan contra «ahora» en UTC y se devuelven en ISO.
        const statsByClient = new Map<string, { nextAppointmentAt: string | null; lastVisitAt: string | null; pendingPayments: number }>();
        const activePacksByClient = new Map<string, number>();
        if (clientIds.length > 0) {
            const nowUtc = sql`(now() at time zone 'UTC')`;
            const iso = (expr: unknown) => sql<string | null>`to_char(${expr}, 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;
            const statRows = await db.select({
                clientId: agendaAppointments.clientId,
                nextAppointmentAt: iso(sql`min(${agendaAppointments.startsAt}) filter (where ${agendaAppointments.status} in ('pending', 'confirmed') and ${agendaAppointments.startsAt} > ${nowUtc})`),
                lastVisitAt: iso(sql`max(${agendaAppointments.startsAt}) filter (where ${agendaAppointments.status} = 'completed' and ${agendaAppointments.startsAt} <= ${nowUtc})`),
                pendingPayments: sql<number>`(count(*) filter (where ${agendaAppointments.paymentStatus} = 'pending' and ${agendaAppointments.status} <> 'cancelled'))::int`,
            }).from(agendaAppointments)
                .where(and(eq(agendaAppointments.professionalId, profile.id), inArray(agendaAppointments.clientId, clientIds)))
                .groupBy(agendaAppointments.clientId);
            for (const row of statRows) {
                if (row.clientId) statsByClient.set(row.clientId, { nextAppointmentAt: row.nextAppointmentAt, lastVisitAt: row.lastVisitAt, pendingPayments: Number(row.pendingPayments) || 0 });
            }
            const packRows = await db.select({
                clientId: agendaClientPacks.clientId,
                count: sql<number>`count(*)::int`,
            }).from(agendaClientPacks)
                .where(and(
                    eq(agendaClientPacks.professionalId, profile.id),
                    eq(agendaClientPacks.status, 'active'),
                    sql`${agendaClientPacks.sessionsUsed} < ${agendaClientPacks.sessionsTotal}`,
                    sql`(${agendaClientPacks.expiresAt} is null or ${agendaClientPacks.expiresAt} > ${nowUtc})`,
                ))
                .groupBy(agendaClientPacks.clientId);
            for (const row of packRows) activePacksByClient.set(row.clientId, Number(row.count) || 0);
        }
        return c.json({ ok: true, clients: clients.map((cl: any) => ({
            ...cl,
            tagIds: tagsByClient[cl.id] ?? [],
            nextAppointmentAt: statsByClient.get(cl.id)?.nextAppointmentAt ?? null,
            lastVisitAt: statsByClient.get(cl.id)?.lastVisitAt ?? null,
            pendingPayments: statsByClient.get(cl.id)?.pendingPayments ?? 0,
            activePacks: activePacksByClient.get(cl.id) ?? 0,
        })) });
    });

    app.post('/clients', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        if (isFreePlan(profile)) { const limitError = await checkClientLimit(profile.id); if (limitError) return c.json({ ok: false, error: limitError }, 403); }
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        if (!body.firstName) return c.json({ ok: false, error: 'El nombre es requerido' }, 400);
        const origin = await readClientOriginFields(body, profile.id);
        if (!origin.ok) return c.json({ ok: false, error: origin.error }, 400);
        const client = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [created] = await tx.insert(agendaClients).values({
                professionalId: current.id,
                firstName: String(body.firstName),
                lastName: typeof body.lastName === 'string' ? body.lastName || null : null,
                email: typeof body.email === 'string' ? body.email || null : null,
                phone: typeof body.phone === 'string' ? body.phone || null : null,
                whatsapp: typeof body.whatsapp === 'string' ? body.whatsapp || null : null,
                rut: typeof body.rut === 'string' ? body.rut || null : null,
                dateOfBirth: typeof body.dateOfBirth === 'string' ? body.dateOfBirth || null : null,
                gender: typeof body.gender === 'string' ? body.gender || null : null,
                occupation: typeof body.occupation === 'string' ? body.occupation || null : null,
                city: typeof body.city === 'string' ? body.city || null : null,
                referredBy: typeof body.referredBy === 'string' ? body.referredBy || null : null,
                internalNotes: typeof body.internalNotes === 'string' ? body.internalNotes || null : null,
                ...origin.fields,
            }).returning();
            return created;
        });
        if (!client) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        emitTimelineEvent(db, timelineEvents, {
            type: 'relationship.created',
            business: agendaBusiness(profile.id),
            person: agendaClientPerson(client.id),
            subject: { kind: 'agenda_client', id: client.id },
            actor: 'professional',
            payload: { source: 'manual' },
        });
        return c.json({ ok: true, client });
    });

    // ── Publicidad en Instagram y Facebook (Simple publica por el profesional) ─────────
    async function agendaAdsTarget(profile: any) {
        const appUrl = asString(process.env.AGENDA_APP_URL) || 'https://simpleagenda.app';
        return {
            vertical: 'agenda' as const,
            targetType: 'agenda_profile' as const,
            targetId: profile.id as string,
            label: String(profile.displayName || profile.slug).slice(0, 160),
            destinationUrl: `${appUrl.replace(/\/$/, '')}/${profile.slug}`,
            imageUrl: (profile.coverUrl || profile.avatarUrl || null) as string | null,
            callToAction: 'BOOK_NOW' as const,
            city: (profile.city ?? null) as string | null,
            servesPresential: Boolean(profile.servesPresential),
            profession: (profile.profession ?? null) as string | null,
        };
    }

    /** Pro, Pro+ o Negocios pagado: tarifa de servicio reducida. */
    async function agendaAdsPaidPlan(profile: any): Promise<boolean> {
        const { isAgendaProActive } = await import('./plan-limits.js');
        if (isAgendaProActive(profile)) return true;
        if (typeof profile.accountId !== 'string') return false;
        const { findAccountBusinessSubscription } = await import('./business-upgrade.js');
        return Boolean(await findAccountBusinessSubscription(profile.accountId).catch(() => null));
    }

    /** Crear anuncios es de Pro y Negocios pagados (la prueba no basta). Quien tiene saldo ya pagado puede usarlo. */
    async function agendaAdsAllowed(profile: any, userId: string): Promise<boolean> {
        if (await agendaAdsPaidPlan(profile)) return true;
        const { getMetaAdCreditBalance } = await import('../meta-ads/service.js');
        return (await getMetaAdCreditBalance(userId)) > 0;
    }

    async function agendaAdsServices(profileId: string) {
        return db.select({ id: agendaServices.id, name: agendaServices.name, description: agendaServices.description, price: agendaServices.price })
            .from(agendaServices)
            .where(and(eq(agendaServices.professionalId, profileId), eq(agendaServices.isActive, true), eq(agendaServices.kind, 'appointment')))
            .orderBy(asc(agendaServices.position));
    }

    function serializeMetaAdCampaign(row: any, results?: { bookings: number; amountClp: number }) {
        return {
            id: row.id,
            status: row.status,
            paymentStatus: row.paymentStatus,
            headline: row.headline,
            primaryText: row.primaryText,
            imageUrl: row.imageUrl,
            geo: row.geo,
            dailyBudgetClp: row.dailyBudgetClp,
            durationDays: row.durationDays,
            budgetClp: row.budgetClp,
            feeClp: row.feeClp,
            chargeClp: row.chargeClp,
            feePercent: row.feePercent ?? null,
            vatClp: row.vatClp ?? 0,
            vatPercent: row.vatPercent ?? null,
            creditAppliedClp: row.creditAppliedClp ?? 0,
            serviceId: row.serviceId ?? null,
            offerPercent: row.offerPercent ?? null,
            channels: row.channels ?? ['meta'],
            waitingGoogleAccount: row.channelStats?.google?.status === 'waiting_account',
            channelResults: (row.channels ?? ['meta']).map((channel: 'meta' | 'google') => ({
                channel,
                status: row.channelStats?.[channel]?.status ?? null,
                spendClp: row.channelStats?.[channel]?.spendClp ?? 0,
                impressions: row.channelStats?.[channel]?.impressions ?? 0,
                clicks: row.channelStats?.[channel]?.clicks ?? 0,
            })),
            startAt: row.startAt?.toISOString?.() ?? null,
            endAt: row.endAt?.toISOString?.() ?? null,
            spendClp: row.spendClp,
            impressions: row.impressions,
            clicks: row.clicks,
            bookings: results?.bookings ?? 0,
            bookedAmountClp: results?.amountClp ?? 0,
            lastError: row.status === 'failed' || row.status === 'rejected' ? row.lastError : null,
            createdAt: row.createdAt?.toISOString?.() ?? null,
        };
    }

    app.get('/meta-ads', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const ads = await import('../meta-ads/service.js');
        const pricing = await import('../meta-ads/pricing.js');
        const rows = await ads.listMetaAdCampaigns({ vertical: 'agenda', targetId: profile.id });
        const results = await ads.countAgendaBookingsByCampaign(rows.map((row) => row.id));
        const paidPlan = await agendaAdsPaidPlan(profile);
        const services = await agendaAdsServices(profile.id);
        return c.json({
            ok: true,
            configured: ads.isMetaAdsConfigured(),
            googleConfigured: ads.isGoogleAdsConfigured(),
            canPromote: Boolean(profile.isPublished),
            canAdvertise: await agendaAdsAllowed(profile, user.id),
            profile: {
                displayName: profile.displayName,
                slug: profile.slug,
                city: profile.city,
                profession: profile.profession ?? null,
                adInterests: (await import('../meta-ads/rubro-interests.js')).metaInterestsForProfession(profile.profession),
                servesPresential: profile.servesPresential,
                servesOnline: profile.servesOnline,
                imageUrl: profile.coverUrl || profile.avatarUrl || null,
            },
            pricing: {
                minDailyClp: pricing.META_ADS_MIN_DAILY_CLP,
                maxDailyClp: pricing.META_ADS_MAX_DAILY_CLP,
                minDays: pricing.META_ADS_MIN_DAYS,
                maxDays: pricing.META_ADS_MAX_DAYS,
                feePercent: pricing.metaAdsFeePercent(process.env, paidPlan),
                freePlanFeePercent: pricing.metaAdsFeePercent(process.env, false),
                paidPlanFeePercent: pricing.metaAdsFeePercent(process.env, true),
                vatPercent: pricing.metaAdsVatPercent(),
                paidPlan,
                offerOptions: [...ads.META_AD_OFFER_OPTIONS],
            },
            creditBalanceClp: await ads.getMetaAdCreditBalance(user.id),
            creditReservedClp: await ads.getReservedMetaAdCredit(user.id),
            services: services.map((item: any) => ({ id: item.id, name: item.name, price: item.price ? Number(item.price) : null })),
            campaigns: rows.filter((row) => row.status !== 'draft' && !(row.status === 'cancelled' && row.paymentStatus !== 'paid')).map((row) => serializeMetaAdCampaign(row, results.get(row.id))),
        });
    });

    app.post('/meta-ads/suggest-copy', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        if (!await agendaAdsAllowed(profile, user.id)) return c.json({ ok: false, error: 'La publicidad está disponible en los planes Pro y Negocios.' }, 403);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const services = await agendaAdsServices(profile.id);
        const service = services.find((item: any) => item.id === body.serviceId) ?? services[0] ?? null;
        const price = service?.price && Number(service.price) > 0
            ? new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(Number(service.price))
            : null;
        const { generateMetaAdCopy } = await import('../meta-ads/copy.js');
        const copy = await generateMetaAdCopy({
            vertical: 'agenda',
            name: String(profile.displayName || profile.slug),
            activity: profile.profession ?? null,
            city: profile.city ?? null,
            modality: [profile.servesOnline ? 'online' : null, profile.servesPresential ? 'presencial' : null].filter(Boolean) as string[],
            offer: service?.name ?? null,
            price,
            description: (service?.description || profile.headline || null) as string | null,
        });
        return c.json({ ok: true, copy, services: services.map((item: any) => ({ id: item.id, name: item.name })) });
    });

    app.post('/meta-ads/campaigns', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        if (!profile.isPublished) return c.json({ ok: false, error: 'Publica tu página antes de promocionarla.' }, 409);
        if (!await agendaAdsAllowed(profile, user.id)) return c.json({ ok: false, error: 'La publicidad está disponible en los planes Pro y Negocios. No se hizo ningún cobro.' }, 403);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const { createMetaAdDraft, areAdChannelsConfigured } = await import('../meta-ads/service.js');
        const { normalizeAdChannels } = await import('../meta-ads/channels.js');
        const channels = normalizeAdChannels(body.channels);
        if (!areAdChannelsConfigured(channels)) return c.json({ ok: false, error: 'Ese canal todavía no está disponible. No se hizo ningún cobro.' }, 503);
        const { metaAdsFeePercent } = await import('../meta-ads/pricing.js');
        const services = await agendaAdsServices(profile.id);
        const service = typeof body.serviceId === 'string' ? services.find((item: any) => item.id === body.serviceId) ?? null : null;
        const result = await createMetaAdDraft({
            channels,
            googleAssets: await agendaGoogleAssets(profile, service?.name ?? null, body),
            feePercent: metaAdsFeePercent(process.env, await agendaAdsPaidPlan(profile)),
            service: service ? { id: service.id, name: service.name } : null,
            offerPercent: body.offerPercent,
            userId: user.id,
            accountId: typeof profile.accountId === 'string' ? profile.accountId : null,
            target: await agendaAdsTarget(profile),
            headline: typeof body.headline === 'string' ? body.headline : '',
            primaryText: typeof body.primaryText === 'string' ? body.primaryText : '',
            dailyBudgetClp: body.dailyBudgetClp,
            durationDays: body.durationDays,
            audience: body.audience,
            imageUrl: typeof body.imageUrl === 'string' && body.imageUrl.trim() ? body.imageUrl.trim() : null,
        });
        if (!result.ok) return c.json({ ok: false, error: result.error }, 400);
        return c.json({ ok: true, campaign: serializeMetaAdCampaign(result.campaign) });
    });

    async function agendaGoogleAssets(profile: any, serviceName: string | null, body: Record<string, unknown>) {
        const { buildGoogleAssets } = await import('../meta-ads/google-client.js');
        const { normalizeMetaAdOffer } = await import('../meta-ads/service.js');
        return buildGoogleAssets({
            name: String(profile.displayName || profile.slug),
            activity: profile.profession ?? null,
            city: profile.city ?? null,
            service: serviceName,
            online: Boolean(profile.servesOnline),
            primaryText: typeof body.primaryText === 'string' ? body.primaryText : '',
            offerPercent: normalizeMetaAdOffer(body.offerPercent),
        });
    }

    // Lo mismo que se publicará en Google: títulos, descripciones y búsquedas.
    app.post('/meta-ads/google-preview', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const services = await agendaAdsServices(profile.id);
        const service = services.find((item: any) => item.id === body.serviceId) ?? null;
        return c.json({ ok: true, assets: await agendaGoogleAssets(profile, service?.name ?? null, body) });
    });

    app.post('/meta-ads/estimate', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const { readMetaAdsConfig, estimateMetaDelivery } = await import('../meta-ads/graph-client.js');
        const config = readMetaAdsConfig();
        if (!config) return c.json({ ok: true, estimate: null });
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const { normalizeMetaAudience, withRubroInterests } = await import('../meta-ads/service.js');
        const { validateMetaAdsBudget } = await import('../meta-ads/pricing.js');
        const budget = validateMetaAdsBudget(body.dailyBudgetClp, 7);
        if (!budget.ok) return c.json({ ok: false, error: budget.error }, 400);
        try {
            const estimate = await estimateMetaDelivery(config, withRubroInterests(normalizeMetaAudience(body.audience, profile.city ?? null), profile.profession), budget.daily);
            return c.json({ ok: true, estimate });
        } catch (error) {
            console.warn('[meta-ads] estimate error', error instanceof Error ? error.message : error);
            return c.json({ ok: true, estimate: null });
        }
    });

    app.get('/meta-ads/billing', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const { getMetaAdBilling } = await import('../meta-ads/billing.js');
        return c.json({ ok: true, ...await getMetaAdBilling(user.id, 'agenda') });
    });

    // Solo avisa al operador: la devolución se hace a mano en Mercado Pago.
    app.post('/meta-ads/refund-request', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const { requestMetaAdRefund, listSuperadminEmails } = await import('../meta-ads/billing.js');
        const result = await requestMetaAdRefund(user.id);
        if (!result.ok) return c.json(result, 409);
        const { sendAdsRefundRequestEmail } = await import('../../lib/agenda-email.js');
        for (const email of await listSuperadminEmails()) {
            void sendAdsRefundRequestEmail(email, { customer: `${user.name ?? ''} <${user.email}>`, amountClp: result.amountClp })
                .catch((error) => console.error('[meta-ads] ALERTA: no se pudo avisar la solicitud de reembolso', user.id, error));
        }
        return c.json(result);
    });

    app.post('/meta-ads/campaigns/:id/:action', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const action = c.req.param('action');
        if (action === 'discard') {
            const { discardUnpaidMetaAdCampaign } = await import('../meta-ads/billing.js');
            const discarded = await discardUnpaidMetaAdCampaign(c.req.param('id') ?? '', { vertical: 'agenda', targetId: profile.id });
            return discarded ? c.json({ ok: true }) : c.json({ ok: false, error: 'Esa campaña ya no se puede descartar.' }, 409);
        }
        if (action !== 'pause' && action !== 'resume') return c.json({ ok: false, error: 'Acción no válida' }, 400);
        const ads = await import('../meta-ads/service.js');
        const campaign = await ads.getMetaAdCampaign(c.req.param('id') ?? '', { vertical: 'agenda', targetId: profile.id });
        if (!campaign) return c.json({ ok: false, error: 'Campaña no encontrada' }, 404);
        const result = await ads.pauseOrResumeMetaAdCampaign(campaign, action);
        if (!result.ok) return c.json({ ok: false, error: result.error }, 409);
        return c.json({ ok: true });
    });

    // Importar pacientes desde otra agenda (p. ej. el Excel de Encuadrado). No duplica a quien ya está.
    app.post('/clients/import', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const { CLIENT_IMPORT_MAX_ROWS, planClientImport } = await import('./client-import.js');
        const rows = Array.isArray(body.rows) ? body.rows.filter((row) => row && typeof row === 'object') : [];
        if (rows.length === 0) return c.json({ ok: false, error: 'El archivo no tiene pacientes.' }, 400);
        if (rows.length > CLIENT_IMPORT_MAX_ROWS) {
            return c.json({ ok: false, error: `Puedes importar hasta ${CLIENT_IMPORT_MAX_ROWS} pacientes por archivo.` }, 400);
        }
        const sourceLabels: Record<string, string> = { encuadrado: 'Encuadrado', agendapro: 'AgendaPro', doctoralia: 'Doctoralia', reservo: 'Reservo' };
        const sourceLabel = typeof body.source === 'string' && sourceLabels[body.source] ? sourceLabels[body.source]! : 'otra plataforma';
        const dryRun = body.dryRun === true;

        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const existing = await tx.select({ firstName: agendaClients.firstName, lastName: agendaClients.lastName, rut: agendaClients.rut, email: agendaClients.email, phone: agendaClients.phone })
                .from(agendaClients)
                .where(eq(agendaClients.professionalId, current.id));
            const plan = planClientImport(rows as never[], existing, sourceLabel);
            const created: Array<{ id: string }> = [];
            if (!dryRun) {
                for (let i = 0; i < plan.toCreate.length; i += 200) {
                    const chunk = plan.toCreate.slice(i, i + 200).map((values) => ({ ...values, professionalId: current.id }));
                    created.push(...await tx.insert(agendaClients).values(chunk).returning({ id: agendaClients.id }));
                }
            }
            return { plan, created };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);

        for (const client of result.created) {
            emitTimelineEvent(db, timelineEvents, {
                type: 'relationship.created',
                business: agendaBusiness(profile.id),
                person: agendaClientPerson(client.id),
                subject: { kind: 'agenda_client', id: client.id },
                actor: 'professional',
                payload: { source: 'import' },
            });
        }
        if (!dryRun) console.info(`[agenda] Clients imported: profileId=${profile.id} source=${sourceLabel} created=${result.created.length} duplicates=${result.plan.duplicates} invalid=${result.plan.invalid.length}`);
        return c.json({
            ok: true,
            dryRun,
            toCreate: result.plan.toCreate.length,
            created: result.created.length,
            duplicates: result.plan.duplicates,
            invalid: result.plan.invalid.slice(0, 50),
            invalidCount: result.plan.invalid.length,
        });
    });

    app.get('/clients/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const client = await db.query.agendaClients.findFirst({ where: and(eq(agendaClients.id, id), eq(agendaClients.professionalId, profile.id)) });
        if (!client) return c.json({ ok: false, error: 'Cliente no encontrado' }, 404);
        await logClientAccess(c, profile.id, user.id, id, 'view');
        const appointments = await db.select().from(agendaAppointments).where(and(eq(agendaAppointments.clientId, id), eq(agendaAppointments.professionalId, profile.id))).orderBy(desc(agendaAppointments.startsAt));
        const apptIds = appointments.map((a: any) => a.id);
        const sessionNotes = apptIds.length > 0 ? await db.select().from(agendaSessionNotes).where(inArray(agendaSessionNotes.appointmentId, apptIds)) : [];
        const notesByAppt: Record<string, string> = {};
        for (const n of sessionNotes) notesByAppt[n.appointmentId] = n.content;
        const tagRows = await db.select({ id: agendaClientTags.id, name: agendaClientTags.name, color: agendaClientTags.color }).from(agendaClientTagAssignments).innerJoin(agendaClientTags, eq(agendaClientTagAssignments.tagId, agendaClientTags.id)).where(and(
            eq(agendaClientTagAssignments.clientId, id),
            eq(agendaClientTags.professionalId, profile.id),
        ));
        return c.json({ ok: true, client: { ...client, tags: tagRows }, appointments: appointments.map((a: any) => ({ ...a, sessionNote: notesByAppt[a.id] ?? null })) });
    });

    app.get('/clients/:id/timeline', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const client = await db.query.agendaClients.findFirst({
            where: and(eq(agendaClients.id, id), eq(agendaClients.professionalId, profile.id)),
        });
        if (!client) return c.json({ ok: false, error: 'Cliente no encontrado' }, 404);
        const events = await db
            .select()
            .from(timelineEvents)
            .where(and(
                eq(timelineEvents.businessId, profile.id),
                eq(timelineEvents.personId, id),
                eq(timelineEvents.vertical, 'agenda'),
            ))
            .orderBy(desc(timelineEvents.occurredAt))
            .limit(100);
        return c.json({ ok: true, events });
    });

    app.put('/clients/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const patch: Record<string, unknown> = { updatedAt: new Date() };
        for (const key of ['firstName','lastName','email','phone','whatsapp','rut','dateOfBirth','gender','occupation','address','city','emergencyContactName','emergencyContactPhone','referredBy','internalNotes','status'] as const) { if (key in body) patch[key] = body[key] === '' ? null : body[key]; }
        if (body.referredByClientId === id) return c.json({ ok: false, error: 'Un cliente no puede recomendarse a sí mismo.' }, 400);
        const origin = await readClientOriginFields(body, profile.id);
        if (!origin.ok) return c.json({ ok: false, error: origin.error }, 400);
        Object.assign(patch, origin.fields);
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [updated] = await tx.update(agendaClients).set(patch).where(and(
                eq(agendaClients.id, id),
                eq(agendaClients.professionalId, current.id),
            )).returning();
            return { client: updated ?? null };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (!result.client) return c.json({ ok: false, error: 'Cliente no encontrado' }, 404);
        return c.json({ ok: true, client: result.client });
    });

    app.delete('/clients/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        // Borra los datos personales: las citas y pagos quedan para tus cuentas, sin nombre ni notas.
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => ({
            summary: await eraseClientData(tx, current.id, id),
        }));
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (!result.summary) return c.json({ ok: false, error: 'Cliente no encontrado' }, 404);
        await logAudit({ professionalId: profile.id, userId: user.id, entityType: 'client', entityId: id, action: 'erase', metadata: result.summary, ctx: c });
        return c.json({ ok: true, summary: result.summary });
    });

    /** Todo lo que guardamos de un cliente, en JSON, para entregárselo si lo pide. */
    app.get('/clients/:id/export', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const data = await collectClientData(profile.id, id);
        if (!data) return c.json({ ok: false, error: 'Cliente no encontrado' }, 404);
        await logAudit({ professionalId: profile.id, userId: user.id, entityType: 'client', entityId: id, action: 'export', ctx: c });
        c.header('Cache-Control', 'no-store');
        return c.json({
            ok: true,
            exportedAt: new Date().toISOString(),
            format: 'simpleagenda-client-export-v1',
            professional: { name: profile.displayName ?? null, rut: profile.professionalRut ?? null },
            ...data,
        });
    });

    // ── Client Tags ────────────────────────────────────────────────────────────
    app.get('/client-tags', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: true, tags: [] });
        const tags = await db.select().from(agendaClientTags).where(eq(agendaClientTags.professionalId, profile.id)).orderBy(asc(agendaClientTags.position), asc(agendaClientTags.name));
        return c.json({ ok: true, tags });
    });

    app.post('/client-tags', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        if (!name) return c.json({ ok: false, error: 'El nombre de la etiqueta es requerido' }, 400);
        if (name.length > 60) return c.json({ ok: false, error: 'Máx. 60 caracteres' }, 400);
        try {
            const tag = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
                const [created] = await tx.insert(agendaClientTags).values({
                    professionalId: current.id,
                    name,
                    color: typeof body.color === 'string' ? body.color || null : null,
                    position: typeof body.position === 'number' ? body.position : 0,
                }).returning();
                return created;
            });
            if (!tag) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
            return c.json({ ok: true, tag });
        } catch (err) { const msg = err instanceof Error ? err.message : String(err); if (msg.includes('unique')) return c.json({ ok: false, error: 'Ya existe una etiqueta con ese nombre.' }, 409); throw err; }
    });

    app.put('/client-tags/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const patch: Record<string, unknown> = { updatedAt: new Date() };
        if (typeof body.name === 'string') { const n = body.name.trim(); if (!n || n.length > 60) return c.json({ ok: false, error: 'Nombre inválido' }, 400); patch.name = n; }
        if ('color' in body) patch.color = typeof body.color === 'string' ? body.color || null : null;
        if (typeof body.position === 'number') patch.position = body.position;
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [updated] = await tx.update(agendaClientTags).set(patch).where(and(
                eq(agendaClientTags.id, id),
                eq(agendaClientTags.professionalId, current.id),
            )).returning();
            return { tag: updated ?? null };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (!result.tag) return c.json({ ok: false, error: 'Etiqueta no encontrada' }, 404);
        return c.json({ ok: true, tag: result.tag });
    });

    app.delete('/client-tags/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [tag] = await tx.select({ id: agendaClientTags.id }).from(agendaClientTags).where(and(
                eq(agendaClientTags.id, id),
                eq(agendaClientTags.professionalId, current.id),
            )).limit(1);
            if (!tag) return { deleted: false };
            await tx.delete(agendaClientTagAssignments).where(eq(agendaClientTagAssignments.tagId, id));
            await tx.delete(agendaClientTags).where(and(
                eq(agendaClientTags.id, id),
                eq(agendaClientTags.professionalId, current.id),
            ));
            return { deleted: true };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (!result.deleted) return c.json({ ok: false, error: 'Etiqueta no encontrada' }, 404);
        return c.json({ ok: true });
    });

    app.post('/clients/:id/tags', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const clientId = c.req.param('id') ?? '';
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const tagId = typeof body.tagId === 'string' ? body.tagId : '';
        if (!tagId) return c.json({ ok: false, error: 'tagId requerido' }, 400);
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [client] = await tx.select({ id: agendaClients.id }).from(agendaClients).where(and(
                eq(agendaClients.id, clientId),
                eq(agendaClients.professionalId, current.id),
            )).limit(1);
            const [tag] = await tx.select({ id: agendaClientTags.id }).from(agendaClientTags).where(and(
                eq(agendaClientTags.id, tagId),
                eq(agendaClientTags.professionalId, current.id),
            )).limit(1);
            if (!client || !tag) return { found: false };
            await tx.insert(agendaClientTagAssignments).values({ clientId, tagId }).onConflictDoNothing();
            return { found: true };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (!result.found) return c.json({ ok: false, error: 'Cliente o etiqueta no encontrado' }, 404);
        return c.json({ ok: true });
    });

    app.delete('/clients/:id/tags/:tagId', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const clientId = c.req.param('id') ?? '';
        const tagId = c.req.param('tagId') ?? '';
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [client] = await tx.select({ id: agendaClients.id }).from(agendaClients).where(and(
                eq(agendaClients.id, clientId),
                eq(agendaClients.professionalId, current.id),
            )).limit(1);
            const [tag] = await tx.select({ id: agendaClientTags.id }).from(agendaClientTags).where(and(
                eq(agendaClientTags.id, tagId),
                eq(agendaClientTags.professionalId, current.id),
            )).limit(1);
            if (!client || !tag) return { found: false };
            await tx.delete(agendaClientTagAssignments).where(and(
                eq(agendaClientTagAssignments.clientId, clientId),
                eq(agendaClientTagAssignments.tagId, tagId),
            ));
            return { found: true };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (!result.found) return c.json({ ok: false, error: 'Cliente o etiqueta no encontrado' }, 404);
        return c.json({ ok: true });
    });

    // ── Client Attachments ────────────────────────────────────────────────────
    app.get('/clients/:id/attachments', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: true, attachments: [] });
        const clientId = c.req.param('id') ?? '';
        const client = await db.query.agendaClients.findFirst({ where: and(eq(agendaClients.id, clientId), eq(agendaClients.professionalId, profile.id)) });
        if (!client) return c.json({ ok: false, error: 'Cliente no encontrado' }, 404);
        const attachments = await db.select().from(agendaClientAttachments).where(and(
            eq(agendaClientAttachments.clientId, clientId),
            eq(agendaClientAttachments.professionalId, profile.id),
        )).orderBy(desc(agendaClientAttachments.uploadedAt));
        return c.json({
            ok: true,
            attachments: attachments.map((attachment: any) => ({
                ...attachment,
                url: isOwnedStorageUrl(attachment.url) ? toProtectedMediaUrl(attachment.url) : attachment.url,
            })),
        });
    });

    app.post('/clients/:id/attachments', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const clientId = c.req.param('id') ?? '';
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        const url = typeof body.url === 'string' ? unwrapProtectedMediaUrl(body.url) : '';
        const rawKind = typeof body.kind === 'string' ? body.kind : 'document';
        const kind = (ATTACHMENT_KINDS as readonly string[]).includes(rawKind) ? (rawKind as typeof ATTACHMENT_KINDS[number]) : 'document';
        if (!name) return c.json({ ok: false, error: 'El nombre es requerido' }, 400);
        if (!url) return c.json({ ok: false, error: 'El archivo es requerido' }, 400);
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [client] = await tx.select({ id: agendaClients.id }).from(agendaClients).where(and(
                eq(agendaClients.id, clientId),
                eq(agendaClients.professionalId, current.id),
            )).limit(1);
            if (!client) return { attachment: null };
            const [attachment] = await tx.insert(agendaClientAttachments).values({
                professionalId: current.id,
                clientId,
                name,
                url,
                mimeType: typeof body.mimeType === 'string' ? body.mimeType : null,
                sizeBytes: typeof body.sizeBytes === 'number' ? body.sizeBytes : null,
                kind,
            }).returning();
            return { attachment: attachment ?? null };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (!result.attachment) return c.json({ ok: false, error: 'Cliente no encontrado' }, 404);
        const attachment = result.attachment;
        emitTimelineEvent(db, timelineEvents, {
            type: 'file.attached',
            business: agendaBusiness(profile.id),
            person: agendaClientPerson(clientId),
            subject: { kind: 'agenda_attachment', id: attachment.id },
            actor: 'professional',
            payload: { name, kind },
        });
        return c.json({
            ok: true,
            attachment: {
                ...attachment,
                url: isOwnedStorageUrl(attachment.url) ? toProtectedMediaUrl(attachment.url) : attachment.url,
            },
        });
    });

    app.delete('/clients/:id/attachments/:aid', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const clientId = c.req.param('id') ?? '';
        const attachmentId = c.req.param('aid') ?? '';
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [deleted] = await tx.delete(agendaClientAttachments).where(and(
                eq(agendaClientAttachments.id, attachmentId),
                eq(agendaClientAttachments.clientId, clientId),
                eq(agendaClientAttachments.professionalId, current.id),
            )).returning({ id: agendaClientAttachments.id });
            return { deleted: Boolean(deleted) };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (!result.deleted) return c.json({ ok: false, error: 'Archivo no encontrado' }, 404);
        return c.json({ ok: true });
    });

    // ── Session Notes ─────────────────────────────────────────────────────────
    // ── Registro de accesos a la ficha ──────────────────────────────────────
    async function logClientAccess(
        c: Context,
        profileId: string,
        userId: string,
        clientId: string,
        action: 'view' | 'note_update' | 'certificate' | 'consent_request' | 'consent_revoked',
        metadata: Record<string, unknown> = {},
    ) {
        try {
            if (action === 'view' || action === 'certificate') {
                // Una visita (o un certificado de la misma cita) cada 10 minutos por persona basta:
                // recargar la página no llena el registro.
                const appointmentId = typeof metadata.appointmentId === 'string' ? metadata.appointmentId : null;
                const [recent] = await db.select({ id: agendaAuditEvents.id }).from(agendaAuditEvents).where(and(
                    eq(agendaAuditEvents.professionalId, profileId),
                    eq(agendaAuditEvents.userId, userId),
                    eq(agendaAuditEvents.entityType, 'client'),
                    eq(agendaAuditEvents.entityId, clientId),
                    eq(agendaAuditEvents.action, action),
                    gte(agendaAuditEvents.createdAt, new Date(Date.now() - 10 * 60_000)),
                    appointmentId ? sql`${agendaAuditEvents.metadata}->>'appointmentId' = ${appointmentId}` : undefined,
                )).limit(1);
                if (recent) return;
            }
            await logAudit({ professionalId: profileId, userId, entityType: 'client', entityId: clientId, action, metadata, ctx: c });
        } catch (error) {
            console.error('[agenda] No se pudo registrar el acceso a la ficha:', error);
        }
    }

    async function findOwnClient(profileId: string, clientId: string) {
        if (!/^[0-9a-f-]{36}$/i.test(clientId)) return null;
        return db.query.agendaClients.findFirst({ where: and(eq(agendaClients.id, clientId), eq(agendaClients.professionalId, profileId)) });
    }

    app.get('/clients/:id/access-log', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        if (!await findOwnClient(profile.id, id)) return c.json({ ok: false, error: 'Cliente no encontrado' }, 404);
        const rows = await db.select({
            id: agendaAuditEvents.id,
            action: agendaAuditEvents.action,
            metadata: agendaAuditEvents.metadata,
            createdAt: agendaAuditEvents.createdAt,
            userId: agendaAuditEvents.userId,
            userName: users.name,
            userEmail: users.email,
        }).from(agendaAuditEvents)
            .leftJoin(users, eq(users.id, agendaAuditEvents.userId))
            .where(and(
                eq(agendaAuditEvents.professionalId, profile.id),
                eq(agendaAuditEvents.entityType, 'client'),
                eq(agendaAuditEvents.entityId, id),
            ))
            .orderBy(desc(agendaAuditEvents.createdAt))
            .limit(100);
        return c.json({
            ok: true,
            events: rows.map((row: any) => ({
                id: row.id,
                action: row.action,
                metadata: row.metadata ?? {},
                createdAt: row.createdAt,
                isMe: row.userId === user.id,
                userName: row.userName ?? null,
                userEmail: row.userEmail ?? null,
            })),
        });
    });

    // ── Consentimiento informado ────────────────────────────────────────────
    function serializeConsent(row: any) {
        return {
            id: row.id,
            title: row.title,
            body: row.body,
            status: row.status,
            serviceId: row.serviceId ?? null,
            appointmentId: row.appointmentId ?? null,
            signerName: row.signerName ?? null,
            signerRut: row.signerRut ? formatRut(row.signerRut) : null,
            signedAt: row.signedAt ?? null,
            createdAt: row.createdAt,
            // El enlace solo sirve mientras falta la firma.
            token: row.status === 'pending' ? row.token : null,
        };
    }

    app.get('/clients/:id/consents', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        if (!await findOwnClient(profile.id, id)) return c.json({ ok: false, error: 'Cliente no encontrado' }, 404);
        const rows = await db.select().from(agendaConsentSignatures).where(and(
            eq(agendaConsentSignatures.professionalId, profile.id),
            eq(agendaConsentSignatures.clientId, id),
        )).orderBy(desc(agendaConsentSignatures.createdAt));
        return c.json({ ok: true, consents: rows.map(serializeConsent) });
    });

    app.post('/clients/:id/consents', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const client = await findOwnClient(profile.id, id);
        if (!client) return c.json({ ok: false, error: 'Cliente no encontrado' }, 404);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const serviceId = typeof body.serviceId === 'string' && body.serviceId ? body.serviceId : null;
        let title = '';
        let text: string | null = null;
        if (serviceId) {
            const [service] = await db.select().from(agendaServices).where(and(
                eq(agendaServices.id, serviceId),
                eq(agendaServices.professionalId, profile.id),
            )).limit(1);
            if (!service) return c.json({ ok: false, error: 'Servicio no encontrado.' }, 404);
            text = normalizeConsentText(service.consentText);
            if (!text) return c.json({ ok: false, error: 'Ese servicio no tiene consentimiento informado.' }, 400);
            title = `Consentimiento informado — ${service.name}`.slice(0, 200);
        } else {
            title = typeof body.title === 'string' ? body.title.trim().slice(0, 200) : '';
            text = normalizeConsentText(body.body);
            if (!title || !text) return c.json({ ok: false, error: 'Escribe el título y el texto del consentimiento.' }, 400);
        }
        const appointmentId = typeof body.appointmentId === 'string' && /^[0-9a-f-]{36}$/i.test(body.appointmentId) ? body.appointmentId : null;
        if (appointmentId) {
            const [appointment] = await db.select({ id: agendaAppointments.id }).from(agendaAppointments).where(and(
                eq(agendaAppointments.id, appointmentId),
                eq(agendaAppointments.professionalId, profile.id),
                eq(agendaAppointments.clientId, id),
            )).limit(1);
            if (!appointment) return c.json({ ok: false, error: 'Cita no encontrada.' }, 404);
        }
        const [row] = await db.insert(agendaConsentSignatures).values({
            professionalId: profile.id,
            clientId: id,
            appointmentId,
            serviceId,
            title,
            body: text,
            status: 'pending',
            token: randomBytes(24).toString('hex'),
            createdAt: new Date(),
        }).returning();
        await logClientAccess(c, profile.id, user.id, id, 'consent_request', { consentId: row.id, title });
        return c.json({ ok: true, consent: serializeConsent(row) });
    });

    app.delete('/consents/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const consentId = c.req.param('id') ?? '';
        if (!/^[0-9a-f-]{36}$/i.test(consentId)) return c.json({ ok: false, error: 'Consentimiento no encontrado.' }, 404);
        const [row] = await db.select().from(agendaConsentSignatures).where(and(
            eq(agendaConsentSignatures.id, consentId),
            eq(agendaConsentSignatures.professionalId, profile.id),
        )).limit(1);
        if (!row) return c.json({ ok: false, error: 'Consentimiento no encontrado.' }, 404);
        if (row.status === 'pending') {
            // Un pedido sin firmar se puede borrar: el enlace deja de funcionar.
            await db.delete(agendaConsentSignatures).where(eq(agendaConsentSignatures.id, row.id));
            return c.json({ ok: true, deleted: true });
        }
        if (row.status === 'revoked') return c.json({ ok: true, consent: serializeConsent(row) });
        // Uno firmado no se borra: queda como revocado para mantener el respaldo.
        const [updated] = await db.update(agendaConsentSignatures).set({ status: 'revoked' })
            .where(eq(agendaConsentSignatures.id, row.id)).returning();
        if (row.clientId) await logClientAccess(c, profile.id, user.id, row.clientId, 'consent_revoked', { consentId: row.id, title: row.title });
        return c.json({ ok: true, consent: serializeConsent(updated) });
    });

    // ── Certificado de atención ─────────────────────────────────────────────
    app.get('/appointments/:id/certificate', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const appointmentId = c.req.param('id') ?? '';
        if (!/^[0-9a-f-]{36}$/i.test(appointmentId)) return c.json({ ok: false, error: 'Cita no encontrada.' }, 404);
        const [entry] = await db.select({
            appointment: agendaAppointments,
            serviceName: agendaServices.name,
        }).from(agendaAppointments)
            .leftJoin(agendaServices, eq(agendaAppointments.serviceId, agendaServices.id))
            .where(and(eq(agendaAppointments.id, appointmentId), eq(agendaAppointments.professionalId, profile.id)))
            .limit(1);
        if (!entry) return c.json({ ok: false, error: 'Cita no encontrada.' }, 404);
        const { appointment } = entry;
        if (appointment.status === 'cancelled') return c.json({ ok: false, error: 'Una cita cancelada no tiene certificado de atención.' }, 400);
        const client = appointment.clientId ? await findOwnClient(profile.id, appointment.clientId) : null;
        const clientName = client
            ? [client.firstName, client.lastName].filter(Boolean).join(' ').trim()
            : (appointment.clientName ?? '');
        if (appointment.clientId) {
            await logClientAccess(c, profile.id, user.id, appointment.clientId, 'certificate', { appointmentId: appointment.id });
        }
        // Si la ficha no tiene RUT, se usa el que la persona escribió al firmar un consentimiento.
        let clientRut = client?.rut ?? null;
        if (!clientRut && appointment.clientId) {
            const [signed] = await db.select({ signerRut: agendaConsentSignatures.signerRut })
                .from(agendaConsentSignatures)
                .where(and(
                    eq(agendaConsentSignatures.professionalId, profile.id),
                    eq(agendaConsentSignatures.clientId, appointment.clientId),
                    eq(agendaConsentSignatures.status, 'signed'),
                    isNotNull(agendaConsentSignatures.signerRut),
                ))
                .orderBy(desc(agendaConsentSignatures.signedAt))
                .limit(1);
            clientRut = signed?.signerRut ? formatRut(signed.signerRut) : null;
        }
        const extras = normalizeAgendaSiteExtras(profile.siteExtras);
        return c.json({
            ok: true,
            certificate: {
                appointmentId: appointment.id,
                status: appointment.status,
                startsAt: appointment.startsAt,
                endsAt: appointment.endsAt,
                durationMinutes: appointment.durationMinutes,
                modality: appointment.modality,
                location: appointment.location ?? null,
                serviceName: entry.serviceName ?? null,
                clientId: appointment.clientId ?? null,
                clientName: clientName || 'Paciente',
                clientRut,
                professional: {
                    displayName: profile.displayName ?? '',
                    profession: profile.profession ?? null,
                    rut: profile.professionalRut ?? null,
                    registryNumber: extras.registryNumber || null,
                    address: profile.address ?? null,
                    city: profile.city ?? null,
                    publicEmail: profile.publicEmail ?? null,
                    publicPhone: profile.publicPhone ?? null,
                    avatarUrl: profile.avatarUrl ?? null,
                    timezone: profile.timezone ?? 'America/Santiago',
                },
            },
        });
    });

    app.get('/notes/:appointmentId', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const appointmentId = c.req.param('appointmentId') ?? '';
        const [note, apptRows] = await Promise.all([
            db.query.agendaSessionNotes.findFirst({
                where: and(eq(agendaSessionNotes.appointmentId, appointmentId), eq(agendaSessionNotes.professionalId, profile.id)),
            }),
            db.select({
                clientId: agendaAppointments.clientId,
                startsAt: agendaAppointments.startsAt,
            }).from(agendaAppointments).where(and(
                eq(agendaAppointments.id, appointmentId),
                eq(agendaAppointments.professionalId, profile.id),
            )).limit(1),
        ]);
        const appt = apptRows[0] ?? null;
        let previousNotes: Array<{ appointmentId: string; startsAt: Date; content: string }> = [];
        if (appt?.clientId) {
            previousNotes = await db.select({
                appointmentId: agendaSessionNotes.appointmentId,
                startsAt: agendaAppointments.startsAt,
                content: agendaSessionNotes.content,
            })
                .from(agendaSessionNotes)
                .innerJoin(agendaAppointments, eq(agendaSessionNotes.appointmentId, agendaAppointments.id))
                .where(and(
                    eq(agendaSessionNotes.professionalId, profile.id),
                    eq(agendaAppointments.clientId, appt.clientId),
                    ne(agendaSessionNotes.appointmentId, appointmentId),
                ))
                .orderBy(desc(agendaAppointments.startsAt))
                .limit(3);
        }
        return c.json({ ok: true, note: note ?? null, previousNotes });
    });

    app.post('/notes', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        if (!body.appointmentId || !body.content) return c.json({ ok: false, error: 'appointmentId y content requeridos' }, 400);
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [appointment] = await tx.select().from(agendaAppointments).where(and(
                eq(agendaAppointments.id, String(body.appointmentId)),
                eq(agendaAppointments.professionalId, current.id),
            )).limit(1);
            if (!appointment) return { appointment: null, note: null, created: false };
            const [existing] = await tx.select().from(agendaSessionNotes).where(and(
                eq(agendaSessionNotes.appointmentId, String(body.appointmentId)),
                eq(agendaSessionNotes.professionalId, current.id),
            )).limit(1);
            const [note] = existing
                ? await tx.update(agendaSessionNotes).set({ content: String(body.content), updatedAt: new Date() })
                    .where(and(eq(agendaSessionNotes.id, existing.id), eq(agendaSessionNotes.professionalId, current.id)))
                    .returning()
                : await tx.insert(agendaSessionNotes).values({
                    appointmentId: String(body.appointmentId),
                    professionalId: current.id,
                    clientId: appointment.clientId ?? null,
                    content: String(body.content),
                }).returning();
            return { appointment, note: note ?? null, created: !existing };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (!result.appointment || !result.note) return c.json({ ok: false, error: 'Cita no encontrada' }, 404);
        const { appointment: appt, note } = result;
        if (appt.clientId) await logClientAccess(c, profile.id, user.id, appt.clientId, 'note_update', { appointmentId: appt.id });
        emitTimelineEvent(db, timelineEvents, {
            type: 'note.written',
            business: agendaBusiness(profile.id),
            person: agendaClientPerson(appt.clientId),
            subject: { kind: 'agenda_session_note', id: note.id },
            actor: 'professional',
            payload: { appointmentId: appt.id, created: result.created },
        });
        return c.json({ ok: true, note });
    });

    // ── Appointments ──────────────────────────────────────────────────────────
    app.get('/appointments', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: true, appointments: [] });
        const fromStr = c.req.query('from'); const toStr = c.req.query('to');
        const conditions: SQL[] = [eq(agendaAppointments.professionalId, profile.id)];
        if (fromStr) conditions.push(gte(agendaAppointments.startsAt, new Date(fromStr)));
        if (toStr) conditions.push(lte(agendaAppointments.startsAt, new Date(toStr)));
        const appointments = await db.select().from(agendaAppointments).where(and(...conditions)).orderBy(asc(agendaAppointments.startsAt));
        return c.json({ ok: true, appointments });
    });

    app.post('/appointments', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const appointmentClientId = typeof body.clientId === 'string' && body.clientId ? body.clientId : null;
        if (appointmentClientId) {
            const client = await db.query.agendaClients.findFirst({
                where: and(
                    eq(agendaClients.id, appointmentClientId),
                    eq(agendaClients.professionalId, profile.id),
                ),
            });
            if (!client) return c.json({ ok: false, error: 'Cliente no encontrado' }, 404);
        }
        if (!body.startsAt) return c.json({ ok: false, error: 'Fecha de inicio requerida' }, 400);
        const durationMinutes = typeof body.durationMinutes === 'number' ? body.durationMinutes : 60;
        if (durationMinutes < 15) return c.json({ ok: false, error: 'La duración mínima es 15 minutos.' }, 400);
        const profileTz = profile.timezone ?? 'America/Santiago';
        const startsAt = parseDateTimeInTimezone(String(body.startsAt), profileTz);
        if (Number.isNaN(startsAt.getTime())) return c.json({ ok: false, error: 'Fecha de inicio inválida' }, 400);
        const endsAt = new Date(startsAt.getTime() + durationMinutes * 60_000);
        const rawFreq = typeof body.recurrenceFrequency === 'string' ? body.recurrenceFrequency : null;
        const frequency: 'weekly'|'biweekly'|'monthly'|null = rawFreq === 'weekly' || rawFreq === 'biweekly' || rawFreq === 'monthly' ? rawFreq : null;
        const legacyRepeat = typeof body.repeatWeekly === 'number' && body.repeatWeekly > 0 ? Math.min(body.repeatWeekly, 52) : 0;
        const recurrenceCount = typeof body.recurrenceCount === 'number' && body.recurrenceCount > 1 ? Math.min(body.recurrenceCount, 52) : (frequency ? 1 : 0);
        const effectiveFrequency = frequency ?? (legacyRepeat > 0 ? 'weekly' as const : null);
        const totalOccurrences = effectiveFrequency ? (frequency ? recurrenceCount : legacyRepeat + 1) : 1;
        const seriesId = totalOccurrences > 1 ? randomUUID() : null;
        const clientPackId = typeof body.clientPackId === 'string' && body.clientPackId ? body.clientPackId : null;
        if (clientPackId) {
            const bClientId = appointmentClientId;
            if (!bClientId) return c.json({ ok: false, error: 'Para usar un bono, selecciona primero un cliente.' }, 400);
            await renewDueMemberships(new Date(), profile.id).catch(() => undefined);
            const clientPack = await db.query.agendaClientPacks.findFirst({ where: and(eq(agendaClientPacks.id, clientPackId), eq(agendaClientPacks.professionalId, profile.id), eq(agendaClientPacks.clientId, bClientId)) }) ?? null;
            if (!clientPack) return c.json({ ok: false, error: 'Bono no encontrado para este cliente.' }, 404);
            if (clientPack.status !== 'active') return c.json({ ok: false, error: 'Este bono ya no está activo.' }, 400);
            if (clientPack.expiresAt && clientPack.expiresAt < new Date()) return c.json({ ok: false, error: 'Este bono ya expiró.' }, 400);
            const remaining = clientPack.sessionsTotal - clientPack.sessionsUsed;
            if (remaining < totalOccurrences) return c.json({ ok: false, error: `Al bono le quedan ${remaining} sesión(es), necesitas ${totalOccurrences}.` }, 400);
            if (clientPack.appliesTo === 'services') { const svcId = typeof body.serviceId === 'string' ? body.serviceId : null; const list = Array.isArray(clientPack.serviceIds) ? clientPack.serviceIds : []; if (!svcId || !list.includes(svcId)) return c.json({ ok: false, error: 'Este bono no aplica al servicio elegido.' }, 400); }
        }
        let bookingModality: 'online' | 'presential' = body.modality === 'presential' ? 'presential' : 'online';
        const panelServiceId = typeof body.serviceId === 'string' && body.serviceId ? body.serviceId : null;
        if (panelServiceId) {
            const svc = await db.query.agendaServices.findFirst({
                where: and(
                    eq(agendaServices.id, panelServiceId),
                    eq(agendaServices.professionalId, profile.id),
                    eq(agendaServices.kind, 'appointment'),
                ),
            });
            if (!svc) return c.json({ ok: false, error: 'Servicio no disponible.' }, 400);
            const resolved = resolveBookingModality(svc, typeof body.modality === 'string' ? body.modality : null);
            if (!resolved) return c.json({ ok: false, error: 'Modalidad no disponible para este servicio.' }, 400);
            bookingModality = resolved;
        }
        const addOffset = (base: Date, idx: number, freq: string|null): Date => {
            if (!freq || idx === 0) return new Date(base.getTime());
            const d = new Date(base.getTime());
            if (freq === 'weekly') d.setDate(d.getDate() + idx * 7);
            else if (freq === 'biweekly') d.setDate(d.getDate() + idx * 14);
            else if (freq === 'monthly') d.setMonth(d.getMonth() + idx);
            return d;
        };
        const rawClientEmail = typeof body.clientEmail === 'string' ? body.clientEmail.trim() : '';
        if (rawClientEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawClientEmail)) {
            return c.json({ ok: false, error: 'Ingresa un correo electrónico válido.' }, 400);
        }
        const rawClientPhone = typeof body.clientPhone === 'string' ? body.clientPhone.trim() : '';
        const rawClientName = typeof body.clientName === 'string' ? body.clientName.trim() : '';
        const rawPaymentMethod = typeof body.bookingPaymentMethod === 'string' ? body.bookingPaymentMethod.trim() : '';
        const requestedPaymentMethod: 'mp' | 'transfer' | 'link' | 'cash' | null =
            rawPaymentMethod === 'mp' || rawPaymentMethod === 'transfer' || rawPaymentMethod === 'link' || rawPaymentMethod === 'cash'
                ? rawPaymentMethod
                : null;
        if (rawPaymentMethod && !requestedPaymentMethod) {
            return c.json({ ok: false, error: 'Método de pago no válido.' }, 400);
        }
        if (requestedPaymentMethod === 'mp' && !(profile.acceptsMp && profile.mpAccessToken)) {
            return c.json({ ok: false, error: 'Conecta y activa Mercado Pago en Cobros → Cómo te pagan antes de elegir este método.' }, 400);
        }
        if (requestedPaymentMethod === 'transfer' && !(profile.acceptsTransfer && profile.bankTransferData)) {
            return c.json({ ok: false, error: 'Configura tus datos de transferencia en Cobros → Cómo te pagan antes de elegir este método.' }, 400);
        }
        if (requestedPaymentMethod === 'link' && !(profile.acceptsPaymentLink && profile.paymentLinkUrl)) {
            return c.json({ ok: false, error: 'Configura tu link de pago en Cobros → Cómo te pagan antes de elegir este método.' }, 400);
        }
        const creation = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            if (isFreePlan(current)) {
                const limitError = await checkAppointmentLimit(current.id, totalOccurrences);
                if (limitError) return { kind: 'limit' as const, error: limitError };
            }
            let currentClient: {
                id: string;
                firstName: string;
                lastName: string | null;
                email: string | null;
                phone: string | null;
                whatsapp: string | null;
            } | null = null;
            if (appointmentClientId) {
                const [foundClient] = await tx.select({
                    id: agendaClients.id,
                    firstName: agendaClients.firstName,
                    lastName: agendaClients.lastName,
                    email: agendaClients.email,
                    phone: agendaClients.phone,
                    whatsapp: agendaClients.whatsapp,
                }).from(agendaClients).where(and(
                    eq(agendaClients.id, appointmentClientId),
                    eq(agendaClients.professionalId, current.id),
                )).limit(1).for('update');
                if (!foundClient) return { kind: 'client_missing' as const };
                currentClient = foundClient;
                const clientPatch: Record<string, unknown> = {};
                if (rawClientEmail && !foundClient.email) clientPatch.email = rawClientEmail;
                if (rawClientPhone && !foundClient.phone) clientPatch.phone = rawClientPhone;
                if (rawClientPhone && !foundClient.whatsapp) clientPatch.whatsapp = rawClientPhone;
                if (Object.keys(clientPatch).length > 0) {
                    clientPatch.updatedAt = new Date();
                    await tx.update(agendaClients).set(clientPatch).where(and(
                        eq(agendaClients.id, foundClient.id),
                        eq(agendaClients.professionalId, current.id),
                    ));
                }
            }
            let currentPack: any = null;
            if (clientPackId) {
                const [pack] = await tx.select().from(agendaClientPacks).where(and(
                    eq(agendaClientPacks.id, clientPackId),
                    eq(agendaClientPacks.professionalId, current.id),
                    eq(agendaClientPacks.clientId, appointmentClientId!),
                )).limit(1).for('update');
                if (!pack) return { kind: 'pack_missing' as const };
                if (pack.status !== 'active') return { kind: 'pack_inactive' as const };
                if (pack.expiresAt && pack.expiresAt < new Date()) return { kind: 'pack_expired' as const };
                const remaining = pack.sessionsTotal - pack.sessionsUsed;
                if (remaining < totalOccurrences) return { kind: 'pack_insufficient' as const, remaining };
                if (pack.appliesTo === 'services') {
                    const services = Array.isArray(pack.serviceIds) ? pack.serviceIds : [];
                    if (!panelServiceId || !services.includes(panelServiceId)) return { kind: 'pack_service_mismatch' as const };
                }
                currentPack = pack;
            }
            let currentBookingModality = bookingModality;
            if (panelServiceId) {
                const [service] = await tx.select().from(agendaServices).where(and(
                    eq(agendaServices.id, panelServiceId),
                    eq(agendaServices.professionalId, current.id),
                    eq(agendaServices.kind, 'appointment'),
                )).limit(1).for('update');
                if (!service) return { kind: 'service_missing' as const };
                const resolved = resolveBookingModality(service, typeof body.modality === 'string' ? body.modality : null);
                if (!resolved) return { kind: 'modality_unavailable' as const };
                currentBookingModality = resolved;
            }

            const resolvedClientName = rawClientName || (currentClient ? `${currentClient.firstName} ${currentClient.lastName ?? ''}`.trim() : null) || null;
            const resolvedClientEmail = rawClientEmail || currentClient?.email?.trim() || null;
            const resolvedClientPhone = rawClientPhone || currentClient?.whatsapp?.trim() || currentClient?.phone?.trim() || null;
            const rawPriceStr = typeof body.price === 'number' && Number.isFinite(body.price)
                ? String(body.price)
                : (typeof body.price === 'string' && body.price.trim() ? body.price.trim() : null);
            const resolvedPrice = currentPack ? null : rawPriceStr;
            const hasBillablePrice = Boolean(resolvedPrice && Number(resolvedPrice) > 0);
            const resolvedPaymentMethod = hasBillablePrice ? requestedPaymentMethod : null;
            const resolvedPaymentStatus = hasBillablePrice && (resolvedPaymentMethod === 'mp' || resolvedPaymentMethod === 'transfer' || resolvedPaymentMethod === 'link')
                ? 'pending'
                : 'not_required';
            const wantsWaReminder = body.whatsappReminderOptIn === true
                && Boolean(normalizeWhatsAppRecipient(resolvedClientPhone));
            const waOptInAt = wantsWaReminder ? new Date() : null;

            const appointments: any[] = [];
            for (let i = 0; i < totalOccurrences; i++) {
                const occStart = addOffset(startsAt, i, effectiveFrequency);
                const occEnd = addOffset(endsAt, i, effectiveFrequency);
                const [appointment] = await tx.insert(agendaAppointments).values({
                    professionalId: current.id,
                    serviceId: panelServiceId,
                    clientId: appointmentClientId,
                    clientName: resolvedClientName,
                    clientEmail: resolvedClientEmail,
                    clientPhone: resolvedClientPhone,
                    startsAt: occStart,
                    endsAt: occEnd,
                    durationMinutes,
                    modality: currentBookingModality,
                    meetingUrl: currentBookingModality === 'online' ? (current.defaultMeetingUrl ?? null) : null,
                    location: typeof body.location === 'string' ? body.location || null : null,
                    status: 'confirmed',
                    price: resolvedPrice,
                    currency: current.currency,
                    paymentStatus: resolvedPaymentStatus,
                    bookingPaymentMethod: resolvedPaymentMethod,
                    whatsappReminderOptIn: wantsWaReminder,
                    whatsappReminderOptInAt: waOptInAt,
                    internalNotes: typeof body.internalNotes === 'string' ? body.internalNotes || null : null,
                    seriesId,
                    recurrenceFrequency: seriesId ? effectiveFrequency : null,
                    clientPackId: currentPack?.id ?? null,
                }).returning();
                appointments.push(appointment);
            }

            let consumedPack: { id: string; clientId: string; sessionsUsed: number; sessionsTotal: number } | null = null;
            if (currentPack) {
                const sessionsUsed = currentPack.sessionsUsed + totalOccurrences;
                await tx.update(agendaClientPacks).set({
                    sessionsUsed,
                    status: sessionsUsed >= currentPack.sessionsTotal ? 'completed' : currentPack.status,
                    updatedAt: new Date(),
                }).where(and(
                    eq(agendaClientPacks.id, currentPack.id),
                    eq(agendaClientPacks.professionalId, current.id),
                ));
                consumedPack = {
                    id: currentPack.id,
                    clientId: currentPack.clientId,
                    sessionsUsed,
                    sessionsTotal: currentPack.sessionsTotal,
                };
            }
            return { kind: 'created' as const, appointments, consumedPack };
        });
        if (!creation) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (creation.kind === 'limit') return c.json({ ok: false, error: creation.error }, 403);
        if (creation.kind === 'client_missing') return c.json({ ok: false, error: 'Cliente no encontrado' }, 404);
        if (creation.kind === 'pack_missing') return c.json({ ok: false, error: 'Bono no encontrado para este cliente.' }, 404);
        if (creation.kind === 'pack_inactive') return c.json({ ok: false, error: 'Este bono ya no está activo.' }, 400);
        if (creation.kind === 'pack_expired') return c.json({ ok: false, error: 'Este bono ya expiró.' }, 400);
        if (creation.kind === 'pack_insufficient') return c.json({ ok: false, error: `Al bono le quedan ${creation.remaining} sesión(es), necesitas ${totalOccurrences}.` }, 400);
        if (creation.kind === 'pack_service_mismatch') return c.json({ ok: false, error: 'Este bono no aplica al servicio elegido.' }, 400);
        if (creation.kind === 'service_missing') return c.json({ ok: false, error: 'Servicio no disponible.' }, 400);
        if (creation.kind === 'modality_unavailable') return c.json({ ok: false, error: 'Modalidad no disponible para este servicio.' }, 400);
        const appointmentsList = creation.appointments;
        const consumedPack = creation.consumedPack;
        let firstAppt = appointmentsList[0];
        let manualMpCheckoutUrl: string | null = firstAppt.mpCheckoutUrl ?? null;
        if (
            firstAppt.bookingPaymentMethod === 'mp'
            && firstAppt.paymentStatus === 'pending'
            && !manualMpCheckoutUrl
            && profile.acceptsMp
            && profile.mpAccessToken
            && Number(firstAppt.price ?? 0) > 0
        ) {
            try {
                const apiUrl = process.env.API_BASE_URL ?? 'http://localhost:4000';
                const { bookingUrl } = resolvePublicProfileUrls(profile);
                const prefPayload = {
                    externalReference: firstAppt.id,
                    title: `Sesión con ${profile.displayName ?? 'el profesional'}`,
                    amount: Number(firstAppt.price),
                    currencyId: firstAppt.currency ?? profile.currency ?? 'CLP',
                    payerEmail: firstAppt.clientEmail ?? 'paciente@simpleagenda.app',
                    payerName: firstAppt.clientName ?? undefined,
                    backUrls: {
                        success: `${bookingUrl}?payment=success&appt=${firstAppt.id}`,
                        failure: `${bookingUrl}?payment=failure&appt=${firstAppt.id}`,
                        pending: `${bookingUrl}?payment=pending&appt=${firstAppt.id}`,
                    },
                    notificationUrl: `${apiUrl}/api/agenda/mercadopago/webhook?appointment=${firstAppt.id}`,
                    accessToken: profile.mpAccessToken,
                    signal: AbortSignal.timeout(8_000),
                };
                let pref: { initPoint: string | null; sandboxInitPoint?: string | null };
                try {
                    pref = await createCheckoutPreference(prefPayload);
                } catch (err) {
                    const refreshedToken = await refreshAgendaMpToken(db, agendaProfessionalProfiles, eq, profile);
                    if (!refreshedToken) throw err;
                    pref = await createCheckoutPreference({ ...prefPayload, accessToken: refreshedToken });
                }
                const resolvedInitPoint = pref.initPoint || pref.sandboxInitPoint || null;
                if (resolvedInitPoint) {
                    const [withCheckout] = await db.update(agendaAppointments).set({
                        mpCheckoutUrl: resolvedInitPoint,
                        updatedAt: new Date(),
                    }).where(and(
                        eq(agendaAppointments.id, firstAppt.id),
                        eq(agendaAppointments.professionalId, profile.id),
                    )).returning();
                    manualMpCheckoutUrl = resolvedInitPoint;
                    if (withCheckout) {
                        firstAppt = withCheckout;
                        appointmentsList[0] = withCheckout;
                    }
                }
            } catch (err) {
                console.error('[agenda] Failed to create manual MP checkout preference:', err);
            }
        }
        const calendarEvent = await syncToGoogleCalendar(profile, { ...firstAppt, googleEventId: null, modality: firstAppt.modality }, 'create');
        if (calendarEvent?.eventId) {
            await db.update(agendaAppointments).set({ googleEventId: calendarEvent.eventId }).where(and(
                eq(agendaAppointments.id, firstAppt.id),
                eq(agendaAppointments.professionalId, profile.id),
            ));
            firstAppt = { ...firstAppt, googleEventId: calendarEvent.eventId };
            appointmentsList[0] = firstAppt;
        }
        if (calendarEvent?.meetingUrl && !firstAppt.meetingUrl) {
            firstAppt = { ...firstAppt, meetingUrl: calendarEvent.meetingUrl };
            appointmentsList[0] = firstAppt;
        }
        // Las demás citas de la serie también necesitan su evento y su enlace.
        if (appointmentsList.length > 1) {
            const remaining = appointmentsList.slice(1);
            void (async () => {
                for (const entry of remaining) await syncToGoogleCalendar(profile, entry, 'create');
            })();
        }
        if (consumedPack) {
            emitTimelineEvent(db, timelineEvents, {
                type: 'pack.session_consumed',
                business: agendaBusiness(profile.id),
                person: agendaClientPerson(consumedPack.clientId),
                subject: { kind: 'agenda_client_pack', id: consumedPack.id },
                actor: 'professional',
                payload: { sessionsUsed: consumedPack.sessionsUsed, sessionsTotal: consumedPack.sessionsTotal, appointments: totalOccurrences },
            });
        }
        const tz = profile.timezone ?? 'America/Santiago';
        const fmtT = (d: Date) => d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz });
        const fmtD = (d: Date) => d.toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz });
        void sendPushToUser(user.id, { title: '📅 Nueva cita agendada', body: `${firstAppt.clientName ?? 'Paciente'} — ${fmtD(firstAppt.startsAt)} a las ${fmtT(firstAppt.startsAt)}`, url: '/panel/agenda' });
        if (firstAppt.clientEmail) {
            const agendaAppUrl = asString(process.env.AGENDA_APP_URL) || 'https://simpleagenda.app';
            let svcName: string|null = null;
            if (firstAppt.serviceId) { const svc = await db.query.agendaServices.findFirst({ where: eq(agendaServices.id, firstAppt.serviceId) }); svcName = svc?.name ?? null; }
            const manualPaymentMethods = firstAppt.paymentStatus === 'pending' ? {
                requiresAdvancePayment: true,
                mpConnected: Boolean(profile.acceptsMp && profile.mpAccessToken),
                checkoutUrl: firstAppt.bookingPaymentMethod === 'mp' ? manualMpCheckoutUrl : null,
                paymentLinkUrl: firstAppt.bookingPaymentMethod === 'link' && profile.acceptsPaymentLink ? (profile.paymentLinkUrl ?? null) : null,
                bankTransferData: firstAppt.bookingPaymentMethod === 'transfer' && profile.acceptsTransfer ? ((profile.bankTransferData ?? null) as Record<string, string> | null) : null,
                instructions: profile.advancePaymentInstructions ?? null,
            } : null;
            void sendBookingConfirmationEmail(firstAppt.clientEmail, { appointmentId: firstAppt.id, clientName: firstAppt.clientName ?? 'Paciente', professionalName: profile.displayName ?? 'el profesional', slug: profile.slug, serviceName: svcName, startsAt: firstAppt.startsAt, endsAt: firstAppt.endsAt, durationMinutes: firstAppt.durationMinutes, modality: firstAppt.modality, price: firstAppt.price, currency: firstAppt.currency, meetingUrl: firstAppt.meetingUrl, location: firstAppt.location, timezone: tz, status: 'confirmed', paymentStatus: firstAppt.paymentStatus, seriesDates: seriesId ? appointmentsList.map((a: any) => a.startsAt) : null, seriesFrequency: seriesId ? effectiveFrequency : null, paymentMethods: manualPaymentMethods, policies: bookingEmailPolicies(profile, agendaAppUrl, firstAppt), cancelUrl: `${agendaAppUrl}/mi-cita?appt=${firstAppt.id}&slug=${profile.slug}`, appUrl: agendaAppUrl }).catch((err: any) => console.error('[agenda] Failed to send confirmation email:', err));
        }
        const { insertPlatformNotifications } = await import('../platform/notifications-service.js');
        void insertPlatformNotifications({
            userId: user.id,
            vertical: 'agenda',
            type: 'appointment.new_booking',
            title: 'Nueva cita agendada',
            body: `${firstAppt.clientName ?? 'Paciente'} — ${fmtD(firstAppt.startsAt)} a las ${fmtT(firstAppt.startsAt)}`,
            actionUrl: '/panel/agenda',
            entityType: 'appointment',
            entityId: firstAppt.id,
        });
        for (const appt of appointmentsList) {
            emitTimelineEvent(db, timelineEvents, {
                type: 'booking.confirmed',
                business: agendaBusiness(profile.id),
                person: agendaClientPerson(appt.clientId),
                subject: { kind: 'agenda_appointment', id: appt.id },
                actor: 'professional',
                payload: {
                    status: appt.status,
                    startsAt: appt.startsAt instanceof Date ? appt.startsAt.toISOString() : appt.startsAt,
                    source: 'panel',
                },
            });
        }
        return c.json({ ok: true, appointment: appointmentsList[0], appointments: appointmentsList });
    });

    app.put('/appointments/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const patch: Record<string, unknown> = { updatedAt: new Date() };
        if (body.startsAt) {
            const profileTz = profile.timezone ?? 'America/Santiago';
            const s = parseDateTimeInTimezone(String(body.startsAt), profileTz);
            const dur = typeof body.durationMinutes === 'number' ? body.durationMinutes : 60;
            patch.startsAt = s;
            patch.endsAt = new Date(s.getTime() + dur * 60_000);
            patch.durationMinutes = dur;
        } else if (body.durationMinutes) { patch.durationMinutes = body.durationMinutes; }
        if ('clientId' in body) {
            if (body.clientId === null || body.clientId === '') patch.clientId = null;
            else if (typeof body.clientId === 'string') {
                const client = await db.query.agendaClients.findFirst({
                    where: and(
                        eq(agendaClients.id, body.clientId),
                        eq(agendaClients.professionalId, profile.id),
                    ),
                });
                if (!client) return c.json({ ok: false, error: 'Cliente no encontrado' }, 404);
                patch.clientId = client.id;
            } else return c.json({ ok: false, error: 'Cliente inválido' }, 400);
        }
        if ('serviceId' in body) {
            if (body.serviceId === null || body.serviceId === '') patch.serviceId = null;
            else if (typeof body.serviceId === 'string') {
                const service = await db.query.agendaServices.findFirst({
                    where: and(
                        eq(agendaServices.id, body.serviceId),
                        eq(agendaServices.professionalId, profile.id),
                        eq(agendaServices.kind, 'appointment'),
                    ),
                });
                if (!service) return c.json({ ok: false, error: 'Servicio no encontrado' }, 404);
                patch.serviceId = service.id;
            } else return c.json({ ok: false, error: 'Servicio inválido' }, 400);
        }
        for (const key of ['clientName','clientEmail','clientPhone','modality','price','internalNotes'] as const) { if (key in body) patch[key] = body[key] === '' ? null : body[key]; }
        if ('bookingPaymentMethod' in body) {
            const rawPm = typeof body.bookingPaymentMethod === 'string' ? body.bookingPaymentMethod.trim() : '';
            if (!rawPm) {
                patch.bookingPaymentMethod = null;
            } else if (rawPm === 'mp' || rawPm === 'transfer' || rawPm === 'link' || rawPm === 'cash') {
                if (rawPm === 'mp' && !(profile.acceptsMp && profile.mpAccessToken)) {
                    return c.json({ ok: false, error: 'Conecta y activa Mercado Pago en Cobros → Cómo te pagan antes de elegir este método.' }, 400);
                }
                if (rawPm === 'transfer' && !(profile.acceptsTransfer && profile.bankTransferData)) {
                    return c.json({ ok: false, error: 'Configura tus datos de transferencia en Cobros → Cómo te pagan antes de elegir este método.' }, 400);
                }
                if (rawPm === 'link' && !(profile.acceptsPaymentLink && profile.paymentLinkUrl)) {
                    return c.json({ ok: false, error: 'Configura tu link de pago en Cobros → Cómo te pagan antes de elegir este método.' }, 400);
                }
                patch.bookingPaymentMethod = rawPm;
            } else {
                return c.json({ ok: false, error: 'Método de pago no válido.' }, 400);
            }
        }
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            if (typeof patch.clientId === 'string') {
                const [client] = await tx.select({ id: agendaClients.id }).from(agendaClients).where(and(
                    eq(agendaClients.id, patch.clientId),
                    eq(agendaClients.professionalId, current.id),
                )).limit(1);
                if (!client) return { kind: 'client_missing' as const };
            }
            if (typeof patch.serviceId === 'string') {
                const [service] = await tx.select({ id: agendaServices.id }).from(agendaServices).where(and(
                    eq(agendaServices.id, patch.serviceId),
                    eq(agendaServices.professionalId, current.id),
                    eq(agendaServices.kind, 'appointment'),
                )).limit(1);
                if (!service) return { kind: 'service_missing' as const };
            }
            if ('bookingPaymentMethod' in patch) {
                const [existing] = await tx.select({
                    price: agendaAppointments.price,
                    paymentStatus: agendaAppointments.paymentStatus,
                }).from(agendaAppointments).where(and(
                    eq(agendaAppointments.id, id),
                    eq(agendaAppointments.professionalId, current.id),
                )).limit(1);
                if (!existing) return { kind: 'appointment_missing' as const };
                const effectivePrice = Number(('price' in patch ? patch.price : existing.price) ?? 0);
                if (existing.paymentStatus !== 'paid' && existing.paymentStatus !== 'partial') {
                    patch.paymentStatus = effectivePrice > 0 && (patch.bookingPaymentMethod === 'mp' || patch.bookingPaymentMethod === 'transfer' || patch.bookingPaymentMethod === 'link')
                        ? 'pending'
                        : 'not_required';
                }
            }
            const [updated] = await tx.update(agendaAppointments).set(patch).where(and(
                eq(agendaAppointments.id, id),
                eq(agendaAppointments.professionalId, current.id),
            )).returning();
            return updated ? { kind: 'updated' as const, appointment: updated } : { kind: 'appointment_missing' as const };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (result.kind === 'client_missing') return c.json({ ok: false, error: 'Cliente no encontrado' }, 404);
        if (result.kind === 'service_missing') return c.json({ ok: false, error: 'Servicio no encontrado' }, 404);
        if (result.kind === 'appointment_missing') return c.json({ ok: false, error: 'Cita no encontrada' }, 404);
        void syncToGoogleCalendar(profile, result.appointment, 'update');
        return c.json({ ok: true, appointment: result.appointment });
    });

    /** Crea el enlace de videollamada de una cita online, o guarda uno propio. */
    app.post('/appointments/:id/meeting-link', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const owned = and(eq(agendaAppointments.id, c.req.param('id') ?? ''), eq(agendaAppointments.professionalId, profile.id));
        const [appointment] = await db.select().from(agendaAppointments).where(owned).limit(1);
        if (!appointment) return c.json({ ok: false, error: 'Cita no encontrada' }, 404);
        if (appointment.modality !== 'online') return c.json({ ok: false, error: 'Esta cita no es online.' }, 400);

        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const ownUrl = typeof body.meetingUrl === 'string' ? body.meetingUrl.trim() : '';
        if (ownUrl) {
            if (ownUrl.length > 500 || !/^https:\/\/[^\s/]+\.[^\s]+$/i.test(ownUrl)) {
                return c.json({ ok: false, error: 'Pega un enlace completo, que empiece con https://' }, 400);
            }
            await db.update(agendaAppointments).set({ meetingUrl: ownUrl, updatedAt: new Date() }).where(owned);
            return c.json({ ok: true, meetingUrl: ownUrl });
        }
        if (appointment.meetingUrl) return c.json({ ok: true, meetingUrl: appointment.meetingUrl });
        if (!profile.googleAccessToken || !profile.googleCalendarId) {
            return c.json({ ok: false, error: 'Google Calendar no está conectado. Conéctalo en Configuración → Integraciones o pega aquí tu enlace.' }, 409);
        }
        try {
            const result = await syncToGoogleCalendar(profile, appointment, 'update', { throwOnError: true });
            if (result?.meetingUrl) return c.json({ ok: true, meetingUrl: result.meetingUrl });
        } catch (error) {
            if (isGoogleConnectionExpired(error)) {
                return c.json({ ok: false, error: 'Google cerró la conexión con tu calendario. Vuelve a conectarlo en Configuración → Integraciones o pega aquí tu enlace.' }, 409);
            }
        }
        return c.json({ ok: false, error: 'Google no entregó el enlace. Intenta de nuevo o pega aquí el tuyo.' }, 502);
    });

    app.post('/appointments/:id/resend-reminder', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const providedEmail = typeof body.email === 'string' ? body.email.trim() : '';
        if (providedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(providedEmail)) {
            return c.json({ ok: false, error: 'Ingresa un correo electrónico válido.' }, 400);
        }

        const [appointment] = await db.select().from(agendaAppointments).where(and(
            eq(agendaAppointments.id, id),
            eq(agendaAppointments.professionalId, profile.id),
        )).limit(1);
        if (!appointment) return c.json({ ok: false, error: 'Cita no encontrada' }, 404);
        const canRemindCompletedUnpaid = appointment.status === 'completed'
            && appointment.paymentStatus !== 'paid'
            && Number(appointment.price ?? 0) > 0;
        if (!['pending', 'confirmed'].includes(appointment.status) && !canRemindCompletedUnpaid) {
            return c.json({ ok: false, error: 'Solo puedes reenviar recordatorios de citas pendientes, confirmadas o atendidas con pago pendiente.' }, 400);
        }

        let linkedClient: { id: string; email: string | null } | null = null;
        if (appointment.clientId) {
            const [found] = await db.select({
                id: agendaClients.id,
                email: agendaClients.email,
            }).from(agendaClients).where(and(
                eq(agendaClients.id, appointment.clientId),
                eq(agendaClients.professionalId, profile.id),
            )).limit(1);
            linkedClient = found ?? null;
        }

        const targetEmail = providedEmail || appointment.clientEmail?.trim() || linkedClient?.email?.trim() || '';
        if (!targetEmail) {
            return c.json({ ok: false, error: 'Agrega un correo electrónico para enviar el recordatorio.' }, 400);
        }

        let updatedAppointment = appointment;
        if (targetEmail !== (appointment.clientEmail ?? '')) {
            const [updated] = await db.update(agendaAppointments).set({
                clientEmail: targetEmail,
                updatedAt: new Date(),
            }).where(and(
                eq(agendaAppointments.id, appointment.id),
                eq(agendaAppointments.professionalId, profile.id),
            )).returning();
            if (updated) updatedAppointment = updated;
        }
        if (linkedClient && !linkedClient.email) {
            await db.update(agendaClients).set({
                email: targetEmail,
                updatedAt: new Date(),
            }).where(and(
                eq(agendaClients.id, linkedClient.id),
                eq(agendaClients.professionalId, profile.id),
            ));
        }

        const tz = profile.timezone ?? 'America/Santiago';
        const datePart = updatedAppointment.startsAt.toLocaleDateString('es-CL', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            timeZone: tz,
        });
        const timePart = updatedAppointment.startsAt.toLocaleTimeString('es-CL', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
            timeZone: tz,
        });
        const dateLabel = `${datePart} a las ${timePart}`;
        const agendaAppUrl = asString(process.env.AGENDA_APP_URL) || 'https://simpleagenda.app';
        const cancelUrl = `${agendaAppUrl}/mi-cita?appt=${encodeURIComponent(updatedAppointment.id)}&slug=${encodeURIComponent(profile.slug)}`;
        let reminderMpCheckoutUrl: string | null = updatedAppointment.mpCheckoutUrl ?? null;
        if (
            updatedAppointment.paymentStatus === 'pending'
            && updatedAppointment.bookingPaymentMethod === 'mp'
            && !reminderMpCheckoutUrl
            && profile.acceptsMp
            && profile.mpAccessToken
            && Number(updatedAppointment.price ?? 0) > 0
        ) {
            try {
                const apiUrl = process.env.API_BASE_URL ?? 'http://localhost:4000';
                const { bookingUrl } = resolvePublicProfileUrls(profile);
                const isDeposit = updatedAppointment.depositAmount !== null && updatedAppointment.depositAmount !== undefined;
                const amount = Number(isDeposit ? updatedAppointment.depositAmount : updatedAppointment.price);
                const prefPayload = {
                    externalReference: updatedAppointment.id,
                    title: isDeposit
                        ? `Abono · sesión con ${profile.displayName ?? 'el profesional'}`
                        : `Sesión con ${profile.displayName ?? 'el profesional'}`,
                    amount,
                    currencyId: updatedAppointment.currency ?? profile.currency ?? 'CLP',
                    payerEmail: targetEmail,
                    payerName: updatedAppointment.clientName ?? undefined,
                    backUrls: {
                        success: `${bookingUrl}?payment=success&appt=${updatedAppointment.id}`,
                        failure: `${bookingUrl}?payment=failure&appt=${updatedAppointment.id}`,
                        pending: `${bookingUrl}?payment=pending&appt=${updatedAppointment.id}`,
                    },
                    notificationUrl: `${apiUrl}/api/agenda/mercadopago/webhook?appointment=${updatedAppointment.id}`,
                    accessToken: profile.mpAccessToken,
                    signal: AbortSignal.timeout(8_000),
                };
                let pref: { initPoint: string | null; sandboxInitPoint?: string | null };
                try {
                    pref = await createCheckoutPreference(prefPayload);
                } catch (err) {
                    const refreshedToken = await refreshAgendaMpToken(db, agendaProfessionalProfiles, eq, profile);
                    if (!refreshedToken) throw err;
                    pref = await createCheckoutPreference({ ...prefPayload, accessToken: refreshedToken });
                }
                const resolvedInitPoint = pref.initPoint || pref.sandboxInitPoint || null;
                if (resolvedInitPoint) {
                    const [withCheckout] = await db.update(agendaAppointments).set({
                        mpCheckoutUrl: resolvedInitPoint,
                        updatedAt: new Date(),
                    }).where(and(
                        eq(agendaAppointments.id, updatedAppointment.id),
                        eq(agendaAppointments.professionalId, profile.id),
                    )).returning();
                    reminderMpCheckoutUrl = resolvedInitPoint;
                    if (withCheckout) updatedAppointment = withCheckout;
                }
            } catch (err) {
                console.error('[agenda] Failed to create MP checkout preference on manual reminder:', err);
            }
        }
        const hasPendingOnlinePayment = updatedAppointment.paymentStatus === 'pending'
            && Number(updatedAppointment.price ?? 0) > 0
            && (updatedAppointment.bookingPaymentMethod === 'mp' || updatedAppointment.bookingPaymentMethod === 'transfer' || updatedAppointment.bookingPaymentMethod === 'link');
        const hasCompletedUnpaidBalance = updatedAppointment.status === 'completed'
            && updatedAppointment.paymentStatus !== 'paid'
            && Number(updatedAppointment.price ?? 0) > 0;
        const reminderPaymentMethods = hasPendingOnlinePayment ? {
            requiresAdvancePayment: true,
            mpConnected: Boolean(profile.acceptsMp && profile.mpAccessToken),
            checkoutUrl: updatedAppointment.bookingPaymentMethod === 'mp' ? reminderMpCheckoutUrl : null,
            paymentLinkUrl: updatedAppointment.bookingPaymentMethod === 'link' && profile.acceptsPaymentLink ? (profile.paymentLinkUrl ?? null) : null,
            bankTransferData: updatedAppointment.bookingPaymentMethod === 'transfer' && profile.acceptsTransfer ? ((profile.bankTransferData ?? null) as Record<string, string> | null) : null,
            instructions: profile.advancePaymentInstructions ?? null,
        } : hasCompletedUnpaidBalance && (profile.acceptsTransfer || profile.acceptsPaymentLink || (profile.acceptsMp && reminderMpCheckoutUrl)) ? {
            requiresAdvancePayment: true,
            mpConnected: Boolean(profile.acceptsMp && profile.mpAccessToken),
            checkoutUrl: reminderMpCheckoutUrl,
            paymentLinkUrl: profile.acceptsPaymentLink ? (profile.paymentLinkUrl ?? null) : null,
            bankTransferData: profile.acceptsTransfer ? ((profile.bankTransferData ?? null) as Record<string, string> | null) : null,
            instructions: profile.advancePaymentInstructions ?? null,
        } : null;

        try {
            const delivered = await sendAppointmentReminderEmail(targetEmail, {
                clientName: updatedAppointment.clientName ?? 'Paciente',
                professionalName: profile.displayName ?? 'el profesional',
                dateLabel,
                modality: updatedAppointment.modality,
                meetingUrl: updatedAppointment.meetingUrl,
                location: updatedAppointment.location,
                cancelUrl,
                appUrl: agendaAppUrl,
                kind: 'manual',
                policies: bookingEmailPolicies(profile, agendaAppUrl, updatedAppointment),
                price: updatedAppointment.price,
                currency: updatedAppointment.currency,
                depositAmount: updatedAppointment.depositAmount ?? null,
                paymentMethods: reminderPaymentMethods,
            });
            await logNotification({
                professionalId: profile.id,
                appointmentId: updatedAppointment.id,
                clientId: updatedAppointment.clientId,
                channel: 'email',
                eventType: 'reminder_manual',
                recipient: targetEmail,
                status: delivered ? 'sent' : 'skipped',
            });
            return c.json({ ok: true, email: targetEmail, delivered, appointment: updatedAppointment });
        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : String(err);
            await logNotification({
                professionalId: profile.id,
                appointmentId: updatedAppointment.id,
                clientId: updatedAppointment.clientId,
                channel: 'email',
                eventType: 'reminder_manual',
                recipient: targetEmail,
                status: 'failed',
                errorMessage,
            });
            console.error('[agenda] Manual reminder email failed for', updatedAppointment.id, ':', err);
            return c.json({ ok: false, error: 'No pudimos enviar el correo recordatorio. Intenta nuevamente.' }, 502);
        }
    });

    app.patch('/appointments/:id/status', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const status = String(body.status ?? '');
        if (!['pending','confirmed','completed','cancelled','no_show'].includes(status)) return c.json({ ok: false, error: 'Estado inválido' }, 400);
        const patch: Record<string, unknown> = { status, updatedAt: new Date() };
        if (status === 'cancelled') { patch.cancelledAt = new Date(); patch.cancelledBy = 'professional'; if (typeof body.cancellationReason === 'string') patch.cancellationReason = body.cancellationReason; }
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [prev] = await tx.select().from(agendaAppointments).where(and(
                eq(agendaAppointments.id, id),
                eq(agendaAppointments.professionalId, current.id),
            )).limit(1).for('update');
            if (!prev) return { kind: 'missing' as const };
            const [updated] = await tx.update(agendaAppointments).set(patch).where(and(
                eq(agendaAppointments.id, id),
                eq(agendaAppointments.professionalId, current.id),
            )).returning();
            if (!updated) return { kind: 'missing' as const };
            if (status === 'cancelled' && prev.status !== 'cancelled' && prev.clientPackId) {
                const [pack] = await tx.select().from(agendaClientPacks).where(and(
                    eq(agendaClientPacks.id, prev.clientPackId),
                    eq(agendaClientPacks.professionalId, current.id),
                )).limit(1).for('update');
                if (pack && pack.sessionsUsed > 0) {
                    const sessionsUsed = Math.max(0, pack.sessionsUsed - 1);
                    await tx.update(agendaClientPacks).set({
                        sessionsUsed,
                        status: pack.status === 'completed' && sessionsUsed < pack.sessionsTotal ? 'active' : pack.status,
                        updatedAt: new Date(),
                    }).where(and(
                        eq(agendaClientPacks.id, pack.id),
                        eq(agendaClientPacks.professionalId, current.id),
                    ));
                }
            }
            return { kind: 'updated' as const, prev, appointment: updated };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (result.kind === 'missing') return c.json({ ok: false, error: 'Cita no encontrada' }, 404);
        const { prev, appointment: updated } = result;
        if (status === 'cancelled') { void syncToGoogleCalendar(profile, updated, 'delete'); }
        else { void syncToGoogleCalendar(profile, updated, 'update'); }
        if (status === 'completed' && !isFreePlan(profile) && profile.surveyAutoEnabled !== false) {
            // No bloquea el cierre de cita si falla el correo.
            void sendAppointmentSurvey(profile, updated).catch(() => undefined);
        }
        emitTimelineEvent(db, timelineEvents, {
            type: 'booking.status_changed',
            business: agendaBusiness(profile.id),
            person: agendaClientPerson(updated.clientId),
            subject: { kind: 'agenda_appointment', id: updated.id },
            actor: 'professional',
            payload: { from: prev.status, to: status },
        });
        return c.json({ ok: true, appointment: updated });
    });

    app.post('/appointments/:id/cancel-series', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const scope = body.scope === 'all' ? 'all' : 'future';
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [anchor] = await tx.select().from(agendaAppointments).where(and(
                eq(agendaAppointments.id, id),
                eq(agendaAppointments.professionalId, current.id),
            )).limit(1).for('update');
            if (!anchor) return { kind: 'missing' as const, cancelled: [] as any[] };
            if (!anchor.seriesId) return { kind: 'not_series' as const, cancelled: [] as any[] };
            const conditions: SQL[] = [
                eq(agendaAppointments.professionalId, current.id),
                eq(agendaAppointments.seriesId, anchor.seriesId),
                or(eq(agendaAppointments.status, 'confirmed'), eq(agendaAppointments.status, 'pending')),
            ];
            if (scope === 'future') conditions.push(gte(agendaAppointments.startsAt, anchor.startsAt));
            const cancelled = await tx.update(agendaAppointments).set({
                status: 'cancelled',
                cancelledAt: new Date(),
                cancelledBy: 'professional',
                cancellationReason: typeof body.cancellationReason === 'string' ? body.cancellationReason : null,
                updatedAt: new Date(),
            }).where(and(...conditions)).returning();
            return { kind: 'cancelled' as const, cancelled };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (result.kind === 'missing') return c.json({ ok: false, error: 'Cita no encontrada' }, 404);
        if (result.kind === 'not_series') return c.json({ ok: false, error: 'La cita no pertenece a una serie' }, 400);
        const { cancelled } = result;
        for (const appt of cancelled) {
            void syncToGoogleCalendar(profile, appt, 'delete');
            emitTimelineEvent(db, timelineEvents, {
                type: 'booking.status_changed',
                business: agendaBusiness(profile.id),
                person: agendaClientPerson(appt.clientId),
                subject: { kind: 'agenda_appointment', id: appt.id },
                actor: 'professional',
                payload: { from: 'confirmed', to: 'cancelled', scope },
            });
        }
        return c.json({ ok: true, count: cancelled.length, cancelled });
    });

    // ── Stats & Analytics ─────────────────────────────────────────────────────
    app.get('/stats', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: true, stats: { todayCount: 0, activeClients: 0, pendingPayments: 0, nextAppointment: null, weeklyData: [], thisMonthRevenue: 0, lastMonthRevenue: 0, thisMonthAppointments: 0, hasServices: false, hasRules: false, hasLocations: false } });
        const now = new Date();
        const todayStart = new Date(now); todayStart.setHours(0,0,0,0);
        const todayEnd = new Date(now); todayEnd.setHours(23,59,59,999);
        const dow = now.getDay(); const dtm = dow === 0 ? -6 : 1-dow;
        const weekStart = new Date(now); weekStart.setDate(now.getDate()+dtm); weekStart.setHours(0,0,0,0);
        const weekEnd = new Date(weekStart); weekEnd.setDate(weekStart.getDate()+6); weekEnd.setHours(23,59,59,999);
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
        const monthEnd = new Date(now.getFullYear(), now.getMonth()+1, 0, 23,59,59,999);
        const lastMonthStart = new Date(now.getFullYear(), now.getMonth()-1, 1);
        const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23,59,59,999);
        const [todayAppts,activeClientsResult,pendingPaymentsResult,nextAppt,weeklyAppts,thisMonthPaid,lastMonthPaid,thisMonthApptCount,servicesCount,rulesCount,locationsCount] = await Promise.all([
            db.select({ count: sql<number>`count(*)` }).from(agendaAppointments).where(and(eq(agendaAppointments.professionalId,profile.id),gte(agendaAppointments.startsAt,todayStart),lte(agendaAppointments.startsAt,todayEnd),sql`${agendaAppointments.status} NOT IN ('cancelled','no_show')`)),
            db.select({ count: sql<number>`count(*)` }).from(agendaClients).where(and(eq(agendaClients.professionalId,profile.id),eq(agendaClients.status,'active'))),
            db.select({ total: sql<string>`coalesce(sum(amount),0)` }).from(agendaPayments).where(and(eq(agendaPayments.professionalId,profile.id),eq(agendaPayments.status,'pending'))),
            db.select().from(agendaAppointments).where(and(eq(agendaAppointments.professionalId,profile.id),gte(agendaAppointments.startsAt,now),sql`${agendaAppointments.status} NOT IN ('cancelled','no_show')`)).orderBy(asc(agendaAppointments.startsAt)).limit(1),
            db.select({ day: sql<string>`DATE(${agendaAppointments.startsAt})`, count: sql<number>`count(*)` }).from(agendaAppointments).where(and(eq(agendaAppointments.professionalId,profile.id),gte(agendaAppointments.startsAt,weekStart),lte(agendaAppointments.startsAt,weekEnd),sql`${agendaAppointments.status} NOT IN ('cancelled','no_show')`)).groupBy(sql`DATE(${agendaAppointments.startsAt})`),
            db.select({ total: sql<string>`coalesce(sum(amount),0)` }).from(agendaPayments).where(and(eq(agendaPayments.professionalId,profile.id),eq(agendaPayments.status,'paid'),gte(agendaPayments.paidAt,monthStart),lte(agendaPayments.paidAt,monthEnd))),
            db.select({ total: sql<string>`coalesce(sum(amount),0)` }).from(agendaPayments).where(and(eq(agendaPayments.professionalId,profile.id),eq(agendaPayments.status,'paid'),gte(agendaPayments.paidAt,lastMonthStart),lte(agendaPayments.paidAt,lastMonthEnd))),
            db.select({ count: sql<number>`count(*)` }).from(agendaAppointments).where(and(eq(agendaAppointments.professionalId,profile.id),gte(agendaAppointments.startsAt,monthStart),lte(agendaAppointments.startsAt,monthEnd),sql`${agendaAppointments.status} NOT IN ('cancelled','no_show')`)),
            db.select({ count: sql<number>`count(*)` }).from(agendaServices).where(and(eq(agendaServices.professionalId,profile.id),eq(agendaServices.isActive,true))),
            db.select({ count: sql<number>`count(*)` }).from(agendaAvailabilityRules).where(and(eq(agendaAvailabilityRules.professionalId,profile.id),eq(agendaAvailabilityRules.isActive,true))),
            db.select({ count: sql<number>`count(*)` }).from(agendaLocations).where(and(eq(agendaLocations.professionalId,profile.id),eq(agendaLocations.isActive,true))),
        ]);
        const DAY_LABELS = ['L','M','X','J','V','S','D'];
        const weeklyMap = new Map(weeklyAppts.map((r:any)=>[r.day,Number(r.count)]));
        const todayStr = todayStart.toISOString().slice(0,10);
        const weeklyData = Array.from({length:7},(_,i)=>{ const d=new Date(weekStart); d.setDate(weekStart.getDate()+i); const ds=d.toISOString().slice(0,10); return {label:DAY_LABELS[i],date:ds,count:weeklyMap.get(ds)??0,isToday:ds===todayStr}; });
        const hasProAccess = !isFreePlan(profile);
        return c.json({ ok:true, stats:{ todayCount:Number(todayAppts[0]?.count??0), activeClients:Number(activeClientsResult[0]?.count??0), pendingPayments:hasProAccess?Number(pendingPaymentsResult[0]?.total??0):0, nextAppointment:nextAppt[0]??null, weeklyData, thisMonthRevenue:hasProAccess?Number(thisMonthPaid[0]?.total??0):0, lastMonthRevenue:hasProAccess?Number(lastMonthPaid[0]?.total??0):0, thisMonthAppointments:Number(thisMonthApptCount[0]?.count??0), hasServices:Number(servicesCount[0]?.count??0)>0, hasRules:Number(rulesCount[0]?.count??0)>0, hasLocations:Number(locationsCount[0]?.count??0)>0, monthGoal: await monthGoalProgress(profile, now) } });
    });

    app.get('/analytics', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (profile && proGateError(profile)) return c.json({ ok: false, error: proGateError(profile) }, 403);
        if (!profile) return c.json({ ok: true, analytics: { monthly:[], byService:[], topClients:[], noShowRate:0, totalCompleted:0, totalCancelled:0, totalNoShow:0, nps:{avg:null,promoters:0,passives:0,detractors:0,count:0,score:null} } });
        const now = new Date(); const twelveMonthsAgo = new Date(now.getFullYear(),now.getMonth()-11,1);
        const [monthlyRows,serviceRows,topClientsRows,statusCountsRows,npsRows] = await Promise.all([
            db.select({ month: sql<string>`to_char(${agendaPayments.paidAt},'YYYY-MM')`, revenue: sql<string>`coalesce(sum(${agendaPayments.amount}),0)` }).from(agendaPayments).where(and(eq(agendaPayments.professionalId,profile.id),eq(agendaPayments.status,'paid'),gte(agendaPayments.paidAt,twelveMonthsAgo))).groupBy(sql`to_char(${agendaPayments.paidAt},'YYYY-MM')`).orderBy(sql`to_char(${agendaPayments.paidAt},'YYYY-MM')`),
            db.select({ serviceId:agendaServices.id, serviceName:agendaServices.name, count:sql<number>`count(${agendaAppointments.id})`, revenue:sql<string>`coalesce(sum(${agendaAppointments.price}),0)` }).from(agendaAppointments).leftJoin(agendaServices,eq(agendaAppointments.serviceId,agendaServices.id)).where(and(eq(agendaAppointments.professionalId,profile.id),gte(agendaAppointments.startsAt,twelveMonthsAgo),sql`${agendaAppointments.status} NOT IN ('cancelled','no_show')`)).groupBy(agendaServices.id,agendaServices.name).orderBy(sql`count(${agendaAppointments.id}) DESC`).limit(10),
            db.select({ clientId:agendaAppointments.clientId, clientName:agendaAppointments.clientName, count:sql<number>`count(*)` }).from(agendaAppointments).where(and(eq(agendaAppointments.professionalId,profile.id),gte(agendaAppointments.startsAt,twelveMonthsAgo),sql`${agendaAppointments.status} NOT IN ('cancelled','no_show')`)).groupBy(agendaAppointments.clientId,agendaAppointments.clientName).orderBy(sql`count(*) DESC`).limit(10),
            db.select({ status:agendaAppointments.status, count:sql<number>`count(*)` }).from(agendaAppointments).where(eq(agendaAppointments.professionalId,profile.id)).groupBy(agendaAppointments.status),
            db.select({ score:agendaNpsResponses.score }).from(agendaNpsResponses).where(and(eq(agendaNpsResponses.professionalId,profile.id),sql`${agendaNpsResponses.submittedAt} IS NOT NULL`)),
        ]);
        const monthlyMap = new Map<string, number>(monthlyRows.map((r:any)=>[String(r.month),Number(r.revenue)]));
        const MONTH_LABELS = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
        const monthly: any[] = [];
        for (let i=11;i>=0;i--) { const d=new Date(now.getFullYear(),now.getMonth()-i,1); const key=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; monthly.push({month:key,label:MONTH_LABELS[d.getMonth()],revenue:monthlyMap.get(key)??0}); }
        const statusMap = new Map<string, number>(statusCountsRows.map((r:any)=>[String(r.status),Number(r.count)]));
        const totalCompleted=statusMap.get('completed')??0; const totalCancelled=statusMap.get('cancelled')??0; const totalNoShow=statusMap.get('no_show')??0;
        let promoters=0,passives=0,detractors=0,sum=0;
        for (const r of npsRows) { const s=(r as any).score??-1; if(s<0) continue; sum+=s; if(s>=9) promoters++; else if(s>=7) passives++; else detractors++; }
        const npsCount=promoters+passives+detractors; const finished=totalCompleted+totalNoShow;
        return c.json({ ok:true, analytics:{ monthly, byService:serviceRows.map((r:any)=>({serviceId:r.serviceId??null,serviceName:r.serviceName??'Sin servicio',count:Number(r.count??0),revenue:Number(r.revenue??0)})), topClients:topClientsRows.map((r:any)=>({clientId:r.clientId,clientName:r.clientName??'—',count:Number(r.count??0)})), noShowRate:finished>0?totalNoShow/finished:0, totalCompleted, totalCancelled, totalNoShow, nps:{avg:npsCount>0?sum/npsCount:null,promoters,passives,detractors,count:npsCount,score:npsCount>0?Math.round(((promoters-detractors)/npsCount)*100):null} } });
    });

    // ── NPS ───────────────────────────────────────────────────────────────────
    app.get('/nps', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (profile && proGateError(profile)) return c.json({ ok: false, error: proGateError(profile) }, 403);
        if (!profile) return c.json({ ok: true, responses: [] });
        const rows = await db.select({
            id: agendaNpsResponses.id,
            score: agendaNpsResponses.score,
            ratingStars: agendaNpsResponses.ratingStars,
            comment: agendaNpsResponses.comment,
            publicConsent: agendaNpsResponses.publicConsent,
            isPublic: agendaNpsResponses.isPublic,
            submittedAt: agendaNpsResponses.submittedAt,
            sentAt: agendaNpsResponses.sentAt,
            appointmentId: agendaNpsResponses.appointmentId,
            clientName: agendaAppointments.clientName,
        }).from(agendaNpsResponses).leftJoin(agendaAppointments,eq(agendaNpsResponses.appointmentId,agendaAppointments.id)).where(and(eq(agendaNpsResponses.professionalId,profile.id),sql`${agendaNpsResponses.submittedAt} IS NOT NULL`)).orderBy(desc(agendaNpsResponses.submittedAt)).limit(100);
        return c.json({ ok: true, responses: rows });
    });

    app.patch('/nps/:id/visibility', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        if (proGateError(profile)) return c.json({ ok: false, error: proGateError(profile) }, 403);
        const id = c.req.param('id') ?? '';
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const isPublic = body.isPublic === true;

        const record = await db.query.agendaNpsResponses.findFirst({
            where: and(eq(agendaNpsResponses.id, id), eq(agendaNpsResponses.professionalId, profile.id)),
        });
        if (!record || !record.submittedAt) return c.json({ ok: false, error: 'Reseña no encontrada' }, 404);
        if (isPublic && !record.publicConsent) {
            return c.json({ ok: false, error: 'El paciente no autorizó publicar esta opinión.' }, 400);
        }

        await db.update(agendaNpsResponses)
            .set({ isPublic })
            .where(eq(agendaNpsResponses.id, record.id));
        return c.json({ ok: true, isPublic });
    });

    app.post('/nps/for-appointment', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        if (proGateError(profile)) return c.json({ ok: false, error: proGateError(profile) }, 403);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const appointmentId = typeof body.appointmentId === 'string' ? body.appointmentId : '';
        if (!appointmentId) return c.json({ ok: false, error: 'appointmentId requerido' }, 400);
        const appt = await db.query.agendaAppointments.findFirst({ where: and(eq(agendaAppointments.id,appointmentId),eq(agendaAppointments.professionalId,profile.id)) });
        if (!appt) return c.json({ ok: false, error: 'Cita no encontrada' }, 404);
        const out = await ensureNpsForAppointment(profile.id,appointmentId,appt.clientId);
        return c.json({ ok: true, token: out?.token ?? null });
    });

    // ── Referrals ─────────────────────────────────────────────────────────────
    app.get('/referrals', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: true, referrals: [], stats: { total:0, converted:0, pending:0, rewarded:0 } });
        if (proGateError(profile)) return c.json({ ok: false, error: proGateError(profile) }, 403);
        const rows = await db.select({ id:agendaReferrals.id, referrerClientId:agendaReferrals.referrerClientId, refereeClientId:agendaReferrals.refereeClientId, refereeName:agendaReferrals.refereeName, refereePhone:agendaReferrals.refereePhone, status:agendaReferrals.status, rewardNote:agendaReferrals.rewardNote, createdAt:agendaReferrals.createdAt, convertedAt:agendaReferrals.convertedAt, rewardedAt:agendaReferrals.rewardedAt, referrerFirstName:agendaClients.firstName, referrerLastName:agendaClients.lastName }).from(agendaReferrals).leftJoin(agendaClients,eq(agendaReferrals.referrerClientId,agendaClients.id)).where(eq(agendaReferrals.professionalId,profile.id)).orderBy(desc(agendaReferrals.createdAt)).limit(200);
        const stats={total:rows.length,converted:0,pending:0,rewarded:0};
        for (const r of rows) { if(r.status==='converted') stats.converted++; else if(r.status==='pending') stats.pending++; else if(r.status==='rewarded') stats.rewarded++; }
        return c.json({ ok: true, referrals: rows, stats });
    });

    app.post('/referrals', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        if (proGateError(profile)) return c.json({ ok: false, error: proGateError(profile) }, 403);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const referrerClientId = typeof body.referrerClientId === 'string' ? body.referrerClientId : '';
        if (!referrerClientId) return c.json({ ok: false, error: 'Selecciona quién refirió' }, 400);
        const refereeName = typeof body.refereeName === 'string' ? body.refereeName.trim().slice(0,200) : '';
        const refereeClientId = typeof body.refereeClientId === 'string' && body.refereeClientId ? body.refereeClientId : null;
        if (!refereeName && !refereeClientId) return c.json({ ok: false, error: 'Indica el nombre del referido' }, 400);
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [referrer] = await tx.select({ id: agendaClients.id }).from(agendaClients).where(and(
                eq(agendaClients.id, referrerClientId),
                eq(agendaClients.professionalId, current.id),
            )).limit(1);
            if (!referrer) return { kind: 'referrer_missing' as const };
            if (refereeClientId) {
                const [referee] = await tx.select({ id: agendaClients.id }).from(agendaClients).where(and(
                    eq(agendaClients.id, refereeClientId),
                    eq(agendaClients.professionalId, current.id),
                )).limit(1);
                if (!referee) return { kind: 'referee_missing' as const };
            }
            const [referral] = await tx.insert(agendaReferrals).values({
                professionalId: current.id,
                referrerClientId,
                refereeClientId,
                refereeName: refereeName || null,
                refereePhone: typeof body.refereePhone === 'string' ? body.refereePhone.trim().slice(0, 40) : null,
                rewardNote: typeof body.rewardNote === 'string' ? body.rewardNote.slice(0, 500) : null,
            }).returning();
            return { kind: 'created' as const, referral };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (result.kind === 'referrer_missing') return c.json({ ok: false, error: 'Paciente no encontrado' }, 404);
        if (result.kind === 'referee_missing') return c.json({ ok: false, error: 'Paciente referido no encontrado' }, 404);
        const created = result.referral;
        emitTimelineEvent(db, timelineEvents, {
            type: 'referral.created',
            business: agendaBusiness(profile.id),
            person: agendaClientPerson(referrerClientId),
            subject: { kind: 'agenda_referral', id: created.id },
            actor: 'professional',
            payload: { refereeName: created.refereeName, refereeClientId: created.refereeClientId },
        });
        return c.json({ ok: true, referral: created });
    });

    app.patch('/referrals/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        if (proGateError(profile)) return c.json({ ok: false, error: proGateError(profile) }, 403);
        const id = c.req.param('id') ?? '';
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const patch: Record<string, unknown> = {};
        if (typeof body.status==='string' && (REFERRAL_STATUSES as readonly string[]).includes(body.status)) { patch.status=body.status; if(body.status==='converted') patch.convertedAt=new Date(); else if(body.status==='rewarded') patch.rewardedAt=new Date(); }
        if (typeof body.rewardNote==='string') patch.rewardNote=body.rewardNote.slice(0,500);
        if (typeof body.refereeClientId==='string') patch.refereeClientId = body.refereeClientId || null;
        if (Object.keys(patch).length===0) return c.json({ ok: false, error: 'Sin cambios' }, 400);
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            if (typeof patch.refereeClientId === 'string') {
                const [referee] = await tx.select({ id: agendaClients.id }).from(agendaClients).where(and(
                    eq(agendaClients.id, patch.refereeClientId),
                    eq(agendaClients.professionalId, current.id),
                )).limit(1);
                if (!referee) return { kind: 'referee_missing' as const };
            }
            const [updated] = await tx.update(agendaReferrals).set(patch).where(and(
                eq(agendaReferrals.id, id),
                eq(agendaReferrals.professionalId, current.id),
            )).returning();
            return updated ? { kind: 'updated' as const, referral: updated } : { kind: 'missing' as const };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (result.kind === 'referee_missing') return c.json({ ok: false, error: 'Paciente referido no encontrado' }, 404);
        if (result.kind === 'missing') return c.json({ ok: false, error: 'Referido no encontrado' }, 404);
        const updated = result.referral;
        if (body.status === 'converted' || body.status === 'rewarded') {
            emitTimelineEvent(db, timelineEvents, {
                type: body.status === 'converted' ? 'referral.converted' : 'referral.rewarded',
                business: agendaBusiness(profile.id),
                person: agendaClientPerson(updated.referrerClientId),
                subject: { kind: 'agenda_referral', id: updated.id },
                actor: 'professional',
                payload: { status: updated.status },
            });
        }
        return c.json({ ok: true, referral: updated });
    });

    app.delete('/referrals/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        if (proGateError(profile)) return c.json({ ok: false, error: proGateError(profile) }, 403);
        const id = c.req.param('id') ?? '';
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [deleted] = await tx.delete(agendaReferrals).where(and(
                eq(agendaReferrals.id, id),
                eq(agendaReferrals.professionalId, current.id),
            )).returning({ id: agendaReferrals.id });
            return { deleted: Boolean(deleted) };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (!result.deleted) return c.json({ ok: false, error: 'Referido no encontrado' }, 404);
        return c.json({ ok: true });
    });

    // ── Promotions ────────────────────────────────────────────────────────────
    app.get('/promotions', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const rows = await db.select().from(agendaPromotions).where(eq(agendaPromotions.professionalId, profile.id)).orderBy(desc(agendaPromotions.createdAt));
        return c.json({ ok: true, promotions: rows });
    });

    app.post('/promotions', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        if (proGateError(profile)) return c.json({ ok: false, error: proGateError(profile) }, 403);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const label = typeof body.label === 'string' ? body.label.trim() : '';
        if (!label) return c.json({ ok: false, error: 'Falta el nombre de la promoción.' }, 400);
        const discountType = typeof body.discountType === 'string' && PROMOTION_DISCOUNT_TYPES.has(body.discountType) ? body.discountType : 'percent';
        const discountValue = parseOptionalNumber(body.discountValue);
        if (discountValue === null || discountValue <= 0) return c.json({ ok: false, error: 'El descuento debe ser mayor a 0.' }, 400);
        if (discountType === 'percent' && discountValue > 100) return c.json({ ok: false, error: 'El porcentaje no puede superar 100.' }, 400);
        const appliesTo = typeof body.appliesTo === 'string' && PROMOTION_APPLIES_TO.has(body.appliesTo) ? body.appliesTo : 'all';
        const serviceIds: string[] = Array.isArray(body.serviceIds) ? body.serviceIds.filter((x): x is string => typeof x === 'string') : [];
        if (!await areProfileAppointmentServices(profile.id, serviceIds)) return c.json({ ok: false, error: 'Uno o más servicios no pertenecen a este espacio.' }, 400);
        if (appliesTo === 'services' && serviceIds.length === 0) return c.json({ ok: false, error: 'Selecciona al menos un servicio.' }, 400);
        const code = normalizePromoCode(body.code);
        const startsAt = parseOptionalDate(body.startsAt); const endsAt = parseOptionalDate(body.endsAt);
        if (startsAt && endsAt && endsAt < startsAt) return c.json({ ok: false, error: 'La fecha de fin es anterior al inicio.' }, 400);
        const minAmountN = parseOptionalNumber(body.minAmount); const maxUsesN = parseOptionalNumber(body.maxUses);
        try {
            const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
                if (!await areProfileAppointmentServices(current.id, serviceIds, tx)) return { kind: 'service_missing' as const };
                const [created] = await tx.insert(agendaPromotions).values({
                    professionalId: current.id,
                    code,
                    label,
                    description: typeof body.description === 'string' ? body.description : null,
                    discountType,
                    discountValue: String(discountValue),
                    appliesTo,
                    serviceIds,
                    minAmount: minAmountN !== null ? String(minAmountN) : null,
                    maxUses: maxUsesN !== null ? Math.floor(maxUsesN) : null,
                    startsAt,
                    endsAt,
                    isActive: body.isActive === false ? false : true,
                }).returning();
                return { kind: 'created' as const, promotion: created };
            });
            if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
            if (result.kind === 'service_missing') return c.json({ ok: false, error: 'Uno o más servicios no pertenecen a este espacio.' }, 400);
            const created = result.promotion;
            await logAudit({ professionalId: profile.id, entityType: 'promotion', entityId: created.id, action: 'create', metadata: { code, discountType, discountValue }, ctx: c });
            return c.json({ ok: true, promotion: created });
        } catch (err: unknown) { if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === '23505') return c.json({ ok: false, error: 'Ya existe un cupón con ese código.' }, 409); throw err; }
    });

    app.patch('/promotions/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        if (proGateError(profile)) return c.json({ ok: false, error: proGateError(profile) }, 403);
        const id = c.req.param('id') ?? '';
        const existing = await db.query.agendaPromotions.findFirst({ where: and(eq(agendaPromotions.id, id), eq(agendaPromotions.professionalId, profile.id)) });
        if (!existing) return c.json({ ok: false, error: 'Promoción no encontrada' }, 404);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const patch: Record<string, unknown> = { updatedAt: new Date() };
        if (typeof body.label === 'string') { const l = body.label.trim(); if (!l) return c.json({ ok: false, error: 'El nombre no puede estar vacío.' }, 400); patch.label = l; }
        if ('description' in body) patch.description = typeof body.description === 'string' ? body.description : null;
        if (typeof body.code !== 'undefined') patch.code = normalizePromoCode(body.code);
        if (typeof body.discountType === 'string' && PROMOTION_DISCOUNT_TYPES.has(body.discountType)) patch.discountType = body.discountType;
        if ('discountValue' in body) { const v = parseOptionalNumber(body.discountValue); if (v === null || v <= 0) return c.json({ ok: false, error: 'Descuento inválido.' }, 400); if ((patch.discountType ?? existing.discountType) === 'percent' && v > 100) return c.json({ ok: false, error: 'El porcentaje no puede superar 100.' }, 400); patch.discountValue = String(v); }
        if (typeof body.appliesTo === 'string' && PROMOTION_APPLIES_TO.has(body.appliesTo)) patch.appliesTo = body.appliesTo;
        if (Array.isArray(body.serviceIds)) {
            const serviceIds = body.serviceIds.filter((x): x is string => typeof x === 'string');
            if (!await areProfileAppointmentServices(profile.id, serviceIds)) return c.json({ ok: false, error: 'Uno o más servicios no pertenecen a este espacio.' }, 400);
            patch.serviceIds = serviceIds;
        }
        if ('minAmount' in body) { const v = parseOptionalNumber(body.minAmount); patch.minAmount = v !== null ? String(v) : null; }
        if ('maxUses' in body) { const v = parseOptionalNumber(body.maxUses); patch.maxUses = v !== null ? Math.floor(v) : null; }
        if ('startsAt' in body) patch.startsAt = parseOptionalDate(body.startsAt);
        if ('endsAt' in body) patch.endsAt = parseOptionalDate(body.endsAt);
        if (typeof body.isActive === 'boolean') patch.isActive = body.isActive;
        try {
            const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
                const [currentPromotion] = await tx.select().from(agendaPromotions).where(and(
                    eq(agendaPromotions.id, id),
                    eq(agendaPromotions.professionalId, current.id),
                )).limit(1).for('update');
                if (!currentPromotion) return { kind: 'missing' as const };
                if (typeof patch.discountValue === 'string'
                    && (patch.discountType ?? currentPromotion.discountType) === 'percent'
                    && Number(patch.discountValue) > 100) {
                    return { kind: 'invalid_discount' as const };
                }
                if (Array.isArray(patch.serviceIds)
                    && !await areProfileAppointmentServices(current.id, patch.serviceIds as string[], tx)) {
                    return { kind: 'service_missing' as const };
                }
                const [updated] = await tx.update(agendaPromotions).set(patch).where(and(
                    eq(agendaPromotions.id, id),
                    eq(agendaPromotions.professionalId, current.id),
                )).returning();
                return updated ? { kind: 'updated' as const, promotion: updated } : { kind: 'missing' as const };
            });
            if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
            if (result.kind === 'missing') return c.json({ ok: false, error: 'Promoción no encontrada' }, 404);
            if (result.kind === 'service_missing') return c.json({ ok: false, error: 'Uno o más servicios no pertenecen a este espacio.' }, 400);
            if (result.kind === 'invalid_discount') return c.json({ ok: false, error: 'El porcentaje no puede superar 100.' }, 400);
            const updated = result.promotion;
            await logAudit({ professionalId: profile.id, entityType: 'promotion', entityId: id, action: 'update', metadata: { fields: Object.keys(patch).filter((k) => k !== 'updatedAt') }, ctx: c });
            return c.json({ ok: true, promotion: updated });
        } catch (err: unknown) { if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === '23505') return c.json({ ok: false, error: 'Ya existe un cupón con ese código.' }, 409); throw err; }
    });

    app.delete('/promotions/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        if (proGateError(profile)) return c.json({ ok: false, error: proGateError(profile) }, 403);
        const id = c.req.param('id') ?? '';
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [deleted] = await tx.delete(agendaPromotions).where(and(
                eq(agendaPromotions.id, id),
                eq(agendaPromotions.professionalId, current.id),
            )).returning();
            return { promotion: deleted ?? null };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (!result.promotion) return c.json({ ok: false, error: 'Promoción no encontrada' }, 404);
        const deleted = result.promotion;
        await logAudit({ professionalId: profile.id, entityType: 'promotion', entityId: id, action: 'delete', metadata: { code: deleted.code, label: deleted.label }, ctx: c });
        return c.json({ ok: true });
    });

    // ── Packs ─────────────────────────────────────────────────────────────────
    app.get('/packs', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const rows = await db.select().from(agendaPacks).where(eq(agendaPacks.professionalId, profile.id)).orderBy(agendaPacks.position, desc(agendaPacks.createdAt));
        return c.json({ ok: true, packs: rows });
    });

    app.post('/packs', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        if (proGateError(profile)) return c.json({ ok: false, error: proGateError(profile) }, 403);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        if (!name) return c.json({ ok: false, error: 'Falta el nombre del pack.' }, 400);
        const sessionsCount = parseOptionalNumber(body.sessionsCount);
        if (sessionsCount === null || sessionsCount <= 0) return c.json({ ok: false, error: 'Indica cuántas sesiones incluye el pack.' }, 400);
        const rawPackPrice = parseClpDigits(body.price as string | number | null | undefined);
        const price = rawPackPrice ? Number(rawPackPrice) : NaN;
        if (!Number.isFinite(price) || price < 0) return c.json({ ok: false, error: 'El precio del pack es inválido.' }, 400);
        const appliesTo = typeof body.appliesTo === 'string' && PACK_APPLIES_TO.has(body.appliesTo) ? body.appliesTo : 'all';
        const serviceIds: string[] = Array.isArray(body.serviceIds) ? body.serviceIds.filter((x): x is string => typeof x === 'string') : [];
        if (!await areProfileAppointmentServices(profile.id, serviceIds)) return c.json({ ok: false, error: 'Uno o más servicios no pertenecen a este espacio.' }, 400);
        if (appliesTo === 'services' && serviceIds.length === 0) return c.json({ ok: false, error: 'Selecciona al menos un servicio para este pack.' }, 400);
        const packKind = typeof body.kind === 'string' && PACK_KINDS.has(body.kind) ? body.kind : 'pack';
        const validityDays = packKind === 'membership' ? null : parseOptionalNumber(body.validityDays); const position = parseOptionalNumber(body.position);
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            if (!await areProfileAppointmentServices(current.id, serviceIds, tx)) return { kind: 'service_missing' as const };
            const [pack] = await tx.insert(agendaPacks).values({
                kind: packKind,
                professionalId: current.id,
                name,
                description: typeof body.description === 'string' ? body.description : null,
                sessionsCount: Math.floor(sessionsCount),
                price: String(price),
                currency: typeof body.currency === 'string' ? body.currency : 'CLP',
                appliesTo,
                serviceIds,
                validityDays: validityDays !== null ? Math.floor(validityDays) : null,
                isActive: body.isActive === false ? false : true,
                position: position !== null ? Math.floor(position) : 0,
            }).returning();
            return { kind: 'created' as const, pack };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (result.kind === 'service_missing') return c.json({ ok: false, error: 'Uno o más servicios no pertenecen a este espacio.' }, 400);
        const created = result.pack;
        await logAudit({ professionalId: profile.id, entityType: 'pack', entityId: created.id, action: 'create', metadata: { name, sessionsCount: created.sessionsCount, price: created.price }, ctx: c });
        return c.json({ ok: true, pack: created });
    });

    app.patch('/packs/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        if (proGateError(profile)) return c.json({ ok: false, error: proGateError(profile) }, 403);
        const id = c.req.param('id') ?? '';
        const existing = await db.query.agendaPacks.findFirst({ where: and(eq(agendaPacks.id, id), eq(agendaPacks.professionalId, profile.id)) });
        if (!existing) return c.json({ ok: false, error: 'Pack no encontrado' }, 404);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const patch: Record<string, unknown> = { updatedAt: new Date() };
        if (typeof body.name === 'string') { const n = body.name.trim(); if (!n) return c.json({ ok: false, error: 'El nombre no puede estar vacío.' }, 400); patch.name = n; }
        if ('description' in body) patch.description = typeof body.description === 'string' ? body.description : null;
        if ('sessionsCount' in body) { const v = parseOptionalNumber(body.sessionsCount); if (v === null || v <= 0) return c.json({ ok: false, error: 'Cantidad de sesiones inválida.' }, 400); patch.sessionsCount = Math.floor(v); }
        if ('price' in body) {
            const rawPackPrice = parseClpDigits(body.price as string | number | null | undefined);
            const v = rawPackPrice ? Number(rawPackPrice) : NaN;
            if (!Number.isFinite(v) || v < 0) return c.json({ ok: false, error: 'Precio inválido.' }, 400);
            patch.price = String(v);
        }
        if (typeof body.currency === 'string') patch.currency = body.currency;
        if (typeof body.appliesTo === 'string' && PACK_APPLIES_TO.has(body.appliesTo)) patch.appliesTo = body.appliesTo;
        if (Array.isArray(body.serviceIds)) {
            const serviceIds = body.serviceIds.filter((x): x is string => typeof x === 'string');
            if (!await areProfileAppointmentServices(profile.id, serviceIds)) return c.json({ ok: false, error: 'Uno o más servicios no pertenecen a este espacio.' }, 400);
            patch.serviceIds = serviceIds;
        }
        if ('validityDays' in body) { const v = parseOptionalNumber(body.validityDays); patch.validityDays = v !== null ? Math.floor(v) : null; }
        if (typeof body.kind === 'string' && PACK_KINDS.has(body.kind)) patch.kind = body.kind;
        if ((patch.kind ?? existing.kind) === 'membership') patch.validityDays = null;
        if (typeof body.isActive === 'boolean') patch.isActive = body.isActive;
        if ('position' in body) { const v = parseOptionalNumber(body.position); if (v !== null) patch.position = Math.floor(v); }
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            if (Array.isArray(patch.serviceIds)
                && !await areProfileAppointmentServices(current.id, patch.serviceIds as string[], tx)) {
                return { kind: 'service_missing' as const };
            }
            const [updated] = await tx.update(agendaPacks).set(patch).where(and(
                eq(agendaPacks.id, id),
                eq(agendaPacks.professionalId, current.id),
            )).returning();
            return updated ? { kind: 'updated' as const, pack: updated } : { kind: 'missing' as const };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (result.kind === 'missing') return c.json({ ok: false, error: 'Pack no encontrado' }, 404);
        if (result.kind === 'service_missing') return c.json({ ok: false, error: 'Uno o más servicios no pertenecen a este espacio.' }, 400);
        const updated = result.pack;
        await logAudit({ professionalId: profile.id, entityType: 'pack', entityId: id, action: 'update', metadata: { fields: Object.keys(patch).filter((k) => k !== 'updatedAt') }, ctx: c });
        return c.json({ ok: true, pack: updated });
    });

    app.delete('/packs/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        if (proGateError(profile)) return c.json({ ok: false, error: proGateError(profile) }, 403);
        const id = c.req.param('id') ?? '';
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [deleted] = await tx.delete(agendaPacks).where(and(
                eq(agendaPacks.id, id),
                eq(agendaPacks.professionalId, current.id),
            )).returning();
            return { pack: deleted ?? null };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (!result.pack) return c.json({ ok: false, error: 'Pack no encontrado' }, 404);
        const deleted = result.pack;
        await logAudit({ professionalId: profile.id, entityType: 'pack', entityId: id, action: 'delete', metadata: { name: deleted.name }, ctx: c });
        return c.json({ ok: true });
    });

    // ── Client Packs ──────────────────────────────────────────────────────────
    app.get('/client-packs', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        await renewDueMemberships(new Date(), profile.id).catch((error) => console.error('[agenda] renovación de membresías:', error));
        const clientId = c.req.query('clientId'); const status = c.req.query('status');
        const conditions: SQL[] = [eq(agendaClientPacks.professionalId, profile.id)];
        if (clientId) conditions.push(eq(agendaClientPacks.clientId, clientId));
        if (status && CLIENT_PACK_STATUS.has(status)) conditions.push(eq(agendaClientPacks.status, status));
        const rows = await db.select().from(agendaClientPacks).where(and(...conditions)).orderBy(desc(agendaClientPacks.purchasedAt));
        return c.json({ ok: true, clientPacks: rows });
    });

    app.post('/client-packs', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        if (proGateError(profile)) return c.json({ ok: false, error: proGateError(profile) }, 403);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const clientId = typeof body.clientId === 'string' ? body.clientId : '';
        if (!clientId) return c.json({ ok: false, error: 'Selecciona un cliente.' }, 400);
        const packId = typeof body.packId === 'string' ? body.packId : null;
        let name = typeof body.name === 'string' ? body.name.trim() : '';
        let sessionsTotal = parseOptionalNumber(body.sessionsTotal);
        let pricePaid = parseOptionalNumber(body.pricePaid);
        let currency = typeof body.currency === 'string' ? body.currency : 'CLP';
        let appliesTo = typeof body.appliesTo === 'string' && PACK_APPLIES_TO.has(body.appliesTo) ? body.appliesTo : 'all';
        let serviceIds: string[] = Array.isArray(body.serviceIds) ? body.serviceIds.filter((x): x is string => typeof x === 'string') : [];
        let expiresAt = parseOptionalDate(body.expiresAt);
        let packKind = body.kind === 'membership' ? 'membership' : 'pack';
        let monthlyPrice = parseOptionalNumber(body.monthlyPrice);
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const client = await tx.query.agendaClients.findFirst({ where: and(eq(agendaClients.id, clientId), eq(agendaClients.professionalId, current.id)) });
            if (!client) return { error: 'Cliente no encontrado.', status: 404 as const };
            if (packId) {
                const pack = await tx.query.agendaPacks.findFirst({ where: and(eq(agendaPacks.id, packId), eq(agendaPacks.professionalId, current.id)) });
                if (!pack) return { error: 'Pack no encontrado.', status: 404 as const };
                if (!name) name = pack.name;
                if (sessionsTotal === null) sessionsTotal = pack.sessionsCount;
                if (pricePaid === null && pack.price) pricePaid = Number(pack.price);
                currency = pack.currency; appliesTo = pack.appliesTo;
                if (serviceIds.length === 0) serviceIds = Array.isArray(pack.serviceIds) ? pack.serviceIds : [];
                if (pack.kind === 'membership') {
                    packKind = 'membership';
                    if (monthlyPrice === null) monthlyPrice = Number(pack.price);
                } else if (!expiresAt && pack.validityDays && pack.validityDays > 0) expiresAt = addDays(new Date(), pack.validityDays);
            }
            const membershipFields = packKind === 'membership'
                ? (() => {
                    const startedAt = new Date();
                    expiresAt = null;
                    return { kind: 'membership', monthlyPrice: monthlyPrice !== null ? String(monthlyPrice) : (pricePaid !== null ? String(pricePaid) : null), periodStartedAt: startedAt, renewsAt: addOneMonth(startedAt) };
                })()
                : {};
            if (!await areProfileAppointmentServices(current.id, serviceIds, tx)) return { error: 'Uno o más servicios no pertenecen a este espacio.', status: 400 as const };
            if (!name) return { error: 'Falta el nombre del pack.', status: 400 as const };
            if (sessionsTotal === null || sessionsTotal <= 0) return { error: 'Indica cuántas sesiones incluye el pack.', status: 400 as const };
            const [created] = await tx.insert(agendaClientPacks).values({ professionalId: current.id, packId: packId ?? null, clientId, name, sessionsTotal: Math.floor(sessionsTotal), sessionsUsed: 0, pricePaid: pricePaid !== null ? String(pricePaid) : null, currency, appliesTo, serviceIds, expiresAt, status: 'active', notes: typeof body.notes === 'string' ? body.notes : null, ...membershipFields }).returning();
            return { created };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if ('error' in result) return c.json({ ok: false, error: result.error }, result.status);
        const { created } = result;
        await logAudit({ professionalId: profile.id, entityType: 'client_pack', entityId: created.id, action: 'create', metadata: { clientId, packId, name, sessionsTotal: created.sessionsTotal }, ctx: c });
        emitTimelineEvent(db, timelineEvents, {
            type: 'pack.purchased',
            business: agendaBusiness(profile.id),
            person: agendaClientPerson(clientId),
            subject: { kind: 'agenda_client_pack', id: created.id },
            actor: 'professional',
            payload: { name: created.name, sessionsTotal: created.sessionsTotal, pricePaid: created.pricePaid },
        });
        return c.json({ ok: true, clientPack: created });
    });

    app.patch('/client-packs/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        if (proGateError(profile)) return c.json({ ok: false, error: proGateError(profile) }, 403);
        const id = c.req.param('id') ?? '';
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const patch: Record<string, unknown> = { updatedAt: new Date() };
        if (typeof body.name === 'string') { const n = body.name.trim(); if (!n) return c.json({ ok: false, error: 'El nombre no puede estar vacío.' }, 400); patch.name = n; }
        let sessionsTotal: number | null = null;
        if ('sessionsTotal' in body) { const v = parseOptionalNumber(body.sessionsTotal); if (v === null || v <= 0) return c.json({ ok: false, error: 'Total de sesiones inválido.' }, 400); sessionsTotal = Math.floor(v); patch.sessionsTotal = sessionsTotal; }
        if ('pricePaid' in body) { const v = parseOptionalNumber(body.pricePaid); patch.pricePaid = v !== null ? String(v) : null; }
        if (typeof body.currency === 'string') patch.currency = body.currency;
        if (typeof body.appliesTo === 'string' && PACK_APPLIES_TO.has(body.appliesTo)) patch.appliesTo = body.appliesTo;
        if (Array.isArray(body.serviceIds)) {
            const serviceIds = body.serviceIds.filter((x): x is string => typeof x === 'string');
            patch.serviceIds = serviceIds;
        }
        if ('expiresAt' in body) patch.expiresAt = parseOptionalDate(body.expiresAt);
        if (typeof body.status === 'string' && CLIENT_PACK_STATUS.has(body.status)) patch.status = body.status;
        if ('notes' in body) patch.notes = typeof body.notes === 'string' ? body.notes : null;
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [existing] = await tx.select().from(agendaClientPacks).where(and(
                eq(agendaClientPacks.id, id),
                eq(agendaClientPacks.professionalId, current.id),
            )).limit(1).for('update');
            if (!existing) return { error: 'Bono no encontrado', status: 404 as const };
            if (sessionsTotal !== null && sessionsTotal < existing.sessionsUsed) return { error: 'El total no puede ser menor a las sesiones ya usadas.', status: 400 as const };
            if (Array.isArray(patch.serviceIds) && !await areProfileAppointmentServices(current.id, patch.serviceIds as string[], tx)) {
                return { error: 'Uno o más servicios no pertenecen a este espacio.', status: 400 as const };
            }
            const [updated] = await tx.update(agendaClientPacks).set(patch).where(and(eq(agendaClientPacks.id, id), eq(agendaClientPacks.professionalId, current.id))).returning();
            return { updated };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if ('error' in result) return c.json({ ok: false, error: result.error }, result.status);
        const { updated } = result;
        await logAudit({ professionalId: profile.id, entityType: 'client_pack', entityId: id, action: 'update', metadata: { fields: Object.keys(patch).filter((k) => k !== 'updatedAt') }, ctx: c });
        return c.json({ ok: true, clientPack: updated });
    });

    app.delete('/client-packs/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        if (proGateError(profile)) return c.json({ ok: false, error: proGateError(profile) }, 403);
        const id = c.req.param('id') ?? '';
        const deleted = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [pack] = await tx.delete(agendaClientPacks)
                .where(and(eq(agendaClientPacks.id, id), eq(agendaClientPacks.professionalId, current.id)))
                .returning();
            if (!pack) return { pack: null };
            await tx.update(agendaAppointments)
                .set({ clientPackId: null })
                .where(and(
                    eq(agendaAppointments.clientPackId, id),
                    eq(agendaAppointments.professionalId, current.id),
                ));
            return { pack };
        });
        if (!deleted) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if (!deleted.pack) return c.json({ ok: false, error: 'Bono no encontrado' }, 404);
        await logAudit({ professionalId: profile.id, entityType: 'client_pack', entityId: id, action: 'delete', metadata: { clientId: deleted.pack.clientId, name: deleted.pack.name }, ctx: c });
        return c.json({ ok: true });
    });

    // ── Asistentes (servicios group_event) ────────────────────────────────────
    app.post('/services/:id/attendees', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const serviceId = c.req.param('id') ?? '';
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const clientId = typeof body.clientId === 'string' && body.clientId ? body.clientId : null;
        let clientName = typeof body.clientName === 'string' ? body.clientName.trim() : '';
        let clientEmail = typeof body.clientEmail === 'string' ? body.clientEmail.trim() : '';
        let clientPhone = typeof body.clientPhone === 'string' ? body.clientPhone.trim() : '';
        const pricePaid = parseOptionalNumber(body.pricePaid);
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [service] = await tx.select().from(agendaServices).where(and(
                eq(agendaServices.id, serviceId),
                eq(agendaServices.professionalId, current.id),
            )).limit(1).for('update');
            if (!service || service.kind !== 'group_event') return { error: 'Servicio grupal no encontrado', status: 404 as const };
            if (service.sessionStatus === 'cancelled') return { error: 'Esta sesión está cancelada.', status: 400 as const };
            if (clientId) {
                const cl = await tx.query.agendaClients.findFirst({ where: and(eq(agendaClients.id, clientId), eq(agendaClients.professionalId, current.id)) });
                if (!cl) return { error: 'Cliente no encontrado.', status: 404 as const };
                if (!clientName) clientName = `${cl.firstName} ${cl.lastName ?? ''}`.trim();
                if (!clientEmail) clientEmail = cl.email ?? '';
                if (!clientPhone) clientPhone = cl.phone ?? '';
            }
            if (!clientName) return { error: 'Falta el nombre del asistente.', status: 400 as const };
            const timezone = current.timezone ?? 'America/Santiago';
            const requested = typeof body.sessionStartsAt === 'string' ? new Date(body.sessionStartsAt) : null;
            const [nextStart] = sessionStarts(service, timezone, new Date(), new Date(Date.now() + 366 * 86_400_000));
            const sessionStartsAt = requested && !Number.isNaN(requested.getTime()) ? requested : nextStart ?? service.startsAt;
            if (!sessionStartsAt) return { error: 'Esta sesión no tiene fechas.', status: 400 as const };
            const [bookings, manual] = await Promise.all([
                tx.select({ startsAt: agendaAppointments.startsAt }).from(agendaAppointments).where(and(
                    eq(agendaAppointments.serviceId, serviceId),
                    eq(agendaAppointments.startsAt, sessionStartsAt),
                    sql`${agendaAppointments.status} NOT IN ('cancelled','no_show')`,
                )),
                tx.select({ sessionStartsAt: agendaGroupAttendees.sessionStartsAt }).from(agendaGroupAttendees).where(and(
                    eq(agendaGroupAttendees.sessionId, serviceId),
                    eq(agendaGroupAttendees.professionalId, current.id),
                    sql`${agendaGroupAttendees.status} <> 'cancelled'`,
                )),
            ]);
            if (bookedForSession(sessionStartsAt, bookings, manual, service.startsAt) >= (service.capacity ?? 0)) return { error: 'No hay cupos disponibles en esta fecha.', status: 409 as const };
            const [created] = await tx.insert(agendaGroupAttendees).values({ sessionId: serviceId, sessionStartsAt, professionalId: current.id, clientId, clientName, clientEmail: clientEmail || null, clientPhone: clientPhone || null, status: 'registered', pricePaid: pricePaid !== null ? String(pricePaid) : null, paidAt: pricePaid !== null ? new Date() : null, notes: typeof body.notes === 'string' ? body.notes : null }).returning();
            return { created };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if ('error' in result) return c.json({ ok: false, error: result.error }, result.status);
        const { created } = result;
        await logAudit({ professionalId: profile.id, entityType: 'group_attendee', entityId: created.id, action: 'create', metadata: { serviceId, clientName, clientId }, ctx: c });
        emitTimelineEvent(db, timelineEvents, {
            type: 'group.attendee_registered',
            business: agendaBusiness(profile.id),
            person: agendaClientPerson(clientId),
            subject: { kind: 'agenda_group_attendee', id: created.id },
            actor: 'professional',
            payload: { serviceId, clientName },
        });
        return c.json({ ok: true, attendee: created });
    });

    app.patch('/group-attendees/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const patch: Record<string, unknown> = { updatedAt: new Date() };
        if (typeof body.status === 'string' && GROUP_ATTENDEE_STATUS.has(body.status)) patch.status = body.status;
        if (typeof body.clientName === 'string') { const v = body.clientName.trim(); if (!v) return c.json({ ok: false, error: 'El nombre no puede estar vacío.' }, 400); patch.clientName = v; }
        if ('clientEmail' in body) patch.clientEmail = typeof body.clientEmail === 'string' ? body.clientEmail : null;
        if ('clientPhone' in body) patch.clientPhone = typeof body.clientPhone === 'string' ? body.clientPhone : null;
        const nextPricePaid = 'pricePaid' in body ? parseOptionalNumber(body.pricePaid) : undefined;
        if (nextPricePaid !== undefined) patch.pricePaid = nextPricePaid !== null ? String(nextPricePaid) : null;
        if ('notes' in body) patch.notes = typeof body.notes === 'string' ? body.notes : null;
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [existing] = await tx.select().from(agendaGroupAttendees).where(and(
                eq(agendaGroupAttendees.id, id),
                eq(agendaGroupAttendees.professionalId, current.id),
            )).limit(1).for('update');
            if (!existing) return { error: 'Asistente no encontrado', status: 404 as const };
            if (nextPricePaid !== undefined) {
                if (nextPricePaid !== null && !existing.paidAt) patch.paidAt = new Date();
                if (nextPricePaid === null) patch.paidAt = null;
            }
            const [updated] = await tx.update(agendaGroupAttendees).set(patch).where(and(eq(agendaGroupAttendees.id, id), eq(agendaGroupAttendees.professionalId, current.id))).returning();
            return { updated, previousStatus: existing.status };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if ('error' in result) return c.json({ ok: false, error: result.error }, result.status);
        const { updated, previousStatus } = result;
        if (typeof body.status === 'string' && body.status !== previousStatus) {
            emitTimelineEvent(db, timelineEvents, {
                type: 'group.attendee_status_changed',
                business: agendaBusiness(profile.id),
                person: agendaClientPerson(updated.clientId),
                subject: { kind: 'agenda_group_attendee', id: updated.id },
                actor: 'professional',
                payload: { from: previousStatus, to: updated.status },
            });
        }
        return c.json({ ok: true, attendee: updated });
    });

    app.delete('/group-attendees/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [deleted] = await tx.delete(agendaGroupAttendees).where(and(eq(agendaGroupAttendees.id, id), eq(agendaGroupAttendees.professionalId, current.id))).returning();
            return { deleted: deleted ?? null };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        const { deleted } = result;
        if (!deleted) return c.json({ ok: false, error: 'Asistente no encontrado' }, 404);
        return c.json({ ok: true });
    });

    // ── Payments ──────────────────────────────────────────────────────────────
    app.get('/payments', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: true, payments: [] });
        const payments = await db.select().from(agendaPayments).where(eq(agendaPayments.professionalId, profile.id)).orderBy(desc(agendaPayments.createdAt));
        return c.json({ ok: true, payments });
    });

    /** Exporta todo el negocio en JSON. Disponible en todos los planes: los datos son del profesional. */
    app.get('/export', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const byPro = (table: any) => db.select().from(table).where(eq(table.professionalId, profile.id));
        const [
            services, availability, blockedSlots, locations, clients, tags, attachments,
            appointments, sessionNotes, payments, promotions, packs, clientPacks, nps, referrals,
        ] = await Promise.all([
            byPro(agendaServices), byPro(agendaAvailabilityRules), byPro(agendaBlockedSlots), byPro(agendaLocations),
            byPro(agendaClients), byPro(agendaClientTags), byPro(agendaClientAttachments),
            byPro(agendaAppointments), byPro(agendaSessionNotes), byPro(agendaPayments),
            byPro(agendaPromotions), byPro(agendaPacks), byPro(agendaClientPacks),
            byPro(agendaNpsResponses), byPro(agendaReferrals),
        ]);
        const clientIds = clients.map((client: any) => client.id);
        const tagAssignments = clientIds.length > 0
            ? await db.select().from(agendaClientTagAssignments).where(inArray(agendaClientTagAssignments.clientId, clientIds))
            : [];
        // Nunca exportar credenciales de integraciones (Google, Mercado Pago, etc.).
        const safeProfile = Object.fromEntries(
            Object.entries(profile).filter(([key]) => !/token|secret|password|refresh/i.test(key)),
        );
        await logAudit({ professionalId: profile.id, userId: user.id, entityType: 'profile', entityId: profile.id, action: 'export', ctx: c });
        const stamp = new Date().toISOString().slice(0, 10);
        c.header('Content-Disposition', `attachment; filename="simpleagenda-${profile.slug ?? 'datos'}-${stamp}.json"`);
        c.header('Cache-Control', 'no-store');
        return c.json({
            ok: true,
            exportedAt: new Date().toISOString(),
            format: 'simpleagenda-export-v1',
            profile: safeProfile,
            services, availability, blockedSlots, locations,
            clients, tags, tagAssignments,
            attachments: attachments.map(({ url: _url, storageKey: _key, ...rest }: any) => rest),
            appointments, sessionNotes, payments, promotions, packs, clientPacks,
            npsResponses: nps, referrals,
        });
    });

    async function recordSettledAppointmentPayment(tx: any, professional: { id: string; confirmationMode?: string | null }, payment: any) {
        if (payment.status !== 'paid' || !payment.appointmentId) return null;
        const [appointment] = await tx.select().from(agendaAppointments).where(and(
            eq(agendaAppointments.id, payment.appointmentId),
            eq(agendaAppointments.professionalId, professional.id),
            inArray(agendaAppointments.paymentStatus, ['pending', 'partial', 'not_required']),
        )).limit(1).for('update');
        if (!appointment) return null;
        // Un pago anticipado por Mercado Pago lo confirma el webhook, no un registro manual.
        if (appointment.paymentStatus === 'pending' && appointment.bookingPaymentMethod === 'mp') return null;

        const [ledger] = await tx.select({ total: sql<string>`coalesce(sum(${agendaPayments.amount}), 0)` })
            .from(agendaPayments)
            .where(and(
                eq(agendaPayments.appointmentId, appointment.id),
                eq(agendaPayments.professionalId, professional.id),
                eq(agendaPayments.status, 'paid'),
                eq(agendaPayments.currency, appointment.currency),
            ));
        const next = settledPaymentStatus(
            Number(appointment.price),
            Number(ledger?.total ?? 0),
            appointment.depositAmount !== null ? Number(appointment.depositAmount) : null,
        );
        if (!next || next === appointment.paymentStatus) return null;
        const [updated] = await tx.update(agendaAppointments)
            .set({ paymentStatus: next, ...statusPatchAfterPayment(appointment, next, professional.confirmationMode), updatedAt: new Date() })
            .where(eq(agendaAppointments.id, appointment.id)).returning();
        // Solo se avisa a la persona cuando se confirma el pago anticipado (no al cobrar el saldo).
        return appointment.paymentStatus === 'pending' ? updated : null;
    }

    async function notifySettledAppointment(profile: any, appointment: any) {
        if (!appointment?.clientEmail || !['confirmed', 'pending'].includes(appointment.status)) return;
        let serviceName: string | null = null;
        if (appointment.serviceId) {
            const svc = await db.query.agendaServices.findFirst({
                where: eq(agendaServices.id, appointment.serviceId),
                columns: { name: true },
            }).catch(() => null);
            serviceName = svc?.name ?? null;
        }
        const { baseUrl } = resolvePublicProfileUrls(profile);
        void sendBookingConfirmationEmail(appointment.clientEmail, {
            ...appointment,
            clientName: appointment.clientName ?? 'Cliente',
            professionalName: profile.displayName ?? 'el profesional',
            timezone: profile.timezone ?? 'America/Santiago',
            serviceName,
            policies: bookingEmailPolicies(profile, baseUrl, appointment),
            cancelUrl: `${baseUrl}/mi-cita?appt=${appointment.id}&slug=${profile.slug}`,
            appUrl: baseUrl,
        }).catch((error: unknown) => console.error('[agenda] Payment confirmation email error:', error));
    }

    app.post('/payments', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        if (!body.amount) return c.json({ ok: false, error: 'El monto es requerido' }, 400);
        const requestedAppointmentId = typeof body.appointmentId === 'string' && body.appointmentId ? body.appointmentId : null;
        const requestedClientId = typeof body.clientId === 'string' && body.clientId ? body.clientId : null;
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            let linkedAppointment: typeof agendaAppointments.$inferSelect | null = null;
            if (requestedAppointmentId) {
                const [lockedAppointment] = await tx.select().from(agendaAppointments).where(and(
                    eq(agendaAppointments.id, requestedAppointmentId),
                    eq(agendaAppointments.professionalId, current.id),
                )).limit(1).for('update');
                linkedAppointment = lockedAppointment ?? null;
                if (!linkedAppointment) return { error: 'Cita no encontrada', status: 404 as const };
            }
            if (requestedClientId) {
                const client = await tx.query.agendaClients.findFirst({
                    where: and(
                        eq(agendaClients.id, requestedClientId),
                        eq(agendaClients.professionalId, current.id),
                    ),
                });
                if (!client) return { error: 'Cliente no encontrado', status: 404 as const };
            }
            if (linkedAppointment?.clientId && requestedClientId && linkedAppointment.clientId !== requestedClientId) {
                return { error: 'El cliente no corresponde a esta cita', status: 400 as const };
            }
            const paymentClientId = requestedClientId ?? linkedAppointment?.clientId ?? null;
            const [payment] = await tx.insert(agendaPayments).values({ professionalId: current.id, appointmentId: requestedAppointmentId, clientId: paymentClientId, amount: String(body.amount), currency: typeof body.currency === 'string' ? body.currency : current.currency, method: typeof body.method === 'string' ? body.method||null : null, status: typeof body.status === 'string' ? body.status : 'pending', paidAt: body.status === 'paid' ? new Date() : null, notes: typeof body.notes === 'string' ? body.notes||null : null }).returning();
            const settledAppointment = await recordSettledAppointmentPayment(tx, current, payment);
            return { payment, settledAppointment };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if ('error' in result) return c.json({ ok: false, error: result.error }, result.status);
        const { payment, settledAppointment } = result;
        notifySettledAppointment(profile, settledAppointment);
        emitTimelineEvent(db, timelineEvents, {
            type: 'payment.recorded',
            business: agendaBusiness(profile.id),
            person: agendaClientPerson(payment.clientId),
            subject: { kind: 'agenda_payment', id: payment.id },
            actor: 'professional',
            payload: { amount: payment.amount, status: payment.status, method: payment.method },
        });
        if (payment.status === 'paid') {
            emitTimelineEvent(db, timelineEvents, {
                type: 'payment.paid',
                business: agendaBusiness(profile.id),
                person: agendaClientPerson(payment.clientId),
                subject: { kind: 'agenda_payment', id: payment.id },
                actor: 'professional',
                payload: { amount: payment.amount, method: payment.method },
            });
        }
        return c.json({ ok: true, payment });
    });

    app.patch('/payments/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const patch: Record<string, unknown> = { updatedAt: new Date() };
        for (const key of ['amount','method','status','notes'] as const) { if (key in body) patch[key] = body[key] === '' ? null : body[key]; }
        if (body.status === 'paid' && !body.paidAt) patch.paidAt = new Date();
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [updated] = await tx.update(agendaPayments).set(patch).where(and(eq(agendaPayments.id, id), eq(agendaPayments.professionalId, current.id))).returning();
            const settledAppointment = updated ? await recordSettledAppointmentPayment(tx, current, updated) : null;
            return { updated: updated ?? null, settledAppointment };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        const { updated, settledAppointment } = result;
        if (!updated) return c.json({ ok: false, error: 'Cobro no encontrado' }, 404);
        notifySettledAppointment(profile, settledAppointment);
        if (body.status === 'paid') {
            emitTimelineEvent(db, timelineEvents, {
                type: 'payment.paid',
                business: agendaBusiness(profile.id),
                person: agendaClientPerson(updated.clientId),
                subject: { kind: 'agenda_payment', id: updated.id },
                actor: 'professional',
                payload: { amount: updated.amount, method: updated.method },
            });
        } else if (body.status === 'refunded') {
            emitTimelineEvent(db, timelineEvents, {
                type: 'payment.refunded',
                business: agendaBusiness(profile.id),
                person: agendaClientPerson(updated.clientId),
                subject: { kind: 'agenda_payment', id: updated.id },
                actor: 'professional',
                payload: { amount: updated.amount },
            });
        }
        return c.json({ ok: true, payment: updated });
    });

    /** Datos listos para emitir la boleta de honorarios de un pago en el SII. */
    app.get('/payments/:id/boleta', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const data = await boletaDataForPayment(profile.id, c.req.param('id') ?? '');
        if (!data) return c.json({ ok: false, error: 'Cobro no encontrado' }, 404);
        const { payment, client, appointment, serviceName } = data;
        const clientName = client
            ? [client.firstName, client.lastName].filter(Boolean).join(' ')
            : appointment?.clientName ?? null;
        return c.json({
            ok: true,
            boleta: {
                paymentId: payment.id,
                status: payment.status,
                amount: payment.amount,
                currency: payment.currency,
                paidAt: payment.paidAt,
                issuedAt: payment.boletaIssuedAt,
                number: payment.boletaNumber,
                professionalRut: profile.professionalRut ?? null,
                client: {
                    id: client?.id ?? null,
                    name: clientName,
                    rut: client?.rut ?? null,
                    address: client?.address ?? null,
                    city: client?.city ?? null,
                    email: client?.email ?? appointment?.clientEmail ?? null,
                },
                serviceName,
                appointmentStartsAt: appointment?.startsAt ?? null,
            },
        });
    });

    /** Marca (o desmarca) la boleta de honorarios de un pago como emitida en el SII. */
    app.put('/payments/:id/boleta', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const parsed = z.object({
            issued: z.boolean(),
            number: z.string().trim().max(30).regex(/^[0-9A-Za-z-]*$/, 'El folio solo puede tener números y letras.').optional(),
        }).safeParse(await c.req.json().catch(() => ({})));
        if (!parsed.success) return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' }, 400);
        const id = c.req.param('id') ?? '';
        const { issued, number } = parsed.data;
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [existing] = await tx.select({ status: agendaPayments.status }).from(agendaPayments)
                .where(and(eq(agendaPayments.id, id), eq(agendaPayments.professionalId, current.id))).limit(1);
            if (!existing) return { error: 'Cobro no encontrado', status: 404 as const };
            if (issued && existing.status !== 'paid') return { error: 'Solo se emite boleta de un cobro pagado.', status: 400 as const };
            const [updated] = await tx.update(agendaPayments).set({
                boletaIssuedAt: issued ? new Date() : null,
                boletaNumber: issued ? (number || null) : null,
                updatedAt: new Date(),
            }).where(and(eq(agendaPayments.id, id), eq(agendaPayments.professionalId, current.id))).returning();
            return { payment: updated };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if ('error' in result) return c.json({ ok: false, error: result.error }, result.status);
        await logAudit({ professionalId: profile.id, userId: user.id, entityType: 'payment', entityId: id, action: issued ? 'boleta_issued' : 'boleta_cleared', ctx: c });
        return c.json({ ok: true, payment: result.payment });
    });

    app.delete('/payments/:id', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [deleted] = await tx.delete(agendaPayments).where(and(eq(agendaPayments.id, id), eq(agendaPayments.professionalId, current.id))).returning({ id: agendaPayments.id });
            return { deleted: deleted ?? null };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        const { deleted } = result;
        if (!deleted) return c.json({ ok: false, error: 'Cobro no encontrado' }, 404);
        return c.json({ ok: true });
    });

    app.post('/appointments/:id/mark-paid', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);

        const id = c.req.param('id') ?? '';
        const parsed = z.object({
            method: z.enum(['cash', 'transfer', 'link', 'card', 'mercadopago', 'other']).default('cash'),
            amount: z.number().positive().optional(),
            notes: z.string().max(300).optional(),
            // 'deposit' = solo el abono pedido al reservar; 'balance' = lo que falta (por defecto).
            scope: z.enum(['deposit', 'balance']).optional(),
        }).safeParse(await c.req.json().catch(() => ({})));
        if (!parsed.success) return c.json({ ok: false, error: 'Datos de pago inválidos.' }, 400);

        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [appt] = await tx.select().from(agendaAppointments)
                .where(and(eq(agendaAppointments.id, id), eq(agendaAppointments.professionalId, current.id)))
                .limit(1)
                .for('update');
            if (!appt) return { error: 'Cita no encontrada.', status: 404 as const };
            if (appt.status === 'cancelled') return { error: 'No se puede registrar pago en una cita cancelada.', status: 400 as const };

            const wasPending = appt.paymentStatus === 'pending';
            const price = Number(appt.price) > 0 ? Number(appt.price) : 0;
            const depositAmount = appt.depositAmount !== null && appt.depositAmount !== undefined ? Number(appt.depositAmount) : null;
            const [ledger] = await tx.select({ total: sql<string>`coalesce(sum(${agendaPayments.amount}), 0)` })
                .from(agendaPayments)
                .where(and(
                    eq(agendaPayments.appointmentId, appt.id),
                    eq(agendaPayments.professionalId, current.id),
                    eq(agendaPayments.status, 'paid'),
                ));
            const paidSoFar = Number(ledger?.total ?? 0);
            // Por defecto: el abono si la cita la espera; si no, el saldo que falta.
            const scope = parsed.data.scope ?? (appt.paymentStatus === 'pending' && depositAmount ? 'deposit' : 'balance');
            const defaultAmount = scope === 'deposit' && depositAmount
                ? Math.max(0, depositAmount - paidSoFar)
                : Math.max(0, price - paidSoFar);
            const resolvedAmount = parsed.data.amount ?? defaultAmount;
            const now = new Date();

            const [existingPending] = await tx.select().from(agendaPayments)
                .where(and(
                    eq(agendaPayments.appointmentId, appt.id),
                    eq(agendaPayments.professionalId, current.id),
                    eq(agendaPayments.status, 'pending'),
                ))
                .limit(1);

            let paymentRecord: any = null;
            if (existingPending) {
                const [updatedPay] = await tx.update(agendaPayments).set({
                    status: 'paid',
                    method: parsed.data.method,
                    paidAt: now,
                    ...(parsed.data.amount ? { amount: String(parsed.data.amount) } : {}),
                    ...(parsed.data.notes
                        ? { notes: parsed.data.notes }
                        : scope === 'deposit' && !/^(Seña|Abono)/.test(existingPending.notes ?? '')
                            ? { notes: existingPending.notes ? `Abono · ${existingPending.notes}` : 'Abono' }
                            : {}),
                    updatedAt: now,
                }).where(eq(agendaPayments.id, existingPending.id)).returning();
                paymentRecord = updatedPay ?? null;
            } else if (resolvedAmount > 0) {
                const [insertedPay] = await tx.insert(agendaPayments).values({
                    professionalId: current.id,
                    appointmentId: appt.id,
                    clientId: appt.clientId ?? null,
                    amount: String(resolvedAmount),
                    currency: appt.currency,
                    method: parsed.data.method,
                    status: 'paid',
                    paidAt: now,
                    notes: parsed.data.notes ?? (scope === 'deposit' ? 'Abono' : null),
                }).returning();
                paymentRecord = insertedPay ?? null;
            }

            const newTotal = paidSoFar + (paymentRecord ? Number(paymentRecord.amount) : 0);
            // Sin precio (o sin monto) se marca pagada como antes; con precio, según lo recibido.
            const nextStatus = price > 0 ? (settledPaymentStatus(price, newTotal, depositAmount) ?? appt.paymentStatus) : 'paid';
            const [updatedAppt] = await tx.update(agendaAppointments).set({
                paymentStatus: nextStatus,
                ...statusPatchAfterPayment(appt, nextStatus, current.confirmationMode),
                updatedAt: now,
            }).where(eq(agendaAppointments.id, appt.id)).returning();

            return { appointment: updatedAppt, payment: paymentRecord, wasPending };
        });

        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if ('error' in result) return c.json({ ok: false, error: result.error }, result.status);

        if (result.wasPending) {
            notifySettledAppointment(profile, result.appointment);
        }
        if (result.payment) {
            emitTimelineEvent(db, timelineEvents, {
                type: 'payment.paid',
                business: agendaBusiness(profile.id),
                person: agendaClientPerson(result.payment.clientId),
                subject: { kind: 'agenda_payment', id: result.payment.id },
                actor: 'professional',
                payload: { amount: result.payment.amount, method: result.payment.method },
            });
        }
        return c.json({ ok: true, appointment: result.appointment, payment: result.payment });
    });

    /** «No cobrar»: la cita deja de aparecer en Por cobrar (se puede deshacer). */
    app.post('/appointments/:id/waive-payment', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const id = c.req.param('id') ?? '';
        const undo = (await c.req.json().catch(() => ({})) as Record<string, unknown>).undo === true;
        const result = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [appt] = await tx.select().from(agendaAppointments)
                .where(and(eq(agendaAppointments.id, id), eq(agendaAppointments.professionalId, current.id)))
                .limit(1).for('update');
            if (!appt) return { error: 'Cita no encontrada.', status: 404 as const };
            if (!undo && ['paid', 'refunded', 'waived'].includes(appt.paymentStatus)) {
                return { error: 'Esta cita ya no tiene un cobro pendiente.', status: 400 as const };
            }
            if (undo && appt.paymentStatus !== 'waived') return { appointment: appt };
            let nextStatus = 'waived';
            if (undo) {
                const [ledger] = await tx.select({ total: sql<string>`coalesce(sum(${agendaPayments.amount}), 0)` })
                    .from(agendaPayments)
                    .where(and(eq(agendaPayments.appointmentId, appt.id), eq(agendaPayments.status, 'paid')));
                nextStatus = Number(ledger?.total ?? 0) > 0 ? 'partial' : 'not_required';
            }
            const [updated] = await tx.update(agendaAppointments)
                .set({ paymentStatus: nextStatus, ...statusPatchAfterPayment(appt, nextStatus, current.confirmationMode), updatedAt: new Date() })
                .where(eq(agendaAppointments.id, appt.id)).returning();
            return { appointment: updated };
        });
        if (!result) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        if ('error' in result) return c.json({ ok: false, error: result.error }, result.status);
        return c.json({ ok: true, appointment: result.appointment });
    });

    /** Avisos automáticos: cuántos salieron en los últimos 30 días. */
    app.get('/auto-notices/summary', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        return c.json({ ok: true, summary: await autoMessagesSummary(profile.id), proAccess: !isFreePlan(profile) });
    });

    /** Resumen semanal: el profesional puede pedirse uno ahora para ver cómo llega. */
    const weeklySummaryTestSentAt = new Map<string, number>();
    app.post('/weekly-summary/send', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const last = weeklySummaryTestSentAt.get(profile.id) ?? 0;
        if (Date.now() - last < 60_000) return c.json({ ok: false, error: 'Espera un minuto antes de pedir otro.' }, 429);
        weeklySummaryTestSentAt.set(profile.id, Date.now());
        try {
            const summary = await buildWeeklySummary(profile);
            const status = await sendAgendaWeeklySummaryEmail(profile, summary);
            if (status === 'skipped') {
                return c.json({ ok: false, error: 'Tienes apagados los correos de agenda en Mi cuenta › Notificaciones.' }, 409);
            }
            return c.json({ ok: true, summary });
        } catch (error) {
            console.error('[agenda] weekly summary test failed', error);
            return c.json({ ok: false, error: 'No pudimos enviar el correo. Inténtalo más tarde.' }, 502);
        }
    });

    /**
     * Por cobrar: transferencias o pagos anticipados por confirmar, saldos de citas ya
     * realizadas y cobros registrados a mano que siguen pendientes.
     */
    app.get('/payments/receivables', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: true, items: [] });
        const since = new Date(Date.now() - RECEIVABLES_WINDOW_DAYS * 86_400_000);
        const now = new Date();
        const rows = await db.select({
            appointment: agendaAppointments,
            serviceName: agendaServices.name,
            clientFirstName: agendaClients.firstName,
            clientLastName: agendaClients.lastName,
            clientPhone: agendaClients.phone,
            clientWhatsapp: agendaClients.whatsapp,
            clientEmail: agendaClients.email,
        }).from(agendaAppointments)
            .leftJoin(agendaServices, eq(agendaAppointments.serviceId, agendaServices.id))
            .leftJoin(agendaClients, eq(agendaAppointments.clientId, agendaClients.id))
            .where(and(
                eq(agendaAppointments.professionalId, profile.id),
                gte(agendaAppointments.startsAt, since),
                inArray(agendaAppointments.paymentStatus, ['pending', 'partial', 'not_required']),
                inArray(agendaAppointments.status, ['pending', 'confirmed', 'completed', 'no_show']),
                sql`coalesce(${agendaAppointments.price}, 0) > 0`,
            ))
            .orderBy(asc(agendaAppointments.startsAt))
            .limit(400);
        const appointmentIds = rows.map((row: any) => row.appointment.id);
        const paidRows = appointmentIds.length > 0
            ? await db.select({
                appointmentId: agendaPayments.appointmentId,
                total: sql<string>`coalesce(sum(${agendaPayments.amount}), 0)`,
            }).from(agendaPayments)
                .where(and(
                    eq(agendaPayments.professionalId, profile.id),
                    eq(agendaPayments.status, 'paid'),
                    inArray(agendaPayments.appointmentId, appointmentIds),
                ))
                .groupBy(agendaPayments.appointmentId)
            : [];
        const paidByAppointment = new Map<string, number>(paidRows.map((row: any) => [row.appointmentId, Number(row.total)]));
        const transferNotifiedRows = appointmentIds.length > 0
            ? await db.select({
                entityId: agendaAuditEvents.entityId,
                createdAt: agendaAuditEvents.createdAt,
            }).from(agendaAuditEvents)
                .where(and(
                    eq(agendaAuditEvents.professionalId, profile.id),
                    eq(agendaAuditEvents.entityType, 'appointment'),
                    eq(agendaAuditEvents.action, 'transfer_notified'),
                    inArray(agendaAuditEvents.entityId, appointmentIds),
                ))
                .orderBy(desc(agendaAuditEvents.createdAt))
            : [];
        const transferNotifiedByAppointment = new Map<string, Date>();
        for (const ev of transferNotifiedRows) {
            if (!transferNotifiedByAppointment.has(ev.entityId)) {
                transferNotifiedByAppointment.set(ev.entityId, ev.createdAt);
            }
        }
        const items: Array<Record<string, unknown>> = [];
        for (const row of rows) {
            const appt = row.appointment;
            const price = Number(appt.price);
            const paidSoFar = paidByAppointment.get(appt.id) ?? 0;
            const deposit = appt.depositAmount !== null ? Number(appt.depositAmount) : null;
            const started = appt.startsAt <= now;
            let kind: 'confirm' | 'online' | 'balance' | null = null;
            let amountDue = 0;
            if (appt.paymentStatus === 'pending') {
                if (appt.status === 'no_show') continue;
                kind = appt.bookingPaymentMethod === 'mp' ? 'online' : 'confirm';
                amountDue = Math.max(0, (deposit ?? price) - paidSoFar);
            } else if (started && appt.status !== 'no_show' && appt.status !== 'pending') {
                // Ya se atendió: falta el saldo (con o sin abono pagado).
                kind = 'balance';
                amountDue = Math.max(0, price - paidSoFar);
            }
            if (!kind || amountDue <= 0) continue;
            const clientName = [row.clientFirstName, row.clientLastName].filter(Boolean).join(' ').trim() || appt.clientName || null;
            items.push({
                kind,
                appointmentId: appt.id,
                paymentId: null,
                clientId: appt.clientId ?? null,
                clientName,
                clientPhone: row.clientWhatsapp || row.clientPhone || appt.clientPhone || null,
                clientEmail: (appt.clientEmail ?? row.clientEmail ?? '').trim() || null,
                transferNotifiedAt: transferNotifiedByAppointment.get(appt.id) ?? null,
                serviceName: row.serviceName ?? null,
                startsAt: appt.startsAt,
                status: appt.status,
                bookingPaymentMethod: appt.bookingPaymentMethod ?? null,
                price,
                depositAmount: deposit,
                paidSoFar,
                amountDue,
                currency: appt.currency,
                createdAt: appt.createdAt,
            });
        }
        // Cobros registrados a mano, pendientes y sin una cita que ya esté en la lista.
        const listed = new Set(items.map((item) => item.appointmentId));
        const manual = await db.select({
            payment: agendaPayments,
            clientFirstName: agendaClients.firstName,
            clientLastName: agendaClients.lastName,
            clientPhone: agendaClients.phone,
            clientWhatsapp: agendaClients.whatsapp,
            clientEmail: agendaClients.email,
        }).from(agendaPayments)
            .leftJoin(agendaClients, eq(agendaPayments.clientId, agendaClients.id))
            .where(and(eq(agendaPayments.professionalId, profile.id), eq(agendaPayments.status, 'pending')))
            .orderBy(asc(agendaPayments.createdAt))
            .limit(200);
        for (const row of manual) {
            const pay = row.payment;
            if (pay.appointmentId && listed.has(pay.appointmentId)) continue;
            items.push({
                kind: 'manual',
                appointmentId: pay.appointmentId ?? null,
                paymentId: pay.id,
                clientId: pay.clientId ?? null,
                clientName: [row.clientFirstName, row.clientLastName].filter(Boolean).join(' ').trim() || null,
                clientPhone: row.clientWhatsapp || row.clientPhone || null,
                clientEmail: (row.clientEmail ?? '').trim() || null,
                transferNotifiedAt: null,
                serviceName: pay.notes ?? null,
                startsAt: null,
                status: null,
                bookingPaymentMethod: pay.method ?? null,
                price: Number(pay.amount),
                depositAmount: null,
                paidSoFar: 0,
                amountDue: Number(pay.amount),
                currency: pay.currency,
                createdAt: pay.createdAt,
            });
        }
        return c.json({ ok: true, items, windowDays: RECEIVABLES_WINDOW_DAYS });
    });

    // ── Google Calendar ───────────────────────────────────────────────────────
    app.get('/google-calendar/auth', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await ensureAgendaProfile(user);
        if (isFreePlan(profile)) return c.redirect(`${process.env.AGENDA_APP_URL ?? 'http://localhost:3004'}/panel/mi-cuenta/integraciones?gc=upgrade`);
        const oauth2Client = getGoogleOAuth2Client();
        const state = buildAgendaOAuthState(SESSION_SECRET, {
            profileId: profile.id,
            userId: user.id,
            accountId: profile.accountId ?? null,
        }, randomBytes(16).toString('hex'));
        const url = oauth2Client.generateAuthUrl({ access_type: 'offline', scope: ['https://www.googleapis.com/auth/calendar.events'], state, prompt: 'consent' });
        return c.redirect(url);
    });

    app.get('/google-calendar/callback', async (c) => {
        const code = c.req.query('code'); const state = c.req.query('state');
        if (!code || !state) return c.redirect(`${process.env.AGENDA_APP_URL ?? 'http://localhost:3004'}/panel/mi-cuenta/integraciones?gc=error&message=${encodeURIComponent('Faltan parámetros')}`);
        const oauthContext = verifyAgendaOAuthState(SESSION_SECRET, state);
        if (!oauthContext) return c.redirect(`${process.env.AGENDA_APP_URL ?? 'http://localhost:3004'}/panel/mi-cuenta/integraciones?gc=error&message=${encodeURIComponent('La autorización venció. Intenta conectar de nuevo.')}`);
        try {
            if (!await getAgendaOAuthProfile(oauthContext)) {
                return c.redirect(`${process.env.AGENDA_APP_URL ?? 'http://localhost:3004'}/panel/mi-cuenta/integraciones?gc=error&message=${encodeURIComponent('Tu acceso al perfil o espacio cambió. Inicia la conexión nuevamente.')}`);
            }
            const oauth2Client = getGoogleOAuth2Client();
            const { tokens } = await oauth2Client.getToken(code);
            oauth2Client.setCredentials(tokens);
            // calendar.events no permite listar calendarios: se usa el alias del calendario principal.
            const saved = await saveAgendaOAuthProfileTokens(oauthContext, {
                googleCalendarId: 'primary',
                googleAccessToken: tokens.access_token ?? null,
                googleRefreshToken: tokens.refresh_token ?? null,
                googleTokenExpiry: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
            });
            if (!saved) return c.redirect(`${process.env.AGENDA_APP_URL ?? 'http://localhost:3004'}/panel/mi-cuenta/integraciones?gc=error&message=${encodeURIComponent('Tu acceso al perfil o espacio cambió. Inicia la conexión nuevamente.')}`);
            return c.redirect(`${process.env.AGENDA_APP_URL ?? 'http://localhost:3004'}/panel/mi-cuenta/integraciones?gc=connected`);
        } catch (e) { const msg = e instanceof Error ? e.message : 'Error desconocido'; return c.redirect(`${process.env.AGENDA_APP_URL ?? 'http://localhost:3004'}/panel/mi-cuenta/integraciones?gc=error&message=${encodeURIComponent(msg)}`); }
    });

    app.delete('/google-calendar/disconnect', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const disconnected = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [updated] = await tx.update(agendaProfessionalProfiles)
                .set({ googleCalendarId: null, googleAccessToken: null, googleRefreshToken: null, googleTokenExpiry: null, updatedAt: new Date() })
                .where(and(
                    eq(agendaProfessionalProfiles.id, current.id),
                    eq(agendaProfessionalProfiles.userId, user.id),
                    eq(agendaProfessionalProfiles.accountId, current.accountId),
                ))
                .returning({ id: agendaProfessionalProfiles.id });
            return Boolean(updated);
        });
        if (!disconnected) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        return c.json({ ok: true });
    });

    app.get('/google-calendar/status', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        return c.json({ ok: true, connected: !!(profile?.googleAccessToken), calendarId: profile?.googleCalendarId ?? null });
    });

    // ── MercadoPago OAuth ─────────────────────────────────────────────────────
    app.get('/mercadopago/auth', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const mpProfile = await ensureAgendaProfile(user);
        if (isFreePlan(mpProfile)) return c.redirect(`${process.env.AGENDA_APP_URL ?? 'http://localhost:3004'}/panel/mi-cuenta/integraciones?mp=upgrade`);
        const appId = process.env.MP_AGENDA_APP_ID;
        if (!appId) return c.json({ ok: false, error: 'MP_AGENDA_APP_ID no configurado' }, 500);
        const redirectUri = encodeURIComponent(`${process.env.API_BASE_URL ?? 'http://localhost:4000'}/api/agenda/mercadopago/callback`);
        const state = encodeURIComponent(buildAgendaOAuthState(SESSION_SECRET, {
            profileId: mpProfile.id,
            userId: user.id,
            accountId: mpProfile.accountId ?? null,
        }, randomBytes(16).toString('hex')));
        return c.redirect(`https://auth.mercadopago.cl/authorization?client_id=${appId}&response_type=code&platform_id=mp&state=${state}&redirect_uri=${redirectUri}`);
    });

    app.get('/mercadopago/callback', async (c) => {
        const code = c.req.query('code'); const state = c.req.query('state');
        if (!code || !state) return c.redirect(`${process.env.AGENDA_APP_URL ?? 'http://localhost:3004'}/panel/mi-cuenta/integraciones?mp=error`);
        const oauthContext = verifyAgendaOAuthState(SESSION_SECRET, state);
        if (!oauthContext) return c.redirect(`${process.env.AGENDA_APP_URL ?? 'http://localhost:3004'}/panel/mi-cuenta/integraciones?mp=error`);
        try {
            if (!await getAgendaOAuthProfile(oauthContext)) {
                return c.redirect(`${process.env.AGENDA_APP_URL ?? 'http://localhost:3004'}/panel/mi-cuenta/integraciones?mp=error&message=${encodeURIComponent('Tu acceso al perfil o espacio cambió. Inicia la conexión nuevamente.')}`);
            }
            const appId = process.env.MP_AGENDA_APP_ID; const appSecret = process.env.MP_AGENDA_APP_SECRET;
            if (!appId || !appSecret) return c.redirect(`${process.env.AGENDA_APP_URL ?? 'http://localhost:3004'}/panel/mi-cuenta/integraciones?mp=error`);
            const redirectUri = `${process.env.API_BASE_URL ?? 'http://localhost:4000'}/api/agenda/mercadopago/callback`;
            const tokenRes = await fetch('https://api.mercadopago.com/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ client_id: appId, client_secret: appSecret, grant_type: 'authorization_code', code, redirect_uri: redirectUri }) });
            if (!tokenRes.ok) throw new Error('MP token exchange failed');
            const tokens = await tokenRes.json() as { access_token: string; public_key: string; refresh_token?: string; user_id?: number };
            const saved = await saveAgendaOAuthProfileTokens(oauthContext, {
                mpAccessToken: tokens.access_token,
                mpPublicKey: tokens.public_key ?? null,
                mpUserId: tokens.user_id ? String(tokens.user_id) : null,
                mpRefreshToken: tokens.refresh_token ?? null,
                acceptsMp: true,
            });
            if (!saved) return c.redirect(`${process.env.AGENDA_APP_URL ?? 'http://localhost:3004'}/panel/mi-cuenta/integraciones?mp=error&message=${encodeURIComponent('Tu acceso al perfil o espacio cambió. Inicia la conexión nuevamente.')}`);
            return c.redirect(`${process.env.AGENDA_APP_URL ?? 'http://localhost:3004'}/panel/mi-cuenta/integraciones?mp=connected`);
        } catch (e) { console.error('[agenda] MP OAuth callback error:', e); return c.redirect(`${process.env.AGENDA_APP_URL ?? 'http://localhost:3004'}/panel/mi-cuenta/integraciones?mp=error`); }
    });

    app.delete('/mercadopago/disconnect', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const disconnected = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [updated] = await tx.update(agendaProfessionalProfiles)
                .set({ mpAccessToken: null, mpPublicKey: null, mpUserId: null, mpRefreshToken: null, updatedAt: new Date() })
                .where(and(
                    eq(agendaProfessionalProfiles.id, current.id),
                    eq(agendaProfessionalProfiles.userId, user.id),
                    eq(agendaProfessionalProfiles.accountId, current.accountId),
                ))
                .returning({ id: agendaProfessionalProfiles.id });
            return Boolean(updated);
        });
        if (!disconnected) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        return c.json({ ok: true });
    });

    app.post('/mercadopago/webhook', async (c) => {
        try {
            const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
            const bodyData = (body.data ?? {}) as Record<string, unknown>;
            const topic = String(c.req.query('topic') ?? c.req.query('type') ?? body.type ?? '');
            const paymentId = String(c.req.query('data.id') ?? bodyData.id ?? c.req.query('id') ?? body.id ?? '');

            const signature = verifyMercadoPagoWebhookSignature({
                xSignature: c.req.header('x-signature'),
                xRequestId: c.req.header('x-request-id'),
                dataId: paymentId || null,
            });
            if (signature === false || (signature === 'unsigned' && process.env.MERCADO_PAGO_WEBHOOK_ALLOW_UNSIGNED !== 'true')) {
                return c.json({ ok: false, error: 'Firma de webhook inválida o ausente.' }, 401);
            }
            if ((topic !== 'payment' && body.type !== 'payment') || !paymentId) return c.json({ ok: true });

            let payment: Record<string, unknown> | null = null;
            const appointmentHint = c.req.query('appointment');
            if (!appointmentHint) {
                try {
                    payment = await getPaymentById(paymentId);
                } catch {
                    // En el flujo anterior no siempre está disponible el identificador de la cita.
                }
            }

            const appointmentId = z.string().uuid().safeParse(
                appointmentHint ?? payment?.external_reference
                    ?? (signature === 'unsigned' ? body.external_reference ?? bodyData.external_reference : null),
            );
            if (!appointmentId.success) return c.json({ ok: true });
            const initial = await db.query.agendaAppointments.findFirst({ where: eq(agendaAppointments.id, appointmentId.data) });
            if (!initial) return c.json({ ok: true });
            const profile = await db.query.agendaProfessionalProfiles.findFirst({
                where: eq(agendaProfessionalProfiles.id, initial.professionalId),
            });
            if (!profile) return c.json({ ok: true });
            if (profile.mpAccessToken) {
                try {
                    payment = await getPaymentById(paymentId, { accessToken: profile.mpAccessToken });
                } catch (err) {
                    const refreshedToken = await refreshAgendaMpToken(db, agendaProfessionalProfiles, eq, profile);
                    if (!refreshedToken) throw err;
                    payment = await getPaymentById(paymentId, { accessToken: refreshedToken });
                }
            }
            if (!payment || payment.status !== 'approved' || String(payment.external_reference) !== initial.id) {
                return c.json({ ok: true });
            }

            const receivedAmount = Number(payment.transaction_amount);
            const receivedCurrency = String(payment.currency_id ?? '');
            if (!Number.isFinite(receivedAmount) || receivedAmount <= 0) return c.json({ ok: true });

            const credited = await db.transaction(async (tx: any) => {
                const [appointment] = await tx.select().from(agendaAppointments)
                    .where(and(eq(agendaAppointments.id, initial.id), eq(agendaAppointments.professionalId, profile.id)))
                    .limit(1).for('update');
                if (!appointment || appointment.paymentStatus !== 'pending' || !appointment.price
                    || (appointment.bookingPaymentMethod && appointment.bookingPaymentMethod !== 'mp')
                    || Number(appointment.depositAmount ?? appointment.price) !== receivedAmount || appointment.currency !== receivedCurrency) {
                    return null;
                }
                const isDeposit = appointment.depositAmount !== null && Number(appointment.depositAmount) < Number(appointment.price);
                const [updated] = await tx.update(agendaAppointments)
                    .set({
                        paymentStatus: isDeposit ? 'partial' : 'paid',
                        ...statusPatchAfterPayment(appointment, isDeposit ? 'partial' : 'paid', profile.confirmationMode),
                        updatedAt: new Date(),
                    })
                    .where(eq(agendaAppointments.id, appointment.id)).returning();
                const prior = await tx.select({ id: agendaPayments.id }).from(agendaPayments)
                    .where(and(eq(agendaPayments.appointmentId, appointment.id), eq(agendaPayments.status, 'paid')))
                    .limit(1);
                if (prior.length) return { appointment: updated, payment: null };
                const [record] = await tx.insert(agendaPayments).values({
                    professionalId: appointment.professionalId,
                    appointmentId: appointment.id,
                    clientId: appointment.clientId ?? null,
                    amount: String(receivedAmount),
                    currency: appointment.currency,
                    method: 'mercadopago',
                    status: 'paid',
                    paidAt: new Date(),
                    notes: isDeposit ? `Abono · pago automático MP ref: ${paymentId}` : `Pago automático MP ref: ${paymentId}`,
                }).returning();
                return { appointment: updated, payment: record };
            });
            if (!credited) return c.json({ ok: true });
            const appt = credited.appointment;
            if (credited.payment) {
                emitTimelineEvent(db, timelineEvents, {
                    idempotencyKey: `agenda:mercadopago:payment-paid:${appt.id}`,
                    type: 'payment.paid',
                    business: agendaBusiness(appt.professionalId),
                    person: agendaClientPerson(appt.clientId),
                    subject: { kind: 'agenda_payment', id: credited.payment.id },
                    actor: 'system',
                    payload: { amount: credited.payment.amount, method: 'mercadopago', source: 'webhook' },
                });
            }
            if (appt.status === 'confirmed') {
                emitTimelineEvent(db, timelineEvents, {
                    idempotencyKey: `agenda:mercadopago:booking-confirmed:${appt.id}`,
                    type: 'booking.confirmed',
                    business: agendaBusiness(appt.professionalId),
                    person: agendaClientPerson(appt.clientId),
                    subject: { kind: 'agenda_appointment', id: appt.id },
                    actor: 'system',
                    payload: { source: 'mercadopago_webhook' },
                });
            }
            void notifySettledAppointment(profile, appt);
            void sendPushToUser(profile.userId, {
                title: '💳 Pago confirmado',
                body: `${appt.clientName ?? 'Cliente'} pagó su cita por MercadoPago.`,
                url: '/panel/agenda',
            });
            return c.json({ ok: true });
        } catch (error) {
            console.error('[agenda] MP webhook error:', error);
            return c.json({ ok: false, error: 'No se pudo registrar la notificación de pago.' }, 503);
        }
    });

    app.get('/mercadopago/status', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        return c.json({ ok: true, connected: !!(profile?.mpAccessToken), userId: profile?.mpUserId ?? null });
    });

    // ── Notifications ─────────────────────────────────────────────────────────
    app.get('/notifications/history', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: true, events: [] });
        const limitRaw = Number(c.req.query('limit') ?? 50);
        const limit = Math.min(Math.max(isFinite(limitRaw) ? limitRaw : 50, 1), 200);
        const events = await db.select().from(agendaNotificationEvents).where(eq(agendaNotificationEvents.professionalId, profile.id)).orderBy(desc(agendaNotificationEvents.createdAt)).limit(limit);
        return c.json({ ok: true, events });
    });

    app.post('/whatsapp-pack/checkout', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        if (proGateError(profile)) return c.json({ ok: false, error: proGateError(profile) }, 403);

        const { baseUrl } = resolvePublicProfileUrls(profile);
        const returnBase = `${baseUrl}/panel/configuracion/avisos`;
        const amount = addChileVat(AGENDA_PRICING.whatsappPackNetClp);
        const pref = await createCheckoutPreference({
            externalReference: `wa-pack:${profile.id}:${randomUUID()}`,
            title: `Recarga +${AGENDA_PRICING.whatsappPackSize} recordatorios WhatsApp`,
            amount,
            currencyId: 'CLP',
            payerEmail: user.email ?? 'profesional@simpleagenda.app',
            payerName: profile.displayName ?? undefined,
            backUrls: {
                success: `${returnBase}?wa_pack=success`,
                failure: `${returnBase}?wa_pack=failure`,
                pending: `${returnBase}?wa_pack=pending`,
            },
        });
        const checkoutUrl = pref.initPoint || pref.sandboxInitPoint || null;
        if (!checkoutUrl) {
            return c.json({ ok: false, error: 'No pudimos iniciar el pago de la recarga.' }, 502);
        }
        return c.json({ ok: true, checkoutUrl, amount });
    });

    app.post('/whatsapp-pack/confirm', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const body = await c.req.json().catch(() => ({})) as { paymentId?: string };
        const paymentId = typeof body.paymentId === 'string' ? body.paymentId.trim() : '';
        if (!paymentId) return c.json({ ok: false, error: 'paymentId requerido' }, 400);

        const payment = await getPaymentById(paymentId);
        if (
            !payment
            || payment.status !== 'approved'
            || typeof payment.external_reference !== 'string'
            || !payment.external_reference.startsWith(`wa-pack:${profile.id}:`)
        ) {
            return c.json({ ok: false, error: 'El pago aún no figura aprobado para tu cuenta.' }, 400);
        }

        const alreadyCredited = await db.select({ id: agendaNotificationEvents.id })
            .from(agendaNotificationEvents)
            .where(and(
                eq(agendaNotificationEvents.professionalId, profile.id),
                eq(agendaNotificationEvents.eventType, 'whatsapp_pack_purchase'),
                sql`${agendaNotificationEvents.payload}->>'paymentId' = ${paymentId}`,
            ))
            .limit(1);
        if (alreadyCredited.length > 0) {
            const quota = await getAgendaWhatsappQuota(profile);
            return c.json({ ok: true, alreadyCredited: true, whatsappQuota: quota });
        }

        await db.transaction(async (tx: any) => {
            await tx.update(agendaProfessionalProfiles)
                .set({
                    whatsappExtraCredits: sql`${agendaProfessionalProfiles.whatsappExtraCredits} + ${AGENDA_PRICING.whatsappPackSize}`,
                    updatedAt: new Date(),
                })
                .where(eq(agendaProfessionalProfiles.id, profile.id));
            await tx.insert(agendaNotificationEvents).values({
                professionalId: profile.id,
                channel: 'whatsapp',
                eventType: 'whatsapp_pack_purchase',
                status: 'sent',
                payload: { paymentId, creditsAdded: AGENDA_PRICING.whatsappPackSize },
            });
        });

        const updatedProfile = await getCurrentAgendaProfile(user.id);
        const quota = updatedProfile ? await getAgendaWhatsappQuota(updatedProfile) : null;
        return c.json({ ok: true, creditsAdded: AGENDA_PRICING.whatsappPackSize, whatsappQuota: quota });
    });

    app.get('/notifications', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: true, items: [], lastSeenAt: null });
        const { listPlatformNotificationsForUser } = await import('../platform/notifications-service.js');
        const items = await listPlatformNotificationsForUser(user.id, { vertical: 'agenda', limit: 30 });
        return c.json({
            ok: true,
            items: items.map((row) => ({
                id: row.id,
                type: row.type,
                title: row.title,
                body: row.body ?? '',
                createdAt: row.createdAt.getTime(),
                actionUrl: row.actionUrl,
            })),
            lastSeenAt: profile.notificationsLastSeenAt ? profile.notificationsLastSeenAt.getTime() : null,
        });
    });

    app.post('/notifications/seen', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const profile = await getCurrentAgendaProfile(user.id);
        if (!profile) return c.json({ ok: false, error: 'Perfil no encontrado' }, 404);
        const marked = await withCurrentAgendaProfileWrite(user.id, profile, async (tx, current) => {
            const [updated] = await tx.update(agendaProfessionalProfiles)
                .set({ notificationsLastSeenAt: new Date() })
                .where(and(
                    eq(agendaProfessionalProfiles.id, current.id),
                    eq(agendaProfessionalProfiles.userId, user.id),
                    eq(agendaProfessionalProfiles.accountId, current.accountId),
                ))
                .returning({ id: agendaProfessionalProfiles.id });
            return Boolean(updated);
        });
        if (!marked) return c.json({ ok: false, error: 'El espacio activo cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        return c.json({ ok: true });
    });

    // ── Push ──────────────────────────────────────────────────────────────────
    app.get('/push/vapid-public-key', requireVerifiedSession, async (c) => {
        return c.json({ ok: true, key: VAPID_PUBLIC_KEY || null });
    });

    app.post('/push/subscribe', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const endpoint = typeof body.endpoint === 'string' ? body.endpoint : null;
        const keys = body.keys && typeof body.keys === 'object' ? body.keys as Record<string, string> : null;
        if (!endpoint || !keys?.p256dh || !keys?.auth) return c.json({ ok: false, error: 'Suscripción inválida' }, 400);
        const ua = c.req.header('user-agent')?.slice(0, 500) ?? null;
        await db.insert(pushSubscriptions).values({ userId: user.id, endpoint, p256dh: keys.p256dh, auth: keys.auth, userAgent: ua }).onConflictDoNothing();
        return c.json({ ok: true });
    });

    app.post('/push/unsubscribe', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const endpoint = typeof body.endpoint === 'string' ? body.endpoint : null;
        if (!endpoint) return c.json({ ok: false, error: 'endpoint requerido' }, 400);
        await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.userId, user.id), eq(pushSubscriptions.endpoint, endpoint)));
        return c.json({ ok: true });
    });

    // ── Reminders Cron ────────────────────────────────────────────────────────
    app.post('/reminders/send', async (c) => {
        const cronSecret = asString(process.env.CRON_SECRET);
        if (!cronSecret) return c.json({ ok: false, error: 'Recordatorios cron no configurados' }, 503);
        const authHeader = c.req.header('authorization') ?? '';
        if (authHeader !== `Bearer ${cronSecret}`) return c.json({ ok: false, error: 'No autorizado' }, 401);
        const now = new Date();
        const windowStart = new Date(now.getTime() + 23 * 60 * 60 * 1000);
        const windowEnd = new Date(now.getTime() + 25 * 60 * 60 * 1000);
        const appts = await db.select().from(agendaAppointments).where(and(gte(agendaAppointments.startsAt, windowStart), lte(agendaAppointments.startsAt, windowEnd), eq(agendaAppointments.status, 'confirmed'), isNull(agendaAppointments.reminderSentAt)));
        let sent = 0;
        let failed = 0;
        const agendaAppUrl = asString(process.env.AGENDA_APP_URL) || 'https://simpleagenda.app';
        for (const appt of appts) {
            const profile = await db.query.agendaProfessionalProfiles.findFirst({ where: eq(agendaProfessionalProfiles.id, appt.professionalId) });
            if (!profile || (isFreePlan(profile) && profile.plan !== 'free')) continue;
            const [claimed] = await db.update(agendaAppointments).set({ reminderSentAt: now }).where(and(
                eq(agendaAppointments.id, appt.id),
                eq(agendaAppointments.status, 'confirmed'),
                eq(agendaAppointments.startsAt, appt.startsAt),
                eq(agendaAppointments.updatedAt, appt.updatedAt),
                gte(agendaAppointments.startsAt, windowStart),
                lte(agendaAppointments.startsAt, windowEnd),
                isNull(agendaAppointments.reminderSentAt),
            )).returning({ id: agendaAppointments.id });
            if (!claimed) continue;
            const tz = profile.timezone ?? 'America/Santiago';
            const fmtT = (d: Date) => d.toLocaleTimeString('es-CL', { hour:'2-digit', minute:'2-digit', hour12:false, timeZone:tz });
            const fmtD = (d: Date) => d.toLocaleDateString('es-CL', { weekday:'long', day:'numeric', month:'long', timeZone:tz });
            const dateLabel = `${fmtD(appt.startsAt)} a las ${fmtT(appt.startsAt)}`;
            const cancelUrl = `${agendaAppUrl}/mi-cita?appt=${appt.id}&slug=${profile.slug}`;
            try {
                if (appt.clientEmail) await sendAppointmentReminderEmail(appt.clientEmail, { clientName: appt.clientName ?? 'Paciente', professionalName: profile.displayName ?? 'el profesional', dateLabel, modality: appt.modality, meetingUrl: appt.meetingUrl, location: appt.location, cancelUrl, policies: bookingEmailPolicies(profile, agendaAppUrl, appt) });
                sent++;
            } catch (error) {
                failed++;
                console.error('[agenda] manual 24h reminder failed for', appt.id, ':', error);
            }
        }
        return c.json({ ok: true, sent, failed });
    });

    async function findAgendaSubscriptionForTrial(queryable: any, userId: string, accountId: string) {
        const [account] = await queryable.select({
            isPersonal: accounts.isPersonal,
            ownerUserId: accounts.ownerUserId,
        })
            .from(accounts)
            .where(eq(accounts.id, accountId))
            .limit(1);

        const scopes = [eq(subscriptions.accountId, accountId)];
        if (account?.isPersonal && account.ownerUserId === userId) {
            // Legacy subscriptions without account_id belong only to their owner's personal workspace.
            scopes.push(and(isNull(subscriptions.accountId), eq(subscriptions.userId, userId)));
        }

        const [subscription] = await queryable.select({ id: subscriptions.id })
            .from(subscriptions)
            .where(and(
                eq(subscriptions.vertical, 'agenda'),
                or(...scopes),
            ))
            .limit(1);

        return subscription ?? null;
    }

    // ── Optional Pro trial ───────────────────────────────────────────────────
    app.get('/subscription/trial', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);

        const membership = deps.getAccountMembershipFromDb
            ? await deps.getAccountMembershipFromDb(user.id)
            : null;
        const accountId = deps.getAccountMembershipFromDb
            ? membership?.accountId ?? null
            : await getPrimaryAccountIdForUser(user.id);
        const currentMembership = membership?.accountId === accountId
            ? membership
            : accountId
                ? deps.getAccountMembershipsForUser(user.id).find((item: any) => item.accountId === accountId)
                : null;
        if (!accountId) return c.json({ ok: false, error: 'No pudimos identificar el negocio activo.' }, 404);

        const now = new Date();
        const [trial] = await db.select().from(agendaAccountTrials)
            .where(eq(agendaAccountTrials.accountId, accountId))
            .limit(1);
        const profiles: Array<{ plan: string; planExpiresAt: Date | null }> = await db.select({
            plan: agendaProfessionalProfiles.plan,
            planExpiresAt: agendaProfessionalProfiles.planExpiresAt,
        }).from(agendaProfessionalProfiles)
            .where(eq(agendaProfessionalProfiles.accountId, accountId));
        const subscription = await findAgendaSubscriptionForTrial(db, user.id, accountId);

        let state: 'available' | 'active' | 'used' = 'available';
        let endsAt: Date | null = trial?.endsAt ?? null;
        if (subscription) {
            // A paid subscription consumes the optional trial, even if a legacy
            // or concurrent activation left its end date in the future.
            state = 'used';
            if (endsAt && endsAt.getTime() > now.getTime()) endsAt = now;
        } else if (trial) {
            state = trial.endsAt.getTime() > now.getTime() ? 'active' : 'used';
        } else {
            const legacyActiveTrial = profiles
                .filter((profile) => profile.plan === 'free' && profile.planExpiresAt && profile.planExpiresAt.getTime() > now.getTime())
                .sort((left, right) => right.planExpiresAt!.getTime() - left.planExpiresAt!.getTime())[0];
            const legacyTrialHistory = profiles.some((profile) => profile.planExpiresAt !== null);
            const paidPlanHistory = profiles.some((profile) => profile.plan === 'pro' || profile.plan === 'pro_plus');
            if (legacyActiveTrial) {
                state = 'active';
                endsAt = legacyActiveTrial.planExpiresAt;
            } else if (legacyTrialHistory || paidPlanHistory) {
                state = 'used';
            }
        }

        const remainingDays = state === 'active' && endsAt
            ? Math.max(0, Math.ceil((endsAt.getTime() - now.getTime()) / 86_400_000))
            : null;
        return c.json({
            ok: true,
            trial: {
                state,
                endsAt: endsAt?.toISOString() ?? null,
                remainingDays,
                canManage: canManageAccountRole(currentMembership?.role),
            },
        });
    });

    app.post('/subscription/trial/activate', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);

        const membership = deps.getAccountMembershipFromDb
            ? await deps.getAccountMembershipFromDb(user.id)
            : null;
        const accountId = deps.getAccountMembershipFromDb
            ? membership?.accountId ?? null
            : await getPrimaryAccountIdForUser(user.id);
        if (!accountId) return c.json({ ok: false, error: 'No pudimos identificar el negocio activo.' }, 404);

        const result = await runAccountManagerWrite(db, { userId: user.id, accountId }, async (tx) => {
            const now = new Date();
            const subscription = await findAgendaSubscriptionForTrial(tx, user.id, accountId);
            if (subscription) {
                return { ok: false as const, error: 'La prueba Pro no está disponible para este negocio.' };
            }

            const [existingTrial] = await tx.select().from(agendaAccountTrials)
                .where(eq(agendaAccountTrials.accountId, accountId))
                .limit(1)
                .for('update');
            if (existingTrial) {
                if (existingTrial.endsAt.getTime() > now.getTime()) {
                    return { ok: true as const, state: 'active' as const, endsAt: existingTrial.endsAt };
                }
                return { ok: false as const, error: 'La prueba Pro de este negocio ya fue utilizada.' };
            }

            const profiles: Array<{ id: string; plan: string; planExpiresAt: Date | null }> = await tx.select({
                id: agendaProfessionalProfiles.id,
                plan: agendaProfessionalProfiles.plan,
                planExpiresAt: agendaProfessionalProfiles.planExpiresAt,
            }).from(agendaProfessionalProfiles)
                .where(eq(agendaProfessionalProfiles.accountId, accountId))
                .for('update');

            const legacyHistory = profiles.some((profile) => profile.planExpiresAt !== null);
            const paidPlan = profiles.some((profile) => profile.plan === 'pro' || profile.plan === 'pro_plus');
            if (legacyHistory || paidPlan) {
                return { ok: false as const, error: 'La prueba Pro no está disponible para este negocio.' };
            }

            const endsAt = new Date(now.getTime() + AGENDA_PRICING.trialDays * 86_400_000);
            await tx.insert(agendaAccountTrials).values({
                accountId,
                startedByUserId: user.id,
                startedAt: now,
                endsAt,
            });
            await tx.update(agendaProfessionalProfiles)
                .set({ planExpiresAt: endsAt, updatedAt: now })
                .where(and(
                    eq(agendaProfessionalProfiles.accountId, accountId),
                    eq(agendaProfessionalProfiles.plan, 'free'),
                ));

            return { ok: true as const, state: 'active' as const, endsAt };
        });

        if (!result.ok) return c.json({ ok: false, error: 'Solo quien administra este negocio puede activar la prueba Pro.' }, 403);
        if (!result.value.ok) return c.json({ ok: false, error: result.value.error }, 409);
        const remainingDays = Math.max(0, Math.ceil((result.value.endsAt.getTime() - Date.now()) / 86_400_000));
        return c.json({
            ok: true,
            trial: { state: result.value.state, endsAt: result.value.endsAt.toISOString(), remainingDays },
        });
    });

    // ── Subscription Self-cancel ──────────────────────────────────────────────
    app.post('/subscription/cancel', requireVerifiedSession, async (c) => {
        const user = await authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const membership = deps.getAccountMembershipFromDb
            ? await deps.getAccountMembershipFromDb(user.id)
            : null;
        const accountId = deps.getAccountMembershipFromDb
            ? membership?.accountId ?? null
            : await deps.getPrimaryAccountIdForUser(user.id);
        const currentMembership = membership?.accountId === accountId
            ? membership
            : accountId
                ? deps.getAccountMembershipsForUser(user.id).find((item: any) => item.accountId === accountId)
                : null;
        if (!accountId || !canManageAccountRole(currentMembership?.role)) {
            return c.json({ ok: false, error: 'Solo quien administra este espacio puede cambiar su plan.' }, 403);
        }
        const [account] = await db.select({ isPersonal: accounts.isPersonal })
            .from(accounts)
            .where(eq(accounts.id, accountId))
            .limit(1);
        if (!account) {
            return c.json({ ok: false, error: 'No pudimos identificar el espacio activo.' }, 404);
        }
        // Corta la renovación y deja el plan hasta el fin de lo pagado (sin devoluciones); un regalo pasa a Gratis.
        const { endAgendaPlanFromAdmin } = await import('./admin-plan-rules.js');
        const result = await endAgendaPlanFromAdmin(user.id, accountId, account.isPersonal, user.id);
        if (!result.ok) return c.json({ ok: false, error: result.error }, result.status as 400 | 403 | 404 | 409 | 502);
        if (!result.keepsUntil) deps.cancelActiveSubscriptionForUser(user.id, 'agenda', accountId);
        console.info(`[agenda] User self-cancelled plan: userId=${user.id} keepsUntil=${result.keepsUntil?.toISOString() ?? 'now'}`);
        const message = result.keepsUntil
            ? `Listo: no se renovará el cobro. Mantienes tu plan hasta el ${new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Santiago' }).format(result.keepsUntil)} y después tu cuenta pasa a Gratis. Tus datos se conservan.`
            : 'Listo: tu cuenta pasó a Gratis. Tus datos se conservan.';
        return c.json({ ok: true, message, keepsUntil: result.keepsUntil?.toISOString() ?? null });
    });

    return app;
}

export function createAgendaBookingSchedule(deps: Pick<AgendaRouterDeps, 'db' | 'sql' | 'tables' | 'dbHelpers' | 'generateSlots'>) {
    const { db, sql, generateSlots, dbHelpers: { eq, and, lt } } = deps;
    const { agendaAvailabilityRules, agendaBlockedSlots, agendaAppointments, agendaServices } = deps.tables;

    function localDateKey(date: Date, timezone: string): string {
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone: timezone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).formatToParts(date);
        const value = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
        return `${value('year')}-${value('month')}-${value('day')}`;
    }

    function zonedLocalMidnight(dateStr: string, timezone: string): Date {
        const [year, month, day] = dateStr.split('-').map(Number);
        const targetWallTime = Date.UTC(year, month - 1, day, 0, 0, 0);
        const formatter = new Intl.DateTimeFormat('en-US', {
            timeZone: timezone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hourCycle: 'h23',
        });
        const wallTimeAt = (instant: Date) => {
            const parts = formatter.formatToParts(instant);
            const value = (type: string) => Number.parseInt(parts.find((part) => part.type === type)?.value ?? '0', 10);
            return Date.UTC(value('year'), value('month') - 1, value('day'), value('hour'), value('minute'), value('second'));
        };

        let candidate = targetWallTime;
        for (let attempt = 0; attempt < 4; attempt++) {
            const correction = targetWallTime - wallTimeAt(new Date(candidate));
            if (correction === 0) return new Date(candidate);
            candidate += correction;
        }

        // Some zones skip midnight when daylight saving time begins. Use the
        // first instant that belongs to the requested local date in that case.
        const searchStart = candidate - 6 * 60 * 60 * 1000;
        for (let minute = 0; minute <= 12 * 60; minute++) {
            const instant = new Date(searchStart + minute * 60_000);
            if (localDateKey(instant, timezone) === dateStr) return instant;
        }
        throw new Error(`No pudimos resolver la medianoche local para ${dateStr}.`);
    }

    function nextLocalDateKey(dateStr: string): string {
        const [year, month, day] = dateStr.split('-').map(Number);
        return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
    }

    async function getPublicBookingSlots(
        profile: any,
        dateStr: string,
        durationMinutes: number,
        queryable: any = db,
        excludeAppointmentId?: string,
        /** Modalidades que sirven (las del servicio o la elegida). Sin valor, no filtra. */
        modalities?: string[],
    ) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return [];
        const dateAtNoon = new Date(`${dateStr}T12:00:00Z`);
        if (Number.isNaN(dateAtNoon.getTime()) || dateAtNoon.toISOString().slice(0, 10) !== dateStr) return [];

        const timezone = profile.timezone ?? 'America/Santiago';
        const dayOfWeek = dateAtNoon.getUTCDay();
        const dayStart = zonedLocalMidnight(dateStr, timezone);
        const dayEnd = zonedLocalMidnight(nextLocalDateKey(dateStr), timezone);
        const dayStartParts = new Intl.DateTimeFormat('en-US', {
            timeZone: timezone,
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23',
        }).formatToParts(dayStart);
        const startHour = Number.parseInt(dayStartParts.find((part) => part.type === 'hour')?.value ?? '0', 10);
        const startMinute = Number.parseInt(dayStartParts.find((part) => part.type === 'minute')?.value ?? '0', 10);
        const slotAnchor = new Date(dayStart.getTime() - (startHour * 60 + startMinute) * 60_000);
        const previousDayOfWeek = (dayOfWeek + 6) % 7;

        let expandedRules;
        if (profile.alwaysOpen) {
            expandedRules = expandWeeklyRulesToDaySegments(BUSINESS_SCHEDULE_ALWAYS_OPEN_RULES, dayOfWeek);
        } else {
            const [todayRules, spilloverRules] = await Promise.all([
                queryable.select().from(agendaAvailabilityRules).where(and(
                    eq(agendaAvailabilityRules.professionalId, profile.id),
                    eq(agendaAvailabilityRules.dayOfWeek, dayOfWeek),
                    eq(agendaAvailabilityRules.isActive, true),
                )),
                queryable.select().from(agendaAvailabilityRules).where(and(
                    eq(agendaAvailabilityRules.professionalId, profile.id),
                    eq(agendaAvailabilityRules.dayOfWeek, previousDayOfWeek),
                    eq(agendaAvailabilityRules.isActive, true),
                )),
            ]);
            expandedRules = expandWeeklyRulesToDaySegments(rulesForModalities([...todayRules, ...spilloverRules], modalities), dayOfWeek);
        }
        if (expandedRules.length === 0) return [];

        const [existingAppointments, blockedSlots] = await Promise.all([
            queryable.select().from(agendaAppointments).where(and(
                eq(agendaAppointments.professionalId, profile.id),
                lt(agendaAppointments.startsAt, dayEnd),
                gt(agendaAppointments.endsAt, dayStart),
                sql`${agendaAppointments.status} NOT IN ('cancelled','no_show')`,
                excludeAppointmentId ? sql`${agendaAppointments.id} <> ${excludeAppointmentId}` : undefined,
            )),
            queryable.select().from(agendaBlockedSlots).where(and(
                eq(agendaBlockedSlots.professionalId, profile.id),
                lt(agendaBlockedSlots.startsAt, dayEnd),
                gt(agendaBlockedSlots.endsAt, dayStart),
            )),
        ]);
        const groupServices: any[] = agendaServices ? await queryable.select().from(agendaServices).where(and(
            eq(agendaServices.professionalId, profile.id),
            eq(agendaServices.kind, 'group_event'),
            eq(agendaServices.isActive, true),
        )) : [];
        // Desde el día anterior: una sesión puede cruzar la medianoche.
        const groupBusy = groupServices.flatMap((service) => sessionStarts(service, timezone, new Date(dayStart.getTime() - 86_400_000), dayEnd)
            .map((startsAt) => ({ startsAt, endsAt: new Date(startsAt.getTime() + service.durationMinutes * 60_000) })));
        return applyMinNotice(generateSlots(expandedRules, durationMinutes, slotAnchor, existingAppointments, groupBusy.length ? [...blockedSlots, ...groupBusy] : blockedSlots, timezone), profile.minNoticeHours);
    }

    return { localDateKey, nextLocalDateKey, getPublicBookingSlots };
}

// ── Public Agenda Router ──────────────────────────────────────────────────────
export function createPublicAgendaRouter(deps: AgendaRouterDeps) {
    const {
        db, sql, tables, dbHelpers: { eq, and, or, asc, desc, gte, lte, lt, inArray, isNull },
        asString, randomUUID, randomBytes,
        isFreePlan, checkClientLimit, checkAppointmentLimit,
        logAudit, logNotification, syncToGoogleCalendar, sendPushToUser,
        sendBookingConfirmationEmail,
        ensureNpsForAppointment, createCheckoutPreference, rateLimit,
    } = deps;

    const {
        agendaProfessionalProfiles, agendaServices, agendaAvailabilityRules, agendaBlockedSlots,
        agendaLocations, agendaClients, agendaAppointments, agendaPayments, agendaPromotions, agendaPacks, agendaNpsResponses, users,
        agendaGroupAttendees, pushSubscriptions, timelineEvents,
    } = tables;

    async function isOwnerSuspended(userId: string): Promise<boolean> {
        const owner = await db.query.users?.findFirst({ where: eq(deps.tables.users.id, userId), columns: { status: true } });
        return owner?.status === 'suspended';
    }

    async function requirePublicBookingProfile(slug: string) {
        let profile = await db.query.agendaProfessionalProfiles.findFirst({
            where: eq(agendaProfessionalProfiles.slug, slug),
        });
        if (!profile) {
            return { ok: false as const, status: 404 as const, body: { ok: false, error: 'Perfil no encontrado' } };
        }
        if (await isOwnerSuspended(profile.userId)) {
            return { ok: false as const, status: 404 as const, body: { ok: false, error: 'Perfil no encontrado' } };
        }
        profile = await ensureAgendaProfileTrial(profile);
        if (!profile.isPublished) {
            return {
                ok: false as const,
                status: 403 as const,
                body: {
                    ok: false,
                    error: 'Este perfil aún no está publicado.',
                    reason: 'not_published',
                    displayName: profile.displayName,
                },
            };
        }
        return { ok: true as const, profile };
    }

    const publicReadLimit = rateLimit({ name: 'agenda-read', limit: 60, windowMs: 60_000 });
    const publicSlotsLimit = rateLimit({ name: 'agenda-slots', limit: 30, windowMs: 60_000 });
    const publicAvailableDaysLimit = rateLimit({ name: 'agenda-available-days', limit: 20, windowMs: 60_000 });
    const publicBookLimit = rateLimit({ name: 'agenda-book', limit: 5, windowMs: 60_000 });
    const publicCancelLimit = rateLimit({ name: 'agenda-cancel', limit: 10, windowMs: 60_000 });
    const publicCheckoutLimit = rateLimit({ name: 'agenda-checkout', limit: 10, windowMs: 60_000 });
    const bookingIdSchema = z.string().uuid();

    async function syncPublicAppointmentCalendar(profile: any, appointment: any, action: 'create' | 'update') {
        try {
            const result = await syncToGoogleCalendar(profile, appointment, action, { persistMeetingUrl: false });
            if (!result?.eventId) return;
            const [matched] = await db.update(agendaAppointments).set({
                googleEventId: result.eventId,
                ...(result.meetingUrl ? { meetingUrl: result.meetingUrl } : {}),
            }).where(and(
                eq(agendaAppointments.id, appointment.id),
                eq(agendaAppointments.startsAt, appointment.startsAt),
                inArray(agendaAppointments.status, ['pending', 'confirmed']),
                appointment.googleEventId
                    ? eq(agendaAppointments.googleEventId, appointment.googleEventId)
                    : isNull(agendaAppointments.googleEventId),
            )).returning({ id: agendaAppointments.id });
            if (!matched && !appointment.googleEventId) {
                await syncToGoogleCalendar(profile, { ...appointment, googleEventId: result.eventId }, 'delete');
            }
            if (matched && result.meetingUrl) appointment.meetingUrl = result.meetingUrl;
        } catch (error) {
            console.error('[agenda] Booking calendar sync error:', error);
        }
    }

    async function ensureBookingCheckout(profile: any, appointmentId: string): Promise<string | null> {
        if (!profile.acceptsMp || !profile.mpAccessToken) return null;

        return db.transaction(async (tx: any) => {
            const [appointment] = await tx.select().from(agendaAppointments).where(and(
                eq(agendaAppointments.id, appointmentId),
                eq(agendaAppointments.professionalId, profile.id),
                eq(agendaAppointments.paymentStatus, 'pending'),
                inArray(agendaAppointments.status, ['pending', 'confirmed']),
                sql`${agendaAppointments.startsAt} > now()`,
            )).limit(1).for('update');
            if (!appointment || (appointment.bookingPaymentMethod && appointment.bookingPaymentMethod !== 'mp')) return null;
            if (appointment.mpCheckoutUrl) return appointment.mpCheckoutUrl;
            const isDeposit = appointment.depositAmount !== null && appointment.depositAmount !== undefined;
            const amount = Number(isDeposit ? appointment.depositAmount : appointment.price);
            if (!Number.isFinite(amount) || amount <= 0) return null;

            const apiUrl = process.env.API_BASE_URL ?? 'http://localhost:4000';
            const { bookingUrl } = resolvePublicProfileUrls(profile);
            const prefPayload = {
                externalReference: appointment.id,
                title: isDeposit
                    ? `Abono · sesión con ${profile.displayName ?? 'el profesional'}`
                    : `Sesión con ${profile.displayName ?? 'el profesional'}`,
                amount,
                currencyId: appointment.currency,
                payerEmail: appointment.clientEmail ?? 'paciente@simpleagenda.app',
                payerName: appointment.clientName ?? undefined,
                backUrls: {
                    success: `${bookingUrl}?payment=success&appt=${appointment.id}`,
                    failure: `${bookingUrl}?payment=failure&appt=${appointment.id}`,
                    pending: `${bookingUrl}?payment=pending&appt=${appointment.id}`,
                },
                notificationUrl: `${apiUrl}/api/agenda/mercadopago/webhook?appointment=${appointment.id}`,
                accessToken: profile.mpAccessToken,
                signal: AbortSignal.timeout(8_000),
            };
            let pref: { initPoint: string | null; sandboxInitPoint?: string | null; [key: string]: any };
            try {
                pref = await createCheckoutPreference(prefPayload);
            } catch (err) {
                const refreshedToken = await refreshAgendaMpToken(db, agendaProfessionalProfiles, eq, profile);
                if (!refreshedToken) throw err;
                pref = await createCheckoutPreference({ ...prefPayload, accessToken: refreshedToken });
            }
            const resolvedInitPoint = pref.initPoint || pref.sandboxInitPoint || null;
            if (!resolvedInitPoint) return null;
            await tx.update(agendaAppointments)
                .set({ mpCheckoutUrl: resolvedInitPoint })
                .where(eq(agendaAppointments.id, appointment.id));
            return resolvedInitPoint;
        });
    }

    const { localDateKey, nextLocalDateKey, getPublicBookingSlots } = createAgendaBookingSchedule(deps);

    /** Fechas que se pueden reservar de una sesión grupal, con sus cupos libres. */
    async function openGroupSessions(profile: any, service: any, queryable: any = db): Promise<Array<{ startsAt: Date; seatsLeft: number }>> {
        const timezone = profile.timezone ?? 'America/Santiago';
        const from = new Date(Date.now() + (Number(profile.minNoticeHours) || 0) * 3_600_000);
        // Una fecha puntual se muestra aunque falte mucho; las semanales, dentro de la ventana de reserva.
        const days = service.sessionRepeatWeekly ? Math.max(28, profile.bookingWindowDays ?? 30) : 366;
        const starts = sessionStarts(service, timezone, from, new Date(Date.now() + days * 86_400_000));
        if (starts.length === 0) return [];
        const [bookings, manual, blocked] = await Promise.all([
            queryable.select({ startsAt: agendaAppointments.startsAt }).from(agendaAppointments).where(and(
                eq(agendaAppointments.serviceId, service.id),
                gte(agendaAppointments.startsAt, from),
                sql`${agendaAppointments.status} NOT IN ('cancelled','no_show')`,
            )),
            queryable.select({ sessionStartsAt: agendaGroupAttendees.sessionStartsAt }).from(agendaGroupAttendees).where(and(
                eq(agendaGroupAttendees.sessionId, service.id),
                sql`${agendaGroupAttendees.status} <> 'cancelled'`,
            )),
            queryable.select().from(agendaBlockedSlots).where(and(
                eq(agendaBlockedSlots.professionalId, profile.id),
                gte(agendaBlockedSlots.endsAt, from),
            )),
        ]);
        const duration = service.durationMinutes * 60_000;
        // Un bloqueo sobre la sesión la saca de la página: así se salta una semana.
        return starts
            .filter((start) => !blocked.some((slot: { startsAt: Date; endsAt: Date }) => start < slot.endsAt && new Date(start.getTime() + duration) > slot.startsAt))
            .slice(0, 12)
            .map((startsAt) => ({ startsAt, seatsLeft: Math.max(0, (service.capacity ?? 0) - bookedForSession(startsAt, bookings, manual, service.startsAt)) }));
    }

    const app = new Hono();

    app.get('/by-domain', publicReadLimit, async (c) => {
        const rawHost = (c.req.query('host') ?? '').trim().toLowerCase().replace(/:\d+$/, '').replace(/\.+$/, '');
        if (!rawHost) return c.json({ ok: false, error: 'Host requerido.' }, 400);
        const profile = await db.query.agendaProfessionalProfiles.findFirst({
            where: and(
                eq(agendaProfessionalProfiles.customDomain, rawHost),
                eq(agendaProfessionalProfiles.customDomainStatus, 'verified'),
            ),
        });
        if (!profile || !profile.isPublished || !hasAgendaProPlusAccess(profile) || await isOwnerSuspended(profile.userId)) {
            return c.json({ ok: false, error: 'Dominio no encontrado.' }, 404);
        }
        c.header('Cache-Control', 'public, max-age=60');
        return c.json({ ok: true, slug: profile.slug });
    });

    app.get('/marketplace/professionals', publicReadLimit, async (c) => {
        const country = c.req.query('country')?.trim() || c.req.query('pais')?.trim();
        const region = c.req.query('region')?.trim();
        const regionId = c.req.query('regionId')?.trim();
        const locality = c.req.query('locality')?.trim() || c.req.query('comuna')?.trim();
        const localityId = c.req.query('localityId')?.trim();
        const profession = c.req.query('profession')?.trim() || c.req.query('rubro')?.trim();
        const q = c.req.query('q')?.trim();
        const modalityRaw = c.req.query('modality')?.trim() || c.req.query('modalidad')?.trim();
        const modality = modalityRaw === 'online' || modalityRaw === 'presential' ? modalityRaw : 'all';
        const limit = Math.min(Math.max(Number(c.req.query('limit') ?? 24), 1), 60);
        const offset = Math.max(Number(c.req.query('offset') ?? 0), 0);

        const rows = await db
            .select({
                slug: agendaProfessionalProfiles.slug,
                plan: agendaProfessionalProfiles.plan,
                planExpiresAt: agendaProfessionalProfiles.planExpiresAt,
                displayName: agendaProfessionalProfiles.displayName,
                profession: agendaProfessionalProfiles.profession,
                headline: agendaProfessionalProfiles.headline,
                bio: agendaProfessionalProfiles.bio,
                avatarUrl: agendaProfessionalProfiles.avatarUrl,
                coverUrl: agendaProfessionalProfiles.coverUrl,
                city: agendaProfessionalProfiles.city,
                region: agendaProfessionalProfiles.region,
                countryCode: agendaProfessionalProfiles.countryCode,
                regionId: agendaProfessionalProfiles.regionId,
                localityId: agendaProfessionalProfiles.localityId,
                serviceLocalities: agendaProfessionalProfiles.serviceLocalities,
                servesOnline: agendaProfessionalProfiles.servesOnline,
                servesPresential: agendaProfessionalProfiles.servesPresential,
                timezone: agendaProfessionalProfiles.timezone,
            })
            .from(agendaProfessionalProfiles)
            .where(and(
                eq(agendaProfessionalProfiles.isPublished, true),
                eq(agendaProfessionalProfiles.listedInDirectory, true),
                sql`not exists (select 1 from users where users.id = ${agendaProfessionalProfiles.userId} and users.status = 'suspended')`,
            ))
            .orderBy(asc(agendaProfessionalProfiles.displayName));

        const filtered = filterAgendaMarketplaceProfiles(rows, {
            country,
            region,
            regionId,
            locality,
            localityId,
            profession,
            q,
            modality,
        });
        const page = filtered.slice(offset, offset + limit).map(mapAgendaProfileToMarketplaceItem);
        return c.json({
            ok: true,
            items: page,
            total: filtered.length,
            hasMore: offset + limit < filtered.length,
            nextOffset: offset + limit < filtered.length ? offset + limit : null,
        });
    });

    const publicConsentLimit = rateLimit({ name: 'agenda-consent', limit: 20, windowMs: 60_000 });

    async function findConsentByToken(token: string) {
        if (!/^[0-9a-f]{48}$/.test(token)) return null;
        const [row] = await db.select().from(agendaConsentSignatures).where(eq(agendaConsentSignatures.token, token)).limit(1);
        return row ?? null;
    }

    async function publicConsentPayload(row: any) {
        const profile = await db.query.agendaProfessionalProfiles.findFirst({ where: eq(agendaProfessionalProfiles.id, row.professionalId) });
        const client = row.clientId
            ? await db.query.agendaClients.findFirst({ where: eq(agendaClients.id, row.clientId) })
            : null;
        return {
            title: row.title,
            body: row.body,
            status: row.status,
            signerName: row.signerName ?? null,
            signedAt: row.signedAt ?? null,
            suggestedName: client ? [client.firstName, client.lastName].filter(Boolean).join(' ').trim() : '',
            professional: profile ? {
                displayName: profile.displayName ?? '',
                profession: profile.profession ?? null,
                avatarUrl: profile.avatarUrl ?? null,
                slug: profile.slug,
            } : null,
        };
    }

    /** Darse de baja de los mensajes automáticos (cumpleaños, sin volver, fin de pack). */
    app.get('/auto-messages/unsubscribe', publicConsentLimit, async (c) => {
        const clientId = verifyAutoMessageUnsubscribeToken(c.req.query('t') ?? '');
        if (!clientId) return c.json({ ok: false, error: 'Este enlace no es válido.' }, 404);
        const [client] = await db.select({
            optOutAt: agendaClients.autoMessagesOptOutAt,
            professionalName: agendaProfessionalProfiles.displayName,
        }).from(agendaClients)
            .innerJoin(agendaProfessionalProfiles, eq(agendaClients.professionalId, agendaProfessionalProfiles.id))
            .where(eq(agendaClients.id, clientId)).limit(1);
        if (!client) return c.json({ ok: false, error: 'Este enlace no es válido.' }, 404);
        return c.json({ ok: true, professionalName: client.professionalName ?? 'tu profesional', unsubscribed: Boolean(client.optOutAt) });
    });

    app.post('/auto-messages/unsubscribe', publicConsentLimit, async (c) => {
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const clientId = verifyAutoMessageUnsubscribeToken(typeof body.token === 'string' ? body.token : '');
        if (!clientId) return c.json({ ok: false, error: 'Este enlace no es válido.' }, 404);
        const resubscribe = body.resubscribe === true;
        const [updated] = await db.update(agendaClients)
            .set({ autoMessagesOptOutAt: resubscribe ? null : new Date(), updatedAt: new Date() })
            .where(eq(agendaClients.id, clientId))
            .returning({ id: agendaClients.id });
        if (!updated) return c.json({ ok: false, error: 'Este enlace no es válido.' }, 404);
        return c.json({ ok: true, unsubscribed: !resubscribe });
    });

    app.get('/consent/:token', publicConsentLimit, async (c) => {
        const row = await findConsentByToken(c.req.param('token') ?? '');
        if (!row || row.status === 'revoked') return c.json({ ok: false, error: 'Este enlace ya no está disponible.' }, 404);
        return c.json({ ok: true, consent: await publicConsentPayload(row) });
    });

    app.post('/consent/:token', publicConsentLimit, async (c) => {
        const row = await findConsentByToken(c.req.param('token') ?? '');
        if (!row || row.status === 'revoked') return c.json({ ok: false, error: 'Este enlace ya no está disponible.' }, 404);
        if (row.status === 'signed') return c.json({ ok: false, error: 'Este consentimiento ya fue firmado.' }, 409);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const signature = parseConsentSignature(body);
        if (!signature.ok) return c.json({ ok: false, error: signature.error }, 400);
        const [updated] = await db.update(agendaConsentSignatures).set({
            status: 'signed',
            signerName: signature.signerName,
            signerRut: signature.signerRut,
            signedAt: new Date(),
            ipAddress: requestIp(c),
            userAgent: c.req.header('user-agent')?.slice(0, 500) ?? null,
        }).where(and(eq(agendaConsentSignatures.id, row.id), eq(agendaConsentSignatures.status, 'pending'))).returning();
        if (!updated) return c.json({ ok: false, error: 'Este consentimiento ya fue firmado.' }, 409);
        if (updated.clientId) {
            await logAudit({ professionalId: updated.professionalId, userId: null, entityType: 'client', entityId: updated.clientId, action: 'consent_signed', metadata: { consentId: updated.id, title: updated.title, via: 'link' }, ctx: c });
        }
        return c.json({ ok: true, consent: await publicConsentPayload(updated) });
    });

    app.get('/nps/:token', async (c) => {
        const token = c.req.param('token') ?? '';
        if (!token) return c.json({ ok: false, error: 'Token inválido' }, 400);
        const record = await db.query.agendaNpsResponses.findFirst({ where: eq(agendaNpsResponses.token, token) });
        if (!record) return c.json({ ok: false, error: 'Encuesta no encontrada' }, 404);
        const appt = await db.query.agendaAppointments.findFirst({ where: eq(agendaAppointments.id, record.appointmentId) });
        const profile = await db.query.agendaProfessionalProfiles.findFirst({ where: eq(agendaProfessionalProfiles.id, record.professionalId) });
        return c.json({ ok: true, alreadySubmitted: !!record.submittedAt, professional: profile ? { displayName: profile.displayName, slug: profile.slug, avatarUrl: profile.avatarUrl, googleReviewUrl: normalizeAgendaSiteExtras(profile.siteExtras).googleReviewUrl || null } : null, appointment: appt ? { startsAt: appt.startsAt, clientName: appt.clientName } : null, response: record.submittedAt ? { score: record.score, comment: record.comment } : null });
    });

    app.post('/nps/:token', async (c) => {
        const token = c.req.param('token') ?? '';
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const rawStars = typeof body.ratingStars === 'number' ? Math.max(1, Math.min(5, Math.round(body.ratingStars))) : null;
        const rawScore = typeof body.score === 'number' ? Math.max(0, Math.min(10, Math.round(body.score))) : null;
        const ratingStars = rawStars ?? (rawScore !== null ? Math.max(1, Math.min(5, Math.round(rawScore / 2))) : null);
        const score = rawScore ?? (rawStars !== null ? rawStars * 2 : null);
        if (score === null || ratingStars === null) return c.json({ ok: false, error: 'Puntuación inválida (1–5 estrellas)' }, 400);
        const comment = typeof body.comment === 'string' ? body.comment.trim().slice(0, 2000) || null : null;
        const publicConsent = body.publicConsent === true;
        const record = await db.query.agendaNpsResponses.findFirst({ where: eq(agendaNpsResponses.token, token) });
        if (!record) return c.json({ ok: false, error: 'Encuesta no encontrada' }, 404);
        if (record.submittedAt) return c.json({ ok: false, error: 'Esta encuesta ya fue respondida' }, 409);
        await db.update(agendaNpsResponses).set({ score, ratingStars, comment, publicConsent, submittedAt: new Date() }).where(eq(agendaNpsResponses.id, record.id));
        emitTimelineEvent(db, timelineEvents, {
            type: 'nps.submitted',
            business: agendaBusiness(record.professionalId),
            person: agendaClientPerson(record.clientId),
            subject: { kind: 'agenda_appointment', id: record.appointmentId },
            actor: 'client',
            payload: { score, ratingStars, npsResponseId: record.id },
        });
        return c.json({ ok: true });
    });

    app.post('/:slug/validate-promo', publicReadLimit, async (c) => {
        const slug = c.req.param('slug') ?? '';
        const access = await requirePublicBookingProfile(slug);
        if (!access.ok) return c.json(access.body, access.status);
        const profile = access.profile;
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const code = normalizePromoCode(body.code);
        if (!code) return c.json({ ok: false, error: 'Ingresa un código.' }, 400);
        const serviceId = typeof body.serviceId === 'string' ? body.serviceId : null;
        let basePrice = parseOptionalNumber(body.basePrice) ?? 0;
        if (serviceId) {
            const service = await db.query.agendaServices.findFirst({
                where: and(
                    eq(agendaServices.id, serviceId),
                    eq(agendaServices.professionalId, profile.id),
                    eq(agendaServices.kind, 'appointment'),
                    eq(agendaServices.isActive, true),
                ),
            });
            if (!service) return c.json({ ok: false, error: 'Servicio no disponible.' }, 400);
            basePrice = service.price ? Number(service.price) : 0;
        }
        const promo = await db.query.agendaPromotions.findFirst({ where: and(eq(agendaPromotions.professionalId, profile.id), sql`lower(${agendaPromotions.code}) = lower(${code})`) });
        if (!promo) return c.json({ ok: false, error: 'Cupón no válido.' }, 404);
        const result = applyPromotionToPrice(promo, basePrice, serviceId);
        if (!result.ok) return c.json({ ok: false, error: result.message }, 400);
        return c.json({ ok: true, promotion: { id: result.promotion.id, code: result.promotion.code, label: result.promotion.label, discountType: result.promotion.discountType, discountValue: result.promotion.discountValue }, originalPrice: result.originalPrice, discountAmount: result.discountAmount, finalPrice: result.finalPrice });
    });

    app.get('/:slug', publicReadLimit, async (c) => {
        const slug = c.req.param('slug') ?? '';
        const access = await requirePublicBookingProfile(slug);
        if (!access.ok) {
            if (access.status === 404) return c.json(access.body, 404);
            return c.json(access.body, access.status);
        }
        const profile = access.profile;
        const [services, locations, rules, packRows, promotionRows, operationalTz, publicReviewRows, teamRows] = await Promise.all([
            db.select().from(agendaServices).where(and(eq(agendaServices.professionalId, profile.id), eq(agendaServices.isActive, true))).orderBy(asc(agendaServices.position)),
            db.select().from(agendaLocations).where(and(eq(agendaLocations.professionalId, profile.id), eq(agendaLocations.isActive, true))).orderBy(asc(agendaLocations.position)),
            db.select().from(agendaAvailabilityRules).where(eq(agendaAvailabilityRules.professionalId, profile.id)).orderBy(asc(agendaAvailabilityRules.dayOfWeek)),
            db.select().from(agendaPacks).where(and(eq(agendaPacks.professionalId, profile.id), eq(agendaPacks.isActive, true))).orderBy(asc(agendaPacks.position), desc(agendaPacks.createdAt)),
            db.select().from(agendaPromotions).where(eq(agendaPromotions.professionalId, profile.id)).orderBy(desc(agendaPromotions.createdAt)),
            resolveAgendaProfessionalTimezone(profile.userId, profile as Record<string, unknown>),
            db.select({
                id: agendaNpsResponses.id,
                ratingStars: agendaNpsResponses.ratingStars,
                score: agendaNpsResponses.score,
                comment: agendaNpsResponses.comment,
                submittedAt: agendaNpsResponses.submittedAt,
                clientName: agendaAppointments.clientName,
            })
                .from(agendaNpsResponses)
                .leftJoin(agendaAppointments, eq(agendaNpsResponses.appointmentId, agendaAppointments.id))
                .where(and(
                    eq(agendaNpsResponses.professionalId, profile.id),
                    eq(agendaNpsResponses.isPublic, true),
                    eq(agendaNpsResponses.publicConsent, true),
                    isNotNull(agendaNpsResponses.submittedAt),
                ))
                .orderBy(desc(agendaNpsResponses.submittedAt))
                .limit(12),
            profile.accountId
                ? db.select({
                    id: agendaProfessionalProfiles.id,
                    slug: agendaProfessionalProfiles.slug,
                    displayName: agendaProfessionalProfiles.displayName,
                    profession: agendaProfessionalProfiles.profession,
                    avatarUrl: agendaProfessionalProfiles.avatarUrl,
                })
                    .from(agendaProfessionalProfiles)
                    .where(and(
                        eq(agendaProfessionalProfiles.accountId, profile.accountId),
                        eq(agendaProfessionalProfiles.isPublished, true),
                    ))
                    .orderBy(asc(agendaProfessionalProfiles.createdAt))
                : Promise.resolve([]),
        ]);
        const publicServices: any[] = [];
        for (const row of services) {
            // El enlace de la reunión nunca es público: llega al reservar.
            const { meetingUrl: _meetingUrl, ...service } = row;
            if (row.kind !== 'group_event') {
                publicServices.push(service);
                continue;
            }
            if (isFreePlan(profile)) continue;
            const sessions = await openGroupSessions(profile, row);
            if (sessions.length === 0) continue;
            publicServices.push({ ...service, sessions: sessions.map((item) => ({ startsAt: item.startsAt.toISOString(), seatsLeft: item.seatsLeft })) });
        }
        const operatingLocation = operatingLocationFromAgendaProfile(profile);
        const promotions = promotionRows.filter((promo: typeof promotionRows[number]) => isPublicAgendaPromotionVisible(promo));
        const reviews: Array<{
            id: string;
            stars: number;
            comment: string | null;
            authorLabel: string;
            submittedAt: string | null;
        }> = publicReviewRows.map((row: typeof publicReviewRows[number]) => ({
            id: row.id,
            stars: resolveStarsFromNps(row),
            comment: row.comment ?? null,
            authorLabel: formatPublicReviewAuthor(row.clientName),
            submittedAt: row.submittedAt ? row.submittedAt.toISOString() : null,
        }));
        const reviewSummary = reviews.length > 0
            ? {
                count: reviews.length,
                averageStars: Number((reviews.reduce((sum: number, r) => sum + r.stars, 0) / reviews.length).toFixed(1)),
            }
            : null;
        const bookingPaused = await isTeamAgendaPaused(profile).catch(() => false);
        const publicProfile = {
            bookingPaused,
            bookingClosed: profile.acceptingBookings === false,
            ...mapPublicAgendaProfile(profile, {
                services: publicServices,
                locations,
                rules,
                packs: packRows,
                promotions,
                operationalTz,
                operatingLocation,
            }),
            reviews,
            reviewSummary,
            teamProfessionals: teamRows.length > 1 ? teamRows : [],
            whatsappRemindersAvailable: getAgendaWhatsappMonthlyLimit(profile) > 0
                && profile.whatsappRemindersEnabled !== false
                && isWhatsAppCloudConfigured(),
        };
        if (isFreePlan(profile)) {
            publicProfile.coverUrl = null;
            publicProfile.landingPage = null;
            publicProfile.packs = [];
            publicProfile.promotions = [];
            publicProfile.siteExtras = { ...publicProfile.siteExtras, gallery: [] };
            publicProfile.allowsRecurrentBooking = false;
            publicProfile.customDomain = null;
            publicProfile.appearance = {
                layout: 'booking',
                colorMode: 'system',
                accentColor: 'auto',
            };
        } else if (!hasAgendaProPlusAccess(profile)) {
            publicProfile.customDomain = null;
        }
        return c.json({
            ok: true,
            profile: publicProfile,
        });
    });

    app.get('/:slug/slots', publicSlotsLimit, async (c) => {
        const slug = c.req.param('slug') ?? '';
        const dateStr = c.req.query('date'); const serviceId = c.req.query('serviceId');
        if (!dateStr) return c.json({ ok: false, error: 'Fecha requerida' }, 400);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return c.json({ ok: false, error: 'Fecha inválida' }, 400);
        const access = await requirePublicBookingProfile(slug);
        if (!access.ok) return c.json(access.body, access.status);
        const profile = access.profile;
        let durationMinutes = 60;
        let modalities: string[] | undefined;
        if (serviceId) {
            const service = await db.query.agendaServices.findFirst({
                where: and(
                    eq(agendaServices.id, serviceId),
                    eq(agendaServices.professionalId, profile.id),
                    eq(agendaServices.isActive, true),
                    eq(agendaServices.kind, 'appointment'),
                ),
                columns: { durationMinutes: true, isOnline: true, isPresential: true },
            });
            if (!service) return c.json({ ok: false, error: 'Servicio no disponible.' }, 400);
            durationMinutes = service.durationMinutes;
            modalities = serviceModalities(service);
        }
        const slots = profile.acceptingBookings === false ? [] : await getPublicBookingSlots(profile, dateStr, durationMinutes, db, undefined, modalities);
        return c.json({ ok: true, slots });
    });

    // Días con al menos un horario libre en un rango (máx. 62 días, recortado a la ventana de reserva).
    // El calendario público lo usa para marcar días llenos y ofrecer "próxima hora disponible".
    app.get('/:slug/available-days', publicAvailableDaysLimit, async (c) => {
        const slug = c.req.param('slug') ?? '';
        const serviceId = c.req.query('serviceId');
        const from = c.req.query('from') ?? '';
        const to = c.req.query('to') ?? '';
        if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
            return c.json({ ok: false, error: 'Rango inválido' }, 400);
        }
        const access = await requirePublicBookingProfile(slug);
        if (!access.ok) return c.json(access.body, access.status);
        const profile = access.profile;
        let durationMinutes = 60;
        let modalities: string[] | undefined;
        if (serviceId) {
            const service = await db.query.agendaServices.findFirst({
                where: and(
                    eq(agendaServices.id, serviceId),
                    eq(agendaServices.professionalId, profile.id),
                    eq(agendaServices.isActive, true),
                    eq(agendaServices.kind, 'appointment'),
                ),
                columns: { durationMinutes: true, isOnline: true, isPresential: true },
            });
            if (!service) return c.json({ ok: false, error: 'Servicio no disponible.' }, 400);
            durationMinutes = service.durationMinutes;
            modalities = serviceModalities(service);
        }

        const tz = profile.timezone ?? 'America/Santiago';
        const today = localDateKey(new Date(), tz);
        const lastDay = new Date(`${today}T12:00:00Z`);
        lastDay.setUTCDate(lastDay.getUTCDate() + (profile.bookingWindowDays ?? 30));
        const windowEnd = lastDay.toISOString().slice(0, 10);
        const start = from < today ? today : from;
        const end = to > windowEnd ? windowEnd : to;

        const days: Array<{ date: string; count: number; firstSlot: { startsAt: string; endsAt: string } }> = [];
        let cursor = start;
        for (let i = 0; i < 62 && cursor <= end && profile.acceptingBookings !== false; i += 1) {
            const slots = await getPublicBookingSlots(profile, cursor, durationMinutes, db, undefined, modalities);
            if (slots.length > 0) days.push({ date: cursor, count: slots.length, firstSlot: slots[0] });
            cursor = nextLocalDateKey(cursor);
        }
        return c.json({ ok: true, from: start, to: end, days });
    });

    app.get('/:slug/next-available', publicSlotsLimit, async (c) => {
        const slug = c.req.param('slug') ?? '';
        const access = await requirePublicBookingProfile(slug);
        if (!access.ok) return c.json(access.body, access.status);
        const profile = access.profile;

        const candidates = profile.accountId
            ? await db.select()
                .from(agendaProfessionalProfiles)
                .where(and(
                    eq(agendaProfessionalProfiles.accountId, profile.accountId),
                    eq(agendaProfessionalProfiles.isPublished, true),
                ))
                .orderBy(asc(agendaProfessionalProfiles.createdAt))
                .limit(20)
            : [profile];

        let earliest: {
            slug: string;
            displayName: string;
            profession: string | null;
            startsAt: string;
        } | null = null;

        const tz = profile.timezone ?? 'America/Santiago';
        for (let offset = 0; offset < 7; offset += 1) {
            const targetDate = new Date(Date.now() + offset * 86_400_000);
            const dateStr = localDateKey(targetDate, tz);
            for (const candidate of candidates) {
                if (candidate.acceptingBookings === false) continue;
                const slots = await getPublicBookingSlots(candidate, dateStr, 60);
                const first = slots[0];
                if (first && (!earliest || first.startsAt < earliest.startsAt)) {
                    earliest = {
                        slug: candidate.slug,
                        displayName: candidate.displayName || 'Profesional',
                        profession: candidate.profession ?? null,
                        startsAt: first.startsAt,
                    };
                }
            }
            if (earliest) break;
        }

        return c.json({ ok: true, nextAvailable: earliest });
    });

    app.get('/appointments/:id/receipt', async (c) => {
        const id = bookingIdSchema.safeParse(c.req.param('id'));
        if (!id.success) return c.json({ ok: false, error: 'Comprobante no encontrado.' }, 404);
        const [entry] = await db.select({
            appointment: agendaAppointments,
            professional: agendaProfessionalProfiles,
            serviceName: agendaServices.name,
        }).from(agendaAppointments)
            .innerJoin(agendaProfessionalProfiles, eq(agendaAppointments.professionalId, agendaProfessionalProfiles.id))
            .leftJoin(agendaServices, eq(agendaAppointments.serviceId, agendaServices.id))
            .where(eq(agendaAppointments.id, id.data))
            .limit(1);
        if (!entry) return c.json({ ok: false, error: 'Comprobante no encontrado.' }, 404);

        const { appointment, professional, serviceName } = entry;
        // Datos para pedir reembolso (Isapre, seguro): pagos recibidos y RUT de ambas partes.
        const payments = await db.select({
            amount: agendaPayments.amount,
            method: agendaPayments.method,
            paidAt: agendaPayments.paidAt,
            notes: agendaPayments.notes,
        }).from(agendaPayments)
            .where(and(eq(agendaPayments.appointmentId, appointment.id), eq(agendaPayments.status, 'paid')))
            .orderBy(asc(agendaPayments.paidAt));
        const paidTotal = payments.reduce((sum: number, item: { amount: string }) => sum + Number(item.amount), 0);
        let clientRut: string | null = null;
        if (appointment.clientId) {
            const client = await db.query.agendaClients.findFirst({
                where: eq(agendaClients.id, appointment.clientId),
                columns: { rut: true },
            });
            clientRut = client?.rut ? formatRut(client.rut) : null;
            if (!clientRut) {
                const [signed] = await db.select({ signerRut: agendaConsentSignatures.signerRut })
                    .from(agendaConsentSignatures)
                    .where(and(
                        eq(agendaConsentSignatures.clientId, appointment.clientId),
                        eq(agendaConsentSignatures.status, 'signed'),
                        isNotNull(agendaConsentSignatures.signerRut),
                    ))
                    .orderBy(desc(agendaConsentSignatures.signedAt))
                    .limit(1);
                clientRut = signed?.signerRut ? formatRut(signed.signerRut) : null;
            }
        }
        const extras = normalizeAgendaSiteExtras(professional.siteExtras);
        return c.json({
            ok: true,
            receipt: {
                id: appointment.id,
                clientName: appointment.clientName ?? 'Paciente',
                clientRut,
                professionalRut: professional.professionalRut ?? null,
                professionalRegistry: extras.registryNumber || null,
                professionalAddress: [professional.address, professional.city].filter(Boolean).join(', ') || null,
                payments: payments.map((item: { amount: string; method: string | null; paidAt: Date | null; notes: string | null }) => ({
                    amount: item.amount,
                    method: item.method,
                    paidAt: item.paidAt ? item.paidAt.toISOString() : null,
                    isDeposit: /^(Seña|Abono)/i.test(item.notes ?? ''),
                })),
                paidTotal,
                depositAmount: appointment.depositAmount ?? null,
                professionalName: professional.displayName ?? 'Profesional',
                professionalProfession: professional.profession ?? null,
                professionalSlug: professional.slug,
                serviceName: serviceName ?? 'Sesión profesional',
                startsAt: appointment.startsAt.toISOString(),
                endsAt: appointment.endsAt.toISOString(),
                durationMinutes: appointment.durationMinutes,
                modality: appointment.modality,
                location: appointment.location ?? null,
                price: appointment.price ?? null,
                currency: appointment.currency,
                paymentStatus: appointment.paymentStatus,
                status: appointment.status,
                timezone: professional.timezone ?? 'America/Santiago',
            },
        });
    });

    async function isGroupAppointment(appointment: any, queryable: any = db): Promise<boolean> {
        if (!appointment.serviceId) return false;
        const [service] = await queryable.select({ kind: agendaServices.kind }).from(agendaServices)
            .where(eq(agendaServices.id, appointment.serviceId)).limit(1);
        return service?.kind === 'group_event';
    }

    function rescheduleContext(profile: any, appointment: any) {
        const timezone = profile.timezone ?? 'America/Santiago';
        const now = Date.now();
        const minimumAdvance = Math.max(0, Number(profile.cancellationHours ?? 0));
        const minimumDate = localDateKey(new Date(now), timezone);
        const maximumDay = new Date(`${minimumDate}T12:00:00Z`);
        maximumDay.setUTCDate(maximumDay.getUTCDate() + (profile.bookingWindowDays ?? 30));
        return {
            timezone,
            minimumDate,
            maximumDate: maximumDay.toISOString().slice(0, 10),
            canChange: ['pending', 'confirmed'].includes(appointment.status)
                && appointment.startsAt.getTime() > now
                && appointment.startsAt.getTime() - now >= minimumAdvance * 3_600_000,
        };
    }

    app.get('/:slug/bookings/:id/reschedule', publicSlotsLimit, async (c) => {
        const id = bookingIdSchema.safeParse(c.req.param('id'));
        if (!id.success) return c.json({ ok: false, error: 'Cita no encontrada.' }, 404);
        const [entry] = await db.select({
            profile: agendaProfessionalProfiles,
            appointment: agendaAppointments,
        }).from(agendaAppointments)
            .innerJoin(agendaProfessionalProfiles, eq(agendaAppointments.professionalId, agendaProfessionalProfiles.id))
            .where(and(eq(agendaAppointments.id, id.data), eq(agendaProfessionalProfiles.slug, c.req.param('slug'))))
            .limit(1);
        c.header('Cache-Control', 'no-store');
        if (!entry) return c.json({ ok: false, error: 'Cita no encontrada.' }, 404);
        const { profile, appointment } = entry;
        const { timezone, minimumDate, maximumDate, canChange } = rescheduleContext(profile, appointment);
        if (await isGroupAppointment(appointment)) {
            return c.json({ ok: false, error: 'Para cambiar de fecha, cancela este cupo y reserva otro.' }, 409);
        }
        if (!canChange) {
            return c.json({ ok: false, error: 'Contacta al profesional para cambiar esta cita.' }, 409);
        }
        const date = c.req.query('date');
        const slots = date && date >= minimumDate && date <= maximumDate
            ? await getPublicBookingSlots(profile, date, appointment.durationMinutes, db, appointment.id, appointment.modality ? [appointment.modality] : undefined)
            : [];
        const pendingTransferData = appointment.paymentStatus === 'pending'
            && appointment.bookingPaymentMethod === 'transfer'
            && profile.acceptsTransfer
            ? ((profile.bankTransferData ?? null) as Record<string, string> | null)
            : null;
        const pendingPaymentLink = appointment.paymentStatus === 'pending'
            && appointment.bookingPaymentMethod === 'link'
            && profile.acceptsPaymentLink
            ? (profile.paymentLinkUrl ?? null)
            : null;
        const pendingMpCheckoutUrl = appointment.paymentStatus === 'pending'
            && appointment.bookingPaymentMethod === 'mp'
            ? (appointment.mpCheckoutUrl ?? null)
            : null;
        return c.json({
            ok: true,
            status: appointment.status,
            clientConfirmedAt: appointment.clientConfirmedAt ?? null,
            clientConfirmedVia: appointment.clientConfirmedVia ?? null,
            startsAt: appointment.startsAt,
            endsAt: appointment.endsAt,
            durationMinutes: appointment.durationMinutes,
            professionalName: profile.displayName ?? null,
            modality: appointment.modality,
            location: appointment.location,
            meetingUrl: appointment.meetingUrl,
            paymentStatus: appointment.paymentStatus,
            bookingPaymentMethod: appointment.bookingPaymentMethod,
            price: appointment.price,
            currency: appointment.currency,
            depositAmount: appointment.depositAmount ?? null,
            bankTransferData: pendingTransferData,
            paymentLinkUrl: pendingPaymentLink,
            mpCheckoutUrl: pendingMpCheckoutUrl,
            timezone,
            minimumDate,
            maximumDate,
            slots: slots.filter((slot: { startsAt: string }) => new Date(slot.startsAt).getTime() !== appointment.startsAt.getTime()),
        });
    });

    app.post('/:slug/bookings/:id/reschedule', publicCancelLimit, async (c) => {
        const id = bookingIdSchema.safeParse(c.req.param('id'));
        if (!id.success) return c.json({ ok: false, error: 'Cita no encontrada.' }, 404);
        const parsed = z.object({
            startsAt: z.string().datetime({ offset: true }),
            expectedStartsAt: z.string().datetime({ offset: true }),
        }).safeParse(await c.req.json().catch(() => null));
        if (!parsed.success) return c.json({ ok: false, error: 'La fecha elegida no es válida.' }, 400);
        const expectedStartsAt = new Date(parsed.data.expectedStartsAt);
        const moved = await db.transaction(async (tx: any) => {
            // Usar el mismo orden de bloqueo que la creación pública para serializar ambas operaciones.
            const [profile] = await tx.select().from(agendaProfessionalProfiles)
                .where(eq(agendaProfessionalProfiles.slug, c.req.param('slug'))).limit(1).for('update');
            if (!profile) return { ok: false as const, status: 404 as const, error: 'Cita no encontrada.' };
            const startsAt = parseDateTimeInTimezone(parsed.data.startsAt, profile.timezone ?? 'America/Santiago');
            const [appointment] = await tx.select().from(agendaAppointments)
                .where(and(eq(agendaAppointments.id, id.data), eq(agendaAppointments.professionalId, profile.id)))
                .limit(1).for('update');
            if (!appointment) return { ok: false as const, status: 404 as const, error: 'Cita no encontrada.' };
            const { timezone, minimumDate, maximumDate, canChange } = rescheduleContext(profile, appointment);
            if (await isGroupAppointment(appointment, tx)) {
                return { ok: false as const, status: 409 as const, error: 'Para cambiar de fecha, cancela este cupo y reserva otro.' };
            }
            if (!canChange) {
                return { ok: false as const, status: 409 as const, error: 'Contacta al profesional para cambiar esta cita.' };
            }
            if (appointment.startsAt.getTime() === startsAt.getTime()) {
                return { ok: true as const, updated: appointment, original: appointment, profile, unchanged: true };
            }
            if (appointment.startsAt.getTime() !== expectedStartsAt.getTime()) {
                return { ok: false as const, status: 409 as const, error: 'La cita cambió. Vuelve a consultar sus horarios.' };
            }
            const date = localDateKey(startsAt, timezone);
            if (date < minimumDate || date > maximumDate) {
                return { ok: false as const, status: 400 as const, error: 'La fecha está fuera del período de reserva.' };
            }
            const slots = await getPublicBookingSlots(profile, date, appointment.durationMinutes, tx, appointment.id, appointment.modality ? [appointment.modality] : undefined);
            const nextSlot = slots.find((slot: { startsAt: string; endsAt: string }) =>
                new Date(slot.startsAt).getTime() === startsAt.getTime());
            if (!nextSlot) {
                return { ok: false as const, status: 409 as const, error: 'Esa hora ya no está disponible. Tu cita mantiene el horario original.' };
            }
            const [updated] = await tx.update(agendaAppointments).set({
                startsAt,
                endsAt: new Date(nextSlot.endsAt),
                reminderSentAt: null,
                reminder30minSentAt: null,
                updatedAt: new Date(),
            }).where(eq(agendaAppointments.id, appointment.id)).returning();
            return { ok: true as const, updated, original: appointment, profile, unchanged: false };
        });
        if (!moved.ok) return c.json({ ok: false, error: moved.error }, moved.status);

        const { updated, original, profile } = moved;
        const timezone = profile.timezone ?? 'America/Santiago';
        if (!moved.unchanged) {
            await logAudit({
                professionalId: profile.id, entityType: 'appointment', entityId: updated.id, action: 'reschedule',
                metadata: { source: 'client_reschedule', from: original.startsAt, to: updated.startsAt }, ctx: c,
            });
            if (profile.googleAccessToken && profile.googleCalendarId) {
                await syncPublicAppointmentCalendar(profile, updated, 'update');
            }
            const dateLabel = updated.startsAt.toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short', timeZone: timezone });
            void sendPushToUser(profile.userId, { title: 'Cita reprogramada', body: `Nuevo horario: ${dateLabel}`, url: '/panel/agenda' });
            if (updated.clientEmail) {
                const { baseUrl } = resolvePublicProfileUrls(profile);
                void sendBookingConfirmationEmail(updated.clientEmail, {
                    ...updated,
                    clientName: updated.clientName ?? 'Cliente',
                    professionalName: profile.displayName ?? 'el profesional',
                    timezone,
                    serviceName: null,
                    rescheduled: true,
                    paymentMethods: updated.paymentStatus === 'pending' ? {
                        requiresAdvancePayment: true,
                        mpConnected: Boolean(profile.acceptsMp && profile.mpAccessToken),
                        checkoutUrl: updated.mpCheckoutUrl,
                        paymentLinkUrl: (!updated.bookingPaymentMethod || updated.bookingPaymentMethod === 'link') && profile.acceptsPaymentLink
                            ? profile.paymentLinkUrl : null,
                        bankTransferData: (!updated.bookingPaymentMethod || updated.bookingPaymentMethod === 'transfer') && profile.acceptsTransfer
                            ? profile.bankTransferData : null,
                        instructions: profile.advancePaymentInstructions ?? null,
                    } : null,
                    policies: bookingEmailPolicies(profile, baseUrl, updated),
                    cancelUrl: `${baseUrl}/mi-cita?appt=${updated.id}&slug=${profile.slug}`,
                    appUrl: baseUrl,
                }).catch((error: unknown) => console.error('[agenda] Reschedule confirmation email error:', error));
            }
        }
        return c.json({ ok: true, startsAt: updated.startsAt, timezone });
    });

    app.post('/:slug/bookings/:id/confirm', publicCancelLimit, async (c) => {
        const id = bookingIdSchema.safeParse(c.req.param('id'));
        if (!id.success) return c.json({ ok: false, error: 'Cita no encontrada.' }, 404);
        const [entry] = await db.select({
            profile: agendaProfessionalProfiles,
            appointment: agendaAppointments,
        }).from(agendaAppointments)
            .innerJoin(agendaProfessionalProfiles, eq(agendaAppointments.professionalId, agendaProfessionalProfiles.id))
            .where(and(eq(agendaAppointments.id, id.data), eq(agendaProfessionalProfiles.slug, c.req.param('slug'))))
            .limit(1);
        if (!entry) return c.json({ ok: false, error: 'Cita no encontrada.' }, 404);
        const { profile, appointment } = entry;
        if (!['pending', 'confirmed'].includes(appointment.status)) {
            return c.json({ ok: false, error: 'Esta cita ya no se puede confirmar.' }, 400);
        }
        if (appointment.clientConfirmedAt) {
            return c.json({ ok: true, alreadyConfirmed: true, clientConfirmedAt: appointment.clientConfirmedAt });
        }
        const confirmedAt = new Date();
        await db.update(agendaAppointments).set({
            clientConfirmedAt: confirmedAt,
            clientConfirmedVia: 'web',
            updatedAt: confirmedAt,
        }).where(eq(agendaAppointments.id, appointment.id));

        const tz = profile.timezone ?? 'America/Santiago';
        const dateLabel = `${appointment.startsAt.toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz })} · ${appointment.startsAt.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz })}`;
        const clientLabel = appointment.clientName ?? 'Tu paciente';
        void insertPlatformNotifications({
            userId: profile.userId,
            vertical: 'agenda',
            type: 'appointment.confirmed_by_client',
            title: 'Asistencia confirmada',
            body: `${clientLabel} confirmó su asistencia (${dateLabel}).`,
            actionUrl: '/panel/agenda',
            entityType: 'appointment',
            entityId: appointment.id,
        }).catch(() => {});
        void sendPushToUser(profile.userId, {
            title: 'Asistencia confirmada',
            body: `${clientLabel} confirmó su cita (${dateLabel}).`,
            url: '/panel/agenda',
        });
        return c.json({ ok: true, clientConfirmedAt: confirmedAt });
    });

    app.post('/:slug/bookings/:id/notify-transfer', publicCancelLimit, async (c) => {
        const id = bookingIdSchema.safeParse(c.req.param('id'));
        if (!id.success) return c.json({ ok: false, error: 'Cita no encontrada.' }, 404);
        const [entry] = await db.select({
            profile: agendaProfessionalProfiles,
            appointment: agendaAppointments,
        }).from(agendaAppointments)
            .innerJoin(agendaProfessionalProfiles, eq(agendaAppointments.professionalId, agendaProfessionalProfiles.id))
            .where(and(eq(agendaAppointments.id, id.data), eq(agendaProfessionalProfiles.slug, c.req.param('slug'))))
            .limit(1);
        if (!entry) return c.json({ ok: false, error: 'Cita no encontrada.' }, 404);
        const { profile, appointment } = entry;
        if (appointment.paymentStatus !== 'pending' || appointment.bookingPaymentMethod !== 'transfer') {
            return c.json({ ok: false, error: 'Esta cita no tiene un pago pendiente por transferencia.' }, 400);
        }

        await logAudit({
            professionalId: profile.id,
            entityType: 'appointment',
            entityId: appointment.id,
            action: 'transfer_notified',
            metadata: { source: 'mi_cita' },
            ctx: c,
        });

        const tz = profile.timezone ?? 'America/Santiago';
        const dateLabel = `${appointment.startsAt.toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz })} · ${appointment.startsAt.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz })}`;
        const clientLabel = appointment.clientName ?? 'Tu paciente';
        void insertPlatformNotifications({
            userId: profile.userId,
            vertical: 'agenda',
            type: 'payment.transfer_reported',
            title: 'Aviso de transferencia',
            body: `${clientLabel} avisó que ya realizó la transferencia para su cita (${dateLabel}).`,
            actionUrl: '/panel/cobros',
            entityType: 'appointment',
            entityId: appointment.id,
        }).catch(() => {});
        void sendPushToUser(profile.userId, {
            title: 'Aviso de transferencia',
            body: `${clientLabel} avisó que ya transfirió (${dateLabel}).`,
            url: '/panel/cobros',
        });
        return c.json({ ok: true });
    });

    app.post('/appointments/:id/cancel', publicCancelLimit, async (c) => {
        const parsedId = bookingIdSchema.safeParse(c.req.param('id'));
        if (!parsedId.success) return c.json({ ok: false, error: 'Cita no encontrada.' }, 404);
        const id = parsedId.data;
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const appt = await db.query.agendaAppointments.findFirst({ where: eq(agendaAppointments.id, id) });
        if (!appt || appt.status === 'cancelled') return c.json({ ok: false, error: 'Cita no encontrada o ya cancelada.' }, 404);
        if (appt.status === 'completed' || appt.status === 'no_show') return c.json({ ok: false, error: 'No se puede cancelar una cita ya finalizada.' }, 400);
        if (appt.startsAt.getTime() <= Date.now()) return c.json({ ok: false, error: 'No puedes cancelar una cita cuya hora ya pasó.' }, 400);
        const profile = await db.query.agendaProfessionalProfiles.findFirst({ where: eq(agendaProfessionalProfiles.id, appt.professionalId) });
        if (profile?.cancellationHours) { const hoursUntil = (appt.startsAt.getTime() - Date.now()) / (1000 * 60 * 60); if (hoursUntil < profile.cancellationHours) return c.json({ ok: false, error: `La cancelación debe hacerse con al menos ${profile.cancellationHours} horas de anticipación.` }, 400); }
        const [updated] = await db.update(agendaAppointments)
            .set({ status: 'cancelled', cancelledAt: new Date(), cancelledBy: 'client', cancellationReason: typeof body.reason === 'string' ? body.reason || null : null, updatedAt: new Date() })
            .where(and(eq(agendaAppointments.id, id), eq(agendaAppointments.status, appt.status), eq(agendaAppointments.startsAt, appt.startsAt)))
            .returning();
        if (!updated) return c.json({ ok: false, error: 'La cita cambió. Actualiza la página e inténtalo nuevamente.' }, 409);
        await logAudit({ professionalId: updated.professionalId, entityType: 'appointment', entityId: updated.id, action: 'cancel', metadata: { source: 'client_self_cancel', reason: typeof body.reason === 'string' ? body.reason.slice(0,200) : null }, ctx: c });
        if (profile) void syncToGoogleCalendar(profile, updated, 'delete');
        emitTimelineEvent(db, timelineEvents, {
            type: 'booking.status_changed',
            business: agendaBusiness(updated.professionalId),
            person: agendaClientPerson(updated.clientId),
            subject: { kind: 'agenda_appointment', id: updated.id },
            actor: 'client',
            payload: { from: appt.status, to: 'cancelled', cancelledBy: 'client' },
        });
        if (profile) {
            const tz2 = profile.timezone ?? 'America/Santiago';
            const fmtT2 = (d: Date) => d.toLocaleTimeString('es-CL', { hour:'2-digit', minute:'2-digit', hour12:false, timeZone:tz2 });
            const fmtD2 = (d: Date) => d.toLocaleDateString('es-CL', { weekday:'short', day:'numeric', month:'short', timeZone:tz2 });
            const profUser = await db.query.users.findFirst({ where: eq(users.id, profile.userId) });
            if (profUser) void sendPushToUser(profUser.id, { title: '❌ Cita cancelada', body: `${updated.clientName ?? 'Paciente'} canceló para el ${fmtD2(updated.startsAt)} a las ${fmtT2(updated.startsAt)}`, url: '/panel/agenda' });
            void import('../../lib/agenda-email.js').then(({ sendAgendaProfessionalCancellationEmailForUser }) =>
                sendAgendaProfessionalCancellationEmailForUser(profile.userId, {
                    clientName: updated.clientName ?? 'Paciente',
                    dateLabel: `${fmtD2(updated.startsAt)} a las ${fmtT2(updated.startsAt)}`,
                    reason: typeof body.reason === 'string' ? body.reason.trim() || null : null,
                }).catch((err: unknown) => console.error('[agenda] Failed to send professional cancellation email:', err)),
            );
        }
        return c.json({ ok: true, message: 'Cita cancelada correctamente.' });
    });

    app.get('/:slug/bookings/:id/payment-status', publicReadLimit, async (c) => {
        const id = bookingIdSchema.safeParse(c.req.param('id'));
        if (!id.success) return c.json({ ok: false, error: 'Cita no encontrada.' }, 404);
        const [booking] = await db.select({
            status: agendaAppointments.status,
            paymentStatus: agendaAppointments.paymentStatus,
            startsAt: agendaAppointments.startsAt,
            endsAt: agendaAppointments.endsAt,
            modality: agendaAppointments.modality,
            meetingUrl: agendaAppointments.meetingUrl,
            location: agendaAppointments.location,
            bookingPaymentMethod: agendaAppointments.bookingPaymentMethod,
        }).from(agendaAppointments)
            .innerJoin(agendaProfessionalProfiles, eq(agendaAppointments.professionalId, agendaProfessionalProfiles.id))
            .where(and(eq(agendaAppointments.id, id.data), eq(agendaProfessionalProfiles.slug, c.req.param('slug'))))
            .limit(1);
        c.header('Cache-Control', 'no-store');
        if (!booking) return c.json({ ok: false, error: 'Cita no encontrada.' }, 404);
        return c.json({ ok: true, ...booking });
    });

    app.post('/:slug/bookings/:id/checkout', publicCheckoutLimit, async (c) => {
        const id = bookingIdSchema.safeParse(c.req.param('id'));
        if (!id.success) return c.json({ ok: false, error: 'Cita no encontrada.' }, 404);
        const profile = await db.query.agendaProfessionalProfiles.findFirst({
            where: eq(agendaProfessionalProfiles.slug, c.req.param('slug')),
        });
        if (!profile) return c.json({ ok: false, error: 'Cita no encontrada.' }, 404);
        try {
            const checkoutUrl = await ensureBookingCheckout(profile, id.data);
            if (!checkoutUrl) return c.json({ ok: false, error: 'El pago en línea no está disponible para esta cita.' }, 409);
            return c.json({ ok: true, checkoutUrl });
        } catch (error) {
            console.error('[agenda] MP checkout retry error:', error);
            return c.json({ ok: false, error: 'No se pudo abrir Mercado Pago. Vuelve a intentarlo.' }, 502);
        }
    });

    /** Si a quien reserva se le pide pago anticipado (regla general o la de su ficha). */
    app.post('/:slug/payment-requirement', publicReadLimit, async (c) => {
        const slug = c.req.param('slug') ?? '';
        const access = await requirePublicBookingProfile(slug);
        if (!access.ok) return c.json(access.body, access.status);
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        const email = typeof body.email === 'string' && body.email.trim() ? body.email.trim().slice(0, 255) : null;
        const phone = typeof body.phone === 'string' && body.phone.trim() ? body.phone.trim().slice(0, 30) : null;
        const requiresAdvancePayment = await clientRequiresAdvancePayment(db, access.profile, { email, phone });
        return c.json({ ok: true, requiresAdvancePayment });
    });

    // Agenda cerrada: quien quiera una hora se anota y el profesional le avisa.
    app.post('/:slug/waitlist', publicBookLimit, async (c) => {
        const access = await requirePublicBookingProfile(c.req.param('slug') ?? '');
        if (!access.ok) return c.json(access.body, access.status);
        const profile = access.profile;
        if (profile.acceptingBookings !== false) return c.json({ ok: false, error: 'La agenda está abierta: elige una hora.' }, 409);
        const parsed = publicWaitlistSchema.safeParse(await c.req.json().catch(() => null));
        if (!parsed.success) return c.json({ ok: false, error: 'Escribe tu nombre y un teléfono válido.' }, 400);
        const data = parsed.data;
        const waiting = await db.select({ clientPhone: agendaWaitlistEntries.clientPhone }).from(agendaWaitlistEntries)
            .where(and(eq(agendaWaitlistEntries.professionalId, profile.id), eq(agendaWaitlistEntries.status, 'waiting')));
        // Misma respuesta si ya estaba: el formulario no revela quién está en la lista.
        if (waiting.some((entry: { clientPhone: string | null }) => samePhone(entry.clientPhone, data.clientPhone))) return c.json({ ok: true });
        if (waiting.length >= MAX_PUBLIC_WAITLIST) return c.json({ ok: false, error: 'La lista de espera está completa. Escríbele directamente al profesional.' }, 409);
        const service = data.serviceId
            ? await db.query.agendaServices.findFirst({ where: and(eq(agendaServices.id, data.serviceId), eq(agendaServices.professionalId, profile.id)), columns: { id: true } })
            : null;
        await db.insert(agendaWaitlistEntries).values({
            professionalId: profile.id,
            clientName: data.clientName,
            clientPhone: data.clientPhone,
            serviceId: service?.id ?? null,
            preferredTime: data.preferredTime,
        });
        void import('../../lib/agenda-email.js')
            .then((mail) => mail.sendAgendaWaitlistEmailForUser(profile.userId, { clientName: data.clientName, clientPhone: data.clientPhone }))
            .catch((error) => console.warn('[agenda] correo de lista de espera', error));
        return c.json({ ok: true });
    });

    app.post('/:slug/book', publicBookLimit, async (c) => {
        const slug = c.req.param('slug') ?? '';
        const access = await requirePublicBookingProfile(slug);
        if (!access.ok) return c.json(access.body, access.status);
        let profile = access.profile;
        // Agenda de un profesional del centro sin plan Negocios: en pausa, no recibe reservas nuevas.
        if (await isTeamAgendaPaused(profile)) {
            return c.json({ ok: false, reason: 'paused', error: 'Esta agenda no está recibiendo reservas por ahora.' }, 403);
        }
        if (profile.acceptingBookings === false) {
            return c.json({ ok: false, reason: 'closed', error: 'La agenda está cerrada. Puedes anotarte en la lista de espera.' }, 403);
        }
        const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
        // Reserva que viene de un anuncio de Simple: se atribuye a esa campaña (solo si es de este profesional).
        let metaAdCampaignId: string | null = null;
        {
            const { getMetaAdCampaign, parseMetaAdRef } = await import('../meta-ads/service.js');
            const adCampaignId = parseMetaAdRef(body.adRef);
            if (adCampaignId) {
                const adCampaign = await getMetaAdCampaign(adCampaignId, { vertical: 'agenda', targetId: profile.id }).catch(() => null);
                metaAdCampaignId = adCampaign?.id ?? null;
            }
        }
        const clientName = typeof body.clientName === 'string' ? body.clientName.trim() : '';
        if (!body.startsAt || !clientName) return c.json({ ok: false, error: 'Datos requeridos: startsAt, clientName' }, 400);
        const profileTz = profile.timezone ?? 'America/Santiago';
        const startsAt = parseDateTimeInTimezone(String(body.startsAt), profileTz);
        if (Number.isNaN(startsAt.getTime())) return c.json({ ok: false, error: 'La fecha seleccionada no es válida.' }, 400);
        const requestedServiceId = typeof body.serviceId === 'string' && body.serviceId ? body.serviceId : null;
        const paymentMethod = z.enum(['mp', 'link', 'transfer', 'manual']).optional().safeParse(body.paymentMethod);
        if (!paymentMethod.success) return c.json({ ok: false, error: 'Medio de pago inválido.' }, 400);
        const promoCode = normalizePromoCode(body.promotionCode);
        const rawFreq = typeof body.recurrenceFrequency === 'string' ? body.recurrenceFrequency : null;
        const requestedFrequency: 'weekly'|'biweekly'|'monthly'|null = rawFreq === 'weekly' || rawFreq === 'biweekly' || rawFreq === 'monthly' ? rawFreq : null;
        const recurrenceCountRaw = typeof body.recurrenceCount === 'number' && Number.isFinite(body.recurrenceCount)
            ? Math.floor(body.recurrenceCount)
            : 1;
        const publicTotalOccurrences = requestedFrequency ? Math.max(2, Math.min(recurrenceCountRaw, 26)) : 1;
        const publicSeriesId = publicTotalOccurrences > 1 ? randomUUID() : null;
        const bookingEmail = typeof body.clientEmail === 'string' && body.clientEmail ? body.clientEmail : null;
        const bookingPhone = typeof body.clientPhone === 'string' && body.clientPhone.trim() ? body.clientPhone.trim() : null;
        const whatsappReminderOptIn = body.whatsappReminderOptIn === true
            && profile.whatsappRemindersEnabled !== false
            && getAgendaWhatsappMonthlyLimit(profile) > 0
            && isWhatsAppCloudConfigured();
        const normalizedWhatsappOptInPhone = whatsappReminderOptIn ? normalizeWhatsAppRecipient(bookingPhone) : null;
        if (whatsappReminderOptIn && !normalizedWhatsappOptInPhone) {
            return c.json({ ok: false, error: 'Ingresa un teléfono válido para recibir recordatorios por WhatsApp.' }, 400);
        }
        const whatsappReminderOptInAt = whatsappReminderOptIn ? new Date() : null;
        const nameParts = clientName.split(/\s+/);
        const bookingFirstName = nameParts[0] ?? clientName;
        const bookingLastName = nameParts.slice(1).join(' ') || null;
        const booking = await db.transaction(async (tx: any) => {
            const [currentProfile] = await tx.select().from(agendaProfessionalProfiles)
                .where(eq(agendaProfessionalProfiles.id, profile.id))
                .limit(1)
                .for('update');
            if (!currentProfile || currentProfile.slug !== slug || !currentProfile.isPublished) {
                return { ok: false as const, status: 409 as const, error: 'Este perfil dejó de aceptar reservas. Actualiza la página.' };
            }
            if (requestedFrequency && (isFreePlan(currentProfile) || !currentProfile.allowsRecurrentBooking)) {
                return { ok: false as const, status: 403 as const, error: 'Este profesional no permite reservar sesiones recurrentes.' };
            }

            let currentService: any = null;
            if (requestedServiceId) {
                const [service] = await tx.select().from(agendaServices).where(and(
                    eq(agendaServices.id, requestedServiceId),
                    eq(agendaServices.professionalId, currentProfile.id),
                    eq(agendaServices.isActive, true),
                )).limit(1).for('update');
                if (!service || (service.kind === 'group_event' && isFreePlan(currentProfile))) return { ok: false as const, status: 400 as const, error: 'Servicio no disponible.' };
                currentService = service;
            }
            const isGroup = currentService?.kind === 'group_event';
            if (isGroup && requestedFrequency) return { ok: false as const, status: 400 as const, error: 'Cada fecha de una sesión grupal se reserva por separado.' };

            const durationMinutes = currentService?.durationMinutes ?? 60;
            const endsAt = new Date(startsAt.getTime() + durationMinutes * 60_000);
            let price: string | null = currentService?.price ?? null;
            const serviceName: string | null = currentService?.name ?? null;
            const preconsultFields = currentService
                ? normalizePreconsultFields(currentService.preconsultFields, randomUUID)
                : [];
            const preconsultResponses = normalizePreconsultResponses(body.preconsultResponses, preconsultFields);
            if (preconsultResponses) {
                const rawMap = body.preconsultResponses && typeof body.preconsultResponses === 'object'
                    ? (body.preconsultResponses as Record<string, unknown>)
                    : {};
                for (let i = 0; i < preconsultFields.length; i++) {
                    const field = preconsultFields[i];
                    if (field.required) {
                        const missing = field.type === 'checkbox'
                            ? rawMap[field.id] !== true
                            : !preconsultResponses[i].value.trim();
                        if (missing) {
                            return { ok: false as const, status: 400 as const, error: `Falta responder: ${field.label}` };
                        }
                    }
                }
            }

            const serviceConsentText = normalizeConsentText(currentService?.consentText);
            const consentSignature = serviceConsentText ? parseConsentSignature(body.consent) : null;
            if (consentSignature && !consentSignature.ok) {
                return { ok: false as const, status: 400 as const, error: consentSignature.error };
            }

            let appliedPromotion: any = null;
            let originalPriceForPromo: number | null = null;
            let discountAmount: number | null = null;
            if (promoCode) {
                const [promotion] = await tx.select().from(agendaPromotions).where(and(
                    eq(agendaPromotions.professionalId, currentProfile.id),
                    sql`lower(${agendaPromotions.code}) = lower(${promoCode})`,
                )).limit(1).for('update');
                if (!promotion) return { ok: false as const, status: 400 as const, error: 'Cupón no válido.' };
                const result = applyPromotionToPrice(promotion, price ? Number(price) : 0, requestedServiceId);
                if (!result.ok) return { ok: false as const, status: 400 as const, error: result.message };
                if (result.promotion.maxUses !== null && result.promotion.usesCount + publicTotalOccurrences > result.promotion.maxUses) {
                    return { ok: false as const, status: 400 as const, error: 'El cupón no tiene suficientes usos disponibles para todas las sesiones.' };
                }
                appliedPromotion = result.promotion;
                originalPriceForPromo = result.originalPrice;
                discountAmount = result.discountAmount;
                price = String(result.finalPrice);
            }

            // Regla general del profesional, salvo que la ficha del paciente diga otra cosa.
            const hasAdvance = Number(price) > 0
                && await clientRequiresAdvancePayment(tx, currentProfile, { email: bookingEmail, phone: bookingPhone });
            const hasMp = Boolean(currentProfile.acceptsMp && currentProfile.mpAccessToken);
            const hasLink = Boolean(currentProfile.acceptsPaymentLink && currentProfile.paymentLinkUrl);
            const hasTransfer = Boolean(currentProfile.acceptsTransfer && currentProfile.bankTransferData);
            const paymentMethodAllowed = {
                mp: hasMp,
                link: hasLink,
                transfer: hasTransfer,
                manual: Boolean(currentProfile.advancePaymentInstructions) || !(hasMp || hasLink || hasTransfer),
            };
            const chosenMethod = hasAdvance ? paymentMethod.data : undefined;
            if (chosenMethod && !paymentMethodAllowed[chosenMethod]) {
                return { ok: false as const, status: 400 as const, error: 'El medio de pago elegido ya no está disponible. Revisa las opciones de la cita.' };
            }
            const requiresPayment = hasAdvance;
            const advance = advanceAmountFor(currentProfile, Number(price));
            const depositAmount = requiresPayment && advance.isDeposit ? String(advance.amount) : null;
            const status = requiresPayment || currentProfile.confirmationMode === 'manual' ? 'pending' : 'confirmed';
            let bookingModality: 'online' | 'presential' = 'online';
            if (currentService) {
                const resolved = resolveBookingModality(currentService, typeof body.modality === 'string' ? body.modality : null);
                if (!resolved) return { ok: false as const, status: 400 as const, error: 'Modalidad no disponible para este servicio.' };
                bookingModality = resolved;
            } else if (body.modality === 'presential') {
                bookingModality = 'presential';
            }

            const occurrences: Array<{ startsAt: Date; endsAt: Date }> = [];
            for (let i = 0; i < publicTotalOccurrences; i++) {
                const timezone = currentProfile.timezone ?? 'America/Santiago';
                const occurrenceStart = recurringBookingStart(startsAt, i, requestedFrequency, timezone);
                if (!occurrenceStart) {
                    return { ok: false as const, status: 409 as const, error: 'Una sesión coincide con un cambio de hora. Elige otro horario.' };
                }
                const occurrence = {
                    startsAt: occurrenceStart,
                    endsAt: new Date(occurrenceStart.getTime() + durationMinutes * 60_000),
                };
                if (occurrences.some((previous) => (
                    occurrence.startsAt < previous.endsAt && occurrence.endsAt > previous.startsAt
                ))) {
                    return {
                        ok: false as const,
                        status: 409 as const,
                        error: 'Los horarios recurrentes se superponen. Reduce la duración o elige otra frecuencia.',
                    };
                }
                if (isGroup) {
                    const session = (await openGroupSessions(currentProfile, currentService, tx))
                        .find((item) => item.startsAt.getTime() === occurrence.startsAt.getTime());
                    if (!session) return { ok: false as const, status: 409 as const, error: 'Esa fecha ya no está disponible. Elige otra.' };
                    if (session.seatsLeft <= 0) return { ok: false as const, status: 409 as const, error: 'No quedan cupos en esa fecha.' };
                    if (bookingEmail) {
                        const [repeated] = await tx.select({ id: agendaAppointments.id }).from(agendaAppointments).where(and(
                            eq(agendaAppointments.serviceId, currentService.id),
                            eq(agendaAppointments.startsAt, occurrence.startsAt),
                            eq(agendaAppointments.clientEmail, bookingEmail),
                            sql`${agendaAppointments.status} NOT IN ('cancelled','no_show')`,
                        )).limit(1);
                        if (repeated) return { ok: false as const, status: 409 as const, error: 'Ya tienes un cupo en esa fecha.' };
                    }
                    occurrences.push(occurrence);
                    continue;
                }
                const occurrenceDate = localDateKey(occurrence.startsAt, timezone);
                const availableSlots = await getPublicBookingSlots(currentProfile, occurrenceDate, durationMinutes, tx, undefined, currentService ? [bookingModality] : undefined);
                const isAvailable = availableSlots.some((slot: { startsAt: string }) => (
                    new Date(slot.startsAt).getTime() === occurrence.startsAt.getTime()
                ));
                if (!isAvailable) {
                    return {
                        ok: false as const,
                        status: 409 as const,
                        error: publicTotalOccurrences > 1
                            ? 'Uno de los horarios recurrentes ya no está disponible. Reduce la serie o elige otra fecha.'
                            : 'El horario seleccionado ya no está disponible. Elige otro.',
                    };
                }
                occurrences.push(occurrence);
            }

            if (isFreePlan(currentProfile)) {
                const limitError = await checkAppointmentLimit(currentProfile.id, publicTotalOccurrences, tx);
                if (limitError) {
                    return { ok: false as const, status: 403 as const, error: 'Esta agenda alcanzó su límite mensual de citas. Contacta directamente al profesional para consultar disponibilidad.' };
                }
            }

            if (normalizedWhatsappOptInPhone) {
                await tx.delete(agendaWhatsappOptOuts)
                    .where(eq(agendaWhatsappOptOuts.phoneNumber, normalizedWhatsappOptInPhone));
            }

            let existingClient: any = null;
            if (bookingEmail) {
                const [client] = await tx.select().from(agendaClients).where(and(
                    eq(agendaClients.email, bookingEmail),
                    eq(agendaClients.professionalId, currentProfile.id),
                )).limit(1).for('update');
                existingClient = client ?? null;
            }
            if (!existingClient && bookingPhone) {
                const [client] = await tx.select().from(agendaClients).where(and(
                    eq(agendaClients.phone, bookingPhone),
                    eq(agendaClients.professionalId, currentProfile.id),
                )).limit(1).for('update');
                existingClient = client ?? null;
            }
            if (!existingClient && isFreePlan(currentProfile)) {
                const clientLimit = await checkClientLimit(currentProfile.id, 1, tx);
                if (clientLimit) {
                    return { ok: false as const, status: 403 as const, error: 'Este profesional ha alcanzado el límite de pacientes de su plan actual. Intenta más adelante.' };
                }
            }

            let resolvedLocationLabel: string | null = null;
            if (bookingModality === 'presential') {
                const requestedLocationId = typeof body.locationId === 'string' && body.locationId.trim() ? body.locationId.trim() : null;
                const activeLocations = await tx.select().from(agendaLocations)
                    .where(and(eq(agendaLocations.professionalId, currentProfile.id), eq(agendaLocations.isActive, true)))
                    .orderBy(asc(agendaLocations.createdAt));
                const matchedLoc = requestedLocationId
                    ? activeLocations.find((loc: any) => loc.id === requestedLocationId)
                    : activeLocations.length === 1
                        ? activeLocations[0]
                        : null;
                if (matchedLoc) {
                    const parts = [matchedLoc.name, matchedLoc.addressLine, matchedLoc.city].filter(Boolean);
                    resolvedLocationLabel = parts.join(' — ').slice(0, 255) || null;
                } else if (currentProfile.address) {
                    resolvedLocationLabel = [currentProfile.address, currentProfile.city].filter(Boolean).join(', ').slice(0, 255) || null;
                }
            }

            // En una sesión grupal todos comparten el mismo enlace.
            let groupMeetingUrl: string | null = isGroup ? currentService.meetingUrl ?? null : null;
            if (isGroup && !groupMeetingUrl && bookingModality === 'online') {
                const [sibling] = await tx.select({ meetingUrl: agendaAppointments.meetingUrl }).from(agendaAppointments).where(and(
                    eq(agendaAppointments.serviceId, currentService.id),
                    eq(agendaAppointments.startsAt, startsAt),
                    sql`${agendaAppointments.meetingUrl} IS NOT NULL`,
                )).limit(1);
                groupMeetingUrl = sibling?.meetingUrl ?? null;
            }
            if (isGroup && bookingModality === 'presential' && currentService.location) resolvedLocationLabel = String(currentService.location).slice(0, 255);

            const insertedAppointments: Array<{ id: string; startsAt: Date; [key: string]: any }> = [];
            for (const occurrence of occurrences) {
                const [inserted] = await tx.insert(agendaAppointments).values({
                    professionalId: currentProfile.id,
                    serviceId: currentService?.id ?? null,
                    clientName,
                    clientEmail: bookingEmail,
                    clientPhone: bookingPhone,
                    whatsappReminderOptIn,
                    whatsappReminderOptInAt,
                    clientNotes: typeof body.clientNotes === 'string' ? body.clientNotes || null : null,
                    metaAdCampaignId,
                    startsAt: occurrence.startsAt,
                    endsAt: occurrence.endsAt,
                    durationMinutes,
                    modality: bookingModality,
                    meetingUrl: bookingModality === 'online' ? (groupMeetingUrl ?? currentProfile.defaultMeetingUrl ?? null) : null,
                    location: resolvedLocationLabel,
                    status,
                    price,
                    currency: currentProfile.currency,
                    policyAgreed: body.policyAgreed === true,
                    policyAgreedAt: body.policyAgreed === true ? new Date() : null,
                    paymentStatus: requiresPayment ? 'pending' : 'not_required',
                    depositAmount,
                    bookingPaymentMethod: chosenMethod ?? null,
                    seriesId: publicSeriesId,
                    recurrenceFrequency: publicSeriesId ? requestedFrequency : null,
                    preconsultResponses: preconsultResponses ?? null,
                    promotionId: appliedPromotion?.id ?? null,
                    promotionCode: appliedPromotion?.code ?? null,
                    originalPrice: originalPriceForPromo !== null ? String(originalPriceForPromo) : null,
                    discountAmount: discountAmount !== null ? String(discountAmount) : null,
                }).returning();
                if (inserted) insertedAppointments.push(inserted);
            }

            if (appliedPromotion) {
                const promoIncrement = Math.max(1, insertedAppointments.length);
                await tx.update(agendaPromotions)
                    .set({ usesCount: sql`${agendaPromotions.usesCount} + ${promoIncrement}`, updatedAt: new Date() })
                    .where(eq(agendaPromotions.id, appliedPromotion.id));
            }

            let resolvedClientId: string | null = existingClient?.id ?? null;
            let clientCreated = false;
            if (!existingClient) {
                const [newClient] = await tx.insert(agendaClients).values({
                    professionalId: currentProfile.id,
                    firstName: bookingFirstName,
                    lastName: bookingLastName,
                    email: bookingEmail,
                    phone: bookingPhone,
                }).returning({ id: agendaClients.id });
                if (newClient) {
                    resolvedClientId = newClient.id;
                    clientCreated = true;
                }
            }
            if (resolvedClientId) {
                await tx.update(agendaAppointments)
                    .set({ clientId: resolvedClientId })
                    .where(inArray(agendaAppointments.id, insertedAppointments.map((item) => item.id)));
            }

            if (serviceConsentText && consentSignature?.ok && insertedAppointments[0]) {
                await tx.insert(agendaConsentSignatures).values({
                    professionalId: currentProfile.id,
                    clientId: resolvedClientId,
                    appointmentId: insertedAppointments[0].id,
                    serviceId: currentService.id,
                    title: `Consentimiento informado — ${currentService.name}`.slice(0, 200),
                    body: serviceConsentText,
                    status: 'signed',
                    token: randomBytes(24).toString('hex'),
                    signerName: consentSignature.signerName,
                    signerRut: consentSignature.signerRut,
                    signedAt: new Date(),
                    ipAddress: requestIp(c),
                    userAgent: c.req.header('user-agent')?.slice(0, 500) ?? null,
                    createdAt: new Date(),
                });
            }

            if (requiresPayment && Number(price) > 0 && chosenMethod && chosenMethod !== 'mp') {
                for (const item of insertedAppointments) {
                    await tx.insert(agendaPayments).values({
                        professionalId: currentProfile.id,
                        appointmentId: item.id,
                        clientId: resolvedClientId,
                        // Con abono, lo que se espera al reservar es el abono; el saldo se cobra en la cita.
                        amount: depositAmount ?? String(price),
                        currency: currentProfile.currency,
                        method: chosenMethod,
                        status: 'pending',
                        notes: depositAmount ? 'Abono' : null,
                        createdAt: new Date(),
                    });
                }
            }

            return {
                ok: true as const,
                profile: currentProfile,
                durationMinutes,
                endsAt,
                status,
                serviceId: currentService?.id ?? null,
                serviceName,
                price,
                appliedPromotion,
                originalPriceForPromo,
                discountAmount,
                bookingModality,
                insertedAppointments,
                resolvedClientId,
                clientCreated,
            };
        });

        if (!booking.ok) return c.json({ ok: false, error: booking.error }, booking.status);
        profile = booking.profile;
        const {
            durationMinutes,
            endsAt,
            status,
            serviceId,
            serviceName,
            price,
            appliedPromotion,
            bookingModality,
            insertedAppointments,
            resolvedClientId,
            clientCreated,
        } = booking;
        const appointment = insertedAppointments[0];
        if (!appointment) return c.json({ ok: false, error: 'No pudimos guardar la reserva. Intenta nuevamente.' }, 500);
        if (clientCreated && resolvedClientId) {
            emitTimelineEvent(db, timelineEvents, {
                type: 'relationship.created',
                business: agendaBusiness(profile.id),
                person: agendaClientPerson(resolvedClientId),
                subject: { kind: 'agenda_client', id: resolvedClientId },
                actor: 'client',
                payload: { source: 'public_booking' },
            });
        }
        if (appliedPromotion && resolvedClientId) {
            emitTimelineEvent(db, timelineEvents, {
                type: 'offer.applied',
                business: agendaBusiness(profile.id),
                person: agendaClientPerson(resolvedClientId),
                subject: { kind: 'agenda_appointment', id: appointment.id },
                actor: 'client',
                payload: { promotionId: appliedPromotion.id, code: appliedPromotion.code },
            });
        }
        for (const inserted of insertedAppointments) {
            emitTimelineEvent(db, timelineEvents, {
                type: status === 'pending' || inserted.paymentStatus === 'pending' ? 'booking.requested' : 'booking.confirmed',
                business: agendaBusiness(profile.id),
                person: agendaClientPerson(resolvedClientId),
                subject: { kind: 'agenda_appointment', id: inserted.id },
                actor: 'client',
                payload: { status, paymentStatus: inserted.paymentStatus, source: 'public', startsAt: inserted.startsAt instanceof Date ? inserted.startsAt.toISOString() : inserted.startsAt },
            });
        }
        if (profile.googleAccessToken && profile.googleCalendarId) {
            if (bookingModality === 'online') await syncPublicAppointmentCalendar(profile, appointment, 'create');
            const remaining = bookingModality === 'online' ? insertedAppointments.slice(1) : insertedAppointments;
            void (async () => {
                for (const entry of remaining) await syncPublicAppointmentCalendar(profile, entry, 'create');
            })();
        }
        const tz3 = profile.timezone ?? 'America/Santiago';
        const fmtT3 = (d: Date) => d.toLocaleTimeString('es-CL', { hour:'2-digit', minute:'2-digit', hour12:false, timeZone:tz3 });
        const fmtD3 = (d: Date) => d.toLocaleDateString('es-CL', { weekday:'short', day:'numeric', month:'short', timeZone:tz3 });
        const { insertPlatformNotifications } = await import('../platform/notifications-service.js');
        void insertPlatformNotifications({
            userId: profile.userId,
            vertical: 'agenda',
            type: 'appointment.new_booking',
            title: 'Nueva cita online',
            body: `${String(body.clientName)} — ${fmtD3(startsAt)} a las ${fmtT3(startsAt)}`,
            actionUrl: '/panel/agenda',
            entityType: 'appointment',
            entityId: appointment.id,
        });
        void sendPushToUser(profile.userId, { title: '📅 Nueva cita agendada', body: `${String(body.clientName)} — ${fmtD3(startsAt)} a las ${fmtT3(startsAt)}`, url: '/panel/agenda' });
        void import('../../lib/agenda-email.js').then(({ sendAgendaProfessionalNewBookingEmailForUser }) =>
            sendAgendaProfessionalNewBookingEmailForUser(profile.userId, {
                title: (appointment.paymentStatus === 'pending'
                    ? 'Nueva cita pendiente de pago'
                    : status === 'pending' ? 'Nueva cita pendiente de aprobación' : 'Nueva cita online confirmada') + (metaAdCampaignId ? ' desde tu anuncio' : ''),
                message: `${String(body.clientName)} reservó para ${fmtD3(startsAt)} a las ${fmtT3(startsAt)}${serviceName ? ` (${serviceName})` : ''}.${metaAdCampaignId ? ' Llegó desde tu anuncio.' : ''}`,
            }).catch((err: unknown) => console.error('[agenda] Failed to send professional new booking email:', err)),
        );
        let checkoutUrl: string|null = null;
        if (appointment.paymentStatus === 'pending') {
            try {
                checkoutUrl = await ensureBookingCheckout(profile, appointment.id);
            } catch (error) {
                console.error('[agenda] MP checkout creation error:', error);
            }
        }
        const clientEmail2 = typeof body.clientEmail === 'string' && body.clientEmail ? body.clientEmail : null;
        if (clientEmail2) {
            const { baseUrl } = resolvePublicProfileUrls(profile);
            void sendBookingConfirmationEmail(clientEmail2, { appointmentId: appointment.id, clientName: String(body.clientName), professionalName: profile.displayName ?? 'el profesional', slug: profile.slug, serviceName, startsAt, endsAt, durationMinutes, modality: bookingModality, price, currency: profile.currency, depositAmount: appointment.depositAmount ?? null, meetingUrl: appointment.meetingUrl, location: appointment.location, timezone: profile.timezone ?? 'America/Santiago', status, paymentStatus: appointment.paymentStatus, seriesDates: publicSeriesId ? insertedAppointments.map((a: { startsAt: Date }) => a.startsAt) : null, seriesFrequency: publicSeriesId ? requestedFrequency : null, paymentMethods: {
                requiresAdvancePayment: appointment.paymentStatus === 'pending',
                mpConnected: !!(profile.acceptsMp && profile.mpAccessToken),
                paymentLinkUrl: (!appointment.bookingPaymentMethod || appointment.bookingPaymentMethod === 'link') && profile.acceptsPaymentLink ? (profile.paymentLinkUrl ?? null) : null,
                bankTransferData: (!appointment.bookingPaymentMethod || appointment.bookingPaymentMethod === 'transfer') && profile.acceptsTransfer ? ((profile.bankTransferData ?? null) as Record<string,string>|null) : null,
                instructions: profile.advancePaymentInstructions ?? null,
                checkoutUrl,
            }, policies: bookingEmailPolicies(profile, baseUrl, appointment), cancelUrl: `${baseUrl}/mi-cita?appt=${appointment.id}&slug=${profile.slug}`, appUrl: baseUrl }).catch((err: any) => console.error('[agenda] Failed to send booking confirmation email:', err));
        }
        await logAudit({ professionalId: profile.id, entityType: 'appointment', entityId: appointment.id, action: 'create', metadata: { source: 'public_booking', seriesId: publicSeriesId, occurrences: insertedAppointments.length, serviceId, serviceName, clientName: typeof body.clientName === 'string' ? body.clientName.slice(0,100) : null }, ctx: c });
        void (async () => {
            try {
                const buyerUserId = await (await import('../messages/message-thread-context.js')).findUserIdByEmail(clientEmail2);
                if (!buyerUserId || buyerUserId === profile.userId) return;
                const { getMinimalMessageServiceDeps } = await import('../messages/message-service-factory.js');
                const { ensureAgendaAppointmentMessageThread } = await import('../messages/platform-context-threads.js');
                const notes = typeof body.clientNotes === 'string' ? body.clientNotes : null;
                await ensureAgendaAppointmentMessageThread(getMinimalMessageServiceDeps(), {
                    appointmentId: appointment.id,
                    professionalUserId: profile.userId,
                    buyerUserId,
                    initialMessage: notes,
                });
            } catch (error) {
                console.error('[agenda] No se pudo crear el hilo de mensajes:', error);
            }
        })();
        return c.json({ ok: true, appointment, appointments: insertedAppointments, seriesId: publicSeriesId, checkoutUrl });
    });

    app.get('/whatsapp/webhook', (c) => {
        const mode = c.req.query('hub.mode');
        const token = c.req.query('hub.verify_token');
        const challenge = c.req.query('hub.challenge') ?? '';
        const expected = getWhatsAppWebhookVerifyToken();
        if (!expected) return c.json({ ok: false, error: 'El webhook de WhatsApp aún no está configurado.' }, 503);
        if (mode === 'subscribe' && expected && token === expected) {
            return c.text(challenge, 200);
        }
        return c.json({ ok: false, error: 'Verificación inválida' }, 403);
    });

    app.post('/whatsapp/webhook', async (c) => {
        if (!isWhatsAppWebhookConfigured()) {
            return c.json({ ok: false, error: 'El webhook de WhatsApp aún no está configurado.' }, 503);
        }
        const rawBody = await c.req.text();
        const sig = c.req.header('x-hub-signature-256');
        if (!verifyWhatsAppWebhookSignature(rawBody, sig)) {
            return c.json({ ok: false, error: 'Firma inválida' }, 403);
        }
        let payload: unknown = null;
        try {
            payload = JSON.parse(rawBody);
        } catch {
            return c.json({ ok: false, error: 'JSON inválido' }, 400);
        }

        if (!isWhatsAppWebhookForConfiguredAssets(payload)) {
            return c.json({ ok: true, ignored: true });
        }

        const optOuts = extractWhatsAppOptOuts(payload);
        for (const optOut of optOuts) {
            const phoneNumber = normalizeWhatsAppRecipient(optOut.from);
            if (!phoneNumber) continue;
            await db.insert(agendaWhatsappOptOuts)
                .values({ phoneNumber, sourceMessageId: optOut.messageId })
                .onConflictDoUpdate({
                    target: agendaWhatsappOptOuts.phoneNumber,
                    set: { optedOutAt: new Date(), sourceMessageId: optOut.messageId },
                });
        }

        const actions = extractWhatsAppButtonActions(payload);
        let processedActions = 0;
        for (const item of actions) {
            const appt = await db.query.agendaAppointments.findFirst({
                where: eq(agendaAppointments.id, item.appointmentId),
            });
            if (
                !appt
                || !appt.whatsappReminderOptIn
                || !item.from
                || !['pending', 'confirmed'].includes(appt.status)
            ) continue;

            const sender = normalizeWhatsAppRecipient(item.from);
            const client = appt.clientId
                ? await db.query.agendaClients.findFirst({
                    where: and(
                        eq(agendaClients.id, appt.clientId),
                        eq(agendaClients.professionalId, appt.professionalId),
                    ),
                })
                : null;
            const allowedSenders = [appt.clientPhone, client?.whatsapp, client?.phone]
                .map((phone) => normalizeWhatsAppRecipient(phone))
                .filter((phone): phone is string => Boolean(phone));
            if (!sender || !allowedSenders.includes(sender)) continue;

            const prof = await db.query.agendaProfessionalProfiles.findFirst({
                where: eq(agendaProfessionalProfiles.id, appt.professionalId),
            });

            if (item.action === 'confirm') {
                if (appt.status !== 'pending') continue;
                const [updated] = await db.update(agendaAppointments)
                    .set({
                        clientConfirmedAt: new Date(),
                        clientConfirmedVia: 'whatsapp',
                        status: 'confirmed',
                        updatedAt: new Date(),
                    })
                    .where(and(eq(agendaAppointments.id, appt.id), eq(agendaAppointments.status, 'pending')))
                    .returning({ id: agendaAppointments.id });
                if (!updated) continue;
                processedActions += 1;
                if (prof) {
                    void insertPlatformNotifications({
                        userId: prof.userId,
                        vertical: 'agenda',
                        type: 'appointment.whatsapp_confirmed',
                        title: 'Cita confirmada por WhatsApp',
                        body: `${appt.clientName ?? 'Paciente'} confirmó su asistencia desde WhatsApp.`,
                        actionUrl: '/panel/agenda',
                        entityType: 'appointment',
                        entityId: appt.id,
                    }).catch(() => {});
                }
            } else if (item.action === 'cancel') {
                const [updated] = await db.update(agendaAppointments)
                    .set({
                        status: 'cancelled',
                        cancelledAt: new Date(),
                        cancelledBy: 'client',
                        cancellationReason: 'Cancelada desde botón de WhatsApp',
                        updatedAt: new Date(),
                    })
                    .where(and(
                        eq(agendaAppointments.id, appt.id),
                        inArray(agendaAppointments.status, ['pending', 'confirmed']),
                    ))
                    .returning({ id: agendaAppointments.id });
                if (!updated) continue;
                processedActions += 1;
                if (prof) {
                    void insertPlatformNotifications({
                        userId: prof.userId,
                        vertical: 'agenda',
                        type: 'appointment.cancelled',
                        title: 'Cita cancelada por WhatsApp',
                        body: `${appt.clientName ?? 'Paciente'} canceló su cita desde WhatsApp.`,
                        actionUrl: '/panel/agenda',
                        entityType: 'appointment',
                        entityId: appt.id,
                    }).catch(() => {});
                }
            }
        }

        return c.json({ ok: true, processed: processedActions, optOuts: optOuts.length });
    });

    return app;
}
