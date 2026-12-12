import type { ReactNode } from 'react';

/** Métrica destacada: etiqueta, valor grande y una pista. `onClick` la vuelve filtro. */
export function StatTile({ label, value, hint, icon, tone = 'default', active = false, onClick }: {
    label: string;
    value: ReactNode;
    hint?: ReactNode;
    icon?: ReactNode;
    tone?: 'default' | 'accent' | 'warning';
    active?: boolean;
    onClick?: () => void;
}) {
    const content = (
        <>
            <span className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-medium" style={{ color: 'var(--fg-secondary)' }}>{label}</span>
                {icon ? <span className="rp-stat-icon" data-tone={tone}>{icon}</span> : null}
            </span>
            <span className="rp-stat-value mt-3 block">{value}</span>
            {hint ? <span className="mt-1 block text-xs" style={{ color: 'var(--fg-muted)' }}>{hint}</span> : null}
        </>
    );
    if (onClick) {
        return (
            <button type="button" onClick={onClick} aria-pressed={active} className="rp-stat rp-stat-interactive text-left" data-active={active}>
                {content}
            </button>
        );
    }
    return <div className="rp-stat">{content}</div>;
}
