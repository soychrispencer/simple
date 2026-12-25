'use client';

import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminSection } from '@/components/admin-section-nav';
import { AdminWhatsAppSetup } from '@/components/admin-whatsapp-setup';

export default function AdminConfiguracionPage() {
    return (
        <AdminProtectedPage>
            {(user) => (
                <AdminSection section="configuracion" activeKey="whatsapp" role={user.role}>
                    <AdminWhatsAppSetup user={user} />
                </AdminSection>
            )}
        </AdminProtectedPage>
    );
}
