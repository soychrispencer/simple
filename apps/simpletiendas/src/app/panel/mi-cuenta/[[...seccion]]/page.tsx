'use client';

import { useParams } from 'next/navigation';
import { useAuth } from '@simple/auth';
import { PanelAccountPage } from '@simple/ui/panel';
import { accountTabs } from '@/components/panel/panel-section-tabs';

export default function CuentaPage() {
    const auth = useAuth();
    const { seccion } = useParams<{ seccion?: string[] }>();
    return <PanelAccountPage appId="simpletiendas" section={seccion?.[0]} tabs={accountTabs} auth={auth} />;
}
