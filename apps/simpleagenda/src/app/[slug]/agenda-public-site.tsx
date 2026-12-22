'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { API_BASE } from '@simple/config';
import {
    buildOperatorSiteScheduleDays,
    normalizeOperatorSiteColorMode,
    normalizeOperatorSiteLayout,
    parseOperatorSiteAccent,
    resolveAgendaOperatorFields,
    resolveOperatorDisplayLabel,
    resolveOperatorTierLabel,
    type OperatorSiteColorMode,
    type OperatorSiteLayout,
} from '@simple/utils';
import {
    AgendaOperatorSite,
    type AgendaOperatorSiteProfile,
    type OperatorSiteCatalog,
    type OperatorSiteSchedule,
    type OperatorSiteSocialLink,
} from '@simple/ui/operator-site';
import type { OperatorSiteLandingContent } from '@simple/utils';
import BookingFlow, { type BookingFlowHandle } from './BookingFlow';
import { fetchPublicAvailableDays, type PublicAvailableDay } from '@/lib/agenda-api';

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://simpleagenda.app').replace(/\/$/, '');
const NEXT_AVAILABLE_LOOKAHEAD_DAYS = 21;

function localDateKey(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

/** «Hoy · 09:00», «Mañana · 09:00» o «Martes 8 de diciembre · 09:00» (y su versión corta). */
function formatNextAvailable(startsAt: string): { label: string; shortLabel: string } {
    const date = new Date(startsAt);
    const time = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
    const today = new Date();
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const key = localDateKey(date);
    if (key === localDateKey(today)) return { label: `Hoy · ${time}`, shortLabel: `hoy ${time}` };
    if (key === localDateKey(tomorrow)) return { label: `Mañana · ${time}`, shortLabel: `mañana ${time}` };
    const long = new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }).format(date).replace(',', '');
    const short = new Intl.DateTimeFormat('es-CL', { weekday: 'short', day: 'numeric' }).format(date).replace(',', '').replace('.', '');
    return {
        label: `${long.charAt(0).toUpperCase()}${long.slice(1)} · ${time}`,
        shortLabel: `${short} · ${time}`,
    };
}

export type AgendaPublicProfile = AgendaOperatorSiteProfile & {
    landingPage?: OperatorSiteLandingContent | null;
    accountKind?: string | null;
    operatorSubtype?: string | null;
    operatorSubtypeCustom?: string | null;
    instagramUrl?: string | null;
    facebookUrl?: string | null;
    linkedinUrl?: string | null;
    tiktokUrl?: string | null;
    youtubeUrl?: string | null;
    twitterUrl?: string | null;
    timezone: string;
    customDomain?: string | null;
    teamProfessionals?: Array<{
        id: string;
        slug: string;
        displayName: string | null;
        profession: string | null;
        avatarUrl: string | null;
    }>;
    bookingWindowDays: number;
    allowsRecurrentBooking: boolean;
    encuadre?: string | null;
    bookingTermsText?: string | null;
    /** Centro sin plan Negocios: la agenda de este profesional no recibe reservas nuevas. */
    bookingPaused?: boolean;
    bookingClosed?: boolean;
    requiresAdvancePayment: boolean;
    advancePaymentInstructions: string | null;
    deposit?: { type: 'percent' | 'fixed'; value: number; noShowPolicy: string; cancellationHours: number } | null;
    noShowPolicy?: { policy: string; cancellationHours: number } | null;
    /** Horas mínimas de aviso para cambiar o cancelar. */
    cancellationHours?: number | null;
    schedule?: {
        alwaysOpen: boolean;
        scheduleNote: string | null;
        rules: Array<{
            dayOfWeek: number;
            startTime: string;
            endTime: string;
            breakStart?: string | null;
            breakEnd?: string | null;
            isActive: boolean;
        }>;
    };
    packs?: Array<{
        id: string;
        name: string;
        description?: string | null;
        sessionsCount: number;
        price: string;
        currency: string;
        validityDays?: number | null;
        kind?: 'pack' | 'membership';
    }>;
    promotions?: Array<{
        id: string;
        label: string;
        description?: string | null;
        discountType: 'percent' | 'fixed';
        discountValue: string;
        code?: string | null;
    }>;
    appearance?: {
        layout: OperatorSiteLayout | string;
        colorMode: OperatorSiteColorMode | string;
        accentColor?: string;
    };
    services: Array<{
        id: string;
        name: string;
        description?: string | null;
        kind?: string;
        sessions?: Array<{ startsAt: string; seatsLeft: number }>;
        durationMinutes: number;
        price: string | null;
        currency: string;
        isOnline: boolean;
        isPresential: boolean;
        imageUrl?: string | null;
        preconsultFields?: Array<{
            id: string;
            label: string;
            type: 'text' | 'textarea' | 'select' | 'checkbox' | 'number';
            required: boolean;
            placeholder?: string;
            options?: string[];
        }>;
        consentText?: string | null;
    }>;
};

function buildSocialLinks(profile: AgendaPublicProfile): OperatorSiteSocialLink[] {
    return [
        profile.instagramUrl && { href: profile.instagramUrl, label: 'Instagram', kind: 'instagram' as const },
        profile.facebookUrl && { href: profile.facebookUrl, label: 'Facebook', kind: 'facebook' as const },
        profile.linkedinUrl && { href: profile.linkedinUrl, label: 'LinkedIn', kind: 'linkedin' as const },
        profile.tiktokUrl && { href: profile.tiktokUrl, label: 'TikTok', kind: 'tiktok' as const },
        profile.youtubeUrl && { href: profile.youtubeUrl, label: 'YouTube', kind: 'youtube' as const },
        profile.twitterUrl && { href: profile.twitterUrl, label: 'X', kind: 'x' as const },
    ].filter(Boolean) as OperatorSiteSocialLink[];
}

function PreviewBookingBlock() {
    return (
        <div
            id="agenda-preview-booking"
            className="rounded-2xl border p-4"
            style={{ borderColor: 'var(--os-border, var(--border))', background: 'var(--os-surface, var(--surface))' }}
        >
            <p className="text-xs font-semibold uppercase tracking-[0.12em]" style={{ color: 'var(--os-muted, var(--fg-muted))' }}>Próximas horas disponibles</p>
            <div className="mt-3 grid grid-cols-3 gap-2" aria-hidden="true">
                {['Mar · 10:30', 'Mar · 12:00', 'Mié · 16:00'].map((time) => (
                    <span key={time} className="rounded-xl border px-2 py-2 text-center text-xs font-medium" style={{ borderColor: 'var(--os-border, var(--border))', color: 'var(--os-fg, var(--fg))' }}>
                        {time}
                    </span>
                ))}
            </div>
            <button type="button" disabled className="mt-3 min-h-11 w-full cursor-not-allowed rounded-xl px-4 text-sm font-semibold opacity-90" style={{ background: 'var(--os-accent, var(--accent))', color: 'var(--os-accent-contrast, var(--accent-contrast))' }}>
                Reservar una hora
            </button>
            <p className="mt-2 text-center text-xs" style={{ color: 'var(--os-muted, var(--fg-muted))' }}>Vista previa: no se crean reservas.</p>
        </div>
    );
}

export function AgendaPublicSite({ profile, previewMode = false }: { profile: AgendaPublicProfile; previewMode?: boolean }) {
    const bookingRef = useRef<BookingFlowHandle>(null);
    const operator = resolveAgendaOperatorFields(profile);
    const typeLabel = resolveOperatorTierLabel('agenda', operator.accountKind);
    const businessLabel = resolveOperatorDisplayLabel(
        'agenda',
        operator.accountKind,
        operator.operatorSubtype,
        operator.operatorSubtypeCustom,
    );

    const siteProfile: AgendaOperatorSiteProfile & { landingPage?: OperatorSiteLandingContent | null } = {
        slug: profile.slug,
        displayName: profile.displayName,
        profession: profile.profession,
        headline: profile.headline,
        bio: profile.bio,
        landingPage: profile.landingPage ?? null,
        avatarUrl: profile.avatarUrl,
        coverUrl: profile.coverUrl,
        city: profile.city,
        region: profile.region,
        publicEmail: profile.publicEmail,
        publicPhone: profile.publicPhone,
        publicWhatsapp: profile.publicWhatsapp,
        websiteUrl: profile.websiteUrl,
        servesOnline: profile.servesOnline,
        servesPresential: profile.servesPresential,
        paymentMethods: { ...profile.paymentMethods, deposit: profile.deposit ?? null, noShowPolicy: profile.noShowPolicy ?? null },
        locations: profile.locations,
        siteExtras: profile.siteExtras ?? null,
        reviewSummary: profile.reviewSummary ?? null,
        reviews: profile.reviews ?? [],
    };

    const schedule: OperatorSiteSchedule | null = profile.schedule
        ? {
            alwaysOpen: profile.schedule.alwaysOpen,
            scheduleNote: profile.schedule.scheduleNote,
            // La modalidad por día solo se anuncia si hay servicios de las dos formas.
            days: buildOperatorSiteScheduleDays(profile.services.some((service) => service.isOnline) && profile.services.some((service) => service.isPresential)
                ? profile.schedule.rules
                : profile.schedule.rules.map((rule) => ({ ...rule, modality: undefined })), {
                alwaysOpen: profile.schedule.alwaysOpen,
            }),
        }
        : null;

    const catalog: OperatorSiteCatalog = {
        services: profile.services.map((service) => ({
            id: service.id,
            name: service.name,
            description: service.description ?? null,
            durationMinutes: service.durationMinutes,
            price: service.price,
            currency: service.currency,
            isOnline: service.isOnline,
            isPresential: service.isPresential,
            imageUrl: service.imageUrl ?? null,
        })),
        packs: (profile.packs ?? []).map((pack) => ({
            id: pack.id,
            name: pack.name,
            description: pack.description ?? null,
            sessionsCount: pack.sessionsCount,
            price: pack.price,
            currency: pack.currency,
            validityDays: pack.validityDays ?? null,
            kind: pack.kind ?? 'pack',
        })),
        promotions: (profile.promotions ?? []).map((promo) => ({
            id: promo.id,
            label: promo.label,
            description: promo.description ?? null,
            discountType: promo.discountType,
            discountValue: promo.discountValue,
            code: promo.code ?? null,
        })),
    };

    const accentColor = profile.appearance?.accentColor;
    const accentPreset = parseOperatorSiteAccent(accentColor).preset;
    // Los perfiles antiguos guardaban 'teal' como valor automático.
    const hasCustomAccent = accentPreset !== 'auto' && accentPreset !== 'teal';
    const appearance = profile.appearance
        ? {
            layout: normalizeOperatorSiteLayout(profile.appearance.layout),
            colorMode: normalizeOperatorSiteColorMode(profile.appearance.colorMode),
            accentColor: hasCustomAccent ? accentColor : undefined,
        }
        : undefined;

    const previewBooking = () => {
        document.getElementById('agenda-preview-booking')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };

    // Próxima hora libre del servicio principal, para mostrarla en la portada.
    // Las sesiones grupales tienen sus propias fechas; la "próxima hora" es de las citas.
    const primaryService = profile.services.find((service) => service.kind !== 'group_event') ?? null;
    const [nextDay, setNextDay] = useState<PublicAvailableDay | null>(null);
    useEffect(() => {
        if (previewMode || !primaryService) return;
        let active = true;
        const from = new Date();
        const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + Math.min(NEXT_AVAILABLE_LOOKAHEAD_DAYS, profile.bookingWindowDays || NEXT_AVAILABLE_LOOKAHEAD_DAYS));
        void fetchPublicAvailableDays(profile.slug, primaryService.id, localDateKey(from), localDateKey(to)).then((days) => {
            if (active) setNextDay(days?.[0] ?? null);
        });
        return () => { active = false; };
    }, [previewMode, primaryService, profile.slug, profile.bookingWindowDays]);

    const nextAvailable = nextDay && primaryService
        ? {
            ...formatNextAvailable(nextDay.firstSlot.startsAt),
            serviceName: profile.services.length > 1 ? primaryService.name : undefined,
            onBook: () => bookingRef.current?.openService(primaryService.id, { date: nextDay.date, slot: nextDay.firstSlot }),
        }
        : null;
    const canonicalUrl = previewMode
        ? undefined
        : profile.customDomain ? `https://${profile.customDomain}` : `${APP_URL}/${profile.slug}`;

    const router = useRouter();
    const [findingNext, setFindingNext] = useState(false);
    const teamProfessionals = !previewMode && Array.isArray(profile.teamProfessionals) && profile.teamProfessionals.length > 1
        ? profile.teamProfessionals
        : [];

    const handleNextAvailable = async () => {
        if (findingNext) return;
        setFindingNext(true);
        try {
            const res = await fetch(`${API_BASE}/api/public/agenda/${encodeURIComponent(profile.slug)}/next-available`);
            const data = await res.json().catch(() => null) as { ok?: boolean; nextAvailable?: { slug: string } | null } | null;
            if (data?.ok && data.nextAvailable?.slug) {
                router.push(`/${encodeURIComponent(data.nextAvailable.slug)}`);
            }
        } finally {
            setFindingNext(false);
        }
    };

    return (
        <>
            {teamProfessionals.length > 0 ? (
                <div className="border-b border-[var(--border)] bg-[var(--surface)]">
                    <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2 px-4 py-3">
                        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--fg-muted)] mr-1">
                            Profesionales:
                        </span>
                        <button
                            type="button"
                            disabled={findingNext}
                            onClick={() => void handleNextAvailable()}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-semibold transition-colors hover:border-[var(--accent)] disabled:opacity-60"
                            style={{ color: 'var(--fg)' }}
                        >
                            {findingNext ? 'Buscando hora…' : 'Primer disponible →'}
                        </button>
                        {teamProfessionals.map((member) => {
                            const active = member.slug === profile.slug;
                            return (
                                <Link
                                    key={member.id}
                                    href={`/${encodeURIComponent(member.slug)}`}
                                    className="inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors"
                                    style={{
                                        borderColor: active ? 'var(--accent)' : 'var(--border)',
                                        background: active ? 'var(--accent-soft, var(--bg-subtle))' : 'transparent',
                                        color: active ? 'var(--accent-ink, var(--fg))' : 'var(--fg-secondary)',
                                    }}
                                >
                                    <span>{member.displayName || 'Profesional'}</span>
                                    {member.profession ? (
                                        <span className="opacity-70">· {member.profession}</span>
                                    ) : null}
                                </Link>
                            );
                        })}
                    </div>
                </div>
            ) : null}
            <AgendaOperatorSite
                profile={siteProfile}
                typeLabel={typeLabel}
                businessLabel={businessLabel}
                socialLinks={buildSocialLinks(profile)}
                schedule={schedule}
                catalog={catalog}
                onServiceBook={previewMode ? previewBooking : (serviceId) => bookingRef.current?.openService(serviceId)}
                appearance={appearance}
                nextAvailable={nextAvailable}
                canonicalUrl={canonicalUrl}
                booking={previewMode
                    ? <PreviewBookingBlock />
                    : (
                        <BookingFlow
                            ref={bookingRef}
                            profile={profile}
                            hasCustomAccent={hasCustomAccent}
                            embedded
                            // En el diseño "booking" el flujo va suelto al final de la página, sin panel.
                            showIdleHint={false}
                        />
                    )}
            />
        </>
    );
}
