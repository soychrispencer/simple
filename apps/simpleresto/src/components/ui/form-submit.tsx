'use client';

import type { ReactNode } from 'react';
import { PanelButton } from '@simple/ui/panel';

/** Botón que envía un formulario desde afuera, como el pie fijo de una ventana. */
export function FormSubmit({ formId, className, loading, disabled, children }: { formId: string; className?: string; loading?: boolean; disabled?: boolean; children: ReactNode }) {
    return (
        <PanelButton type="button" variant="primary" className={className} loading={loading} disabled={disabled} onClick={() => (document.getElementById(formId) as HTMLFormElement | null)?.requestSubmit()}>
            {children}
        </PanelButton>
    );
}
