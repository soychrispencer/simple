'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { IconArrowRight, IconSearch } from '@tabler/icons-react';
import { TICKET_EVENT_CATEGORY_OPTIONS, type TicketEventView } from '@simple/types';
import { MediaImage } from '@simple/ui/content';
import { SimpleTabs } from '@simple/ui/layout';
import { MarketplaceHomeClosing } from '@simple/ui/marketplace';
import { fetchPublicEvents } from '@/lib/tickets-api';
import { formatShortDate, plural } from '@/lib/format';
import { EventGrid, priceFrom } from './event-card';

type When = 'any' | 'today' | 'weekend' | 'month' | 'free';
const WHEN_OPTIONS: Array<{ id: When; label: string }> = [
    { id: 'any', label: 'Todos' }, { id: 'today', label: 'Hoy' }, { id: 'weekend', label: 'Este fin de semana' }, { id: 'month', label: 'Este mes' }, { id: 'free', label: 'Gratis' },
];
const CATEGORIES = [{ value: 'all', label: 'Todo tipo de evento' }, ...TICKET_EVENT_CATEGORY_OPTIONS];

function whenRange(when: When): { from?: string; to?: string } {
    if (when === 'any' || when === 'free') return {};
    const from = new Date();
    const to = new Date();
    if (when === 'month') to.setDate(to.getDate() + 30);
    if (when === 'weekend') {
        // Viernes a domingo; si ya empezó, lo que queda.
        const day = from.getDay();
        if (day >= 1 && day <= 4) {
            from.setDate(from.getDate() + 5 - day);
            from.setHours(0, 0, 0, 0);
        }
        to.setDate(to.getDate() + ((7 - day) % 7));
    }
    to.setHours(23, 59, 59, 999);
    return { from: from.toISOString(), to: to.toISOString() };
}

export function PublicEventsExplorer({ initialEvents }: { initialEvents: TicketEventView[] }) {
    const [events, setEvents] = useState<TicketEventView[]>(initialEvents);
    const [q, setQ] = useState('');
    const [category, setCategory] = useState('all');
    const [when, setWhen] = useState<When>('any');
    const [loading, setLoading] = useState(false);
    const [failed, setFailed] = useState(false);
    const firstRun = useRef(true);
    const results = useRef<HTMLElement>(null);

    useEffect(() => {
        // La primera lista ya viene del servidor.
        if (firstRun.current) {
            firstRun.current = false;
            return;
        }
        let active = true;
        const timer = setTimeout(async () => {
            setLoading(true);
            try {
                const list = await fetchPublicEvents({ q, category, free: when === 'free', ...whenRange(when) });
                if (!active) return;
                setEvents(list);
                setFailed(false);
            } catch {
                if (active) setFailed(true);
            } finally {
                if (active) setLoading(false);
            }
        }, 220);
        return () => { active = false; clearTimeout(timer); };
    }, [q, category, when]);

    const filtered = Boolean(q.trim()) || category !== 'all' || when !== 'any';
    const cover = initialEvents.find((event) => event.coverImageUrl && event.status === 'published') ?? initialEvents.find((event) => event.coverImageUrl);
    const clear = () => { setQ(''); setCategory('all'); setWhen('any'); };

    return (
        <>
            <div className="container-app simple-enter grid grid-cols-[minmax(0,1fr)] gap-4 pt-3 pb-10 lg:gap-6 lg:pt-8 lg:pb-16">
                <h1 className="type-hero-title max-w-[11ch] lg:max-w-none">Entradas sin cargos extra</h1>

                <div className="simple-cover">
                    {cover ? (
                        <div className="simple-cover__slide" data-active>
                            <MediaImage src={cover.coverImageUrl!} alt="" sizes="100vw" loading="eager" className="size-full object-cover" />
                            <Link href={`/evento/${encodeURIComponent(cover.slug)}`} className="simple-cover__ad">
                                <span className="text-sm tabular-nums">{formatShortDate(cover.startsAt, cover.timezone)}, {cover.venueName}</span>
                                <span className="line-clamp-2 max-w-[20ch] text-xl font-semibold tracking-tight lg:text-[2.75rem] lg:leading-none">{cover.title}</span>
                                <span className="text-sm lg:mt-2 lg:text-base">{priceFrom(cover)}</span>
                            </Link>
                        </div>
                    ) : null}
                    <form className="simple-search" role="search" onSubmit={(event) => { event.preventDefault(); results.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>
                        <IconSearch size={20} className="shrink-0" aria-hidden />
                        <input value={q} onChange={(event) => setQ(event.target.value)} placeholder="Evento, artista o lugar" aria-label="Buscar eventos" enterKeyHint="search" autoComplete="off" />
                        <button type="submit" className="simple-search__go" aria-label="Buscar"><IconArrowRight size={22} stroke={2} /></button>
                    </form>
                </div>

                <section id="eventos" ref={results} className="grid scroll-mt-24 grid-cols-[minmax(0,1fr)] gap-4 pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <h2 className="type-section-title" aria-live="polite">{filtered ? (loading ? 'Buscando' : plural(events.length, 'evento')) : 'Próximos eventos'}</h2>
                        <select aria-label="Tipo de evento" className="form-select w-auto! max-w-full" value={category} onChange={(event) => setCategory(event.target.value)}>
                            {CATEGORIES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </select>
                    </div>
                    <SimpleTabs filter bleed label="Cuándo" items={WHEN_OPTIONS} value={when} onChange={setWhen} />
                    {failed ? <p className="simple-notice simple-notice--error">No pudimos buscar. Revisa tu conexión e intenta de nuevo.</p> : null}
                    {events.length > 0 ? <EventGrid events={events} /> : (
                        <div className="simple-card grid justify-items-start gap-2 p-6">
                            <p className="text-xl font-semibold tracking-tight">{filtered ? 'No hay eventos así por ahora' : 'Pronto habrá eventos aquí'}</p>
                            <p className="text-(--fg-muted)">{filtered ? 'Prueba con otra fecha o con otras palabras.' : 'Si organizas uno, puede ser el primero.'}</p>
                            {filtered
                                ? <button type="button" className="simple-chip simple-chip--ink mt-2" onClick={clear}>Ver todos</button>
                                : <Link href="/organizadores" className="simple-chip simple-chip--ink mt-2">Organizar un evento</Link>}
                        </div>
                    )}
                </section>
            </div>

            <MarketplaceHomeClosing
                title="¿Organizas un evento?"
                text="Tu primer evento es gratis. No cobramos comisión por entrada."
                actionLabel="Ver cómo funciona"
                actionHref="/organizadores"
                reasons={[
                    { title: 'El pago llega a ti', text: 'Directo a tu Mercado Pago o a tu cuenta bancaria.' },
                    { title: 'La puerta en tu celular', text: 'Escanea entradas, incluso sin internet.' },
                    { title: 'Cada código sirve una vez', text: 'Nadie entra con una entrada repetida.' },
                ]}
            />
        </>
    );
}
