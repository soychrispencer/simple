'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { PanelButton, PanelPageHeader } from '@simple/ui/panel';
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
    const [drafts, setDrafts] = useState<Record<string, string>>({});
    const [loading, setLoading] = useState(true);

    const load = useCallback(async () => {
        const res = await tiendasFetch<{ questions: QuestionRow[] }>('/api/tiendas/panel/questions');
        if (res.ok && res.data) setQuestions(res.data.questions);
        setLoading(false);
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const handleReply = async (id: string) => {
        const answer = (drafts[id] ?? '').trim();
        if (!answer) return;
        const res = await tiendasFetch(`/api/tiendas/panel/questions/${id}/answer`, {
            method: 'POST',
            body: JSON.stringify({ answer }),
        });
        if (res.ok) void load();
    };

    return (
        <div className="space-y-4">
            <PanelPageHeader
                title="Preguntas de compradores"
                description="Responder rápido aumenta la confianza y la conversión de tu tienda."
            />

            {loading ? (
                <div className="rounded-2xl border border-(--border) bg-(--surface) p-8 text-sm text-(--fg-muted)">Cargando…</div>
            ) : questions.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-(--border) bg-(--surface) p-10 text-center text-sm text-(--fg-muted)">
                    No tienes preguntas registradas por ahora.
                </div>
            ) : (
                <div className="space-y-3">
                    {questions.map((q) => (
                        <div key={q.id} className="rounded-2xl border border-(--border) bg-(--surface) p-5 text-xs">
                            <div className="mb-1 flex items-center justify-between text-(--fg-muted)">
                                <Link href={`/producto/${q.productSlug}`} className="font-semibold text-(--accent-ink) hover:underline">
                                    {q.productTitle}
                                </Link>
                                <span>{q.authorName}</span>
                            </div>
                            <p className="text-sm font-semibold text-(--fg)">{q.question}</p>
                            {q.answer ? (
                                <p className="mt-2 border-l-2 border-(--accent) pl-3 text-(--fg-muted)">Respuesta: {q.answer}</p>
                            ) : (
                                <div className="mt-3 flex gap-2">
                                    <input
                                        type="text"
                                        value={drafts[q.id] ?? ''}
                                        onChange={(e) => setDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))}
                                        placeholder="Escribe tu respuesta…"
                                        className="h-9 flex-1 rounded-xl border border-(--border) bg-(--bg) px-3"
                                    />
                                    <PanelButton type="button" variant="primary" onClick={() => void handleReply(q.id)} className="h-9 px-4 text-xs">
                                        Responder
                                    </PanelButton>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
