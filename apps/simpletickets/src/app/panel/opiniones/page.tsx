'use client';

import { useEffect, useState } from 'react';
import { IconStarFilled } from '@tabler/icons-react';
import type { TicketReviewView } from '@simple/types';
import { PanelButton, PanelCard, PanelPageHeader, useToast, PanelAreaField } from '@simple/ui/panel';
import { Empty, messageOf } from '@/components/panel/fields';
import { formatShortDate, plural } from '@/lib/format';
import { fetchReviews, replyReview } from '@/lib/tickets-panel-api';

export default function ReviewsPage() {
    const { toast } = useToast();
    const [reviews, setReviews] = useState<TicketReviewView[] | null>(null);
    useEffect(() => { void fetchReviews().then(setReviews).catch((err) => { setReviews([]); toast(messageOf(err), 'error'); }); }, [toast]);
    const average = reviews?.length ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length : 0;
    return (
        <div className="space-y-5">
            <PanelPageHeader title="Opiniones" description={reviews?.length ? `${average.toFixed(1).replace('.', ',')} de 5 con ${plural(reviews.length, 'opinión', 'opiniones')}` : 'Solo opina quien compró, después del evento.'} />
            {!reviews ? <p className="text-sm text-(--fg-muted)">Cargando…</p> : !reviews.length ? <Empty>Las opiniones llegan cuando termina tu evento. Te aparecen aquí y en tu página.</Empty> : reviews.map((r) => <Review key={r.id} review={r} onReply={(reply) => setReviews((prev) => prev?.map((x) => (x.id === r.id ? { ...x, reply } : x)) ?? null)} />)}
        </div>
    );
}

function Review({ review: r, onReply }: { review: TicketReviewView; onReply: (reply: string | null) => void }) {
    const { toast } = useToast();
    const [draft, setDraft] = useState<string | null>(null);
    async function save() {
        try {
            const reply = (draft ?? '').trim();
            await replyReview(r.id, reply);
            onReply(reply || null);
            setDraft(null);
        } catch (err) {
            toast(messageOf(err), 'error');
        }
    }
    return (
        <PanelCard className="space-y-3">
            <div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{r.authorName}</p><p className="mt-1 text-sm text-(--fg-muted)">{r.eventTitle}, {formatShortDate(r.createdAt)}</p></div><span className="simple-tag"><IconStarFilled size={13} className="text-(--accent)" />{r.rating} de 5</span></div>
            {r.comment ? <p className="whitespace-pre-line text-(--fg-muted)">{r.comment}</p> : null}
            {draft !== null ? <><PanelAreaField label="Tu respuesta, visible para todos" value={draft} onChange={setDraft} /><div className="flex gap-2"><PanelButton variant="accent" size="sm" onClick={() => void save()}>Publicar respuesta</PanelButton><PanelButton size="sm" onClick={() => setDraft(null)}>Cancelar</PanelButton></div></> : <>{r.reply ? <p className="rounded-(--radius-small) bg-(--bg-subtle) p-4 text-(--fg-muted)">{r.reply}</p> : null}<button type="button" className="simple-chip simple-chip--soft" onClick={() => setDraft(r.reply ?? '')}>{r.reply ? 'Editar respuesta' : 'Responder'}</button></>}
        </PanelCard>
    );
}
