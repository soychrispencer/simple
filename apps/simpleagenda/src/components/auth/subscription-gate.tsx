'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { PanelButton, PanelCard, PanelEmptyState, PanelPageHeader } from '@simple/ui/panel';
import { SimpleLoading } from '@simple/ui/layout';
import { isPlatformLaunchActive } from '@simple/utils';
import { fetchAgendaProfile, hasAgendaFullAccess, isAgendaTrialPeriod, type AgendaProfile } from '@/lib/agenda-api';
import Link from 'next/link';

/** Funciones de Pro: cómo se llaman y para qué sirven. */
const AGENDA_PRO_PAGES = [
    { href: '/panel/analytics', title: 'Estadísticas', detail: 'Cuánto ganas cada mes, qué servicio se pide más y qué opinan de ti.' },
    { href: '/panel/clientes/referidos', title: 'Recomendaciones', detail: 'Premia a quienes te recomiendan y ve quién llegó por ellos.' },
    { href: '/panel/mis-servicios/packs', title: 'Packs y membresías', detail: 'Vende varias sesiones juntas o un pago mensual.' },
    { href: '/panel/mis-servicios/promociones', title: 'Promociones', detail: 'Crea descuentos y códigos para llenar horas libres.' },
];

export function SubscriptionGate({ children }: { children: React.ReactNode }) {
    const pathname = usePathname() ?? '';
    const [profile, setProfile] = useState<AgendaProfile | null>(null);
    const [loading, setLoading] = useState(true);
    const proPage = AGENDA_PRO_PAGES.find(({ href }) => pathname === href || pathname.startsWith(`${href}/`));
    const isProFeaturePage = Boolean(proPage);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        void (async () => {
            try {
                const data = await fetchAgendaProfile();
                if (cancelled) return;
                setProfile(data);
            } catch {
                if (cancelled) return;
                setProfile(null);
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [isProFeaturePage]);

    if (isPlatformLaunchActive('agenda')) return <>{children}</>;

    // Una función de Pro espera a saber el plan, para no pedir datos que no le corresponden.
    if (loading) return proPage ? <SimpleLoading /> : <>{children}</>;

    const trialActive = profile ? isAgendaTrialPeriod(profile) : false;
    const freeAccount = profile ? !hasAgendaFullAccess(profile) : false;
    if (!profile || (!trialActive && !freeAccount)) return <>{children}</>;

    if (freeAccount && proPage) {
        return (
            <div className="container-app panel-page py-4 lg:pt-0 lg:pb-8">
                <PanelPageHeader title={proPage.title} />
                <PanelCard>
                    <PanelEmptyState
                        title="Viene con el plan Pro"
                        description={proPage.detail}
                        action={<Link href="/panel/configuracion/plan"><PanelButton variant="primary">Ver planes</PanelButton></Link>}
                    />
                </PanelCard>
            </div>
        );
    }

    return <>{children}</>;
}
