'use client';

import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminPanelUsageDashboard } from '@/components/admin-panel-usage-dashboard';

export default function AdminPanelUsagePage() {
    return (
        <AdminProtectedPage>
            {() => <AdminPanelUsageDashboard />}
        </AdminProtectedPage>
    );
}
