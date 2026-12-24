'use client';

import { ErrorView, ErrorHomeLink, ErrorSecondaryLink } from '@simple/ui/feedback';
import { TicketsPage } from '@/components/layout/tickets-page';

export default function NotFound() {
    return (
        <TicketsPage>
            <ErrorView
                code="404"
                title="Página no encontrada"
                description="El evento o la página que buscas no existe o ya no está disponible."
                primaryAction={<ErrorHomeLink />}
                secondaryAction={<ErrorSecondaryLink href="/mis-entradas">Ver mis entradas</ErrorSecondaryLink>}
            />
        </TicketsPage>
    );
}
