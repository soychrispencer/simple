'use client';

import { AdminMetaAdsDashboard } from '@/components/admin-meta-ads-dashboard';
import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminSectionBar } from '@/components/admin-section-nav';

export default function AdminCrecimientoPage() {
    return (
        <AdminProtectedPage>
            {(user) => (
                <>
                    <AdminSectionBar section="crecimiento" activeKey="publicidad" role={user.role} />
                    <AdminMetaAdsDashboard />
                </>
            )}
        </AdminProtectedPage>
    );
}
