import type { ReactNode } from 'react';

/** Métrica: valor grande, qué es y una pista. `onClick` la vuelve filtro. */
export function StatTile({ label, value, hint, active = false, onClick }: { label: string; value: ReactNode; hint?: ReactNode; active?: boolean; onClick?: () => void }) {
    const content = (
        <>
            <span className="simple-stat__value block">{value}</span>
            <span className="simple-stat__label mt-1 block">{label}</span>
            {hint ? <span className="mt-1 block text-sm text-(--fg-muted)">{hint}</span> : null}
        </>
    );
    if (onClick) return <button type="button" onClick={onClick} aria-pressed={active} className="simple-option block! rounded-[1.75rem]! p-5!">{content}</button>;
    return <div className="simple-stat gap-0">{content}</div>;
}
