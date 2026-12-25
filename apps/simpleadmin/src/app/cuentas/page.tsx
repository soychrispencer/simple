'use client';

import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminSection } from '@/components/admin-section-nav';
import { AdminUsersDashboard } from '@/components/admin-users-dashboard';

export default function AdminCuentasPage() {
    return (
        <AdminProtectedPage>
            {(user) => (
                <AdminSection section="cuentas" activeKey="usuarios" role={user.role}>
                    <AdminUsersDashboard currentUser={user} />
                </AdminSection>
            )}
        </AdminProtectedPage>
    );
}
