'use client';

import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminTicketsDashboard } from '@/components/admin-tickets-dashboard';

export default function AdminTicketsPage() {
    return (
        <AdminProtectedPage>
            {() => <AdminTicketsDashboard />}
        </AdminProtectedPage>
    );
}
