'use client';

import { AdminAgendaPlansDashboard } from '@/components/admin-agenda-plans-dashboard';
import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminSectionBar } from '@/components/admin-section-nav';

export default function AdminCuentasAgendaPage() {
    return (
        <AdminProtectedPage>
            {(user) => (
                <>
                    <AdminSectionBar section="cuentas" activeKey="agenda" role={user.role} />
                    <AdminAgendaPlansDashboard user={user} />
                </>
            )}
        </AdminProtectedPage>
    );
}
