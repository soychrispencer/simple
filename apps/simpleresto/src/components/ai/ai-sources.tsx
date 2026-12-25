import { IconAlertTriangle, IconChevronDown } from '@tabler/icons-react';
import type { AiSource } from '@/lib/ai-api';

/** De dónde salió una respuesta: los datos exactos que usó, y un aviso si escribió una cifra que no está en ellos. */
export function AiSources({ sources, unverified }: { sources: AiSource[]; unverified: string[] }) {
    return (
        <div className="grid min-w-0 grid-cols-1 gap-3">
            {unverified.length > 0 ? <p className="flex items-start gap-2 text-sm text-fg-secondary"><IconAlertTriangle size={16} stroke={1.8} className="mt-0.5 shrink-0 text-(--state-warn-mark)" /> <span>No encontramos {unverified.length === 1 ? 'esta cifra' : 'estas cifras'} en tus datos: {unverified.map((value) => (/^\d{5,}$/.test(value) ? Number(value).toLocaleString('es-CL') : value)).join(', ')}. Compruébala antes de usarla.</span></p> : null}
            {sources.map((source, index) => (
                <details key={index} className="ra-source group">
                    <summary><span className="min-w-0 truncate"><strong className="font-semibold">{source.title}</strong>, {source.period}</span><IconChevronDown size={16} stroke={1.8} className="ml-auto shrink-0 transition-transform group-open:rotate-180" /></summary>
                    <ul className="mt-3 grid max-h-64 gap-1.5 overflow-y-auto text-sm text-fg-secondary tabular-nums">{source.facts.map((fact, line) => <li key={line}>{fact}</li>)}</ul>
                </details>
            ))}
        </div>
    );
}
