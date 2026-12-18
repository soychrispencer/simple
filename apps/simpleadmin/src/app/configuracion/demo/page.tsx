'use client';

import { AdminDemoAccounts } from '@/components/admin-demo-accounts';
import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminSectionBar } from '@/components/admin-section-nav';

export default function AdminConfiguracionDemoPage() {
    return (
        <AdminProtectedPage>
            {(user) => (
                <>
                    <AdminSectionBar section="configuracion" activeKey="demo" role={user.role} />
                    <AdminDemoAccounts />
                </>
            )}
        </AdminProtectedPage>
    );
}
