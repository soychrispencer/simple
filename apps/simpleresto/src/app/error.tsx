'use client';

import { useEffect, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ErrorView, ErrorHomeLink, ErrorRetryButton } from '@simple/ui/feedback';

export default function Error({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    const router = useRouter();
    const [retrying, startTransition] = useTransition();
    /** `reset` solo vuelve a dibujar; los datos del servidor se piden de nuevo con `refresh`. */
    const retry = () => startTransition(() => {
        router.refresh();
        reset();
    });

    useEffect(() => {
        console.error('[simpleresto] Unhandled error:', error);
    }, [error]);

    return (
        <ErrorView
            title="Algo salió mal"
            description="No pudimos cargar esta sección. Puedes reintentar o volver al inicio."
            errorDigest={error.digest}
            primaryAction={<ErrorRetryButton onClick={() => { if (!retrying) retry(); }} />}
            secondaryAction={<ErrorHomeLink />}
        />
    );
}
