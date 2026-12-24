'use client';

import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminSectionBar } from '@/components/admin-section-nav';
import { AdminTiendasDashboard } from '@/components/admin-tiendas-dashboard';

export default function AdminTiendasPage() {
    return (
        <AdminProtectedPage>
            {(user) => (
                <>
                    <AdminSectionBar section="operacion" activeKey="tiendas" role={user.role} />
                    <AdminTiendasDashboard />
                </>
            )}
        </AdminProtectedPage>
    );
}
