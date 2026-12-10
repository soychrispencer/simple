'use client';

import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminMetaAdsDashboard } from '@/components/admin-meta-ads-dashboard';

export default function AdminMetaAdsPage() {
    return (
        <AdminProtectedPage>
            {() => <AdminMetaAdsDashboard />}
        </AdminProtectedPage>
    );
}
