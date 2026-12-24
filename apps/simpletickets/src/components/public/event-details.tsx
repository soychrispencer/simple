'use client';

import { MediaImage } from '@simple/ui/content';
import Link from 'next/link';
import { useState } from 'react';
import { IconCalendar, IconCalendarPlus, IconChevronDown, IconMapPin, IconMessageCircle, IconPlayerPlay, IconStarFilled, IconTicket, IconUsers, IconVideo } from '@tabler/icons-react';
import { TICKET_EVENT_CATEGORY_OPTIONS, type TicketEventView } from '@simple/types';
import { askEvent } from '@/lib/tickets-public-api';
import { eventStatusLabel, formatEventDate, formatShortDate } from '@/lib/format';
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

function Section({ title, children }: { title: string; children: React.ReactNode }) {
    return <section className="tickets-card p-5 sm:p-6"><h2 className="mb-3 text-base font-semibold text-(--fg)">{title}</h2>{children}</section>;
}

/** El contenido externo (video o mapa) se carga solo cuando la persona lo pide. */
function ClickToLoad({ src, title, label, icon }: { src: string; title: string; label: string; icon: React.ReactNode }) {
    const [open, setOpen] = useState(false);
    if (open) return <iframe src={src} title={title} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen loading="lazy" referrerPolicy="strict-origin-when-cross-origin" className="aspect-video w-full rounded-xl border-0" />;
    return <button type="button" onClick={() => setOpen(true)} className="flex aspect-video w-full items-center justify-center gap-2 rounded-xl border border-(--border) bg-(--bg-subtle) text-sm font-semibold text-(--fg) transition hover:border-(--border-strong)">{icon}{label}</button>;
}

function AskCard({ event }: { event: TicketEventView }) {
    const [question, setQuestion] = useState('');
    const [answer, setAnswer] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const contact = event.organizer?.supportEmail || event.organizer?.contactEmail;
    async function ask(e: React.FormEvent) {
        e.preventDefault();
        setBusy(true);
        setAnswer(null);
        try {
            const res = await askEvent(event.slug, question.trim());
            setAnswer(res.answer ?? `Esa respuesta no está en la información del evento.${contact ? ` Escríbele al organizador: ${contact}` : ' Consúltale directamente al organizador.'}`);
        } catch (err) {
            setAnswer(err instanceof Error ? err.message : 'No pudimos responder ahora.');
        } finally {
            setBusy(false);
        }
    }
    return (
        <form onSubmit={ask} className="mt-4 space-y-2 border-t border-(--border) pt-4">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-(--fg)" htmlFor="ask"><IconMessageCircle size={15} />¿Otra duda? Pregunta aquí</label>
            <div className="flex gap-2">
                <input id="ask" required minLength={4} maxLength={400} className="tk-input" placeholder="¿A qué hora abren las puertas?" value={question} onChange={(e) => setQuestion(e.target.value)} />
                <button type="submit" disabled={busy} className="tk-btn-ghost">{busy ? 'Buscando…' : 'Preguntar'}</button>
            </div>
            {answer ? <p role="status" className="tk-panel whitespace-pre-line text-sm text-(--fg-secondary)">{answer}</p> : null}
        </form>
    );
}

export function EventDetails({ event }: { event: TicketEventView }) {
    const settings = event.settings;
    const organizer = event.organizer;
    const category = TICKET_EVENT_CATEGORY_OPTIONS.find((c) => c.value === event.categories?.[0])?.label;
    const video = videoEmbedUrl(settings?.videoUrl ?? event.videoUrl);
    // Hay direcciones que ya traen la comuna.
    const commune = event.venueCommune && !event.venueAddress.toLowerCase().includes(event.venueCommune.toLowerCase()) ? event.venueCommune : null;
    const address = [event.venueAddress, commune].filter(Boolean).join(', ');
    const place = `${event.venueName}, ${address}`;
    const gallery = (event.galleryImageUrls ?? []).slice(0, 6);

    return (
        <div className="min-w-0 space-y-6">
            <div className="overflow-hidden rounded-2xl border border-(--border) bg-(--bg-subtle)">
                {event.coverImageUrl
                    ? <MediaImage src={event.coverImageUrl} alt="" className="aspect-[16/9] w-full object-cover" />
                    : <div className="flex aspect-[16/9] w-full items-center justify-center text-(--fg-muted)"><IconTicket size={48} stroke={1.4} /></div>}
            </div>

            <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                    {event.status !== 'published' ? <span className="tk-chip-accent">{eventStatusLabel(event.status)}</span> : null}
                    {category ? <span className="tk-chip">{category}</span> : null}
                    {event.minAge ? <span className="tk-chip">+{event.minAge} años</span> : null}
                    {event.modality !== 'in_person' ? <span className="tk-chip"><IconVideo size={13} />{event.modality === 'online' ? 'En línea' : 'Presencial y en línea'}</span> : null}
                    {settings?.showAttendeeCount && event.ticketsSold > 0 ? <span className="tk-chip tickets-nums"><IconUsers size={13} />{event.ticketsSold} {event.ticketsSold === 1 ? 'asistente' : 'asistentes'}</span> : null}
                </div>
                <h1 className="type-public-title text-balance text-(--fg)">{event.title}</h1>
                <div className="flex flex-wrap gap-2">
                    <FavoriteButton slug={event.slug} />
                    <ShareButton title={event.title} />
                    <a className="tk-btn-ghost" href={`/api/public/tickets/events/${encodeURIComponent(event.slug)}/calendar.ics`}><IconCalendarPlus size={15} />Agregar al calendario</a>
                </div>
                <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                    <div className="flex items-start gap-2.5 rounded-xl border border-(--border) bg-(--surface) p-3.5">
                        <IconCalendar size={18} className="mt-0.5 shrink-0 text-(--accent-ink)" />
                        <div>
                            <p className="text-sm font-medium text-(--fg)">{formatEventDate(event.startsAt, event.timezone)}</p>
                            <p className="text-xs text-(--fg-muted)">Hasta el {formatShortDate(event.endsAt, event.timezone)}</p>
                        </div>
                    </div>
                    <div className="flex items-start gap-2.5 rounded-xl border border-(--border) bg-(--surface) p-3.5">
                        <IconMapPin size={18} className="mt-0.5 shrink-0 text-(--accent-ink)" />
                        <div className="min-w-0">
                            <p className="text-sm font-medium text-(--fg)">{event.venueName}</p>
                            <p className="text-xs text-(--fg-muted)">{event.modality === 'online' ? 'Recibes el enlace al completar tu compra' : address}</p>
                        </div>
                    </div>
                </div>
            </div>

            {event.otherDates?.length ? (
                <Section title="Otras fechas">
                    <div className="flex flex-wrap gap-2">
                        {event.otherDates.map((d) => (
                            <Link key={d.slug} href={`/evento/${encodeURIComponent(d.slug)}`} className="tk-btn-ghost">
                                {formatShortDate(d.startsAt, event.timezone)}{d.status === 'sold_out' ? ' · Agotado' : ''}
                            </Link>
                        ))}
                    </div>
                </Section>
            ) : null}
            {event.description ? <Section title="Sobre el evento"><p className="max-w-prose whitespace-pre-line text-sm leading-relaxed text-(--fg-secondary)">{event.description}</p></Section> : null}
            {video ? <Section title="Video"><ClickToLoad src={video} title={`Video de ${event.title}`} label="Reproducir video" icon={<IconPlayerPlay size={20} />} /></Section> : null}
            {gallery.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{gallery.map((src) => <MediaImage key={src} src={src} alt="" loading="lazy" className="aspect-square w-full rounded-xl border border-(--border) object-cover" />)}</div> : null}
            {settings?.program.length ? (
                <Section title="Programa">
                    <ol className="space-y-4 border-l border-(--border) pl-4">
                        {settings.program.map((p) => (
                            <li key={p.id}>
                                {p.time ? <p className="tickets-nums text-xs font-semibold text-(--accent-ink)">{p.time}</p> : null}
                                <p className="text-sm font-semibold text-(--fg)">{p.title}</p>
                                {p.description ? <p className="text-sm text-(--fg-secondary)">{p.description}</p> : null}
                            </li>
                        ))}
                    </ol>
                </Section>
            ) : null}
            {event.attendeeInfo ? <Section title="Antes de venir"><p className="max-w-prose whitespace-pre-line text-sm leading-relaxed text-(--fg-secondary)">{event.attendeeInfo}</p></Section> : null}
            {event.modality !== 'online' ? (
                <Section title="Cómo llegar">
                    <ClickToLoad src={`https://maps.google.com/maps?q=${encodeURIComponent(place)}&z=15&output=embed`} title={`Mapa de ${event.venueName}`} label="Ver mapa" icon={<IconMapPin size={20} />} />
                    <a className="mt-3 inline-block text-xs font-semibold text-(--accent-ink) underline" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place)}`}>Abrir indicaciones</a>
                </Section>
            ) : null}
            <Section title="Preguntas frecuentes">
                {settings?.faqs.length ? (
                    <div className="divide-y divide-(--border)">
                        {settings.faqs.map((f) => (
                            <details key={f.id} className="group py-3 first:pt-0">
                                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium text-(--fg)">{f.question}<IconChevronDown size={16} className="shrink-0 transition group-open:rotate-180" /></summary>
                                <p className="mt-2 whitespace-pre-line text-sm text-(--fg-secondary)">{f.answer}</p>
                            </details>
                        ))}
                    </div>
                ) : null}
                <AskCard event={event} />
            </Section>
            {organizer ? (
                <section className="space-y-3 rounded-2xl border border-(--border) bg-(--bg-subtle) p-5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="flex min-w-0 items-center gap-3">
                            {organizer.logoUrl ? <MediaImage src={organizer.logoUrl} alt="" className="h-11 w-11 rounded-xl border border-(--border) object-cover" /> : null}
                            <div className="min-w-0">
                                <p className="text-xs text-(--fg-muted)">Organiza</p>
                                <p className="truncate text-sm font-semibold text-(--fg)">{organizer.displayName}</p>
                                {organizer.rating ? <p className="tickets-nums flex items-center gap-1 text-xs text-(--fg-secondary)"><IconStarFilled size={12} className="text-(--accent-ink)" />{organizer.rating.average.toFixed(1)} · {organizer.rating.count} opiniones</p> : null}
                            </div>
                        </div>
                        {organizer.slug ? (
                            <div className="flex gap-2">
                                <FollowButton slug={organizer.slug} />
                                <Link href={`/organizador/${encodeURIComponent(organizer.slug)}`} className="tk-btn-ghost">Ver sus eventos</Link>
                            </div>
                        ) : null}
                    </div>
                    {organizer.supportEmail || organizer.contactEmail ? <p className="text-xs text-(--fg-muted)">Contacto: {organizer.supportEmail || organizer.contactEmail}</p> : null}
                    {event.refundPolicyText ? <p className="border-t border-(--border) pt-3 text-xs leading-relaxed text-(--fg-muted)"><strong className="text-(--fg-secondary)">Cambios y devoluciones:</strong> {event.refundPolicyText}</p> : null}
                </section>
            ) : null}
        </div>
    );
}
