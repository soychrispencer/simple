'use client';

import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminSection } from '@/components/admin-section-nav';
import { AdminSystemAuditDashboard } from '@/components/admin-system-audit-dashboard';

export default function AdminSystemAuditPage() {
    return (
        <AdminProtectedPage>
            {(user) => (
                <AdminSection section="inicio" activeKey="sistema" role={user.role}>
                    <AdminSystemAuditDashboard user={user} />
                </AdminSection>
            )}
        </AdminProtectedPage>
    );
}
