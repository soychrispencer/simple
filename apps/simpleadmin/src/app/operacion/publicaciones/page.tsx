'use client';

import { AdminListingsDashboard } from '@/components/admin-listings-dashboard';
import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminSection } from '@/components/admin-section-nav';

export default function AdminOperacionPublicacionesPage() {
    return (
        <AdminProtectedPage>
            {(user) => (
                <AdminSection section="operacion" activeKey="publicaciones" role={user.role}>
                    <AdminListingsDashboard currentUser={user} />
                </AdminSection>
            )}
        </AdminProtectedPage>
    );
}
