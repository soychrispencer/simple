import type { ReactNode } from 'react';
import { PanelPageHeader } from '@simple/ui/panel';

/** Encabezado de página del panel: el común de todas las apps, con un camino de vuelta opcional. */
export function RestoPageHeader({ eyebrow, title, description, filters, actions }: { eyebrow?: ReactNode; title: string; description?: ReactNode; filters?: ReactNode; actions?: ReactNode }) {
    return (
        <header className="resto-header">
            {eyebrow ? <p className="mb-2 text-(--fg-muted)">{eyebrow}</p> : null}
            <PanelPageHeader className="mb-0!" title={title} description={description} filters={filters} actions={actions} />
        </header>
    );
}
