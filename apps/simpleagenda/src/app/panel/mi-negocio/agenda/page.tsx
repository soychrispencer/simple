'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Ruta antigua con pestañas por hash: lleva a la nueva sección conservando la consulta. */
const HASH_TARGETS: Record<string, string> = {
    modalidad: '/panel/disponibilidad/atencion',
    ubicaciones: '/panel/disponibilidad/atencion',
    horario: '/panel/disponibilidad',
    reservas: '/panel/disponibilidad/reservas',
    cobros: '/panel/cobros/como-te-pagan',
    mercadopago: '/panel/cobros/como-te-pagan',
};

export default function LegacyAgendaSettingsPage() {
    const router = useRouter();
    useEffect(() => {
        const hash = window.location.hash.replace(/^#/, '').toLowerCase();
        const search = window.location.search;
        const target = new URLSearchParams(search).has('wa_pack')
            ? '/panel/configuracion/avisos'
            : HASH_TARGETS[hash] ?? '/panel/disponibilidad';
        router.replace(`${target}${search}`);
    }, [router]);
    return null;
}
