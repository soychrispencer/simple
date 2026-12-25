'use client';

import { useParams } from 'next/navigation';
import { useAuth } from '@simple/auth';
import { MARKETPLACE_ACCOUNT_SECTION_TABS, PanelAccountPage } from '@simple/ui/panel';

export default function CuentaPage() {
    const auth = useAuth();
    const { seccion } = useParams<{ seccion?: string[] }>();
    return <PanelAccountPage appId="simplepropiedades" section={seccion?.[0]} tabs={MARKETPLACE_ACCOUNT_SECTION_TABS} auth={auth} />;
}
