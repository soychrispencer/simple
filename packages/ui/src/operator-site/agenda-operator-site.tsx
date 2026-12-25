'use client';

/**
 * Sitio público del profesional (SimpleAgenda).
 *
 * Pensado para reemplazar la página web del profesional: un solo sistema de diseño
 * (tipografía, tarjetas, botones, ritmo de secciones) con tres composiciones:
 *  - booking   («Agenda»):     portada dividida con tarjeta de reserva rápida.
 *  - portfolio («Portafolio»): portada editorial a pantalla completa.
 *  - studio    («Estudio»):    portada centrada y sobria con imagen panorámica.
 * El resto de las secciones es común para que los tres diseños se sientan de la misma familia.
 * Estilos: operator-site-pro.css (clases `sp-`).
 */

import { JsonLd } from '../content/json-ld';
import Image from 'next/image';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
    IconArrowRight,
    IconCash,
    IconArrowUpRight,
    IconBrandWhatsapp,
    IconBuildingBank,
    IconChevronLeft,
    IconChevronRight,
    IconSchool,
    IconShieldCheck,
    IconCalendarEvent,
    IconCheck,
    IconChevronDown,
    IconClock,
    IconCreditCard,
    IconDeviceLaptop,
    IconLink,
    IconMail,
    IconMapPin,
    IconMenu2,
    IconMoon,
    IconPhone,
    IconStarFilled,
    IconSun,
    IconWorld,
    IconX,
} from '@tabler/icons-react';
import {
    DEFAULT_OPERATOR_SITE_COLOR_MODE,
    DEFAULT_OPERATOR_SITE_LAYOUT,
    normalizeOperatorSiteColorMode,
    normalizeOperatorSiteLayout,
    resolveAppMediaUrl,
    resolveOperatorSiteIndustry,
    CHILE_HEALTH_REGISTRY_URL,
    describeAgendaHealthCoverage,
    hasAgendaHealthCoverage,
    normalizeOperatorSiteSectionOrder,
    type AgendaSiteExtras,
    type OperatorSiteLayout,
    agendaNoShowPolicySentence,
    operatorSiteDayModalityLabel,
} from '@simple/utils';
import { OperatorSiteThemeShell, useOperatorSiteTheme, type OperatorSiteAccentFallback } from './operator-site-theme-shell.js';
import { OperatorSiteReveal } from './operator-site-reveal.js';
import { socialIcon } from './operator-site-icons.js';
import type {
    AgendaOperatorSiteProps,
    OperatorSiteCatalog,
    OperatorSiteNextAvailable,
    OperatorSiteSchedule,
    OperatorSiteServiceItem,
    OperatorSiteSocialLink,
} from './types.js';

type Profile = AgendaOperatorSiteProps['profile'];

/**
 * El color automático conserva el teal como marca y el lima como énfasis;
 * si el profesional elige un acento propio, ese color prevalece en su sitio.
 */
const AGENDA_SITE_ACCENT: OperatorSiteAccentFallback = {
    light: 'var(--agenda-green, #0B0B0C)',
    dark: 'var(--agenda-white, #FFFFFF)',
    lightInk: 'var(--agenda-green, #0B0B0C)',
    darkInk: 'var(--agenda-white, #FFFFFF)',
    lightContrast: 'var(--agenda-white, #FFFFFF)',
    darkContrast: 'var(--agenda-green, #0B0B0C)',
};

const SERVICES_ID = 'servicios';

function scrollToSection(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ── Formato ─────────────────────────────────────────────────────────────── */

function formatPrice(price: string | null, currency: string): string | null {
    if (!price) return null;
    const value = Number.parseFloat(price);
    if (!Number.isFinite(value) || value <= 0) return null;
    try {
        return new Intl.NumberFormat('es-CL', { style: 'currency', currency: currency || 'CLP', maximumFractionDigits: 0 }).format(value);
    } catch {
        return `$${Math.round(value).toLocaleString('es-CL')}`;
    }
}

function formatDuration(minutes: number): string {
    if (minutes < 60) return `${minutes} min`;
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

function formatCityRegion(city?: string | null, region?: string | null): string {
    const cleanRegion = region && !/^[a-z]{2}-\d+$/i.test(region.trim()) ? region.trim() : null;
    return [city?.trim() || null, cleanRegion].filter(Boolean).join(', ');
}

function mapsSearchUrl(query: string): string {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/* ── Modalidad ───────────────────────────────────────────────────────────── */

type Modality = {
    online: boolean;
    inPerson: boolean;
    /** «Online y presencial», «Atención online», «Atención presencial». */
    label: string;
    short: string;
};

function resolveModality(profile: Profile, services: OperatorSiteServiceItem[]): Modality | null {
    const online = Boolean(profile.servesOnline) || services.some((service) => service.isOnline);
    const inPerson = profile.servesPresential === true || services.some((service) => service.isPresential);
    if (online && inPerson) return { online, inPerson, label: 'Online y presencial', short: 'Online y presencial' };
    if (online) return { online, inPerson, label: 'Atención online', short: 'Online' };
    if (inPerson) return { online, inPerson, label: 'Atención presencial', short: 'Presencial' };
    return null;
}

/* ── Piezas pequeñas ─────────────────────────────────────────────────────── */

function SectionHeading({
    eyebrow,
    title,
    lead,
    align = 'start',
    action,
}: {
    eyebrow: string;
    title: ReactNode;
    lead?: ReactNode;
    align?: 'start' | 'center';
    action?: ReactNode;
}) {
    return (
        <div className={`sp-heading${align === 'center' ? ' sp-heading--center' : ''}`}>
            <div className="sp-heading__text">
                <p className="sp-eyebrow">{eyebrow}</p>
                <h2 className="sp-heading__title">{title}</h2>
                {lead ? <p className="sp-heading__lead">{lead}</p> : null}
            </div>
            {action ? <div className="sp-heading__action">{action}</div> : null}
        </div>
    );
}

function Portrait({ profile, className = '', priority = false, sizes }: { profile: Profile; className?: string; priority?: boolean; sizes: string }) {
    const avatarUrl = resolveAppMediaUrl(profile.avatarUrl);
    const coverUrl = resolveAppMediaUrl(profile.coverUrl);
    const src = avatarUrl || coverUrl;
    const initials = profile.displayName
        .split(/\s+/)
        .filter((part) => /^[\p{L}]/u.test(part) && !/^(dr|dra|ps|sr|sra)\.?$/i.test(part))
        .slice(0, 2)
        .map((part) => part.charAt(0).toUpperCase())
        .join('') || profile.displayName.charAt(0).toUpperCase();

    return (
        <div className={`sp-portrait ${className}`.trim()}>
            {src ? (
                <Image src={src} alt={profile.displayName} fill priority={priority} sizes={sizes} className="sp-portrait__img" />
            ) : (
                <span className="sp-portrait__initials" aria-hidden="true">{initials}</span>
            )}
        </div>
    );
}

function ModalityChips({ online, inPerson, size = 'md' }: { online: boolean; inPerson: boolean; size?: 'sm' | 'md' }) {
    return (
        <span className={`sp-modality-chips sp-modality-chips--${size}`}>
            {online ? (
                <span className="sp-chip sp-chip--online">
                    <IconDeviceLaptop size={size === 'sm' ? 13 : 15} aria-hidden /> Online
                </span>
            ) : null}
            {inPerson ? (
                <span className="sp-chip sp-chip--inperson">
                    <IconMapPin size={size === 'sm' ? 13 : 15} aria-hidden /> Presencial
                </span>
            ) : null}
        </span>
    );
}

function Stars({ value }: { value: number }) {
    return (
        <span className="sp-stars" aria-label={`${value.toFixed(1)} de 5`}>
            {[1, 2, 3, 4, 5].map((star) => (
                <IconStarFilled key={star} size={14} className={star <= Math.round(value) ? 'sp-stars__on' : 'sp-stars__off'} aria-hidden />
            ))}
        </span>
    );
}

/* ── Navegación ──────────────────────────────────────────────────────────── */

type NavItem = { id: string; label: string };

function ThemeToggle() {
    const theme = useOperatorSiteTheme();
    if (!theme) return null;
    const dark = theme.color === 'dark';
    return (
        <button
            type="button"
            className="sp-icon-btn"
            onClick={theme.onToggle}
            aria-label={dark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
        >
            {dark ? <IconSun size={17} /> : <IconMoon size={17} />}
        </button>
    );
}

function SiteNav({
    profile,
    items,
    scrolled,
    onBook,
}: {
    profile: Profile;
    items: NavItem[];
    scrolled: boolean;
    onBook: () => void;
}) {
    const [open, setOpen] = useState(false);

    useEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open]);

    const go = (id: string) => {
        setOpen(false);
        scrollToSection(id);
    };

    return (
        <header className={`sp-nav${scrolled ? ' sp-nav--scrolled' : ''}${open ? ' sp-nav--open' : ''}`}>
            <div className="sp-nav__bar">
                <button type="button" className="sp-nav__brand" onClick={() => go('inicio')}>
                    <Portrait profile={profile} className="sp-nav__avatar" sizes="36px" />
                    <span className="sp-nav__name">{profile.displayName}</span>
                </button>
                <nav className="sp-nav__links" aria-label="Secciones">
                    {items.map((item) => (
                        <button key={item.id} type="button" className="sp-nav__link" onClick={() => go(item.id)}>
                            {item.label}
                        </button>
                    ))}
                </nav>
                <div className="sp-nav__actions">
                    <ThemeToggle />
                    <button type="button" className="sp-btn sp-btn--primary sp-btn--sm sp-nav__cta" onClick={onBook}>
                        Reservar hora
                    </button>
                    <button
                        type="button"
                        className="sp-icon-btn sp-nav__menu"
                        aria-label={open ? 'Cerrar menú' : 'Abrir menú'}
                        aria-expanded={open}
                        onClick={() => setOpen((value) => !value)}
                    >
                        {open ? <IconX size={18} /> : <IconMenu2 size={18} />}
                    </button>
                </div>
            </div>
            {open ? (
                <div className="sp-nav__sheet">
                    {items.map((item) => (
                        <button key={item.id} type="button" className="sp-nav__sheet-link" onClick={() => go(item.id)}>
                            {item.label}
                            <IconArrowRight size={16} aria-hidden />
                        </button>
                    ))}
                    <button type="button" className="sp-btn sp-btn--primary sp-btn--block" onClick={() => { setOpen(false); onBook(); }}>
                        <IconCalendarEvent size={18} aria-hidden /> Reservar hora
                    </button>
                </div>
            ) : null}
        </header>
    );
}

/* ── Portada ─────────────────────────────────────────────────────────────── */

type HeroProps = {
    layout: OperatorSiteLayout;
    profile: Profile;
    businessLabel: string;
    headline: string | null;
    subheadline: string | null;
    modality: Modality | null;
    locationLabel: string;
    services: OperatorSiteServiceItem[];
    whatsappHref: string | null;
    onBook: () => void;
    onServiceBook?: (serviceId: string) => void;
    nextAvailable?: OperatorSiteNextAvailable | null;
};

/** Próxima hora libre: el atajo más directo para reservar. */
function NextAvailablePill({ next, inverted = false }: { next: OperatorSiteNextAvailable; inverted?: boolean }) {
    return (
        <button type="button" className={`sp-next${inverted ? ' sp-next--on-media' : ''}`} onClick={next.onBook}>
            <span className="sp-next__pulse" aria-hidden />
            <span className="sp-next__text">
                <span className="sp-next__label">Próxima hora disponible{next.serviceName ? ` · ${next.serviceName}` : ''}</span>
                <span className="sp-next__value">{next.label}</span>
            </span>
            <IconArrowRight size={18} className="sp-next__arrow" aria-hidden />
        </button>
    );
}

function HeroMeta({ profile, businessLabel, locationLabel }: Pick<HeroProps, 'profile' | 'businessLabel' | 'locationLabel'>) {
    const items = [profile.profession || businessLabel, locationLabel].filter(Boolean);
    return (
        <p className="sp-hero__meta">
            {items.map((item, index) => (
                <Fragment key={item}>
                    {index > 0 ? <span className="sp-hero__dot" aria-hidden>•</span> : null}
                    <span>{item}</span>
                </Fragment>
            ))}
        </p>
    );
}

function HeroTrust({ profile, modality, services }: Pick<HeroProps, 'profile' | 'modality' | 'services'>) {
    const summary = profile.reviewSummary;
    return (
        <ul className="sp-hero__trust">
            {modality ? (
                <li>
                    {modality.online && !modality.inPerson ? <IconDeviceLaptop size={16} aria-hidden /> : <IconMapPin size={16} aria-hidden />}
                    {modality.label}
                </li>
            ) : null}
            {summary && summary.count > 0 ? (
                <li>
                    <IconStarFilled size={15} className="sp-stars__on" aria-hidden />
                    {summary.averageStars.toFixed(1)} · {summary.count} {summary.count === 1 ? 'reseña' : 'reseñas'}
                </li>
            ) : null}
            {profile.siteExtras && hasAgendaHealthCoverage(profile.siteExtras.coverage) ? (
                <li>
                    <IconShieldCheck size={16} aria-hidden />
                    {coverageShort(profile.siteExtras)}
                </li>
            ) : null}
            {services.length > 0 ? (
                <li>
                    <IconCheck size={16} aria-hidden />
                    Reserva online
                </li>
            ) : null}
        </ul>
    );
}

function HeroActions({ whatsappHref, onBook, inverted = false }: { whatsappHref: string | null; onBook: () => void; inverted?: boolean }) {
    return (
        <div className="sp-hero__actions">
            <button type="button" className={`sp-btn sp-btn--primary sp-btn--lg sp-btn--action${inverted ? ' sp-btn--on-media' : ''}`} onClick={onBook}>
                Reservar hora
                <span className="sp-btn__circle" aria-hidden><IconArrowRight size={20} /></span>
            </button>
            {whatsappHref ? (
                <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className={`sp-btn sp-btn--ghost sp-btn--lg${inverted ? ' sp-btn--ghost-media' : ''}`}>
                    <IconBrandWhatsapp size={19} aria-hidden /> WhatsApp
                </a>
            ) : null}
        </div>
    );
}

/** «Fonasa · Isapres» para espacios chicos. */
function coverageShort(extras: AgendaSiteExtras): string {
    const parts = [
        extras.coverage.fonasa ? 'Fonasa' : null,
        extras.coverage.isapre ? 'Isapres' : null,
        extras.coverage.reimbursement ? 'Reembolso' : null,
    ].filter(Boolean);
    return parts.join(' · ');
}

type HeroFact = { value: ReactNode; label: string };

/** Franja de datos bajo la portada: experiencia, valoración, modalidad y convenios. */
function HeroFacts({ profile, modality, services }: Pick<HeroProps, 'profile' | 'modality' | 'services'>) {
    const extras = profile.siteExtras;
    const summary = profile.reviewSummary;
    const facts: HeroFact[] = [];
    if (extras?.yearsExperience) facts.push({ value: <>{extras.yearsExperience}<span>+</span></>, label: 'años de experiencia' });
    if (summary && summary.count > 0) {
        facts.push({
            value: <>{summary.averageStars.toFixed(1)}<IconStarFilled size={22} className="sp-stars__on" aria-hidden /></>,
            label: `valoración · ${summary.count} ${summary.count === 1 ? 'reseña' : 'reseñas'}`,
        });
    }
    if (modality) facts.push({ value: modality.online && modality.inPerson ? 'Online + presencial' : modality.short, label: 'modalidad de atención' });
    if (extras && hasAgendaHealthCoverage(extras.coverage)) facts.push({ value: coverageShort(extras), label: 'convenios' });
    else if (extras?.registryNumber) facts.push({ value: 'Registrada', label: 'Superintendencia de Salud' });
    if (facts.length < 3 && services.length > 0) facts.push({ value: services.length, label: services.length === 1 ? 'tipo de atención' : 'tipos de atención' });
    if (facts.length === 0) return null;
    return (
        <dl className="sp-facts">
            {facts.slice(0, 4).map((fact) => (
                <div key={fact.label} className="sp-fact">
                    <dt className="sp-fact__label">{fact.label}</dt>
                    <dd className="sp-fact__value">{fact.value}</dd>
                </div>
            ))}
        </dl>
    );
}

function Hero(props: HeroProps) {
    const { layout, profile, businessLabel, headline, subheadline, modality, locationLabel, services, whatsappHref, onBook, nextAvailable } = props;
    const coverUrl = resolveAppMediaUrl(profile.coverUrl);
    const avatarUrl = resolveAppMediaUrl(profile.avatarUrl);

    if (layout === 'portfolio') {
        return (
            <section id="inicio" className="sp-hero sp-hero--portfolio">
                <div className="sp-hero__media" aria-hidden>
                    {coverUrl ? (
                        <Image src={coverUrl} alt="" fill priority sizes="100vw" className="sp-hero__cover" />
                    ) : (
                        <div className="sp-hero__mesh" />
                    )}
                    <div className="sp-hero__scrim" />
                </div>
                <div className="sp-container sp-hero__portfolio-inner">
                    <div className="sp-hero__portfolio-top">
                        <Portrait profile={profile} className="sp-hero__badge-portrait" sizes="72px" priority />
                        <HeroMeta profile={profile} businessLabel={businessLabel} locationLabel={locationLabel} />
                    </div>
                    <h1 className="sp-hero__title sp-hero__title--display">{profile.displayName}</h1>
                    {headline ? <p className="sp-hero__headline">{headline}</p> : null}
                    <div className="sp-hero__portfolio-bottom">
                        {subheadline ? <p className="sp-hero__sub">{subheadline}</p> : <span />}
                        <HeroActions whatsappHref={whatsappHref} onBook={onBook} inverted />
                    </div>
                    {modality || nextAvailable ? (
                        <div className="sp-hero__portfolio-modality">
                            {nextAvailable ? <NextAvailablePill next={nextAvailable} inverted /> : null}
                            {modality ? <ModalityChips online={modality.online} inPerson={modality.inPerson} /> : null}
                        </div>
                    ) : null}
                </div>
            </section>
        );
    }

    if (layout === 'studio') {
        return (
            <section id="inicio" className="sp-hero sp-hero--studio">
                <div className="sp-container sp-hero__studio-inner">
                    <Portrait profile={profile} className="sp-hero__studio-avatar" sizes="96px" priority />
                    <HeroMeta profile={profile} businessLabel={businessLabel} locationLabel={locationLabel} />
                    <h1 className="sp-hero__title">{profile.displayName}</h1>
                    {headline ? <p className="sp-hero__headline">{headline}</p> : null}
                    {subheadline ? <p className="sp-hero__sub">{subheadline}</p> : null}
                    <HeroActions whatsappHref={whatsappHref} onBook={onBook} />
                    {nextAvailable ? <NextAvailablePill next={nextAvailable} /> : null}
                    <HeroTrust profile={profile} modality={modality} services={services} />
                </div>
                <div className="sp-container">
                    <div className="sp-hero__panorama">
                        {coverUrl ? (
                            <Image src={coverUrl} alt="" fill sizes="(max-width: 1200px) 100vw, 1200px" className="sp-hero__cover" />
                        ) : (
                            <div className="sp-hero__mesh" aria-hidden />
                        )}
                    </div>
                </div>
            </section>
        );
    }

    // «Agenda»: portada de sitio web — mensaje principal a la izquierda e imagen a sangre a la derecha.
    const heroImage = coverUrl || avatarUrl;
    const statement = headline || profile.displayName;
    const extras = profile.siteExtras;
    const roleLine = [profile.profession || businessLabel, locationLabel].filter(Boolean).join(' · ');
    const mediaBadge = extras?.registryNumber
        ? { icon: <IconShieldCheck size={18} aria-hidden />, title: 'Profesional registrada', text: 'Superintendencia de Salud' }
        : extras?.yearsExperience
            ? { icon: <IconSchool size={18} aria-hidden />, title: `${extras.yearsExperience} años de experiencia`, text: profile.profession || businessLabel }
            : modality
                ? { icon: modality.online && !modality.inPerson ? <IconDeviceLaptop size={18} aria-hidden /> : <IconMapPin size={18} aria-hidden />, title: modality.label, text: services.length > 0 ? 'Reserva online 24/7' : '' }
                : null;
    return (
        <section id="inicio" className="sp-hero sp-hero--web">
            <div className="sp-hero__web">
                <div className="sp-hero__web-copy">
                    <div className="sp-hero__identity">
                        {coverUrl || !heroImage ? (
                            <Portrait profile={profile} className="sp-hero__identity-avatar" sizes="56px" priority />
                        ) : null}
                        <div className="sp-hero__identity-text">
                            {headline ? <p className="sp-hero__identity-name">{profile.displayName}</p> : null}
                            {roleLine ? <p className="sp-hero__identity-role">{roleLine}</p> : null}
                        </div>
                    </div>
                    <h1 className={`sp-hero__statement${statement.length > 70 ? ' sp-hero__statement--long' : ''}${headline ? '' : ' sp-hero__statement--name'}`}>{statement}</h1>
                    {subheadline ? <p className="sp-hero__sub">{subheadline}</p> : null}
                    <HeroActions whatsappHref={whatsappHref} onBook={onBook} />
                    {nextAvailable ? <NextAvailablePill next={nextAvailable} /> : null}
                </div>
                <div className="sp-hero__web-media">
                    <div className="sp-hero__web-frame">
                        {heroImage ? (
                            <Image src={heroImage} alt={coverUrl ? '' : profile.displayName} fill priority sizes="(max-width: 960px) 100vw, 50vw" className="sp-hero__cover" />
                        ) : (
                            <>
                                <div className="sp-hero__mesh" aria-hidden />
                                <span className="sp-hero__web-initials" aria-hidden>{profile.displayName.charAt(0)}</span>
                            </>
                        )}
                    </div>
                    {mediaBadge ? (
                        <div className="sp-hero__web-badge">
                            <span className="sp-hero__web-badge-icon">{mediaBadge.icon}</span>
                            <span className="sp-hero__web-badge-text">
                                <strong>{mediaBadge.title}</strong>
                                {mediaBadge.text ? <span>{mediaBadge.text}</span> : null}
                            </span>
                        </div>
                    ) : null}
                </div>
            </div>
            <div className="sp-container">
                <HeroFacts profile={profile} modality={modality} services={services} />
            </div>
        </section>
    );
}

/* ── Secciones ───────────────────────────────────────────────────────────── */

function ModalitySection({ modality, profile, locationLabel }: { modality: Modality; profile: Profile; locationLabel: string }) {
    const firstLocation = profile.locations[0];
    const placeLine = firstLocation
        ? [firstLocation.addressLine, formatCityRegion(firstLocation.city, firstLocation.region)].filter(Boolean).join(', ')
        : locationLabel;
    const title = modality.online && modality.inPerson
        ? <>Online o presencial, <em>como te acomode</em></>
        : modality.online
            ? <>Atención online, <em>desde donde estés</em></>
            : <>Atención presencial, <em>cara a cara</em></>;

    return (
        <section id="modalidad" className="sp-section sp-section--tight">
            <div className="sp-container">
                <OperatorSiteReveal>
                    <SectionHeading eyebrow="Cómo atiendo" title={title} />
                </OperatorSiteReveal>
                <div className={`sp-modality-grid${modality.online && modality.inPerson ? '' : ' sp-modality-grid--single'}`}>
                    {modality.online ? (
                        <OperatorSiteReveal staggerIndex={0}>
                            <article className="sp-modality-card">
                                <span className="sp-modality-card__icon"><IconDeviceLaptop size={22} aria-hidden /></span>
                                <div>
                                    <h3 className="sp-modality-card__title">Online</h3>
                                    <p className="sp-modality-card__text">
                                        Sesiones por videollamada desde tu casa u oficina. Recibes el enlace al confirmar tu hora.
                                    </p>
                                </div>
                            </article>
                        </OperatorSiteReveal>
                    ) : null}
                    {modality.inPerson ? (
                        <OperatorSiteReveal staggerIndex={1}>
                            <article className="sp-modality-card">
                                <span className="sp-modality-card__icon"><IconMapPin size={22} aria-hidden /></span>
                                <div>
                                    <h3 className="sp-modality-card__title">Presencial</h3>
                                    <p className="sp-modality-card__text">
                                        Sesiones en consulta, cara a cara.
                                        {placeLine ? <><br /><strong>{placeLine}</strong></> : null}
                                        {profile.locations.length > 1 ? ` Y ${profile.locations.length - 1} ${profile.locations.length - 1 === 1 ? 'sede más' : 'sedes más'}.` : ''}
                                    </p>
                                    {placeLine ? (
                                        <a
                                            href={firstLocation?.googleMapsUrl || mapsSearchUrl(placeLine)}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="sp-link"
                                        >
                                            Cómo llegar <IconArrowUpRight size={15} aria-hidden />
                                        </a>
                                    ) : null}
                                </div>
                            </article>
                        </OperatorSiteReveal>
                    ) : null}
                </div>
            </div>
        </section>
    );
}

function AboutSection({ profile, title, text }: { profile: Profile; title?: string; text: string }) {
    const paragraphs = text.split(/\n{2,}|\r\n\r\n/).map((part) => part.trim()).filter(Boolean);
    return (
        <section id="sobre-mi" className="sp-section">
            <div className="sp-container sp-about">
                <OperatorSiteReveal variant="fade-right" className="sp-about__visual">
                    <Portrait profile={profile} className="sp-about__portrait" sizes="(max-width: 960px) 90vw, 440px" />
                </OperatorSiteReveal>
                <OperatorSiteReveal className="sp-about__copy">
                    <p className="sp-eyebrow">Sobre mí</p>
                    <h2 className="sp-heading__title">{title || <>Un espacio pensado <em>para ti</em></>}</h2>
                    <div className="sp-about__text">
                        {paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
                    </div>
                </OperatorSiteReveal>
            </div>
        </section>
    );
}

function CredentialsSection({ extras, profession }: { extras: AgendaSiteExtras; profession: string | null }) {
    const hasCoverage = hasAgendaHealthCoverage(extras.coverage);
    const hasEducation = extras.education.length > 0;
    return (
        <section id="trayectoria" className="sp-section sp-section--tinted">
            <div className="sp-container sp-cred">
                <OperatorSiteReveal className="sp-cred__intro">
                    <p className="sp-eyebrow">Trayectoria</p>
                    <h2 className="sp-heading__title">Formación y <em>credenciales</em></h2>
                    {extras.yearsExperience ? (
                        <p className="sp-heading__lead">
                            {extras.yearsExperience} años de experiencia{profession ? ` como ${profession.toLowerCase()}` : ''}.
                        </p>
                    ) : null}
                    {extras.registryNumber ? (
                        <div className="sp-cred__registry">
                            <span className="sp-cred__registry-icon"><IconShieldCheck size={22} aria-hidden /></span>
                            <div>
                                <p className="sp-cred__registry-title">Registro Superintendencia de Salud</p>
                                <p className="sp-cred__registry-number">N° {extras.registryNumber}</p>
                                <a href={CHILE_HEALTH_REGISTRY_URL} target="_blank" rel="noopener noreferrer" className="sp-link">
                                    Verificar en el registro público <IconArrowUpRight size={15} aria-hidden />
                                </a>
                            </div>
                        </div>
                    ) : null}
                </OperatorSiteReveal>
                <div className="sp-cred__body">
                    {hasEducation ? (
                        <OperatorSiteReveal>
                            <ol className="sp-timeline">
                                {extras.education.map((item, index) => (
                                    <li key={`${item.title}-${index}`} className="sp-timeline__item">
                                        <span className="sp-timeline__year">{item.year || '—'}</span>
                                        <div>
                                            <p className="sp-timeline__title">{item.title}</p>
                                            {item.institution ? <p className="sp-timeline__place">{item.institution}</p> : null}
                                        </div>
                                    </li>
                                ))}
                            </ol>
                        </OperatorSiteReveal>
                    ) : null}
                    {hasCoverage ? (
                        <OperatorSiteReveal staggerIndex={1}>
                            <div className="sp-card sp-coverage">
                                <h3 className="sp-card__title"><IconShieldCheck size={18} aria-hidden /> Convenios y reembolsos</h3>
                                <ul className="sp-coverage__chips">
                                    {extras.coverage.fonasa ? <li>Fonasa</li> : null}
                                    {extras.coverage.isapre && extras.coverage.isapres.length === 0 ? <li>Isapres</li> : null}
                                    {extras.coverage.isapres.map((name) => <li key={name}>{name}</li>)}
                                    {extras.coverage.reimbursement ? <li>Boleta para reembolso</li> : null}
                                </ul>
                                {extras.coverage.note ? <p className="sp-card__note">{extras.coverage.note}</p> : null}
                            </div>
                        </OperatorSiteReveal>
                    ) : null}
                </div>
            </div>
        </section>
    );
}

function GallerySection({ items, ownerName }: { items: AgendaSiteExtras['gallery']; ownerName: string }) {
    const [open, setOpen] = useState<number | null>(null);
    const dialogRef = useRef<HTMLDialogElement>(null);
    const photos = useMemo(
        () => items.map((item) => ({ ...item, src: resolveAppMediaUrl(item.url) })).filter((item): item is typeof item & { src: string } => Boolean(item.src)),
        [items],
    );
    const show = useCallback((index: number) => {
        setOpen(index);
        const dialog = dialogRef.current;
        if (dialog && !dialog.open) dialog.showModal();
    }, []);
    const step = useCallback((delta: number) => {
        setOpen((current) => (current === null ? current : (current + delta + photos.length) % photos.length));
    }, [photos.length]);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'ArrowRight') step(1);
            if (event.key === 'ArrowLeft') step(-1);
        };
        const onClose = () => setOpen(null);
        dialog.addEventListener('keydown', onKey);
        dialog.addEventListener('close', onClose);
        return () => {
            dialog.removeEventListener('keydown', onKey);
            dialog.removeEventListener('close', onClose);
        };
    }, [step]);

    if (photos.length === 0) return null;
    const current = open !== null ? photos[open] : null;
    return (
        <section id="galeria" className="sp-section">
            <div className="sp-container">
                <OperatorSiteReveal>
                    <SectionHeading eyebrow="Galería" title={<>Conoce <em>el espacio</em></>} />
                </OperatorSiteReveal>
                <ul className={`sp-gallery sp-gallery--${Math.min(photos.length, 5)}`}>
                    {photos.map((photo, index) => (
                        <li key={photo.url} className="sp-gallery__item">
                            <button type="button" className="sp-gallery__button" onClick={() => show(index)} aria-label={photo.caption ? `Ver foto: ${photo.caption}` : `Ver foto ${index + 1} de ${photos.length}`}>
                                <Image src={photo.src} alt={photo.caption || `Foto de ${ownerName}`} fill sizes="(max-width: 720px) 100vw, (max-width: 1080px) 50vw, 33vw" className="sp-gallery__img" />
                                {photo.caption ? <span className="sp-gallery__caption">{photo.caption}</span> : null}
                            </button>
                        </li>
                    ))}
                </ul>
            </div>
            <dialog ref={dialogRef} className="sp-lightbox" aria-label="Galería de fotos" onClick={(event) => { if (event.target === event.currentTarget) dialogRef.current?.close(); }}>
                {current ? (
                    <figure className="sp-lightbox__figure">
                        <div className="sp-lightbox__frame">
                            <Image src={current.src} alt={current.caption || `Foto de ${ownerName}`} fill sizes="100vw" className="sp-lightbox__img" />
                        </div>
                        <figcaption className="sp-lightbox__caption">
                            <span>{current.caption}</span>
                            <span className="sp-lightbox__count">{(open ?? 0) + 1} / {photos.length}</span>
                        </figcaption>
                    </figure>
                ) : null}
                <button type="button" className="sp-icon-btn sp-lightbox__close" onClick={() => dialogRef.current?.close()} aria-label="Cerrar galería"><IconX size={20} /></button>
                {photos.length > 1 ? (
                    <>
                        <button type="button" className="sp-icon-btn sp-lightbox__nav sp-lightbox__nav--prev" onClick={() => step(-1)} aria-label="Foto anterior"><IconChevronLeft size={22} /></button>
                        <button type="button" className="sp-icon-btn sp-lightbox__nav sp-lightbox__nav--next" onClick={() => step(1)} aria-label="Foto siguiente"><IconChevronRight size={22} /></button>
                    </>
                ) : null}
            </dialog>
        </section>
    );
}

function HighlightsSection({ title, items }: { title?: string; items: Array<{ title: string; description: string }> }) {
    return (
        <section id="destacados" className="sp-section sp-section--tinted">
            <div className="sp-container">
                <OperatorSiteReveal>
                    <SectionHeading eyebrow="Lo que puedes esperar" title={title || <>Una atención <em>a tu medida</em></>} />
                </OperatorSiteReveal>
                <div className="sp-highlights">
                    {items.map((item, index) => (
                        <OperatorSiteReveal key={`${item.title}-${index}`} staggerIndex={index}>
                            <article className="sp-highlight">
                                <span className="sp-highlight__num">{String(index + 1).padStart(2, '0')}</span>
                                <h3 className="sp-highlight__title">{item.title}</h3>
                                <p className="sp-highlight__text">{item.description}</p>
                            </article>
                        </OperatorSiteReveal>
                    ))}
                </div>
            </div>
        </section>
    );
}

function ServiceCard({ service, onBook, index }: { service: OperatorSiteServiceItem; onBook?: (id: string) => void; index: number }) {
    const price = formatPrice(service.price, service.currency);
    const imageUrl = resolveAppMediaUrl(service.imageUrl ?? null);
    return (
        <OperatorSiteReveal staggerIndex={index % 3}>
            <article className={`sp-service${imageUrl ? ' sp-service--media' : ''}`}>
                {imageUrl ? (
                    <div className="sp-service__media">
                        <Image src={imageUrl} alt="" fill sizes="(max-width: 720px) 100vw, 380px" className="sp-service__img" />
                    </div>
                ) : null}
                <div className="sp-service__body">
                    <div className="sp-service__top">
                        <ModalityChips online={service.isOnline} inPerson={service.isPresential} size="sm" />
                        <span className="sp-service__duration"><IconClock size={14} aria-hidden /> {formatDuration(service.durationMinutes)}</span>
                    </div>
                    <h3 className="sp-service__name">{service.name}</h3>
                    {service.description ? <p className="sp-service__desc">{service.description}</p> : null}
                    <div className="sp-service__foot">
                        <span className="sp-service__price">{price ?? 'Consultar valor'}</span>
                        {onBook ? (
                            <button type="button" className="sp-btn sp-btn--primary sp-btn--sm" onClick={() => onBook(service.id)}>
                                Reservar <IconArrowRight size={16} aria-hidden />
                            </button>
                        ) : null}
                    </div>
                </div>
            </article>
        </OperatorSiteReveal>
    );
}

function OffersBlock({ catalog }: { catalog: OperatorSiteCatalog }) {
    if (catalog.packs.length === 0 && catalog.promotions.length === 0) return null;
    return (
        <div className="sp-offers">
            {catalog.packs.map((pack) => {
                const price = formatPrice(pack.price, pack.currency);
                return (
                    <article key={pack.id} className="sp-offer">
                        <span className="sp-offer__tag">
                            {pack.kind === 'membership' ? `Membresía · ${pack.sessionsCount} sesiones al mes` : `Pack · ${pack.sessionsCount} sesiones`}
                        </span>
                        <h3 className="sp-offer__title">{pack.name}</h3>
                        {pack.description ? <p className="sp-offer__text">{pack.description}</p> : null}
                        <p className="sp-offer__price">
                            {price}
                            {pack.kind === 'membership' ? <span> al mes</span> : null}
                            {pack.kind !== 'membership' && pack.validityDays ? <span> · válido {pack.validityDays} días</span> : null}
                        </p>
                    </article>
                );
            })}
            {catalog.promotions.map((promo) => (
                <article key={promo.id} className="sp-offer sp-offer--promo">
                    <span className="sp-offer__tag">
                        {promo.discountType === 'percent' ? `${Number(promo.discountValue)}% de descuento` : `${formatPrice(promo.discountValue, 'CLP') ?? ''} de descuento`}
                    </span>
                    <h3 className="sp-offer__title">{promo.label}</h3>
                    {promo.description ? <p className="sp-offer__text">{promo.description}</p> : null}
                    {promo.code ? <p className="sp-offer__code">Código <strong>{promo.code}</strong></p> : null}
                </article>
            ))}
        </div>
    );
}

function ServicesSection({
    catalog,
    copy,
    onServiceBook,
    booking,
}: {
    catalog: OperatorSiteCatalog;
    copy: { label: string; title: string; lead: string };
    onServiceBook?: (serviceId: string) => void;
    booking: ReactNode;
}) {
    return (
        <section id={SERVICES_ID} className="sp-section">
            <div className="sp-container">
                <OperatorSiteReveal>
                    <SectionHeading eyebrow={copy.label} title={copy.title} lead={copy.lead} />
                </OperatorSiteReveal>
                {catalog.services.length > 0 ? (
                    <div className="sp-services">
                        {catalog.services.map((service, index) => (
                            <ServiceCard key={service.id} service={service} onBook={onServiceBook} index={index} />
                        ))}
                    </div>
                ) : null}
                <OffersBlock catalog={catalog} />
                {/* El flujo de reserva vive aquí: muestra su modal al elegir un servicio (o la muestra en vistas previas). */}
                <div className="sp-booking-host">{booking}</div>
            </div>
        </section>
    );
}

function ProcessSection({ modality, requiresAdvancePayment }: { modality: Modality | null; requiresAdvancePayment: boolean }) {
    const steps = [
        { title: 'Elige tu servicio', text: 'Revisa duración, valor y modalidad de cada atención.' },
        { title: 'Escoge día y hora', text: 'Ves solo las horas realmente disponibles, en tiempo real.' },
        {
            title: requiresAdvancePayment ? 'Confirma y paga' : 'Recibe tu confirmación',
            text: modality?.online && !modality.inPerson
                ? 'Te llega la confirmación por correo con el enlace de la videollamada.'
                : 'Te llega la confirmación por correo, con un enlace para cambiar la hora si lo necesitas.',
        },
    ];
    return (
        <section className="sp-section sp-section--tight">
            <div className="sp-container">
                <OperatorSiteReveal>
                    <SectionHeading eyebrow="Reserva en línea" title={<>Agendar toma <em>menos de un minuto</em></>} align="center" />
                </OperatorSiteReveal>
                <ol className="sp-steps">
                    {steps.map((step, index) => (
                        <OperatorSiteReveal key={step.title} staggerIndex={index}>
                            <li className="sp-step">
                                <span className="sp-step__num">{index + 1}</span>
                                <h3 className="sp-step__title">{step.title}</h3>
                                <p className="sp-step__text">{step.text}</p>
                            </li>
                        </OperatorSiteReveal>
                    ))}
                </ol>
            </div>
        </section>
    );
}

function ReviewsSection({ profile }: { profile: Profile }) {
    const reviews = (profile.reviews ?? []).filter((review) => review.comment);
    const summary = profile.reviewSummary;
    if (!summary || reviews.length === 0) return null;
    return (
        <section id="resenas" className="sp-section sp-section--tinted">
            <div className="sp-container">
                <OperatorSiteReveal>
                    <SectionHeading
                        eyebrow="Reseñas verificadas"
                        title={<>Lo que dicen <em>quienes ya vinieron</em></>}
                        action={(
                            <div className="sp-rating">
                                <span className="sp-rating__value">{summary.averageStars.toFixed(1)}</span>
                                <span className="sp-rating__meta">
                                    <Stars value={summary.averageStars} />
                                    {summary.count} {summary.count === 1 ? 'reseña' : 'reseñas'}
                                </span>
                            </div>
                        )}
                    />
                </OperatorSiteReveal>
                <div className="sp-reviews">
                    {reviews.slice(0, 6).map((review, index) => (
                        <OperatorSiteReveal key={review.id} staggerIndex={index % 3}>
                            <figure className="sp-review">
                                <Stars value={review.stars} />
                                <blockquote className="sp-review__quote">“{review.comment}”</blockquote>
                                <figcaption className="sp-review__author">
                                    {review.authorLabel}
                                    <span>Cita verificada</span>
                                </figcaption>
                            </figure>
                        </OperatorSiteReveal>
                    ))}
                </div>
            </div>
        </section>
    );
}

function ScheduleCard({ schedule }: { schedule: OperatorSiteSchedule }) {
    const today = new Date().getDay();
    // Lunes primero.
    const days = [...schedule.days].sort((a, b) => ((a.dayOfWeek + 6) % 7) - ((b.dayOfWeek + 6) % 7));
    return (
        <article className="sp-card sp-schedule">
            <h3 className="sp-card__title"><IconClock size={18} aria-hidden /> Horarios</h3>
            {schedule.alwaysOpen ? (
                <p className="sp-card__text">Reservas disponibles todos los días, a cualquier hora.</p>
            ) : (
                <ul className="sp-schedule__list">
                    {days.map((day) => (
                        <li key={day.dayOfWeek} className={`sp-schedule__row${day.dayOfWeek === today ? ' sp-schedule__row--today' : ''}${day.isActive ? '' : ' sp-schedule__row--off'}`}>
                            <span>
                                {day.dayLabel}{day.dayOfWeek === today ? <em> · hoy</em> : null}
                                {operatorSiteDayModalityLabel(schedule.days, day) ? <small className="sp-schedule__modality">{operatorSiteDayModalityLabel(schedule.days, day)}</small> : null}
                            </span>
                            <span>
                                {day.isActive
                                    ? day.breakStart && day.breakEnd
                                        ? `${day.startTime}–${day.breakStart} · ${day.breakEnd}–${day.endTime}`
                                        : `${day.startTime} – ${day.endTime}`
                                    : 'Cerrado'}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
            {schedule.scheduleNote ? <p className="sp-card__note">{schedule.scheduleNote}</p> : null}
        </article>
    );
}

function LocationCard({ profile, locationLabel }: { profile: Profile; locationLabel: string }) {
    const locations = profile.locations;
    const first = locations[0];
    const mapQuery = first
        ? [first.addressLine, first.city, first.region].filter(Boolean).join(', ')
        : locationLabel;
    if (!mapQuery) return null;
    return (
        <article className="sp-card sp-location">
            <div className="sp-location__map">
                <iframe
                    title={`Mapa: ${mapQuery}`}
                    src={`https://www.google.com/maps?q=${encodeURIComponent(mapQuery)}&output=embed`}
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                />
            </div>
            <div className="sp-location__body">
                <h3 className="sp-card__title"><IconMapPin size={18} aria-hidden /> Dónde atiendo</h3>
                {locations.length > 0 ? (
                    <ul className="sp-location__list">
                        {locations.map((loc) => {
                            const area = formatCityRegion(loc.city, loc.region);
                            const query = [loc.addressLine, loc.city, loc.region].filter(Boolean).join(', ');
                            return (
                                <li key={loc.id}>
                                    <div>
                                        <p className="sp-location__name">{loc.name}</p>
                                        <p className="sp-card__text">{[loc.addressLine, area].filter(Boolean).join(', ')}</p>
                                        {loc.notes ? <p className="sp-card__note">{loc.notes}</p> : null}
                                    </div>
                                    <a href={loc.googleMapsUrl || mapsSearchUrl(query)} target="_blank" rel="noopener noreferrer" className="sp-link">
                                        Cómo llegar <IconArrowUpRight size={15} aria-hidden />
                                    </a>
                                </li>
                            );
                        })}
                    </ul>
                ) : (
                    <p className="sp-card__text">{locationLabel}</p>
                )}
            </div>
        </article>
    );
}

/** Qué se paga al reservar: el total o un abono (y qué pasa con él si no llegan). */
function advancePaymentNote(pm: Profile['paymentMethods'], withPolicy = false): string | null {
    if (!pm.requiresAdvancePayment) return null;
    const deposit = pm.deposit;
    const rule = pm.noShowPolicy
        ?? (deposit ? { policy: deposit.noShowPolicy, cancellationHours: deposit.cancellationHours } : null);
    const policyText = withPolicy && rule ? ` ${agendaNoShowPolicySentence(rule.policy, rule.cancellationHours)}` : '';
    if (!deposit || !(deposit.value > 0)) return `Se solicita pago anticipado al reservar.${policyText}`;
    const amount = deposit.type === 'fixed'
        ? `de ${new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(deposit.value)}`
        : `del ${deposit.value}%`;
    return `Para reservar se paga un abono ${amount}; el resto se paga en la cita.${policyText}`;
}

function PaymentsCard({ pm }: { pm: Profile['paymentMethods'] }) {
    const methods = [
        (pm.mpConnected || pm.acceptsMp) ? { icon: <IconCreditCard size={16} aria-hidden />, label: 'Tarjeta con Mercado Pago' } : null,
        (pm.acceptsTransfer || pm.bankTransferData) ? { icon: <IconBuildingBank size={16} aria-hidden />, label: 'Transferencia' } : null,
        pm.paymentLinkUrl ? { icon: <IconLink size={16} aria-hidden />, label: 'Link de pago' } : null,
        pm.acceptsCash ? { icon: <IconCash size={16} aria-hidden />, label: 'Efectivo en la consulta' } : null,
    ].filter(Boolean) as Array<{ icon: ReactNode; label: string }>;
    if (methods.length === 0) return null;
    const advanceNote = advancePaymentNote(pm);
    return (
        <article className="sp-card">
            <h3 className="sp-card__title"><IconCreditCard size={18} aria-hidden /> Medios de pago</h3>
            <ul className="sp-pay-list">
                {methods.map((method) => <li key={method.label}>{method.icon}{method.label}</li>)}
            </ul>
            {advanceNote ? <p className="sp-card__note">{advanceNote}</p> : null}
        </article>
    );
}

function VisitSection({
    schedule,
    showLocation,
    profile,
    locationLabel,
    showPayments,
}: {
    schedule: OperatorSiteSchedule | null;
    showLocation: boolean;
    profile: Profile;
    locationLabel: string;
    showPayments: boolean;
}) {
    const hasSchedule = Boolean(schedule && (schedule.alwaysOpen || schedule.days.some((day) => day.isActive)));
    if (!hasSchedule && !showLocation && !showPayments) return null;
    return (
        <section id="horarios" className="sp-section">
            <div className="sp-container">
                <OperatorSiteReveal>
                    <SectionHeading
                        eyebrow={showLocation ? 'Horarios y ubicación' : 'Horarios'}
                        title={showLocation ? <>Cuándo y <em>dónde</em></> : <>Cuándo <em>atiendo</em></>}
                    />
                </OperatorSiteReveal>
                <div className={`sp-visit${showLocation ? '' : ' sp-visit--no-map'}`}>
                    {showLocation ? (
                        <OperatorSiteReveal className="sp-visit__map" variant="fade-right">
                            <LocationCard profile={profile} locationLabel={locationLabel} />
                        </OperatorSiteReveal>
                    ) : null}
                    <div className="sp-visit__side">
                        {hasSchedule && schedule ? <OperatorSiteReveal><ScheduleCard schedule={schedule} /></OperatorSiteReveal> : null}
                        {showPayments ? <OperatorSiteReveal staggerIndex={1}><PaymentsCard pm={profile.paymentMethods} /></OperatorSiteReveal> : null}
                    </div>
                </div>
            </div>
        </section>
    );
}

function FaqSection({ items }: { items: Array<{ q: string; a: string }> }) {
    if (items.length === 0) return null;
    return (
        <section id="preguntas" className="sp-section sp-section--tight">
            <div className="sp-container sp-faq">
                <OperatorSiteReveal>
                    <SectionHeading eyebrow="Preguntas frecuentes" title={<>Antes de <em>reservar</em></>} />
                </OperatorSiteReveal>
                <div className="sp-faq__list">
                    {items.map((item, index) => (
                        <OperatorSiteReveal key={item.q} staggerIndex={index}>
                            <details className="sp-faq__item">
                                <summary>
                                    {item.q}
                                    <IconChevronDown size={18} aria-hidden />
                                </summary>
                                <p>{item.a}</p>
                            </details>
                        </OperatorSiteReveal>
                    ))}
                </div>
            </div>
        </section>
    );
}

function ContactSection({
    profile,
    socialLinks,
    whatsappHref,
}: {
    profile: Profile;
    socialLinks: OperatorSiteSocialLink[];
    whatsappHref: string | null;
}) {
    const channels = [
        whatsappHref ? { href: whatsappHref, icon: <IconBrandWhatsapp size={20} aria-hidden />, label: 'WhatsApp', value: 'Escríbeme directo', external: true, accent: true } : null,
        profile.publicPhone ? { href: `tel:${profile.publicPhone}`, icon: <IconPhone size={20} aria-hidden />, label: 'Teléfono', value: profile.publicPhone, external: false } : null,
        profile.publicEmail ? { href: `mailto:${profile.publicEmail}`, icon: <IconMail size={20} aria-hidden />, label: 'Correo', value: profile.publicEmail, external: false } : null,
        profile.websiteUrl ? { href: profile.websiteUrl, icon: <IconWorld size={20} aria-hidden />, label: 'Sitio web', value: profile.websiteUrl.replace(/^https?:\/\//, '').replace(/\/$/, ''), external: true } : null,
    ].filter(Boolean) as Array<{ href: string; icon: ReactNode; label: string; value: string; external: boolean; accent?: boolean }>;

    if (channels.length === 0 && socialLinks.length === 0) return null;
    return (
        <section id="contacto" className="sp-section sp-section--tight">
            <div className="sp-container">
                <OperatorSiteReveal>
                    <SectionHeading eyebrow="Contacto" title={<>¿Tienes dudas? <em>Conversemos</em></>} />
                </OperatorSiteReveal>
                <div className="sp-contact">
                    {channels.map((channel, index) => (
                        <OperatorSiteReveal key={channel.label} staggerIndex={index}>
                            <a
                                href={channel.href}
                                className={`sp-contact__item${channel.accent ? ' sp-contact__item--accent' : ''}`}
                                {...(channel.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                            >
                                <span className="sp-contact__icon">{channel.icon}</span>
                                <span className="sp-contact__text">
                                    <span className="sp-contact__label">{channel.label}</span>
                                    <span className="sp-contact__value">{channel.value}</span>
                                </span>
                                <IconArrowUpRight size={18} className="sp-contact__arrow" aria-hidden />
                            </a>
                        </OperatorSiteReveal>
                    ))}
                </div>
                {socialLinks.length > 0 ? (
                    <div className="sp-socials">
                        {socialLinks.map((link) => (
                            <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer" className="sp-social" aria-label={link.label} title={link.label}>
                                {socialIcon(link.kind)}
                            </a>
                        ))}
                    </div>
                ) : null}
            </div>
        </section>
    );
}

function FinalCta({ profile, modality, onBook }: { profile: Profile; modality: Modality | null; onBook: () => void }) {
    return (
        <section className="sp-section sp-section--tight">
            <div className="sp-container">
                <OperatorSiteReveal variant="scale-in">
                    <div className="sp-cta">
                        <div className="sp-cta__glow" aria-hidden />
                        <p className="sp-eyebrow sp-eyebrow--on-accent">{modality ? modality.label : 'Reserva en línea'}</p>
                        <h2 className="sp-cta__title">¿Agendamos <em>tu hora</em>?</h2>
                        <p className="sp-cta__text">Elige el servicio y el horario que te acomoden. La reserva con {profile.displayName} toma menos de un minuto.</p>
                        <button type="button" className="sp-btn sp-btn--invert sp-btn--lg" onClick={onBook}>
                            <IconCalendarEvent size={19} aria-hidden /> Reservar hora
                        </button>
                    </div>
                </OperatorSiteReveal>
            </div>
        </section>
    );
}

function SiteFooter({
    profile,
    items,
    socialLinks,
    brandName,
    brandHref,
}: {
    profile: Profile;
    items: NavItem[];
    socialLinks: OperatorSiteSocialLink[];
    brandName: string;
    brandHref: string;
}) {
    return (
        <footer className="sp-footer">
            <div className="sp-container sp-footer__inner">
                <div className="sp-footer__brand">
                    <Portrait profile={profile} className="sp-footer__avatar" sizes="44px" />
                    <div>
                        <p className="sp-footer__name">{profile.displayName}</p>
                        {profile.profession ? <p className="sp-footer__role">{profile.profession}</p> : null}
                    </div>
                </div>
                <nav className="sp-footer__links" aria-label="Secciones">
                    {items.map((item) => (
                        <button key={item.id} type="button" onClick={() => scrollToSection(item.id)}>{item.label}</button>
                    ))}
                </nav>
                {socialLinks.length > 0 ? (
                    <div className="sp-socials sp-socials--footer">
                        {socialLinks.map((link) => (
                            <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer" className="sp-social" aria-label={link.label}>
                                {socialIcon(link.kind)}
                            </a>
                        ))}
                    </div>
                ) : null}
            </div>
            <div className="sp-container sp-footer__legal">
                <span>© {new Date().getFullYear()} {profile.displayName}</span>
                <a href={brandHref} target="_blank" rel="noopener noreferrer">Reservas con <strong>{brandName}</strong></a>
            </div>
        </footer>
    );
}

function MobileBookBar({ visible, onBook, whatsappHref, modality, nextShortLabel }: { visible: boolean; onBook: () => void; whatsappHref: string | null; modality: Modality | null; nextShortLabel?: string | null }) {
    return (
        <div className={`sp-mobilebar${visible ? ' sp-mobilebar--visible' : ''}`} aria-hidden={!visible}>
            <div className="sp-mobilebar__inner">
                {whatsappHref ? (
                    <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="sp-icon-btn sp-mobilebar__wa" aria-label="WhatsApp" tabIndex={visible ? 0 : -1}>
                        <IconBrandWhatsapp size={20} />
                    </a>
                ) : null}
                <button type="button" className="sp-btn sp-btn--primary sp-btn--block sp-btn--action" onClick={onBook} tabIndex={visible ? 0 : -1}>
                    Reservar hora
                    {nextShortLabel
                        ? <span className="sp-mobilebar__hint">· {nextShortLabel}</span>
                        : modality && !(modality.online && modality.inPerson) ? <span className="sp-mobilebar__hint">· {modality.short}</span> : null}
                    <span className="sp-btn__circle" aria-hidden><IconArrowRight size={20} /></span>
                </button>
            </div>
        </div>
    );
}

/* ── Datos estructurados (schema.org) ─────────────────────────────────────── */

const SCHEMA_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function absoluteMediaUrl(url: string | null | undefined, base: string): string | undefined {
    const resolved = resolveAppMediaUrl(url ?? null);
    if (!resolved) return undefined;
    try {
        return new URL(resolved, base).toString();
    } catch {
        return undefined;
    }
}

function buildStructuredData({
    profile,
    canonicalUrl,
    isHealth,
    description,
    services,
    schedule,
    showLocation,
    socialLinks,
    faq,
}: {
    profile: Profile;
    canonicalUrl: string;
    isHealth: boolean;
    description: string | null;
    services: OperatorSiteServiceItem[];
    schedule: OperatorSiteSchedule | null;
    showLocation: boolean;
    socialLinks: OperatorSiteSocialLink[];
    faq: Array<{ q: string; a: string }>;
}) {
    const location = profile.locations[0];
    const hours = schedule && !schedule.alwaysOpen
        ? schedule.days.filter((day) => day.isActive).flatMap((day) => {
            const dayOfWeek = `https://schema.org/${SCHEMA_DAYS[day.dayOfWeek] ?? 'Monday'}`;
            const ranges = day.breakStart && day.breakEnd
                ? [[day.startTime, day.breakStart], [day.breakEnd, day.endTime]]
                : [[day.startTime, day.endTime]];
            return ranges.map(([opens, closes]) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek, opens, closes }));
        })
        : [];
    const offers = services.map((service) => {
        const price = service.price ? Number(service.price) : NaN;
        return {
            '@type': 'Offer',
            itemOffered: {
                '@type': 'Service',
                name: service.name,
                ...(service.description ? { description: service.description } : {}),
            },
            ...(Number.isFinite(price) && price > 0 ? { price: String(price), priceCurrency: service.currency || 'CLP' } : {}),
            url: canonicalUrl,
        };
    });
    const summary = profile.reviewSummary;
    const business: Record<string, unknown> = {
        '@type': isHealth ? 'MedicalBusiness' : 'ProfessionalService',
        '@id': `${canonicalUrl}#negocio`,
        name: profile.displayName,
        url: canonicalUrl,
        ...(description ? { description: description.slice(0, 300) } : {}),
        ...(absoluteMediaUrl(profile.coverUrl || profile.avatarUrl, canonicalUrl) ? { image: absoluteMediaUrl(profile.coverUrl || profile.avatarUrl, canonicalUrl) } : {}),
        ...(absoluteMediaUrl(profile.avatarUrl, canonicalUrl) ? { logo: absoluteMediaUrl(profile.avatarUrl, canonicalUrl) } : {}),
        ...(profile.publicPhone ? { telephone: profile.publicPhone } : {}),
        ...(profile.publicEmail ? { email: profile.publicEmail } : {}),
        ...(showLocation && (location || profile.city)
            ? {
                address: {
                    '@type': 'PostalAddress',
                    ...(location?.addressLine ? { streetAddress: location.addressLine } : {}),
                    ...((location?.city || profile.city) ? { addressLocality: location?.city || profile.city } : {}),
                    ...((location?.region || profile.region) ? { addressRegion: location?.region || profile.region } : {}),
                    addressCountry: 'CL',
                },
            }
            : { areaServed: { '@type': 'Country', name: 'Chile' } }),
        ...(hours.length > 0 ? { openingHoursSpecification: hours } : {}),
        ...(offers.length > 0 ? { makesOffer: offers } : {}),
        ...(profile.siteExtras && profile.siteExtras.education.length > 0
            ? {
                hasCredential: profile.siteExtras.education.map((item) => ({
                    '@type': 'EducationalOccupationalCredential',
                    name: item.title,
                    ...(item.institution ? { recognizedBy: { '@type': 'Organization', name: item.institution } } : {}),
                })),
            }
            : {}),
        ...(summary && summary.count > 0
            ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: summary.averageStars.toFixed(1), reviewCount: summary.count, bestRating: 5, worstRating: 1 } }
            : {}),
        ...(socialLinks.length > 0 || profile.websiteUrl
            ? { sameAs: [...socialLinks.map((link) => link.href), ...(profile.websiteUrl ? [profile.websiteUrl] : [])] }
            : {}),
        potentialAction: {
            '@type': 'ReserveAction',
            target: { '@type': 'EntryPoint', urlTemplate: canonicalUrl, actionPlatform: ['https://schema.org/DesktopWebPlatform', 'https://schema.org/MobileWebPlatform'] },
        },
    };
    const graph: Array<Record<string, unknown>> = [business];
    if (faq.length > 0) {
        graph.push({
            '@type': 'FAQPage',
            '@id': `${canonicalUrl}#preguntas`,
            mainEntity: faq.map((item) => ({ '@type': 'Question', name: item.q, acceptedAnswer: { '@type': 'Answer', text: item.a } })),
        });
    }
    return { '@context': 'https://schema.org', '@graph': graph };
}

/* ── Sitio ───────────────────────────────────────────────────────────────── */

export function AgendaOperatorSite({
    profile,
    typeLabel: _typeLabel,
    businessLabel,
    socialLinks,
    booking,
    schedule,
    catalog,
    onServiceBook,
    appearance,
    brandName = 'SimpleAgenda',
    brandHref = 'https://simpleagenda.app',
    nextAvailable,
    canonicalUrl,
}: AgendaOperatorSiteProps) {
    const [scrollY, setScrollY] = useState(0);

    useEffect(() => {
        const onScroll = () => setScrollY(window.scrollY);
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    const layout = normalizeOperatorSiteLayout(appearance?.layout ?? DEFAULT_OPERATOR_SITE_LAYOUT);
    const colorMode = normalizeOperatorSiteColorMode(appearance?.colorMode ?? DEFAULT_OPERATOR_SITE_COLOR_MODE);
    const industryGuide = resolveOperatorSiteIndustry(`${businessLabel} ${profile.profession ?? ''}`);
    const catalogFirst = ['beauty', 'fitness', 'education', 'pets'].includes(industryGuide.id);

    const landing = profile.landingPage;
    const sections = landing?.sections;
    const services = catalog?.services ?? [];
    const visibleSocialLinks = sections?.contact === false ? [] : socialLinks;
    const whatsappHref = sections?.contact !== false && profile.publicWhatsapp
        ? `https://wa.me/${profile.publicWhatsapp.replace(/\D/g, '')}`
        : null;

    const modality = resolveModality(profile, services);
    const locationLabel = formatCityRegion(profile.city, profile.region);
    // Una dirección física solo tiene sentido si hay atención presencial.
    const attendsInPerson = profile.servesPresential !== false || services.some((service) => service.isPresential);
    const showLocation = sections?.location !== false
        && attendsInPerson
        && Boolean(profile.locations.length > 0 || locationLabel);
    const aboutText = sections?.about === false ? null : landing?.aboutText || profile.bio;
    const highlights = sections?.highlights === false
        ? []
        : (landing?.highlights ?? []).filter((item) => item.title && item.description);
    const hasSchedule = Boolean(schedule && (schedule.alwaysOpen || schedule.days.some((day) => day.isActive)));
    const pm = profile.paymentMethods;
    const hasPayments = Boolean(pm.mpConnected || pm.acceptsMp || pm.acceptsTransfer || pm.bankTransferData || pm.paymentLinkUrl || pm.acceptsCash);
    const hasContact = sections?.contact !== false && Boolean(
        profile.publicEmail || profile.publicPhone || whatsappHref || profile.websiteUrl || visibleSocialLinks.length > 0,
    );
    const extras = profile.siteExtras ?? null;
    const hasCredentials = Boolean(extras && (extras.education.length > 0 || extras.registryNumber || hasAgendaHealthCoverage(extras.coverage)));
    const galleryItems = sections?.gallery === false ? [] : extras?.gallery ?? [];
    const showReviews = sections?.reviews !== false;
    const hasReviews = showReviews && Boolean(profile.reviewSummary && (profile.reviews ?? []).some((review) => review.comment));
    const customFaqs = landing?.faqs;

    const headline = landing?.heroHeadline || profile.headline || null;
    const subheadline = landing?.heroSubheadline || null;

    // Con un único servicio, «Reservar hora» abre directo la reserva.
    const bookPrimary = () => {
        if (services.length === 1 && onServiceBook) onServiceBook(services[0].id);
        else scrollToSection(SERVICES_ID);
    };

    const faq = useMemo(() => {
        if (sections?.faq === false) return [];
        // Las preguntas propias del profesional van primero; después, las que se arman solas.
        const custom = (customFaqs ?? [])
            .filter((item) => item.question.trim() && item.answer.trim())
            .map((item) => ({ q: item.question.trim(), a: item.answer.trim() }));
        const items: Array<{ q: string; a: string }> = [];
        if (modality) {
            items.push({
                q: '¿La atención es online o presencial?',
                a: modality.online && modality.inPerson
                    ? 'Ambas. Al reservar eliges si prefieres la sesión online, por videollamada, o presencial.'
                    : modality.online
                        ? 'La atención es online, por videollamada. Recibes el enlace al confirmar tu hora.'
                        : `La atención es presencial${profile.locations[0] ? ` en ${profile.locations[0].addressLine}` : locationLabel ? ` en ${locationLabel}` : ''}.`,
            });
        }
        if (services.length > 0) {
            items.push({
                q: '¿Cómo reservo una hora?',
                a: 'Elige un servicio, selecciona el día y la hora que te acomoden y completa tus datos. Recibes la confirmación por correo.',
            });
        }
        if (hasPayments) {
            const methods = [
                (pm.mpConnected || pm.acceptsMp) ? 'tarjeta con Mercado Pago' : null,
                (pm.acceptsTransfer || pm.bankTransferData) ? 'transferencia' : null,
                pm.paymentLinkUrl ? 'link de pago' : null,
                pm.acceptsCash ? 'efectivo en la consulta' : null,
            ].filter(Boolean).join(', ');
            const advanceNote = advancePaymentNote(pm, true);
            items.push({
                q: '¿Cómo puedo pagar?',
                a: `Puedes pagar con ${methods}.${advanceNote ? ` ${advanceNote}` : ''}`,
            });
        }
        if (extras && hasAgendaHealthCoverage(extras.coverage)) {
            const { coverage } = extras;
            items.push({
                q: coverage.fonasa || coverage.isapre ? '¿Atiendes con Fonasa o Isapre?' : '¿Puedo pedir reembolso?',
                a: coverage.fonasa || coverage.isapre
                    ? `Sí. Trabajo con ${describeAgendaHealthCoverage({ ...coverage, reimbursement: false })}.${coverage.reimbursement ? ' Además entrego boleta para que solicites el reembolso.' : ''}${coverage.note ? ` ${coverage.note}.` : ''}`
                    : `Sí. Entrego boleta para que solicites el reembolso en tu Isapre o seguro complementario.${coverage.note ? ` ${coverage.note}.` : ''}`,
            });
        }
        if (services.length > 0) {
            items.push({
                q: '¿Puedo cambiar o cancelar mi hora?',
                a: 'Sí. En el correo de confirmación tienes un enlace para cambiar la hora o cancelar tu reserva.',
            });
        }
        const asked = new Set(custom.map((item) => item.q.toLowerCase()));
        return [...custom, ...items.filter((item) => !asked.has(item.q.toLowerCase()))];
    }, [sections?.faq, customFaqs, modality, services.length, hasPayments, pm, profile.locations, locationLabel, extras]);

    const navItems = useMemo<NavItem[]>(() => [
        aboutText ? { id: 'sobre-mi', label: 'Sobre mí' } : null,
        hasCredentials ? { id: 'trayectoria', label: 'Trayectoria' } : null,
        services.length > 0 ? { id: SERVICES_ID, label: 'Servicios' } : null,
        galleryItems.length > 0 ? { id: 'galeria', label: 'Galería' } : null,
        modality && !hasCredentials && galleryItems.length === 0 ? { id: 'modalidad', label: 'Modalidad' } : null,
        hasReviews ? { id: 'resenas', label: 'Reseñas' } : null,
        hasSchedule || showLocation ? { id: 'horarios', label: showLocation ? 'Ubicación' : 'Horarios' } : null,
        hasContact ? { id: 'contacto', label: 'Contacto' } : null,
    ].filter(Boolean).slice(0, 6) as NavItem[], [aboutText, hasCredentials, services.length, galleryItems.length, modality, hasReviews, hasSchedule, showLocation, hasContact]);

    const structuredData = useMemo(() => (canonicalUrl
        ? buildStructuredData({
            profile,
            canonicalUrl,
            isHealth: industryGuide.id === 'health',
            description: headline || profile.bio || null,
            services,
            schedule: schedule ?? null,
            showLocation,
            socialLinks: visibleSocialLinks,
            faq,
        })
        : null), [canonicalUrl, profile, industryGuide.id, headline, services, schedule, showLocation, visibleSocialLinks, faq]);

    // 'teal' es el valor que guarda el editor cuando el profesional no elige color.
    const operatorAccent = appearance?.accentColor;
    const accentChoice = !operatorAccent || operatorAccent === 'teal' ? undefined : operatorAccent;

    const blocks = {
        about: aboutText ? <AboutSection profile={profile} title={landing?.aboutTitle || undefined} text={aboutText} /> : null,
        credentials: hasCredentials && extras ? <CredentialsSection extras={extras} profession={profile.profession} /> : null,
        gallery: galleryItems.length > 0 ? <GallerySection items={galleryItems} ownerName={profile.displayName} /> : null,
        highlights: highlights.length > 0 ? <HighlightsSection title={landing?.highlightsTitle || undefined} items={highlights} /> : null,
        location: (
            <VisitSection
                schedule={schedule ?? null}
                showLocation={showLocation}
                profile={profile}
                locationLabel={locationLabel}
                showPayments={hasPayments}
            />
        ),
        reviews: showReviews ? <ReviewsSection profile={profile} /> : null,
        faq: <FaqSection items={faq} />,
        contact: hasContact ? <ContactSection profile={profile} socialLinks={visibleSocialLinks} whatsappHref={whatsappHref} /> : null,
    };
    const customOrder = normalizeOperatorSiteSectionOrder(landing?.sectionOrder);
    const servicesBlock = catalog ? (
        <ServicesSection catalog={catalog} copy={industryGuide.services} onServiceBook={onServiceBook} booking={booking} />
    ) : <div className="sp-booking-host">{booking}</div>;

    return (
        <OperatorSiteThemeShell
            slug={profile.slug}
            layout={layout}
            industry={industryGuide.id}
            defaultColorMode={colorMode}
            accentColor={accentChoice}
            accentFallback={AGENDA_SITE_ACCENT}
        >
            <div className="sp-site" data-sp-layout={layout}>
                <SiteNav profile={profile} items={navItems} scrolled={scrollY > 16} onBook={bookPrimary} />

                <Hero
                    layout={layout}
                    profile={profile}
                    businessLabel={businessLabel}
                    headline={headline}
                    subheadline={subheadline}
                    modality={modality}
                    locationLabel={locationLabel}
                    services={services}
                    whatsappHref={whatsappHref}
                    onBook={bookPrimary}
                    onServiceBook={onServiceBook}
                    nextAvailable={nextAvailable}
                />

                <main className="sp-main">
                    {modality ? <ModalitySection modality={modality} profile={profile} locationLabel={locationLabel} /> : null}

                    {customOrder ? (
                        <>
                            {servicesBlock}
                            {services.length > 0 ? <ProcessSection modality={modality} requiresAdvancePayment={pm.requiresAdvancePayment} /> : null}
                            {customOrder.map((key) => (
                                <Fragment key={key}>
                                    {blocks[key]}
                                    {key === 'about' ? blocks.credentials : null}
                                </Fragment>
                            ))}
                            {customOrder.includes('about') ? null : blocks.credentials}
                        </>
                    ) : (
                        <>
                            {!catalogFirst ? blocks.about : null}
                            {!catalogFirst ? blocks.credentials : null}
                            {servicesBlock}
                            {blocks.gallery}
                            {catalogFirst ? blocks.about : null}
                            {catalogFirst ? blocks.credentials : null}
                            {blocks.highlights}
                        </>
                    )}

                    {customOrder ? null : (
                        <>
                            {services.length > 0 ? <ProcessSection modality={modality} requiresAdvancePayment={pm.requiresAdvancePayment} /> : null}
                            {blocks.reviews}
                            {blocks.location}
                            {blocks.faq}
                            {blocks.contact}
                        </>
                    )}
                    <FinalCta profile={profile} modality={modality} onBook={bookPrimary} />
                </main>

                <SiteFooter
                    profile={profile}
                    items={navItems}
                    socialLinks={visibleSocialLinks}
                    brandName={brandName}
                    brandHref={brandHref}
                />

                <MobileBookBar
                    visible={scrollY > 560}
                    onBook={nextAvailable && services.length === 1 ? nextAvailable.onBook : bookPrimary}
                    whatsappHref={whatsappHref}
                    modality={modality}
                    nextShortLabel={services.length === 1 ? nextAvailable?.shortLabel : null}
                />
                {structuredData ? (
                    <JsonLd data={structuredData} />
                ) : null}
            </div>
        </OperatorSiteThemeShell>
    );
}
