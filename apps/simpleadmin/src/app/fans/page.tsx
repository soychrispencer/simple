'use client';

import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminFansDashboard } from '@/components/admin-fans-dashboard';

export default function AdminFansPage() {
    return (
        <AdminProtectedPage>
            {() => <AdminFansDashboard />}
        </AdminProtectedPage>
    );
}
