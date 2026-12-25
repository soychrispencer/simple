'use client';

import { useRouter } from 'next/navigation';
import { PanelNotice, PanelPageHeader, useToast } from '@simple/ui/panel';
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
            <PanelPageHeader
                className="mb-0! lg:mb-0!"
                title="Abre tu local"
                description={<>{businessName ? <>Lo crearemos dentro de {businessName}. </> : null}Con esto basta para empezar; lo demás lo ajustas cuando quieras.</>}
            />

            <div className="mt-7"><LocationForm onCreated={(location) => {
                upsertLocation(location);
                setActiveLocationId(location.id);
                toast(`${location.name} está listo.`, 'success');
                router.replace('/panel');
            }} /></div>
        </main>
    );
}
