'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { SimpleLoading } from '@simple/ui/layout';
import { PanelEmptyState, PanelNotice, PanelPageHeader } from '@simple/ui/panel';
import { ReplyForm } from '@/components/panel/reply-form';
import { tiendasFetch } from '@/lib/tiendas-api';

type QuestionRow = {
    id: string;
    productId: string;
    productTitle: string;
    productSlug: string;
    authorName: string;
    question: string;
    answer: string | null;
    createdAt: string;
};

export default function SellerQuestionsPage() {
    const [questions, setQuestions] = useState<QuestionRow[]>([]);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);

    const load = useCallback(async () => {
        const res = await tiendasFetch<{ questions: QuestionRow[] }>('/api/tiendas/panel/questions');
        if (res.ok && res.data) setQuestions(res.data.questions);
        setLoading(false);
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const handleReply = async (id: string, answer: string) => {
        setError('');
        const res = await tiendasFetch(`/api/tiendas/panel/questions/${id}/answer`, {
            method: 'POST',
            body: JSON.stringify({ answer }),
        });
        if (res.ok) await load();
        else setError(res.error || 'No pudimos enviar tu respuesta.');
    };

    const waiting = questions.filter((item) => !item.answer).length;

    return (
        <div className="grid gap-4">
            <PanelPageHeader title="Preguntas" description={waiting > 0 ? `${waiting} sin responder` : 'Lo que te preguntan antes de comprar.'} />
            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}

            {loading ? <SimpleLoading /> : questions.length === 0 ? (
                <PanelEmptyState title="Sin preguntas" description="Cuando alguien pregunte por un producto, le respondes aquí." />
            ) : (
                <ul className="grid gap-3">
                    {[...questions].sort((a, b) => Number(Boolean(a.answer)) - Number(Boolean(b.answer))).map((item) => (
                        <li key={item.id} className="simple-card grid gap-3 p-5">
                            <div>
                                <p className="text-lg leading-snug font-semibold tracking-tight">{item.question}</p>
                                <p className="mt-1 text-sm text-(--fg-muted)">{item.authorName}, sobre <Link href={`/producto/${item.productSlug}`} className="underline underline-offset-4">{item.productTitle}</Link></p>
                            </div>
                            {item.answer
                                ? <p className="text-(--fg-secondary)">{item.answer}</p>
                                : <ReplyForm label="Tu respuesta" onSend={(text) => handleReply(item.id, text)} />}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
