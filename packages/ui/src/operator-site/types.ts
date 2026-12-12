import type { ReactNode } from 'react';
import type { OperatorSiteColorMode, OperatorSiteLayout } from '@simple/utils';
import type { AgendaSiteExtras, OperatorSiteLandingContent } from '@simple/utils';

export type { OperatorSiteLayout } from '@simple/utils';

export type OperatorSiteSocialLink = {
    href: string;
    label: string;
    kind: 'instagram' | 'facebook' | 'linkedin' | 'tiktok' | 'youtube' | 'x';
};

export type OperatorSiteLocation = {
    id: string;
    name: string;
    addressLine: string;
    city: string | null;
    region: string | null;
    notes?: string | null;
    googleMapsUrl: string | null;
};

export type OperatorSitePaymentMethods = {
    requiresAdvancePayment: boolean;
    /** Efectivo en la consulta. */
    acceptsCash?: boolean;
    acceptsMp?: boolean;
    acceptsTransfer?: boolean;
    acceptsPaymentLink?: boolean;
    mpConnected: boolean;
    paymentLinkUrl: string | null;
    bankTransferData: {
        bank: string;
        accountType: string;
        accountNumber: string;
        holderName: string;
        holderRut: string;
        holderEmail: string;
        alias?: string;
    } | null;
    /** Abono al reservar (si se cobra solo una parte); null = se paga el total. */
    deposit?: {
        type: 'percent' | 'fixed';
        value: number;
        noShowPolicy: string;
        cancellationHours: number;
    } | null;
    /** Regla de inasistencia sobre lo pagado por adelantado (total o abono). */
    noShowPolicy?: { policy: string; cancellationHours: number } | null;
};

export type AgendaOperatorSiteProfile = {
    slug: string;
    displayName: string;
    profession: string | null;
    headline: string | null;
    bio: string | null;
    landingPage?: OperatorSiteLandingContent | null;
    avatarUrl: string | null;
    coverUrl: string | null;
    city: string | null;
    region?: string | null;
    publicEmail: string | null;
    publicPhone: string | null;
    publicWhatsapp: string | null;
    websiteUrl: string | null;
    servesOnline?: boolean;
    servesPresential?: boolean;
    paymentMethods: OperatorSitePaymentMethods;
    locations: OperatorSiteLocation[];
    /** Formación, registro, convenios y galería. */
    siteExtras?: AgendaSiteExtras | null;
    reviewSummary?: { averageStars: number; count: number } | null;
    reviews?: Array<{
        id: string;
        stars: number;
        comment: string | null;
        authorLabel: string;
        submittedAt: string | null;
    }>;
};

export type OperatorSiteSchedule = {
    alwaysOpen: boolean;
    scheduleNote: string | null;
    days: Array<{
        dayOfWeek: number;
        dayLabel: string;
        isActive: boolean;
        startTime: string;
        endTime: string;
        breakStart: string | null;
        breakEnd: string | null;
    }>;
};

export type OperatorSiteServiceItem = {
    id: string;
    name: string;
    description?: string | null;
    durationMinutes: number;
    price: string | null;
    currency: string;
    isOnline: boolean;
    isPresential: boolean;
    imageUrl?: string | null;
};

export type OperatorSitePackItem = {
    id: string;
    name: string;
    description?: string | null;
    sessionsCount: number;
    price: string;
    currency: string;
    validityDays?: number | null;
    /** membership = se paga cada mes y las sesiones se renuevan. */
    kind?: 'pack' | 'membership';
};

export type OperatorSitePromotionItem = {
    id: string;
    label: string;
    description?: string | null;
    discountType: 'percent' | 'fixed';
    discountValue: string;
    code?: string | null;
};

export type OperatorSiteCatalog = {
    services: OperatorSiteServiceItem[];
    packs: OperatorSitePackItem[];
    promotions: OperatorSitePromotionItem[];
};

export type AgendaOperatorSiteProps = {
    profile: AgendaOperatorSiteProfile;
    typeLabel: string;
    businessLabel: string;
    socialLinks: OperatorSiteSocialLink[];
    booking: ReactNode;
    schedule?: OperatorSiteSchedule | null;
    catalog?: OperatorSiteCatalog | null;
    onServiceBook?: (serviceId: string) => void;
    appearance?: {
        layout: OperatorSiteLayout;
        colorMode: OperatorSiteColorMode;
        accentColor?: string;
    };
    brandName?: string;
    brandHref?: string;
    /** Próxima hora libre, ya formateada en la zona del visitante. */
    nextAvailable?: OperatorSiteNextAvailable | null;
    /** URL pública canónica: si se entrega, se publican datos estructurados (schema.org). */
    canonicalUrl?: string;
};

export type OperatorSiteNextAvailable = {
    /** Ej.: «Martes 8 de diciembre · 09:00». */
    label: string;
    /** Ej.: «Mar 8 · 09:00», para espacios chicos. */
    shortLabel: string;
    serviceName?: string;
    onBook: () => void;
};
