'use client';

import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminSectionBar } from '@/components/admin-section-nav';
import { AdminUsersDashboard } from '@/components/admin-users-dashboard';

export default function AdminCuentasPage() {
    return (
        <AdminProtectedPage>
            {(user) => (
                <>
                    <AdminSectionBar section="cuentas" activeKey="usuarios" role={user.role} />
                    <AdminUsersDashboard currentUser={user} />
                </>
            )}
        </AdminProtectedPage>
    );
}
