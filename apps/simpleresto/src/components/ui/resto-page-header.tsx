import type { ReactNode } from 'react';

/**
 * Encabezado de página del panel: etiqueta pequeña con el contexto (local),
 * título grande en la tipografía display y acciones a la derecha.
 */
export function RestoPageHeader({ eyebrow, title, description, actions }: {
    eyebrow?: ReactNode;
    title: ReactNode;
    description?: ReactNode;
    actions?: ReactNode;
}) {
    return (
        <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
                {eyebrow ? <p className="rp-eyebrow mb-2">{eyebrow}</p> : null}
                <h1 className="rp-title">{title}</h1>
                {description ? <p className="mt-2 max-w-2xl text-[15px] leading-relaxed" style={{ color: 'var(--fg-secondary)' }}>{description}</p> : null}
            </div>
            {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
    );
}
