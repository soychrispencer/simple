'use client';

import Link from 'next/link';
import { useState, type FormEvent, type ReactNode } from 'react';
import { IconCalendar, IconCalendarPlus, IconChevronDown, IconMapPin, IconPlayerPlay, IconStarFilled } from '@tabler/icons-react';
import { TICKET_EVENT_CATEGORY_OPTIONS, type TicketEventView } from '@simple/types';
import { BrandIcon } from '@simple/ui/brand';
import { MediaImage } from '@simple/ui/content';
import { askEvent } from '@/lib/tickets-public-api';
import { eventStatusLabel, formatEventDate, formatShortDate, plural } from '@/lib/format';
import { FavoriteButton, FollowButton, ShareButton } from './community-buttons';

function videoEmbedUrl(url: string | null | undefined): string | null {
    if (!url) return null;
    try {
        const parsed = new URL(url);
        const host = parsed.hostname.replace(/^www\./, '');
        const id = host === 'youtu.be' ? parsed.pathname.slice(1)
            : host === 'youtube.com' ? parsed.searchParams.get('v') ?? parsed.pathname.split('/').at(-1)
                : host === 'vimeo.com' ? parsed.pathname.split('/').at(-1) : null;
        if (!id || !/^[\w-]+$/.test(id)) return null;
        return host === 'vimeo.com' ? `https://player.vimeo.com/video/${id}` : `https://www.youtube-nocookie.com/embed/${id}?autoplay=1`;
    } catch {
        return null;
    }
}

function Section({ title, children }: { title: string; children: ReactNode }) {
    return <section className="grid grid-cols-[minmax(0,1fr)] gap-3"><h2 className="type-section-title">{title}</h2>{children}</section>;
}

/** El contenido externo (video o mapa) se carga solo cuando la persona lo pide. */
function ClickToLoad({ src, title, label, icon }: { src: string; title: string; label: string; icon: ReactNode }) {
    const [open, setOpen] = useState(false);
    if (open) return <iframe src={src} title={title} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen loading="lazy" referrerPolicy="strict-origin-when-cross-origin" className="aspect-video w-full rounded-(--radius-large) border-0" />;
    return <button type="button" onClick={() => setOpen(true)} className="simple-card flex aspect-video w-full items-center justify-center gap-2 font-semibold">{icon}{label}</button>;
}

function AskCard({ event }: { event: TicketEventView }) {
    const [question, setQuestion] = useState('');
    const [answer, setAnswer] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const contact = event.organizer?.supportEmail || event.organizer?.contactEmail;
    async function ask(e: FormEvent) {
        e.preventDefault();
        setBusy(true);
        setAnswer(null);
        try {
            const res = await askEvent(event.slug, question.trim());
            setAnswer(res.answer ?? `Esa respuesta no está en la información del evento.${contact ? ` Escribe al organizador: ${contact}` : ' Consulta directamente al organizador.'}`);
        } catch (err) {
            setAnswer(err instanceof Error ? err.message : 'No pudimos responder ahora.');
        } finally {
            setBusy(false);
        }
    }
    return (
        <form onSubmit={ask} className="grid gap-3 border-t border-(--border) py-5 first:border-t-0">
            <label className="font-semibold" htmlFor="ask">Haz otra pregunta</label>
            <div className="flex gap-2">
                <input id="ask" required minLength={4} maxLength={400} className="form-input min-w-0 flex-1" placeholder="¿A qué hora abren?" value={question} onChange={(e) => setQuestion(e.target.value)} />
                <button type="submit" disabled={busy} className="simple-chip simple-chip--soft">{busy ? 'Buscando' : 'Preguntar'}</button>
            </div>
            {answer ? <p role="status" className="whitespace-pre-line text-(--fg-muted)">{answer}</p> : null}
        </form>
    );
}

/** Afiche, nombre, fecha y lugar: lo que se mira antes de comprar. */
export function EventHeading({ event }: { event: TicketEventView }) {
    const category = TICKET_EVENT_CATEGORY_OPTIONS.find((c) => c.value === event.categories?.[0])?.label;
    const tags = [
        event.status !== 'published' ? eventStatusLabel(event.status) : null,
        category,
        event.minAge ? `Desde ${event.minAge} años` : null,
        event.modality === 'online' ? 'En línea' : event.modality === 'hybrid' ? 'Presencial y en línea' : null,
        event.settings?.showAttendeeCount && event.ticketsSold > 0 ? `Van ${event.ticketsSold}` : null,
    ].filter(Boolean);
    return (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
            <div className="simple-photo aspect-[4/3] lg:aspect-video">
                {event.coverImageUrl
                    ? <MediaImage src={event.coverImageUrl} alt={`Afiche de ${event.title}`} sizes="(max-width: 1023px) 100vw, 60vw" loading="eager" className="size-full object-cover" />
                    : <div className="grid size-full place-items-center"><BrandIcon appId="simpletickets" size="xl" variant="ghost" /></div>}
            </div>
            <div className="grid gap-4">
                <h1 className="type-public-title text-balance">{event.title}</h1>
                {tags.length ? <div className="flex flex-wrap gap-2">{tags.map((tag) => <span key={tag} className="simple-tag bg-(--surface)!">{tag}</span>)}</div> : null}
                <ul className="simple-card px-5 py-2">
                    <li className="simple-row">
                        <span className="simple-row__icon"><IconCalendar size={20} aria-hidden /></span>
                        <span className="min-w-0 flex-1">
                            <span className="simple-row__title simple-row__title--wrap">{formatEventDate(event.startsAt, event.timezone)}</span>
                            <span className="block text-sm text-(--fg-muted)">Termina el {formatShortDate(event.endsAt, event.timezone)}</span>
                        </span>
                        <a className="simple-round simple-round--muted" aria-label="Agregar al calendario" href={`/api/public/tickets/events/${encodeURIComponent(event.slug)}/calendar.ics`}><IconCalendarPlus size={20} /></a>
                    </li>
                    <li className="simple-row">
                        <span className="simple-row__icon"><IconMapPin size={20} aria-hidden /></span>
                        <span className="min-w-0 flex-1">
                            <span className="simple-row__title simple-row__title--wrap">{event.venueName}</span>
                            <span className="block text-sm text-(--fg-muted)">{event.modality === 'online' ? 'Recibes el enlace al completar tu compra' : addressOf(event)}</span>
                        </span>
                    </li>
                </ul>
                <div className="flex flex-wrap gap-2">
                    <FavoriteButton slug={event.slug} />
                    <ShareButton title={event.title} />
                </div>
            </div>
        </div>
    );
}

function addressOf(event: TicketEventView): string {
    // Hay direcciones que ya traen la comuna.
    const commune = event.venueCommune && !event.venueAddress.toLowerCase().includes(event.venueCommune.toLowerCase()) ? event.venueCommune : null;
    return [event.venueAddress, commune].filter(Boolean).join(', ');
}

/** Todo lo demás que se quiere saber del evento. */
export function EventDetails({ event }: { event: TicketEventView }) {
    const settings = event.settings;
    const organizer = event.organizer;
    const video = videoEmbedUrl(settings?.videoUrl ?? event.videoUrl);
    const place = `${event.venueName}, ${addressOf(event)}`;
    const gallery = (event.galleryImageUrls ?? []).slice(0, 6);
    const contact = organizer?.supportEmail || organizer?.contactEmail;

    return (
        <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-10">
            {event.description ? <Section title="Sobre el evento"><p className="max-w-[68ch] leading-relaxed whitespace-pre-line text-(--fg-secondary)">{event.description}</p></Section> : null}
            {event.otherDates?.length ? (
                <Section title="Otras fechas">
                    <div className="flex flex-wrap gap-2">
                        {event.otherDates.map((date) => <Link key={date.slug} href={`/evento/${encodeURIComponent(date.slug)}`} className="simple-chip">{formatShortDate(date.startsAt, event.timezone)}{date.status === 'sold_out' ? ', agotado' : ''}</Link>)}
                    </div>
                </Section>
            ) : null}
            {video ? <Section title="Video"><ClickToLoad src={video} title={`Video de ${event.title}`} label="Reproducir" icon={<IconPlayerPlay size={20} aria-hidden />} /></Section> : null}
            {gallery.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{gallery.map((src) => <MediaImage key={src} src={src} alt="" loading="lazy" className="aspect-square w-full rounded-(--radius-small) object-cover" />)}</div> : null}
            {settings?.program.length ? (
                <Section title="Programa">
                    <ol className="simple-card px-5 py-2">
                        {settings.program.map((item) => (
                            <li key={item.id} className="simple-row items-start!">
                                {item.time ? <span className="w-16 shrink-0 font-semibold tabular-nums">{item.time}</span> : null}
                                <span className="min-w-0">
                                    <span className="block font-semibold">{item.title}</span>
                                    {item.description ? <span className="block text-sm text-(--fg-muted)">{item.description}</span> : null}
                                </span>
                            </li>
                        ))}
                    </ol>
                </Section>
            ) : null}
            {event.attendeeInfo ? <Section title="Antes de venir"><p className="max-w-[68ch] leading-relaxed whitespace-pre-line text-(--fg-secondary)">{event.attendeeInfo}</p></Section> : null}
            {event.modality !== 'online' ? (
                <Section title="Cómo llegar">
                    <ClickToLoad src={`https://maps.google.com/maps?q=${encodeURIComponent(place)}&z=15&output=embed`} title={`Mapa de ${event.venueName}`} label="Ver mapa" icon={<IconMapPin size={20} aria-hidden />} />
                    <a className="simple-link justify-self-start" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place)}`}>Abrir indicaciones</a>
                </Section>
            ) : null}
            <Section title="Preguntas">
                <div className="simple-card px-6 py-1">
                    {settings?.faqs.map((faq) => (
                        <details key={faq.id} className="simple-faq">
                            <summary>{faq.question}<IconChevronDown size={20} aria-hidden /></summary>
                            <p className="pb-5 whitespace-pre-line text-(--fg-muted)">{faq.answer}</p>
                        </details>
                    ))}
                    <AskCard event={event} />
                </div>
            </Section>
            {organizer ? (
                <Section title="Organiza">
                    <div className="simple-card grid gap-4 p-6">
                        <div className="flex items-center gap-3">
                            <span className="simple-row__icon overflow-hidden">{organizer.logoUrl ? <MediaImage src={organizer.logoUrl} alt="" className="size-full object-cover" /> : organizer.displayName.charAt(0)}</span>
                            <div className="min-w-0 flex-1">
                                <p className="truncate font-semibold">{organizer.displayName}</p>
                                {organizer.rating ? <p className="flex items-center gap-1 text-sm text-(--fg-muted) tabular-nums"><IconStarFilled size={14} aria-hidden />{organizer.rating.average.toFixed(1)}, {plural(organizer.rating.count, 'opinión', 'opiniones')}</p> : null}
                            </div>
                        </div>
                        {organizer.slug ? (
                            <div className="flex flex-wrap gap-2">
                                <FollowButton slug={organizer.slug} />
                                <Link href={`/organizador/${encodeURIComponent(organizer.slug)}`} className="simple-chip simple-chip--soft">Ver sus eventos</Link>
                            </div>
                        ) : null}
                        {contact ? <p className="text-(--fg-muted)">¿Un problema con tu compra? Escribe a <a href={`mailto:${contact}`} className="text-(--fg) underline underline-offset-4">{contact}</a>.</p> : null}
                        {event.refundPolicyText ? <p className="text-(--fg-muted)"><span className="font-semibold text-(--fg)">Cambios y devoluciones.</span> {event.refundPolicyText}</p> : null}
                    </div>
                </Section>
            ) : null}
        </div>
    );
}
