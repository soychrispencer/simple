'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';

function BibliotecaRedirectContent() {
    const router = useRouter();
    const searchParams = useSearchParams();

    useEffect(() => {
        const qs = searchParams.toString();
        router.replace(qs ? `/actividad?${qs}` : '/actividad');
    }, [router, searchParams]);

    return <div className="p-8 text-center text-xs">Redirigiendo a Mi actividad…</div>;
}

export default function BibliotecaRedirectPage() {
    return (
        <Suspense fallback={<div className="p-8 text-center text-xs">Redirigiendo a Mi actividad…</div>}>
            <BibliotecaRedirectContent />
        </Suspense>
    );
}
