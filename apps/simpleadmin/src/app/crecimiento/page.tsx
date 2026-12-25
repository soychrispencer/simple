'use client';

import { AdminMetaAdsDashboard } from '@/components/admin-meta-ads-dashboard';
import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminSection } from '@/components/admin-section-nav';

export default function AdminCrecimientoPage() {
    return (
        <AdminProtectedPage>
            {(user) => (
                <AdminSection section="crecimiento" activeKey="publicidad" role={user.role}>
                    <AdminMetaAdsDashboard />
                </AdminSection>
            )}
        </AdminProtectedPage>
    );
}
