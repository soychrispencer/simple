'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
    IconBrandWhatsapp,
    IconBuildingBank,
    IconCalendarEvent,
    IconCreditCard,
    IconLink,
    IconMail,
    IconMapPin,
    IconPhone,
    IconWorld,
} from '@tabler/icons-react';
import {
    DEFAULT_OPERATOR_SITE_COLOR_MODE,
    DEFAULT_OPERATOR_SITE_LAYOUT,
    normalizeOperatorSiteColorMode,
    normalizeOperatorSiteLayout,
    resolveOperatorSiteIndustry,
    resolveAppMediaUrl,
    type OperatorSiteLayout,
    type OperatorSiteIndustryGuide,
} from '@simple/utils';
import { OperatorSiteAboutSection } from './operator-site-about.js';
import { OperatorSiteBookingHeroCard } from './operator-site-booking-hero-card.js';
import { OperatorSiteThemeShell, type OperatorSiteAccentFallback } from './operator-site-theme-shell.js';
import { OperatorSiteReveal } from './operator-site-reveal.js';
import { OperatorSiteScheduleSection, OperatorSiteScheduleSidebar } from './operator-site-schedule.js';
import { OperatorSiteOffersBlock } from './operator-site-catalog.js';
import { OperatorSiteServiceGrid } from './operator-site-service-grid.js';
import { OperatorSiteStudioBento } from './operator-site-studio-bento.js';
import { OperatorSiteNav } from './operator-site-nav.js';
import { OperatorSiteFooter } from './operator-site-footer.js';
import { OperatorSiteMarquee } from './operator-site-marquee.js';
import { socialIcon } from './operator-site-icons.js';
import type { AgendaOperatorSiteProps, OperatorSiteCatalog, OperatorSiteSocialLink } from './types.js';

const ALL_NAV_ITEMS = [
    { id: 'inicio', label: 'Inicio' },
    { id: 'sobre-mi', label: 'Sobre mí' },
    { id: 'servicios', label: 'Servicios' },
    { id: 'horarios', label: 'Horarios' },
    { id: 'ubicacion', label: 'Ubicación' },
    { id: 'contacto', label: 'Contacto' },
    { id: 'pagos', label: 'Pagos' },
] as const;

/**
 * El color automático conserva el teal como marca y el lima como énfasis;
 * si el profesional elige un acento propio, ese color prevalece en su sitio.
 */
const AGENDA_SITE_ACCENT: OperatorSiteAccentFallback = {
    light: 'var(--agenda-green, #002E32)',
    dark: 'var(--agenda-green, #002E32)',
    lightInk: 'var(--agenda-green, #002E32)',
    darkInk: 'var(--agenda-lime, #B8DB3A)',
    lightContrast: 'var(--agenda-white, #FFFFFF)',
    darkContrast: 'var(--agenda-white, #FFFFFF)',
};

const BOOKING_SECTION_ID = 'servicios';

function scrollToSection(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

type HeroSignal = {
    label: string;
    value: string;
};

function PaymentMethodsBlock({ pm, layout }: { pm: AgendaOperatorSiteProps['profile']['paymentMethods']; layout: OperatorSiteLayout }) {
    const hasMercadoPago = pm.mpConnected || pm.acceptsMp;
    const hasTransfer = Boolean(pm.acceptsTransfer || pm.bankTransferData);
    const hasPaymentLink = Boolean(pm.paymentLinkUrl);

    if (!hasMercadoPago && !hasTransfer && !hasPaymentLink) return null;

    return (
        <OperatorSiteReveal variant={layout === 'portfolio' ? 'fade-right' : 'fade-up'}>
            <section id="pagos" className="os-section os-section--payments">
                <div className="os-section__inner">
                    <p className="os-section__label">Pagos</p>
                    <h2 className="os-section__title">Medios de pago</h2>
                    <div className="os-glass" style={{ padding: '1.25rem' }}>
                        <div className="flex flex-col gap-3">
                            {pm.requiresAdvancePayment ? (
                                <p className="text-xs rounded-xl px-3 py-2" style={{ background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}>
                                    Puede solicitarse pago anticipado al reservar.
                                </p>
                            ) : null}
                            {hasMercadoPago ? (
                                <div className="os-contact-card">
                                    <span className="os-contact-card__icon" style={{ background: 'rgba(0,158,227,0.12)', color: '#009EE3' }}>
                                        <IconCreditCard size={16} />
                                    </span>
                                    <div>
                                        <p className="text-sm font-semibold text-(--fg)">Mercado Pago</p>
                                        <p className="text-xs text-(--fg-muted)">
                                            {pm.mpConnected ? 'Tarjeta o débito al reservar.' : 'Acepta Mercado Pago.'}
                                        </p>
                                    </div>
                                </div>
                            ) : null}
                            {hasTransfer ? (
                                <div className="os-contact-card">
                                    <span className="os-contact-card__icon">
                                        <IconBuildingBank size={16} />
                                    </span>
                                    <div>
                                        <p className="text-sm font-semibold text-(--fg)">Transferencia</p>
                                        <p className="text-xs text-(--fg-muted)">Datos de transferencia al confirmar tu reserva.</p>
                                    </div>
                                </div>
                            ) : null}
                            {hasPaymentLink && pm.paymentLinkUrl ? (
                                <a href={pm.paymentLinkUrl} target="_blank" rel="noopener noreferrer" className="os-contact-card">
                                    <span className="os-contact-card__icon">
                                        <IconLink size={16} />
                                    </span>
                                    <div className="min-w-0">
                                        <p className="text-sm font-semibold text-(--fg)">Link de pago</p>
                                        <p className="text-xs text-(--accent) truncate">{pm.paymentLinkUrl}</p>
                                    </div>
                                </a>
                            ) : null}
                        </div>
                    </div>
                </div>
            </section>
        </OperatorSiteReveal>
    );
}

function formatPublicCityRegion(city?: string | null, region?: string | null): string {
    const cleanRegion = region && !/^[a-z]{2}-\d+$/i.test(region.trim()) ? region.trim() : null;
    return [city?.trim() || null, cleanRegion].filter(Boolean).join(', ');
}

function LocationSection({ profile, layout }: { profile: AgendaOperatorSiteProps['profile']; layout: OperatorSiteLayout }) {
    const cityRegion = formatPublicCityRegion(profile.city, profile.region);
    const showGeneralLocation = profile.locations.length === 0 && Boolean(cityRegion);

    return (
        <OperatorSiteReveal delayMs={80} variant={layout === 'studio' ? 'fade-right' : 'fade-up'}>
            <section id="ubicacion" className="os-section os-section--location">
                <div className="os-section__inner">
                    <p className="os-section__label">Ubicación</p>
                    <h2 className="os-section__title">Dónde atiendo</h2>
                    <div className="flex flex-col gap-3">
                        {showGeneralLocation ? (
                            <div className="os-location-card">
                                <span className="os-contact-card__icon">
                                    <IconMapPin size={16} />
                                </span>
                                <div>
                                    <p className="text-sm font-semibold text-(--fg)">Ciudad de atención</p>
                                    <p className="text-sm text-(--fg-secondary)">{cityRegion}</p>
                                </div>
                            </div>
                        ) : null}
                        {profile.locations.map((loc) => {
                            const locArea = formatPublicCityRegion(loc.city, loc.region);
                            const mapUrl = loc.googleMapsUrl
                                || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([loc.addressLine, loc.city, loc.region].filter(Boolean).join(', '))}`;
                            return (
                                <a
                                    key={loc.id}
                                    href={mapUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="os-location-card"
                                >
                                    <span className="os-contact-card__icon">
                                        <IconMapPin size={16} />
                                    </span>
                                    <div className="min-w-0">
                                        <p className="text-sm font-semibold text-(--fg)">{loc.name}</p>
                                        <p className="text-sm text-(--fg-secondary)">{loc.addressLine}</p>
                                        {locArea ? (
                                            <p className="text-xs text-(--fg-muted)">{locArea}</p>
                                        ) : null}
                                    </div>
                                </a>
                            );
                        })}
                    </div>
                </div>
            </section>
        </OperatorSiteReveal>
    );
}

function ContactSection({
    profile,
    socialLinks,
    whatsappHref,
    layout,
}: {
    profile: AgendaOperatorSiteProps['profile'];
    socialLinks: OperatorSiteSocialLink[];
    whatsappHref: string | null;
    layout: OperatorSiteLayout;
}) {
    return (
        <OperatorSiteReveal delayMs={120} variant={layout === 'portfolio' ? 'scale-in' : 'fade-up'}>
            <section id="contacto" className="os-section os-section--contact">
                <div className="os-section__inner">
                    <p className="os-section__label">Contacto</p>
                    <h2 className="os-section__title">Hablemos</h2>
                    <p className="os-section__lead">Escríbeme por el canal que prefieras.</p>
                    <div className="os-grid-2">
                        {profile.publicPhone ? (
                            <a href={`tel:${profile.publicPhone}`} className="os-contact-card">
                                <span className="os-contact-card__icon"><IconPhone size={16} /></span>
                                <span className="text-sm font-medium text-(--fg)">Teléfono</span>
                            </a>
                        ) : null}
                        {whatsappHref ? (
                            <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="os-contact-card">
                                <span className="os-contact-card__icon" style={{ background: '#25D36615', color: '#25D366' }}>
                                    <IconBrandWhatsapp size={16} />
                                </span>
                                <span className="text-sm font-medium text-(--fg)">WhatsApp</span>
                            </a>
                        ) : null}
                        {profile.publicEmail ? (
                            <a href={`mailto:${profile.publicEmail}`} className="os-contact-card">
                                <span className="os-contact-card__icon"><IconMail size={16} /></span>
                                <span className="text-sm font-medium text-(--fg)">Email</span>
                            </a>
                        ) : null}
                        {profile.websiteUrl ? (
                            <a href={profile.websiteUrl} target="_blank" rel="noopener noreferrer" className="os-contact-card">
                                <span className="os-contact-card__icon"><IconWorld size={16} /></span>
                                <span className="text-sm font-medium text-(--fg)">Sitio web</span>
                            </a>
                        ) : null}
                    </div>
                    {socialLinks.length > 0 ? (
                        <div className="os-social-row">
                            {socialLinks.map((link) => (
                                <a
                                    key={link.label}
                                    href={link.href}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="os-social-chip"
                                    title={link.label}
                                    aria-label={link.label}
                                >
                                    {socialIcon(link.kind)}
                                </a>
                            ))}
                        </div>
                    ) : null}
                </div>
            </section>
        </OperatorSiteReveal>
    );
}

function HeroIntro({
    profile,
    typeLabel,
    businessLabel,
    modalityBadges,
    signals,
    whatsappHref,
    hasContact,
    layout,
}: {
    profile: AgendaOperatorSiteProps['profile'];
    typeLabel: string;
    businessLabel: string;
    modalityBadges: string[];
    signals: HeroSignal[];
    whatsappHref: string | null;
    hasContact: boolean;
    layout: OperatorSiteLayout;
}) {
    const avatarUrl = resolveAppMediaUrl(profile.avatarUrl);
    const initials = profile.displayName?.charAt(0).toUpperCase() ?? '?';
    const compact = layout === 'studio';

    return (
        <div className="os-hero__intro">
            <div className={`os-hero__grid${compact ? ' os-hero__grid--compact' : ''}`}>
                <div className="os-hero__avatar">
                    {avatarUrl ? (
                        <Image src={avatarUrl} alt={profile.displayName} width={120} height={120} className="h-full w-full object-cover" />
                    ) : (
                        initials
                    )}
                </div>
                <div>
                    <div className="os-hero__eyebrow">
                        <span className="os-hero__badge">{typeLabel}</span>
                        {modalityBadges.map((badge) => (
                            <span key={badge} className="os-hero__badge">{badge}</span>
                        ))}
                    </div>
                    <h1 className="os-hero__title">{profile.displayName}</h1>
                    {profile.landingPage?.heroHeadline || profile.headline ? (
                        <p className="os-hero__headline">{profile.landingPage?.heroHeadline || profile.headline}</p>
                    ) : profile.profession ? (
                        <p className="os-hero__headline">{profile.profession}</p>
                    ) : null}
                    {profile.landingPage?.heroSubheadline ? (
                        <p className="os-hero__description">{profile.landingPage.heroSubheadline}</p>
                    ) : null}
                    <p className="os-hero__subtitle">{businessLabel}</p>
                    {signals.length > 0 ? (
                        <div className="os-hero__signals" aria-label="Resumen del negocio">
                            {signals.map((signal) => (
                                <span key={`${signal.label}-${signal.value}`} className="os-hero__signal">
                                    <strong>{signal.value}</strong>
                                    <span>{signal.label}</span>
                                </span>
                            ))}
                        </div>
                    ) : null}
                    {layout === 'booking' ? (
                        <div className="os-hero__actions os-hero__actions--compact">
                            {/* En celular el panel de reserva queda bajo el pliegue: la acción principal tiene que estar aquí. */}
                            <button type="button" className="os-btn os-btn--primary" onClick={() => scrollToSection(BOOKING_SECTION_ID)}>
                                <IconCalendarEvent size={18} />
                                Reservar hora
                            </button>
                            {whatsappHref ? (
                                <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="os-btn os-btn--whatsapp">
                                    <IconBrandWhatsapp size={18} />
                                    WhatsApp
                                </a>
                            ) : null}
                            {hasContact ? (
                                <button type="button" className="os-btn os-btn--ghost" onClick={() => scrollToSection('contacto')}>
                                    Contacto
                                </button>
                            ) : null}
                        </div>
                    ) : (
                        <div className="os-hero__actions">
                            <button type="button" className="os-btn os-btn--primary" onClick={() => scrollToSection(BOOKING_SECTION_ID)}>
                                <IconCalendarEvent size={18} />
                                Reservar hora
                            </button>
                            {whatsappHref ? (
                                <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="os-btn os-btn--whatsapp">
                                    <IconBrandWhatsapp size={18} />
                                    WhatsApp
                                </a>
                            ) : null}
                            {hasContact ? (
                                <button type="button" className="os-btn os-btn--ghost" onClick={() => scrollToSection('contacto')}>
                                    Contacto
                                </button>
                            ) : null}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

function LandingHighlightsSection({
    title,
    items,
}: {
    title?: string;
    items: NonNullable<AgendaOperatorSiteProps['profile']['landingPage']>['highlights'];
}) {
    if (!items.length) return null;
    return (
        <OperatorSiteReveal variant="fade-up">
            <section className="os-section">
                <div className="os-section__inner">
                    <p className="os-section__label">Lo que puedes esperar</p>
                    <h2 className="os-section__title">{title || 'Puntos clave de tu atención'}</h2>
                    <div className="os-grid-2">
                        {items.map((item, index) => (
                            <article
                                key={`${item.title}-${index}`}
                                className="os-glass"
                                style={{ padding: '1.25rem 1.35rem', borderTop: '2px solid var(--accent)' }}
                            >
                                <h3 style={{ margin: 0, color: 'var(--fg)', fontSize: '1.05rem', fontWeight: 700 }}>{item.title}</h3>
                                <p style={{ margin: '0.55rem 0 0', color: 'var(--fg-secondary)', lineHeight: 1.65 }}>{item.description}</p>
                            </article>
                        ))}
                    </div>
                </div>
            </section>
        </OperatorSiteReveal>
    );
}

function HeroSection({
    profile,
    typeLabel,
    businessLabel,
    modalityBadges,
    signals,
    whatsappHref,
    hasContact,
    layout,
    catalog,
    onServiceBook,
}: {
    profile: AgendaOperatorSiteProps['profile'];
    typeLabel: string;
    businessLabel: string;
    modalityBadges: string[];
    signals: HeroSignal[];
    whatsappHref: string | null;
    hasContact: boolean;
    layout: OperatorSiteLayout;
    catalog: OperatorSiteCatalog | null | undefined;
    onServiceBook?: (serviceId: string) => void;
}) {
    const coverUrl = resolveAppMediaUrl(profile.coverUrl);
    const heroClass = [
        'os-hero',
        layout === 'booking' ? 'os-hero--booking' : '',
        layout === 'portfolio' ? 'os-hero--portfolio' : '',
        layout === 'studio' ? 'os-hero--studio' : '',
    ].filter(Boolean).join(' ');

    if (layout === 'studio') {
        return (
            <section id="inicio" className={heroClass}>
                {coverUrl ? (
                    <div className="os-hero__studio-banner" aria-hidden>
                        <Image
                            src={coverUrl}
                            alt=""
                            fill
                            priority
                            className="os-hero__cover"
                            sizes="(max-width: 960px) 100vw, 56rem"
                        />
                        <div className="os-hero__overlay os-hero__overlay--studio-banner" />
                    </div>
                ) : null}
                <div className="os-hero__content os-hero__content--studio">
                    <div className="os-hero__studio-bar">
                        <HeroIntro
                            profile={profile}
                            typeLabel={typeLabel}
                            businessLabel={businessLabel}
                            modalityBadges={modalityBadges}
                            signals={signals}
                            whatsappHref={whatsappHref}
                            hasContact={hasContact}
                            layout={layout}
                        />
                    </div>
                </div>
            </section>
        );
    }

    return (
        <section id="inicio" className={heroClass}>
            <div className="os-hero__media" aria-hidden>
                {coverUrl ? (
                    <Image
                        src={coverUrl}
                        alt=""
                        fill
                        priority
                        className="os-hero__cover"
                        sizes="100vw"
                    />
                ) : (
                    <div className="os-hero__fallback" />
                )}
                <div className="os-hero__overlay" />
            </div>

            <div className="os-hero__content">
                {layout === 'booking' ? (
                    <div className="os-hero__booking-split">
                        <HeroIntro
                            profile={profile}
                            typeLabel={typeLabel}
                            businessLabel={businessLabel}
                            modalityBadges={modalityBadges}
                            signals={signals}
                            whatsappHref={whatsappHref}
                            hasContact={hasContact}
                            layout={layout}
                        />
                        {catalog && onServiceBook ? (
                            <OperatorSiteBookingHeroCard
                                catalog={catalog}
                                onBook={onServiceBook}
                                onViewAll={() => scrollToSection(BOOKING_SECTION_ID)}
                            />
                        ) : null}
                    </div>
                ) : (
                    <HeroIntro
                        profile={profile}
                        typeLabel={typeLabel}
                        businessLabel={businessLabel}
                        modalityBadges={modalityBadges}
                        signals={signals}
                        whatsappHref={whatsappHref}
                        hasContact={hasContact}
                        layout={layout}
                    />
                )}
            </div>
            {layout === 'portfolio' ? (
                <div className="os-hero__scroll-hint">Scroll</div>
            ) : null}
        </section>
    );
}

function ServicesSection({
    layout,
    industryGuide,
    catalog,
    hasServices,
    hasOffers,
    profile,
    onServiceBook,
    booking,
    showInlineBooking,
}: {
    layout: OperatorSiteLayout;
    industryGuide: OperatorSiteIndustryGuide;
    catalog: NonNullable<AgendaOperatorSiteProps['catalog']>;
    hasServices: boolean;
    hasOffers: boolean;
    profile: AgendaOperatorSiteProps['profile'];
    onServiceBook?: (serviceId: string) => void;
    booking: ReactNode | null;
    showInlineBooking: boolean;
}) {
    const serviceVariant = layout === 'portfolio' ? 'carousel' : 'grid';
    const copy = industryGuide.services;
    const lead = layout === 'portfolio' && industryGuide.id === 'services'
        ? 'Explora mis servicios y reserva la experiencia que buscas.'
        : layout === 'studio' && industryGuide.id === 'services'
            ? 'Servicios disponibles con reserva en línea.'
            : copy.lead;

    const revealVariant = layout === 'portfolio' ? 'fade-left' as const : 'fade-up' as const;

    return (
        <OperatorSiteReveal delayMs={40} variant={revealVariant}>
            <section id={BOOKING_SECTION_ID} className={`os-section os-section--flush os-section--services os-section--services-${layout}`}>
                <div className="os-section__inner os-section__inner--flush">
                    <div className="os-section__header">
                        <p className="os-section__label">{copy.label}</p>
                        <h2 className="os-section__title">
                            {layout === 'portfolio' && industryGuide.id === 'services' ? 'Mi trabajo' : copy.title}
                        </h2>
                        <p className="os-section__lead">{lead}</p>
                    </div>

                    {hasServices ? (
                        <OperatorSiteServiceGrid
                            services={catalog.services}
                            imageFallbackUrl={profile.avatarUrl}
                            onBook={onServiceBook}
                            variant={serviceVariant}
                        />
                    ) : null}

                    {hasOffers ? <OperatorSiteOffersBlock catalog={catalog} /> : null}

                    {showInlineBooking ? (
                        <div className="os-booking-panel">
                            <h3 className="os-booking-panel__title">Reserva online</h3>
                            <p className="os-booking-panel__lead">
                                {hasServices
                                    ? 'Toca Reservar en un servicio o continúa aquí con fecha y horario.'
                                    : 'Elige fecha y horario. Confirmación inmediata según disponibilidad.'}
                            </p>
                            <div className="os-booking-shell">{booking}</div>
                        </div>
                    ) : (
                        <div className="os-booking-cta-strip">
                            <p>¿Listo para agendar?</p>
                            <button type="button" className="os-btn os-btn--primary" onClick={() => scrollToSection('inicio')}>
                                <IconCalendarEvent size={18} />
                                Elegir servicio
                            </button>
                        </div>
                    )}
                </div>
            </section>
        </OperatorSiteReveal>
    );
}

export function AgendaOperatorSite({
    profile,
    typeLabel,
    businessLabel,
    socialLinks,
    booking,
    schedule,
    catalog,
    onServiceBook,
    appearance,
    brandName = 'SimpleAgenda',
    brandHref = 'https://simpleagenda.app',
}: AgendaOperatorSiteProps) {
    const [navScrolled, setNavScrolled] = useState(false);

    const landing = profile.landingPage;
    const sections = landing?.sections;
    const visibleSocialLinks = sections?.contact === false ? [] : socialLinks;
    const whatsappHref = sections?.contact !== false && profile.publicWhatsapp
        ? `https://wa.me/${profile.publicWhatsapp.replace(/\D/g, '')}`
        : null;

    const hasLocation = sections?.location !== false && Boolean(profile.city || profile.locations.length > 0);
    const hasContact = sections?.contact !== false && Boolean(
        profile.publicEmail || profile.publicPhone || whatsappHref || profile.websiteUrl || visibleSocialLinks.length > 0,
    );
    const landingBio = sections?.about === false ? null : landing?.aboutText || profile.bio;
    const hasBio = Boolean(landingBio);
    const highlights = sections?.highlights === false ? [] : landing?.highlights.filter((item) => item.title && item.description) ?? [];
    const hasSchedule = Boolean(schedule && (schedule.alwaysOpen || schedule.days.some((day) => day.isActive)));
    const hasServices = Boolean(catalog && catalog.services.length > 0);
    const hasOffers = Boolean(
        catalog && (catalog.packs.length > 0 || catalog.promotions.length > 0),
    );
    const hasPayments = Boolean(
        profile.paymentMethods.mpConnected
        || profile.paymentMethods.acceptsMp
        || profile.paymentMethods.acceptsTransfer
        || profile.paymentMethods.bankTransferData
        || profile.paymentMethods.paymentLinkUrl,
    );

    const layout = normalizeOperatorSiteLayout(appearance?.layout ?? DEFAULT_OPERATOR_SITE_LAYOUT);
    const industryGuide = resolveOperatorSiteIndustry(`${businessLabel} ${profile.profession ?? ''}`);
    const industry = industryGuide.id;
    const catalogFirst = industry === 'beauty' || industry === 'fitness' || industry === 'education' || industry === 'pets';
    const colorMode = normalizeOperatorSiteColorMode(appearance?.colorMode ?? DEFAULT_OPERATOR_SITE_COLOR_MODE);
    const isStudio = layout === 'studio';
    const isPortfolio = layout === 'portfolio';
    const isBooking = layout === 'booking';

    const navItems = useMemo(() => ALL_NAV_ITEMS.filter((item) => {
        if (item.id === 'sobre-mi') return hasBio;
        if (item.id === 'horarios') return hasSchedule;
        if (item.id === 'ubicacion') return hasLocation;
        if (item.id === 'contacto') return hasContact;
        if (item.id === 'pagos') return hasPayments;
        return true;
    }), [hasBio, hasSchedule, hasLocation, hasContact, hasPayments]);

    const modalityBadges = useMemo(() => {
        const items: string[] = [];
        if (profile.servesOnline) items.push('Online');
        if (profile.servesPresential) items.push('Presencial');
        return items;
    }, [profile.servesOnline, profile.servesPresential]);

    const heroSignals = useMemo<HeroSignal[]>(() => {
        const items: HeroSignal[] = [];
        const serviceCount = catalog?.services.length ?? 0;
        const offerCount = (catalog?.packs.length ?? 0) + (catalog?.promotions.length ?? 0);
        const activeDays = schedule?.days.filter((day) => day.isActive).length ?? 0;

        if (serviceCount > 0) {
            items.push({
                value: String(serviceCount),
                label: serviceCount === 1 ? 'servicio' : 'servicios',
            });
        }

        if (profile.city || profile.servesOnline || profile.servesPresential) {
            items.push({
                value: profile.city ?? (profile.servesOnline ? 'Online' : 'Presencial'),
                label: profile.city ? 'zona' : 'atención',
            });
        }

        // Un "0 días activos" espanta a quien quiere reservar: solo mostramos el dato si suma.
        if (schedule && (schedule.alwaysOpen || activeDays > 0)) {
            items.push({
                value: schedule.alwaysOpen ? '24/7' : `${activeDays}`,
                label: schedule.alwaysOpen ? 'disponible' : activeDays === 1 ? 'día activo' : 'días activos',
            });
        }

        if (offerCount > 0) {
            items.push({
                value: String(offerCount),
                label: offerCount === 1 ? 'beneficio' : 'beneficios',
            });
        }

        return items.slice(0, 4);
    }, [catalog, profile.city, profile.servesOnline, profile.servesPresential, schedule]);

    const showInlineBooking = !isBooking;
    const useScheduleSidebar = hasSchedule && isBooking;
    const useContentLayout = !isStudio;

    useEffect(() => {
        const onScroll = () => {
            setNavScrolled(window.scrollY > 24);
        };
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    const servicesBlock = catalog ? (
        <ServicesSection
            layout={layout}
            industryGuide={industryGuide}
            catalog={catalog}
            hasServices={hasServices}
            hasOffers={hasOffers}
            profile={profile}
            onServiceBook={onServiceBook}
            booking={showInlineBooking ? booking : null}
            showInlineBooking={showInlineBooking}
        />
    ) : null;

    const marqueeItems = useMemo(() => {
        if (!isPortfolio) return [];
        const names = catalog?.services.map((service) => service.name).slice(0, 8) ?? [];
        const extras = [
            profile.displayName,
            profile.city ?? null,
            profile.servesOnline ? 'Online' : null,
            profile.servesPresential ? 'Presencial' : null,
            'Reserva en línea',
        ].filter(Boolean) as string[];
        return [...names, ...extras].filter((item, index, list) => list.indexOf(item) === index);
    }, [isPortfolio, catalog, profile.displayName, profile.city, profile.servesOnline, profile.servesPresential]);

    // 'teal' es el valor que guarda el editor cuando el profesional no elige color
    // (es el default histórico de toda la plataforma). En SimpleAgenda ese tono ya no
    // pertenece a la paleta, así que se interpreta como «sin elección».
    const operatorAccent = appearance?.accentColor;
    const accentChoice = !operatorAccent || operatorAccent === 'teal' ? undefined : operatorAccent;

    const optionalBlocks = {
        about: landingBio ? (
            <OperatorSiteAboutSection
                bio={landingBio}
                title={landing?.aboutTitle || undefined}
                variant={isPortfolio ? 'editorial' : 'standard'}
                revealVariant={isPortfolio ? 'fade-left' : 'fade-up'}
            />
        ) : null,
        highlights: highlights.length ? <LandingHighlightsSection title={landing?.highlightsTitle} items={highlights} /> : null,
        location: hasLocation ? <LocationSection profile={profile} layout={layout} /> : null,
        contact: hasContact ? <ContactSection profile={profile} socialLinks={visibleSocialLinks} whatsappHref={whatsappHref} layout={layout} /> : null,
    };
    const customOrder = landing?.sectionOrder;
    const orderedBlocks = customOrder?.map((section) => <Fragment key={section}>{optionalBlocks[section]}</Fragment>);

    return (
        <OperatorSiteThemeShell
            slug={profile.slug}
            layout={layout}
            industry={industry}
            defaultColorMode={colorMode}
            accentColor={accentChoice}
            accentFallback={AGENDA_SITE_ACCENT}
        >
            <OperatorSiteNav
                brandLabel={profile.displayName}
                items={navItems.map((item) => ({ id: item.id, label: item.label }))}
                scrolled={navScrolled}
                onNavigate={scrollToSection}
                reserveLabel="Reservar"
                reserveSectionId={isBooking ? 'inicio' : BOOKING_SECTION_ID}
            />

            <HeroSection
                profile={profile}
                typeLabel={typeLabel}
                businessLabel={businessLabel}
                modalityBadges={modalityBadges}
                signals={heroSignals}
                whatsappHref={whatsappHref}
                hasContact={hasContact}
                layout={layout}
                catalog={catalog}
                onServiceBook={onServiceBook}
            />

            {isPortfolio && marqueeItems.length > 0 ? (
                <OperatorSiteMarquee items={marqueeItems} />
            ) : null}

            <main className="os-main">
                {!customOrder && !catalogFirst && !isStudio ? optionalBlocks.about : null}
                {!customOrder && !catalogFirst ? optionalBlocks.highlights : null}

                {useContentLayout ? (
                    <div className={`os-content-layout${useScheduleSidebar ? '' : ' os-content-layout--no-sidebar'}`}>
                        <div className="os-content-layout__services">
                            {servicesBlock}
                        </div>

                        {useScheduleSidebar && schedule ? (
                            <aside id="horarios" className="os-content-layout__sidebar">
                                <OperatorSiteScheduleSidebar schedule={schedule} />
                            </aside>
                        ) : null}

                        <div className="os-content-layout__rest">
                            {!customOrder && catalogFirst ? optionalBlocks.about : null}
                            {!customOrder && catalogFirst ? optionalBlocks.highlights : null}

                            {isPortfolio && hasSchedule && schedule ? (
                                <OperatorSiteReveal delayMs={60}>
                                    <OperatorSiteScheduleSection schedule={schedule} />
                                </OperatorSiteReveal>
                            ) : null}

                            {customOrder ? orderedBlocks : <>{optionalBlocks.location}{optionalBlocks.contact}</>}
                            <ReviewsSection profile={profile} layout={layout} />
                            <PaymentMethodsBlock pm={profile.paymentMethods} layout={layout} />
                        </div>
                    </div>
                ) : (
                    <>
                        {servicesBlock}
                        {!customOrder && catalogFirst ? optionalBlocks.highlights : null}
                        <OperatorSiteStudioBento
                            profile={profile}
                            bio={customOrder ? null : landingBio}
                            aboutTitle={landing?.aboutTitle || undefined}
                            schedule={schedule ?? null}
                            socialLinks={visibleSocialLinks}
                            hasLocation={!customOrder && hasLocation}
                            hasContact={!customOrder && hasContact}
                            hasPayments={hasPayments}
                            whatsappHref={whatsappHref}
                        />
                        <ReviewsSection profile={profile} layout={layout} />
                        {orderedBlocks}
                    </>
                )}
            </main>

            {isBooking ? booking : null}

            <OperatorSiteFooter
                brandName={brandName}
                brandHref={brandHref}
                displayName={profile.displayName}
                socialLinks={visibleSocialLinks}
                layout={layout}
                navItems={navItems.map((item) => ({ id: item.id, label: item.label }))}
            />
        </OperatorSiteThemeShell>
    );
}

function ReviewStar({ filled }: { filled: boolean }) {
    return (
        <svg
            viewBox="0 0 24 24"
            width="14"
            height="14"
            fill={filled ? '#f59e0b' : 'none'}
            stroke={filled ? '#f59e0b' : 'currentColor'}
            strokeWidth={1.8}
            aria-hidden="true"
        >
            <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z"
            />
        </svg>
    );
}

function ReviewsSection({
    profile,
    layout,
}: {
    profile: AgendaOperatorSiteProps['profile'];
    layout: OperatorSiteLayout;
}) {
    const reviews = profile.reviews ?? [];
    const summary = profile.reviewSummary;
    if (reviews.length === 0 || !summary) return null;

    return (
        <section id="resenas" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h2 className="os-section-title text-lg font-semibold">
                        Reseñas verificadas
                    </h2>
                    <p className="text-xs os-muted mt-0.5">
                        Opiniones reales de pacientes que asistieron a su cita
                    </p>
                </div>
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold" style={{ borderColor: 'var(--os-border, var(--border))' }}>
                    <ReviewStar filled />
                    <span>{summary.averageStars.toFixed(1)}</span>
                    <span className="os-muted font-normal">
                        ({summary.count} {summary.count === 1 ? 'reseña' : 'reseñas'})
                    </span>
                </div>
            </div>

            <div className={layout === 'studio' ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3' : 'grid grid-cols-1 sm:grid-cols-2 gap-3'}>
                {reviews.map((review) => (
                    <article
                        key={review.id}
                        className="os-card p-4 rounded-2xl border flex flex-col justify-between gap-3"
                    >
                        <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-0.5" aria-label={`${review.stars} de 5 estrellas`}>
                                    {[1, 2, 3, 4, 5].map((star) => (
                                        <ReviewStar key={star} filled={star <= review.stars} />
                                    ))}
                                </div>
                                <span
                                    className="text-[10px] font-medium px-2 py-0.5 rounded-full border os-muted"
                                    style={{ borderColor: 'var(--os-border, var(--border))' }}
                                >
                                    Cita verificada
                                </span>
                            </div>
                            {review.comment ? (
                                <p className="text-sm leading-relaxed">
                                    “{review.comment}”
                                </p>
                            ) : null}
                        </div>
                        <div className="flex items-center justify-between text-xs os-muted pt-1 border-t" style={{ borderColor: 'var(--os-border, var(--border))' }}>
                            <span className="font-medium" style={{ color: 'var(--os-fg, var(--fg))' }}>
                                {review.authorLabel}
                            </span>
                            {review.submittedAt ? (
                                <span>
                                    {new Date(review.submittedAt).toLocaleDateString('es-CL', {
                                        month: 'short',
                                        year: 'numeric',
                                    })}
                                </span>
                            ) : null}
                        </div>
                    </article>
                ))}
            </div>
        </section>
    );
}
