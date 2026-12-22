'use client';

import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminSectionBar } from '@/components/admin-section-nav';
import { AdminSystemAuditDashboard } from '@/components/admin-system-audit-dashboard';

export default function AdminSystemAuditPage() {
    return (
        <AdminProtectedPage>
            {(user) => (
                <>
                    <AdminSectionBar section="inicio" activeKey="sistema" role={user.role} />
                    <AdminSystemAuditDashboard user={user} />
                </>
            )}
        </AdminProtectedPage>
    );
}
