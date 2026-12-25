'use client';

import { useEffect, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ErrorRetryButton, ErrorView } from '@simple/ui/feedback';

/** Lo ve el cliente del local: sin enlaces a SimpleResto, solo reintentar. */
export default function PublicMenuError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
    const router = useRouter();
    const [retrying, startTransition] = useTransition();
    /** `reset` solo vuelve a dibujar; los datos del servidor se piden de nuevo con `refresh`. */
    const retry = () => startTransition(() => {
        router.refresh();
        reset();
    });

    useEffect(() => {
        console.error('[simpleresto] Menú público:', error);
    }, [error]);
    return (
        <ErrorView
            title="No pudimos cargar esta página"
            description="Revisa tu conexión y vuelve a intentar. Si estás en el local, también puedes pedir en persona."
            primaryAction={<ErrorRetryButton onClick={() => { if (!retrying) retry(); }} />}
        />
    );
}
