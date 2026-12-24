'use client';

import { ErrorView, ErrorHomeLink, ErrorSecondaryLink } from '@simple/ui/feedback';

export default function NotFound() {
    return (
        <ErrorView
            code="404"
            title="Página no encontrada"
            description="La página o el perfil que buscas no existe o ya no está disponible."
            primaryAction={<ErrorHomeLink />}
            secondaryAction={<ErrorSecondaryLink href="/explorar">Explorar creadores</ErrorSecondaryLink>}
        />
    );
}
