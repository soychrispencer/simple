'use client';

import { useParams } from 'next/navigation';
import { useAuth } from '@simple/auth';
import { PanelAccountPage } from '@simple/ui/panel';
import { useAgendaAccountTabs } from '@/components/panel/agenda-settings-shell';

const DESCRIPTIONS = { notificaciones: 'Novedades de tu cuenta. Los recordatorios de citas están en Mi negocio › Avisos a clientes.' };

export default function CuentaPage() {
    const auth = useAuth();
    const { seccion } = useParams<{ seccion?: string[] }>();
    return <PanelAccountPage appId="simpleagenda" section={seccion?.[0]} tabs={useAgendaAccountTabs()} auth={auth} descriptions={DESCRIPTIONS} />;
}
