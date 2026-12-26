import { connection } from 'next/server';
import { Suspense } from 'react';
import { SerenatasApp } from '@/components/serenatas-app';
import { SerenataProvider } from '@/context/serenata-context';
import { ErrorBoundary } from '@/components/error-boundary';
import { loadFeaturedGroups } from '@/lib/featured-groups';
import { LegacySectionRedirect } from '@/components/panel/legacy-section-redirect';

export default async function HomePage() {
    // La portada mira la dirección al abrir: se arma por visita, con los datos guardados por un minuto.
    await connection();
    const featured = await loadFeaturedGroups();

    return (
        <ErrorBoundary>
            <Suspense fallback={null}>
                <SerenataProvider>
                    <LegacySectionRedirect />
                    <SerenatasApp featured={featured} />
                </SerenataProvider>
            </Suspense>
        </ErrorBoundary>
    );
}
