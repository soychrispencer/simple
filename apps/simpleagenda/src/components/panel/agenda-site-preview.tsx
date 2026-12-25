'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { PanelPageHeader } from '@simple/ui/panel';
import { IconArrowLeft, IconDeviceDesktop, IconDeviceMobile } from '@tabler/icons-react';
import {
    normalizeOperatorSiteColorMode,
    normalizeOperatorSiteLayout,
    parseOperatorSiteAccent,
    serializeOperatorSiteAccent,
    type OperatorSiteLandingAppearance,
} from '@simple/utils';
import { AgendaPublicSite, type AgendaPublicProfile } from '@/app/[slug]/agenda-public-site';
import {
    fetchAgendaAvailability,
    fetchAgendaLocations,
    fetchAgendaPacks,
    fetchAgendaProfile,
    fetchAgendaPromotions,
    fetchAgendaServices,
    fetchNpsResponses,
    hasAgendaFullAccess,
    type AgendaProfile,
} from '@/lib/agenda-api';
import {
    currentProfileDraft,
    PAGE_PREVIEW_READY_MESSAGE,
    PAGE_PREVIEW_SECTION_MESSAGE,
    PAGE_PREVIEW_STATE_MESSAGE,
    publicReviewsFromNps,
    reviewSummary,
    type AgendaPagePreviewState,
    type AgendaPageReview,
} from '@/lib/agenda-page-draft';

type AgendaSitePreviewProps = {
    layout?: string;
    colorMode?: string;
    accent?: string;
    revision: string;
    draft: boolean;
    profileId?: string;
    /** Vista previa dentro del editor: recibe el borrador por postMessage. */
    live?: boolean;
};

/** Secciones de la página pública que se abren en el editor al tocarlas. */
const PREVIEW_SECTION_LABELS: Record<string, string> = {
    inicio: 'portada',
    servicios: 'servicios',
    'sobre-mi': 'sobre mí',
    trayectoria: 'trayectoria',
    destacados: 'puntos destacados',
    galeria: 'fotos',
    resenas: 'reseñas',
    horarios: 'ubicación y horarios',
    ubicacion: 'ubicación y horarios',
    modalidad: 'ubicación y horarios',
    preguntas: 'preguntas frecuentes',
    contacto: 'contacto',
};
const PREVIEW_SECTION_IDS = Object.keys(PREVIEW_SECTION_LABELS);
const PREVIEW_SECTION_SELECTOR = PREVIEW_SECTION_IDS.map((id) => `[id="${id}"]`).join(',');

export function AgendaSitePreviewFrame({ url }: { url: string }) {
    const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
    const buttons = [
        { value: 'desktop', label: 'Escritorio', icon: IconDeviceDesktop },
        { value: 'mobile', label: 'Móvil', icon: IconDeviceMobile },
    ] as const;
    return (
        <main className="flex h-dvh min-h-0 flex-col bg-(--bg-subtle)">
            <header className="flex min-h-16 flex-wrap items-center justify-between gap-2 border-b border-(--border) bg-(--surface) px-4 py-2 sm:px-6">
                <Link href="/panel/mi-pagina" className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-fg">
                    <IconArrowLeft size={17} aria-hidden="true" /> Volver al editor
                </Link>
                <PanelPageHeader size="bar" className="mb-0! lg:mb-0!" title="Vista previa privada" />
                <div className="flex gap-1" aria-label="Dispositivo">
                    {buttons.map(({ value, label, icon: Icon }) => (
                        <button key={value} type="button" aria-pressed={device === value} onClick={() => setDevice(value)} className="inline-flex min-h-10 items-center gap-1.5 rounded-button px-3 text-xs font-semibold text-fg aria-pressed:bg-(--accent-subtle)">
                            <Icon size={16} aria-hidden="true" /> {label}
                        </button>
                    ))}
                </div>
            </header>
            <div className="min-h-0 flex-1">
                <iframe src={url} title="Página pública en vista previa" className={`mx-auto block h-full w-full border-0 ${device === 'mobile' ? 'max-w-[27rem] shadow-md' : ''}`} />
            </div>
        </main>
    );
}

function profileForPreview(
    profile: AgendaProfile,
    services: Awaited<ReturnType<typeof fetchAgendaServices>>,
    locations: Awaited<ReturnType<typeof fetchAgendaLocations>>,
    availability: Awaited<ReturnType<typeof fetchAgendaAvailability>>,
    packs: Awaited<ReturnType<typeof fetchAgendaPacks>>,
    promotions: Awaited<ReturnType<typeof fetchAgendaPromotions>>,
    appearance: OperatorSiteLandingAppearance,
    landingPage: AgendaPublicProfile['landingPage'],
    reviews: AgendaPageReview[],
): AgendaPublicProfile {
    const now = Date.now();
    return {
        slug: profile.slug || 'vista-previa',
        displayName: profile.displayName?.trim() || 'Tu negocio',
        profession: profile.profession,
        accountKind: profile.accountKind ?? null,
        operatorSubtype: profile.operatorSubtype ?? null,
        operatorSubtypeCustom: profile.profession,
        headline: profile.headline,
        bio: profile.bio,
        landingPage,
        siteExtras: profile.siteExtras ?? null,
        reviews,
        reviewSummary: reviewSummary(reviews),
        avatarUrl: profile.avatarUrl,
        coverUrl: appearance.coverUrl,
        city: profile.operatingLocation?.localityName ?? profile.city,
        region: profile.operatingLocation?.regionName ?? profile.region,
        publicEmail: profile.publicEmail,
        publicPhone: profile.publicPhone,
        publicWhatsapp: profile.publicWhatsapp,
        websiteUrl: profile.websiteUrl,
        instagramUrl: profile.instagramUrl,
        facebookUrl: profile.facebookUrl,
        linkedinUrl: profile.linkedinUrl,
        tiktokUrl: profile.tiktokUrl,
        youtubeUrl: profile.youtubeUrl,
        twitterUrl: profile.twitterUrl,
        servesOnline: profile.servesOnline,
        servesPresential: profile.servesPresential,
        paymentMethods: {
            requiresAdvancePayment: profile.requiresAdvancePayment,
            acceptsMp: profile.acceptsMp,
            acceptsTransfer: profile.acceptsTransfer,
            acceptsPaymentLink: profile.acceptsPaymentLink,
            acceptsCash: Boolean(profile.acceptsCash),
            mpConnected: Boolean(profile.acceptsMp && profile.mpConnected),
            paymentLinkUrl: profile.acceptsPaymentLink ? profile.paymentLinkUrl : null,
            bankTransferData: null,
            deposit: profile.advancePaymentMode === 'deposit' ? {
                type: profile.depositType === 'fixed' ? 'fixed' as const : 'percent' as const,
                value: profile.depositValue ?? 30,
                noShowPolicy: profile.depositNoShowPolicy ?? 'forfeit',
                cancellationHours: profile.cancellationHours ?? 24,
            } : null,
            noShowPolicy: profile.requiresAdvancePayment ? {
                policy: profile.depositNoShowPolicy ?? 'forfeit',
                cancellationHours: profile.cancellationHours ?? 24,
            } : null,
        },
        locations: locations.filter((location) => location.isActive).map((location) => ({
            id: location.id,
            name: location.name,
            addressLine: location.addressLine,
            city: location.city,
            region: location.region,
            notes: location.notes,
            googleMapsUrl: location.googleMapsUrl,
        })),
        timezone: profile.timezone || 'America/Santiago',
        bookingWindowDays: profile.bookingWindowDays,
        allowsRecurrentBooking: profile.allowsRecurrentBooking,
        encuadre: profile.encuadre,
        bookingTermsText: profile.bookingTermsText ?? null,
        requiresAdvancePayment: profile.requiresAdvancePayment,
        advancePaymentInstructions: profile.advancePaymentInstructions,
        deposit: profile.advancePaymentMode === 'deposit' ? {
            type: profile.depositType === 'fixed' ? 'fixed' as const : 'percent' as const,
            value: profile.depositValue ?? 30,
            noShowPolicy: profile.depositNoShowPolicy ?? 'forfeit',
            cancellationHours: profile.cancellationHours ?? 24,
        } : null,
        noShowPolicy: profile.requiresAdvancePayment ? {
            policy: profile.depositNoShowPolicy ?? 'forfeit',
            cancellationHours: profile.cancellationHours ?? 24,
        } : null,
        schedule: {
            alwaysOpen: availability.alwaysOpen,
            scheduleNote: availability.scheduleNote,
            rules: availability.rules.map((rule) => ({
                dayOfWeek: rule.dayOfWeek,
                startTime: rule.startTime,
                endTime: rule.endTime,
                breakStart: rule.breakStart,
                breakEnd: rule.breakEnd,
                isActive: rule.isActive,
            })),
        },
        services: services
            .filter((service) => service.isActive && (!service.kind || service.kind === 'appointment'))
            .map((service) => ({
                id: service.id,
                name: service.name,
                description: service.description,
                durationMinutes: service.durationMinutes,
                price: service.price,
                currency: service.currency,
                isOnline: service.isOnline,
                isPresential: service.isPresential,
                imageUrl: service.imageUrl,
                preconsultFields: service.preconsultFields,
                consentText: service.consentText ?? null,
            })),
        packs: packs.filter((pack) => pack.isActive).map((pack) => ({
            id: pack.id,
            name: pack.name,
            description: pack.description,
            sessionsCount: pack.sessionsCount,
            price: String(pack.price),
            currency: pack.currency,
            validityDays: pack.validityDays,
        })),
        promotions: promotions
            .filter((promotion) => (
                promotion.isActive
                && (!promotion.startsAt || new Date(promotion.startsAt).getTime() <= now)
                && (!promotion.endsAt || new Date(promotion.endsAt).getTime() >= now)
                && (promotion.maxUses === null || promotion.usesCount < promotion.maxUses)
            ))
            .map((promotion) => ({
                id: promotion.id,
                label: promotion.label,
                description: promotion.description,
                discountType: promotion.discountType,
                discountValue: String(promotion.discountValue),
                code: promotion.code ?? undefined,
            })),
        appearance: {
            layout: appearance.layout,
            colorMode: appearance.colorMode,
            accentColor: appearance.accentColor,
        },
    };
}

type PreviewData = {
    profile: AgendaProfile;
    services: Awaited<ReturnType<typeof fetchAgendaServices>>;
    locations: Awaited<ReturnType<typeof fetchAgendaLocations>>;
    availability: Awaited<ReturnType<typeof fetchAgendaAvailability>>;
    packs: Awaited<ReturnType<typeof fetchAgendaPacks>>;
    promotions: Awaited<ReturnType<typeof fetchAgendaPromotions>>;
    reviews: AgendaPageReview[];
};

export function AgendaSitePreview({ layout, colorMode, accent, revision, draft, profileId, live = false }: AgendaSitePreviewProps) {
    const [data, setData] = useState<PreviewData | null>(null);
    const [liveState, setLiveState] = useState<AgendaPagePreviewState | null>(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let active = true;
        setLoading(true);
        setError('');
        void Promise.all([
            fetchAgendaProfile(),
            fetchAgendaServices(),
            fetchAgendaLocations(),
            fetchAgendaAvailability(),
            fetchAgendaPacks(),
            fetchAgendaPromotions(),
        ]).then(async ([profile, services, locations, availability, packs, promotions]) => {
            if (!active) return;
            if (!profile) {
                setError('Completa los datos de tu negocio para ver la página.');
                setData(null);
                return;
            }
            if (profileId && profile.id !== profileId) {
                setError('Cambió el espacio activo. Abre la vista previa desde el editor de tu negocio.');
                setData(null);
                return;
            }
            const config = profile.operatorSiteLandingConfig;
            if (!live && draft && hasAgendaFullAccess(profile) && revision && config?.draftRevision && revision !== config.draftRevision) {
                setError('El borrador cambió. Abre nuevamente la vista previa desde el editor.');
                setData(null);
                return;
            }
            // En vivo, las reseñas llegan desde el editor.
            const reviews = !live && hasAgendaFullAccess(profile)
                ? publicReviewsFromNps(await fetchNpsResponses().catch(() => []))
                : [];
            if (!active) return;
            setData({ profile, services, locations, availability, packs, promotions, reviews });
        }).catch((cause: unknown) => {
            if (!active) return;
            setError(cause instanceof Error && !/autenticad/i.test(cause.message) ? cause.message : 'Inicia sesión y abre la vista previa desde el editor de tu página.');
            setData(null);
        }).finally(() => {
            if (active) setLoading(false);
        });
        return () => {
            active = false;
        };
    }, [revision, draft, profileId, live]);

    // Canal con el editor: avisa que está lista y recibe cada cambio.
    useEffect(() => {
        if (!live || typeof window === 'undefined' || window.parent === window) return;
        const onMessage = (event: MessageEvent) => {
            if (event.origin !== window.location.origin || event.source !== window.parent) return;
            const message = event.data as { type?: string; state?: AgendaPagePreviewState } | null;
            if (message?.type !== PAGE_PREVIEW_STATE_MESSAGE || !message.state) return;
            setLiveState(message.state);
        };
        // Tocar una sección avisa al editor cuál es (los enlaces y botones siguen igual).
        const onClick = (event: MouseEvent) => {
            const target = event.target as Element | null;
            const section = target?.closest?.(PREVIEW_SECTION_SELECTOR);
            if (section?.id) window.parent.postMessage({ type: PAGE_PREVIEW_SECTION_MESSAGE, section: section.id }, window.location.origin);
        };
        window.addEventListener('message', onMessage);
        document.addEventListener('click', onClick, true);

        // Borde y etiqueta sobre la sección bajo el mouse, para que se note que se puede tocar.
        const frame = document.createElement('div');
        frame.setAttribute('aria-hidden', 'true');
        frame.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;border:2px solid #0f766e;border-radius:12px;display:none;transition:all .12s ease-out';
        const tag = document.createElement('span');
        tag.style.cssText = 'position:absolute;top:6px;right:6px;background:#0f766e;color:#fff;font:600 12px/1.2 system-ui,sans-serif;padding:4px 8px;border-radius:999px;white-space:nowrap';
        frame.appendChild(tag);
        document.body.appendChild(frame);
        let hovered: Element | null = null;
        const place = () => {
            if (!hovered) { frame.style.display = 'none'; return; }
            const rect = hovered.getBoundingClientRect();
            frame.style.display = 'block';
            frame.style.top = `${Math.max(rect.top, 0) + 2}px`;
            frame.style.left = `${rect.left + 2}px`;
            frame.style.width = `${rect.width - 4}px`;
            frame.style.height = `${Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0) - 4}px`;
        };
        const onOver = (event: MouseEvent) => {
            const section = (event.target as Element | null)?.closest?.(PREVIEW_SECTION_SELECTOR) ?? null;
            if (section === hovered) return;
            hovered = section;
            if (section) tag.textContent = `Editar ${PREVIEW_SECTION_LABELS[section.id] ?? ''}`;
            place();
        };
        const onLeave = () => { hovered = null; place(); };
        document.addEventListener('mouseover', onOver);
        document.documentElement.addEventListener('mouseleave', onLeave);
        window.addEventListener('scroll', place, { passive: true });
        window.parent.postMessage({ type: PAGE_PREVIEW_READY_MESSAGE }, window.location.origin);
        return () => {
            window.removeEventListener('message', onMessage);
            document.removeEventListener('click', onClick, true);
            document.removeEventListener('mouseover', onOver);
            document.documentElement.removeEventListener('mouseleave', onLeave);
            window.removeEventListener('scroll', place);
            frame.remove();
        };
    }, [live]);

    // Lleva la vista al bloque que se está editando. Si el bloque aún no existe
    // (por ejemplo, el primer punto destacado), espera a que aparezca.
    const scrolledToRef = useRef<string | null>(null);
    useEffect(() => {
        const target = liveState?.scrollTo ?? null;
        if (!target) {
            scrolledToRef.current = null;
            return;
        }
        if (!data || scrolledToRef.current === target) return;
        const frame = window.requestAnimationFrame(() => {
            const element = document.getElementById(target);
            if (!element) return;
            scrolledToRef.current = target;
            element.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        return () => window.cancelAnimationFrame(frame);
    }, [liveState, data]);

    const preview = useMemo<AgendaPublicProfile | null>(() => {
        if (!data) return null;
        const { profile } = data;
        const config = profile.operatorSiteLandingConfig;
        const canCustomize = hasAgendaFullAccess(profile);
        const showDraft = live || draft;
        const pendingProfile = live && liveState ? liveState.profile : showDraft ? currentProfileDraft(profile) : null;
        const merged: AgendaProfile = pendingProfile
            ? { ...profile, ...pendingProfile, siteExtras: pendingProfile.siteExtras }
            : profile;
        const publishedAppearance: OperatorSiteLandingAppearance = {
            layout: normalizeOperatorSiteLayout(layout ?? profile.operatorSiteLayout),
            colorMode: normalizeOperatorSiteColorMode(colorMode ?? profile.operatorSiteColorMode),
            accentColor: serializeOperatorSiteAccent(parseOperatorSiteAccent(accent ?? profile.operatorSiteAccentColor)),
            avatarUrl: merged.avatarUrl,
            coverUrl: profile.coverUrl,
        };
        const appearance: OperatorSiteLandingAppearance = !canCustomize
            ? { layout: 'booking', colorMode: 'system', accentColor: 'auto', avatarUrl: merged.avatarUrl, coverUrl: null }
            : live && liveState
                ? { ...liveState.appearance, avatarUrl: merged.avatarUrl }
                : { ...((showDraft ? config?.draftAppearance : undefined) ?? publishedAppearance), avatarUrl: merged.avatarUrl };
        const landingPage = !canCustomize
            ? null
            : live && liveState
                ? liveState.content
                : showDraft
                    ? config?.draft ?? config?.published ?? null
                    : config?.published ?? null;
        const reviews = canCustomize ? (live ? liveState?.reviews ?? [] : data.reviews) : [];
        return profileForPreview(
            merged,
            data.services, data.locations, data.availability, data.packs, data.promotions,
            appearance, landingPage, reviews,
        );
    }, [data, liveState, live, draft, layout, colorMode, accent]);

    if (loading || (live && !liveState && !error)) {
        return <div className="grid min-h-dvh place-items-center px-6 text-sm text-fg-muted">Cargando la página de tu negocio…</div>;
    }
    if (error || !preview) {
        return <div className="grid min-h-dvh place-items-center px-6 text-center text-sm text-fg-muted">{error || 'No pudimos cargar la vista previa.'}</div>;
    }
    return <AgendaPublicSite profile={preview} previewMode />;
}
