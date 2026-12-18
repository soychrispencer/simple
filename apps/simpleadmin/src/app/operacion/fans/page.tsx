'use client';

import { AdminFansDashboard } from '@/components/admin-fans-dashboard';
import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminSectionBar } from '@/components/admin-section-nav';

export default function AdminOperacionFansPage() {
    return (
        <AdminProtectedPage>
            {(user) => (
                <>
                    <AdminSectionBar section="operacion" activeKey="fans" role={user.role} />
                    <AdminFansDashboard />
                </>
            )}
        </AdminProtectedPage>
    );
}
