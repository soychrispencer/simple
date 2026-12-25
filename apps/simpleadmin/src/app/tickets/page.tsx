'use client';

import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminSection } from '@/components/admin-section-nav';
import { AdminTicketsDashboard } from '@/components/admin-tickets-dashboard';

export default function AdminTicketsPage() {
    return (
        <AdminProtectedPage>
            {(user) => (
                <AdminSection section="operacion" activeKey="tickets" role={user.role}>
                    <AdminTicketsDashboard />
                </AdminSection>
            )}
        </AdminProtectedPage>
    );
}
