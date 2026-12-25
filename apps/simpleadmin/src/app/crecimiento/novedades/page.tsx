'use client';

import { AdminNews } from '@/components/admin-news';
import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminSection } from '@/components/admin-section-nav';

export default function AdminCrecimientoNovedadesPage() {
    return (
        <AdminProtectedPage>
            {(user) => (
                <AdminSection section="crecimiento" activeKey="novedades" role={user.role}>
                    <AdminNews />
                </AdminSection>
            )}
        </AdminProtectedPage>
    );
}
