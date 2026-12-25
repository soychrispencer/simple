import { IconStarFilled } from '@tabler/icons-react';
import type { TiendaReviewView } from '@simple/types';

/** Opinión de alguien que recibió su pedido. */
export function ReviewCard({ review }: { review: TiendaReviewView }) {
    return (
        <article className="simple-card simple-card--small grid content-start gap-2 p-5">
            <div className="flex items-center justify-between gap-3">
                <h3 className="truncate font-semibold">{review.buyerName}</h3>
                <span className="inline-flex shrink-0 items-center gap-1 font-semibold" aria-label={`${review.rating} de 5`}>
                    <IconStarFilled size={16} aria-hidden /> {review.rating}
                </span>
            </div>
            {review.comment ? <p className="text-(--fg-secondary)">{review.comment}</p> : null}
            {review.sellerReply ? <p className="text-sm text-(--fg-muted)">La tienda respondió: {review.sellerReply}</p> : null}
        </article>
    );
}
