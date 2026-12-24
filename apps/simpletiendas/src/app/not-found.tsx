'use client';

import { ErrorView, ErrorHomeLink, ErrorSecondaryLink } from '@simple/ui/feedback';
import { Header } from '@/components/layout/header';

export default function NotFound() {
    return (
        <>
            <Header />
            <ErrorView
                code="404"
                title="Página no encontrada"
                description="El producto o la tienda que buscas no existe o ya no está disponible."
                primaryAction={<ErrorHomeLink />}
                secondaryAction={<ErrorSecondaryLink href="/explorar">Explorar productos</ErrorSecondaryLink>}
            />
        </>
    );
}
