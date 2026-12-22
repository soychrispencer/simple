'use client';

import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminPanelUsageDashboard } from '@/components/admin-panel-usage-dashboard';
import { AdminSectionBar } from '@/components/admin-section-nav';

export default function AdminPanelUsagePage() {
    return (
        <AdminProtectedPage>
            {(user) => (
                <>
                    <AdminSectionBar section="inicio" activeKey="uso" role={user.role} />
                    <AdminPanelUsageDashboard />
                </>
            )}
        </AdminProtectedPage>
    );
}
