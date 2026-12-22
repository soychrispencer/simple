'use client';

import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminSectionBar } from '@/components/admin-section-nav';
import { AdminWhatsAppSetup } from '@/components/admin-whatsapp-setup';

export default function AdminConfiguracionPage() {
    return (
        <AdminProtectedPage>
            {(user) => (
                <>
                    <AdminSectionBar section="configuracion" activeKey="whatsapp" role={user.role} />
                    <AdminWhatsAppSetup user={user} />
                </>
            )}
        </AdminProtectedPage>
    );
}
