import type { ReactNode } from 'react';

/** Métrica: valor grande, qué es y una pista. `onClick` la vuelve filtro. */
export function StatTile({ label, value, hint, active = false, onClick }: { label: string; value: ReactNode; hint?: ReactNode; active?: boolean; onClick?: () => void }) {
    const content = (
        <>
            <span className="block text-2xl font-semibold tabular-nums">{value}</span>
            <span className="mt-1 block text-sm text-(--fg-muted)">{label}</span>
            {hint ? <span className="mt-1 block text-sm text-(--fg-muted)">{hint}</span> : null}
        </>
    );
    if (onClick) return <button type="button" onClick={onClick} aria-pressed={active} className="simple-option block! rounded-(--radius-small)! p-4!">{content}</button>;
    return <div className="simple-card simple-card--small p-4">{content}</div>;
}
