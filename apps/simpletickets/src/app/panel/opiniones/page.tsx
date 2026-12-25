'use client';

import { useEffect, useState } from 'react';
import type { TicketReviewView } from '@simple/types';
import { PanelPageHeader, PanelReviews, useToast } from '@simple/ui/panel';
import { messageOf } from '@/components/panel/fields';
import { formatShortDate } from '@/lib/format';
import { fetchReviews, replyReview } from '@/lib/tickets-panel-api';

export default function ReviewsPage() {
    const { toast } = useToast();
    const [reviews, setReviews] = useState<TicketReviewView[] | null>(null);
    useEffect(() => { void fetchReviews().then(setReviews).catch((err) => { setReviews([]); toast(messageOf(err), 'error'); }); }, [toast]);

    async function reply(id: string, text: string) {
        try {
            await replyReview(id, text);
            setReviews((prev) => prev?.map((item) => (item.id === id ? { ...item, reply: text || null } : item)) ?? null);
        } catch (err) {
            toast(messageOf(err), 'error');
            throw err;
        }
    }

    return (
        <div>
            <PanelPageHeader title="Opiniones" />
            <PanelReviews
                reviews={reviews?.map((item) => ({ id: item.id, rating: item.rating, name: item.authorName, about: item.eventTitle, when: formatShortDate(item.createdAt), comment: item.comment, reply: item.reply })) ?? null}
                empty={{ title: 'Aún no hay opiniones', description: 'Llegan cuando termina tu evento, y solo opina quien compró.' }}
                onReply={reply}
            />
        </div>
    );
}
