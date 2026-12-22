'use client';

import { AdminNews } from '@/components/admin-news';
import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminSectionBar } from '@/components/admin-section-nav';

export default function AdminCrecimientoNovedadesPage() {
    return (
        <AdminProtectedPage>
            {(user) => (
                <>
                    <AdminSectionBar section="crecimiento" activeKey="novedades" role={user.role} />
                    <AdminNews />
                </>
            )}
        </AdminProtectedPage>
    );
}
