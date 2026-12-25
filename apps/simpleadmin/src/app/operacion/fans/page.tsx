'use client';

import { AdminFansDashboard } from '@/components/admin-fans-dashboard';
import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminSection } from '@/components/admin-section-nav';

export default function AdminOperacionFansPage() {
    return (
        <AdminProtectedPage>
            {(user) => (
                <AdminSection section="operacion" activeKey="fans" role={user.role}>
                    <AdminFansDashboard />
                </AdminSection>
            )}
        </AdminProtectedPage>
    );
}
