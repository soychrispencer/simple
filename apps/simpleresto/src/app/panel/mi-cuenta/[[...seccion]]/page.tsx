'use client';

import { useParams } from 'next/navigation';
import { useAuth } from '@simple/auth';
import { PanelAccountPage } from '@simple/ui/panel';
import { useRestoAccountTabs } from '@/components/settings/use-account-tabs';

export default function CuentaPage() {
    const auth = useAuth();
    const { seccion } = useParams<{ seccion?: string[] }>();
    return <PanelAccountPage appId="simpleresto" section={seccion?.[0]} tabs={useRestoAccountTabs()} auth={auth} />;
}
