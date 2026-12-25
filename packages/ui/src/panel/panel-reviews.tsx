'use client';

import { useState, type ReactNode } from 'react';
import { IconStarFilled } from '@tabler/icons-react';
import { SimpleLoading } from '../layout/simple-action.js';
import { SimpleTabs } from '../layout/simple-tabs.js';
import { PanelButton } from './panel-button.js';
import { PanelCard } from './panel-card.js';
import { PanelEmptyState } from './panel-display.js';
import { PanelHomeMain, PanelHomeSide } from './panel-home.js';

export type PanelReview = {
    id: string;
    rating: number;
    name: string;
    /** De qué opina: el evento, el pedido, la serenata. */
    about?: string;
    when?: string;
    comment?: string | null;
    reply?: string | null;
    /** Ya no espera nada de ti. Sin este dato, cuenta como lista la que tiene respuesta. */
    done?: boolean;
};

const average = (reviews: PanelReview[]) => reviews.reduce((sum, item) => sum + item.rating, 0) / reviews.length;

/** Opiniones, iguales en todas las apps: lo que dijeron, tu respuesta y el promedio al costado. */
export function PanelReviews({ reviews, empty, onReply, onDone, summary }: {
    /** Sin cargar todavía: `null`. */
    reviews: PanelReview[] | null;
    empty: { title: string; description: string; action?: ReactNode };
    /** Si se puede responder en público. Vacío borra la respuesta. */
    onReply?: (id: string, text: string) => Promise<void>;
    /** Donde no se responde, se marca como revisada. */
    onDone?: (id: string) => Promise<void> | void;
    /** Totales del servidor, si la lista viene recortada. */
    summary?: { average: number; count: number };
}) {
    const [filter, setFilter] = useState<'all' | 'pending'>('all');
    if (!reviews) return <div className="flex justify-center py-16"><SimpleLoading label="Cargando opiniones" /></div>;
    if (reviews.length === 0) return <PanelCard><PanelEmptyState title={empty.title} description={empty.description} action={empty.action} /></PanelCard>;

    const canAct = Boolean(onReply || onDone);
    const isDone = (item: PanelReview) => item.done ?? Boolean(item.reply);
    const pending = reviews.filter((item) => !isDone(item));
    const shown = filter === 'pending' ? pending : reviews;
    const total = summary?.count ?? reviews.length;

    return (
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-3 lg:items-start">
            <PanelHomeMain>
                {canAct ? (
                    <SimpleTabs
                        filter
                        label="Qué opiniones ver"
                        value={filter}
                        onChange={setFilter}
                        items={[{ id: 'all', label: 'Todas' }, { id: 'pending', label: onReply ? 'Por responder' : 'Por revisar', count: pending.length || null }]}
                    />
                ) : null}
                {shown.length === 0
                    ? <PanelCard><PanelEmptyState title="Estás al día" description="No queda ninguna opinión pendiente." /></PanelCard>
                    : shown.map((item) => <ReviewCard key={item.id} review={item} done={isDone(item)} onReply={onReply} onDone={onDone} />)}
            </PanelHomeMain>
            <PanelHomeSide>
                <section className="simple-card simple-card--signal p-5" aria-label="Promedio">
                    <p className="font-semibold">Promedio</p>
                    <p className="mt-2 flex items-center gap-2 text-[2.5rem] leading-none font-semibold tracking-tighter tabular-nums lg:text-[2.75rem]">
                        {(summary?.average ?? average(reviews)).toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                        <IconStarFilled size={32} aria-hidden />
                    </p>
                    <p className="mt-3 text-sm">De 5, con {total} {total === 1 ? 'opinión' : 'opiniones'}</p>
                </section>
                {reviews.length > 2 ? (
                    <section className="simple-card p-5" aria-label="Cuántas de cada nota">
                        <ul className="grid gap-3">
                            {[5, 4, 3, 2, 1].map((stars) => {
                                const count = reviews.filter((item) => Math.round(item.rating) === stars).length;
                                return (
                                    <li key={stars} className="flex items-center gap-3 text-sm tabular-nums">
                                        <span className="w-3 font-semibold">{stars}</span>
                                        <progress className="simple-progress min-w-0 flex-1" value={count} max={reviews.length} aria-label={`${count} con ${stars}`} />
                                        <span className="w-6 text-right text-(--fg-muted)">{count}</span>
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                ) : null}
            </PanelHomeSide>
        </div>
    );
}

function ReviewCard({ review, done, onReply, onDone }: { review: PanelReview; done: boolean } & Pick<Parameters<typeof PanelReviews>[0], 'onReply' | 'onDone'>) {
    const [draft, setDraft] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    async function run(task: () => Promise<void> | void) {
        setBusy(true);
        try {
            await task();
            setDraft(null);
        } catch {
            // La app ya avisó del error; lo escrito se conserva.
        } finally {
            setBusy(false);
        }
    }

    return (
        <article className="simple-card grid gap-3 p-5">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="truncate font-semibold">{review.name}</p>
                    <p className="text-sm text-(--fg-muted)">{[review.about, review.when].filter(Boolean).join(', ')}</p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 text-lg font-semibold tabular-nums" aria-label={`${review.rating} de 5`}><IconStarFilled size={18} aria-hidden /> {review.rating}</span>
            </div>
            {review.comment ? <p className="whitespace-pre-line">{review.comment}</p> : <p className="text-(--fg-muted)">Sin comentario</p>}
            {review.reply && draft === null ? <p className="rounded-(--radius-small) bg-(--bg-subtle) p-4 text-(--fg-secondary)"><span className="font-semibold">Tu respuesta:</span> {review.reply}</p> : null}
            {draft !== null && onReply ? (
                <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); void run(() => onReply(review.id, draft.trim())); }}>
                    <textarea autoFocus className="form-textarea min-h-24" aria-label={`Tu respuesta a ${review.name}`} placeholder="La verán todos" value={draft} onChange={(event) => setDraft(event.target.value)} />
                    <div className="flex gap-2">
                        <PanelButton type="submit" variant="primary" loading={busy} disabled={!draft.trim() && !review.reply}>Publicar respuesta</PanelButton>
                        <PanelButton type="button" variant="secondary" disabled={busy} onClick={() => setDraft(null)}>Cancelar</PanelButton>
                    </div>
                </form>
            ) : onReply ? (
                <button type="button" className="simple-chip simple-chip--soft justify-self-start" onClick={() => setDraft(review.reply ?? '')}>{review.reply ? 'Editar respuesta' : 'Responder'}</button>
            ) : onDone && !done ? (
                <button type="button" className="simple-chip simple-chip--soft justify-self-start" disabled={busy} onClick={() => void run(() => onDone(review.id))}>Marcar revisada</button>
            ) : null}
        </article>
    );
}
