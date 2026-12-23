'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { IconArrowUp } from '@tabler/icons-react';
import { PanelButton, PanelNotice } from '@simple/ui/panel';
import { AiSources } from '@/components/ai/ai-sources';
import { aiApi, type AiAnswer } from '@/lib/ai-api';
import type { RestoAiUsage } from '@/lib/inventory-api';
import type { RestoLocation } from '@/lib/resto-api';

const EXAMPLES = ['¿Cómo me fue esta semana frente a la anterior?', '¿A qué hora vendo más?', '¿Qué dicen mis clientes?', '¿Qué platos dejan más?'];
type Turn = { question: string; answer: AiAnswer | null; error: string | null };

/** Preguntas en español sobre los datos del local. Cada respuesta muestra de dónde salió. */
export function AskView({ location }: { location: RestoLocation }) {
    const [usage, setUsage] = useState<RestoAiUsage | null>(null);
    const [turns, setTurns] = useState<Turn[]>([]);
    const [question, setQuestion] = useState('');
    const [busy, setBusy] = useState(false);
    const end = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (busy) return;
        let cancelled = false;
        void aiApi.usage(location.id).then((result) => { if (!cancelled && result.ok) setUsage(result.data); });
        return () => { cancelled = true; };
    }, [location.id, busy]);
    useEffect(() => { if (turns.length > 0) void end.current?.scrollIntoView({ block: 'nearest' }); }, [turns]);

    async function ask(text: string) {
        const asked = text.trim();
        if (asked.length < 3 || busy) return;
        const previous = turns.flatMap((turn) => (turn.answer ? [{ question: turn.question, answer: turn.answer.answer }] : [])).slice(-3);
        setBusy(true);
        setQuestion('');
        setTurns((current) => [...current, { question: asked, answer: null, error: null }]);
        const result = await aiApi.ask(location.id, asked, previous);
        setBusy(false);
        setTurns((current) => current.map((turn, index) => (index === current.length - 1 ? { ...turn, answer: result.ok ? result.data : null, error: result.ok ? null : result.error.message } : turn)));
    }
    if (usage && !usage.available) return <PanelNotice tone="neutral" className="mt-6">La asistencia con IA está apagada en este local.</PanelNotice>;
    return (
        <div className="mx-auto mt-8 grid w-full max-w-3xl grid-cols-1 gap-6">
            {turns.length === 0 ? (
                <div>
                    <h2 className="font-display text-xl font-semibold tracking-tight">Pregúntale a tu negocio</h2>
                    <p className="mt-1 text-sm text-fg-secondary">Responde con tus ventas, platos, inventario, opiniones, reservas y clientes, y te muestra los datos que usó.</p>
                    <div className="mt-5 flex flex-wrap gap-2">{EXAMPLES.map((example) => <button key={example} type="button" className="rt-chip" onClick={() => void ask(example)}>{example}</button>)}</div>
                </div>
            ) : (
                <ol className="grid grid-cols-1 gap-8" aria-live="polite">
                    {turns.map((turn, index) => (
                        <li key={index} className="grid min-w-0 grid-cols-1 gap-3">
                            <h2 className="text-base font-semibold tracking-tight">{turn.question}</h2>
                            {turn.answer ? <><p className="whitespace-pre-wrap text-[15px] leading-relaxed">{turn.answer.answer}</p><AiSources sources={turn.answer.sources} unverified={turn.answer.unverified} /></> : turn.error ? <PanelNotice tone="error">{turn.error}</PanelNotice> : <p className="text-sm text-fg-muted">Revisando tus datos…</p>}
                        </li>
                    ))}
                </ol>
            )}
            <div ref={end} />
            <form className="flex items-center gap-2" onSubmit={(event: FormEvent) => { event.preventDefault(); void ask(question); }}>
                <input className="form-input h-12 min-w-0 flex-1" value={question} maxLength={400} placeholder="Escribe tu pregunta" aria-label="Tu pregunta" onChange={(event) => setQuestion(event.target.value)} />
                <PanelButton type="submit" variant="primary" className="size-12 shrink-0 p-0!" ariaLabel="Preguntar" loading={busy} disabled={question.trim().length < 3}><IconArrowUp size={20} /></PanelButton>
            </form>
            {usage ? <p className="text-[13px] text-fg-muted">Cada pregunta cuenta como dos usos. Llevas {usage.usedThisMonth} de {usage.monthlyLimit} este mes.</p> : null}
        </div>
    );
}
