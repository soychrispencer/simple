import type { ReactNode } from 'react';

/** Sección de ajustes en dos columnas: qué es y por qué a la izquierda, controles a la derecha. */
export function SettingsSection({ id, title, description, badge, children }: {
    id?: string;
    title: string;
    description?: ReactNode;
    badge?: ReactNode;
    children: ReactNode;
}) {
    return (
        <section id={id} className="rp-settings-section grid scroll-mt-6 gap-5 py-8 lg:grid-cols-[minmax(0,280px)_minmax(0,1fr)] lg:gap-10">
            <div>
                <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold tracking-tight">{title}{badge}</h2>
                {description ? <p className="mt-1.5 text-sm leading-relaxed" style={{ color: 'var(--fg-secondary)' }}>{description}</p> : null}
            </div>
            <div className="rp-surface min-w-0 p-5 sm:p-6">{children}</div>
        </section>
    );
}

/** Fila de ajuste con interruptor: etiqueta y ayuda a la izquierda, control a la derecha. */
export function SettingsRow({ title, description, badge, control }: { title: string; description?: ReactNode; badge?: ReactNode; control: ReactNode }) {
    return (
        <div className="rp-settings-row flex items-center justify-between gap-4">
            <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">{title}{badge}</p>
                {description ? <p className="mt-0.5 text-[13px]" style={{ color: 'var(--fg-muted)' }}>{description}</p> : null}
            </div>
            <div className="shrink-0">{control}</div>
        </div>
    );
}
