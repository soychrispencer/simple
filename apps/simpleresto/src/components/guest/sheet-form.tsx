import type { FormEvent, ReactNode } from 'react';
import { IconAlertTriangle, IconArrowLeft } from '@tabler/icons-react';
import { useT } from '@/lib/i18n';

/** Paso de una hoja inferior: contenido con scroll y acciones siempre a la vista. */
export function SheetForm({ title, subtitle, onBack, onSubmit, footer, children }: { title: string; subtitle?: ReactNode; onBack?: () => void; onSubmit: (event: FormEvent) => void; footer: ReactNode; children: ReactNode }) {
    const t = useT();
    return (
        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-7">
                {onBack ? (
                    <button type="button" onClick={onBack} className="-ml-1 mb-2 inline-flex h-9 items-center gap-1.5 text-sm font-medium text-fg-secondary">
                        <IconArrowLeft size={18} stroke={1.8} aria-hidden /> {t('Volver')}
                    </button>
                ) : null}
                <h2 className="pr-12 font-display text-2xl font-semibold tracking-tight">{title}</h2>
                {subtitle ? <p className="mt-1 text-sm text-fg-secondary">{subtitle}</p> : null}
                {children}
            </div>
            <div className="rm-sheet-footer flex-col items-stretch!">{footer}</div>
        </form>
    );
}

export function SheetAlert({ children }: { children: ReactNode }) {
    if (!children) return null;
    return (
        <p role="alert" className="flex items-start gap-2 text-sm font-medium text-(--color-error)">
            <IconAlertTriangle size={18} stroke={1.8} className="shrink-0" aria-hidden /> {children}
        </p>
    );
}

export function SheetRow({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
    return (
        <div className="flex items-baseline justify-between gap-4">
            <span className={strong ? 'text-sm font-semibold' : 'text-sm text-fg-secondary'}>{label}</span>
            <span className={strong ? 'text-lg font-semibold tabular-nums' : 'text-sm tabular-nums'}>{value}</span>
        </div>
    );
}
