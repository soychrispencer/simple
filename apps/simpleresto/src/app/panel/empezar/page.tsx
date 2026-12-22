'use client';

import { useRouter } from 'next/navigation';
import { IconToolsKitchen2 } from '@tabler/icons-react';
import { PanelNotice, useToast } from '@simple/ui/panel';
import { LocationForm } from '@/components/locations/location-form';
import { useResto } from '@/components/resto-context';

export default function EmpezarPage() {
    const router = useRouter();
    const { toast } = useToast();
    const { state, upsertLocation, setActiveLocationId } = useResto();
    const canManage = state.status === 'ready' && state.context.permissions.includes('location:manage');
    const businessName = state.status === 'ready' ? state.context.business.name : '';

    if (!canManage) {
        return (
            <main className="container-app max-w-xl py-12">
                <PanelNotice tone="info">
                    Tu negocio todavía no tiene un local configurado. Pídele al dueño que lo cree desde SimpleResto.
                </PanelNotice>
            </main>
        );
    }

    return (
        <main className="container-app max-w-2xl py-10 md:py-16">
            <div className="rp-onboarding-mark" aria-hidden><IconToolsKitchen2 size={26} stroke={1.7} /></div>
            <p className="rp-eyebrow mt-6">Paso 1 de 1 · Toma menos de un minuto</p>
            <h1 className="rp-title mt-2">Configura tu local</h1>
            <p className="mt-3 text-[15px] leading-relaxed text-fg-secondary">
                {businessName ? <>Lo crearemos dentro de <strong className="text-fg">{businessName}</strong>. </> : null}
                Solo necesitamos lo básico; el resto lo ajustas cuando quieras.
            </p>

            <div className="mt-10"><LocationForm onCreated={(location) => {
                upsertLocation(location);
                setActiveLocationId(location.id);
                toast(`${location.name} está listo.`, 'success');
                router.replace('/panel');
            }} /></div>
        </main>
    );
}
