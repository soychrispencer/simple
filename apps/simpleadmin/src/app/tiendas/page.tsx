'use client';

import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminTiendasDashboard } from '@/components/admin-tiendas-dashboard';

export default function AdminTiendasPage() {
    return (
        <AdminProtectedPage>
            {() => <AdminTiendasDashboard />}
        </AdminProtectedPage>
    );
}
