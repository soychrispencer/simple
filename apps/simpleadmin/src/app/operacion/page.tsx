'use client';

import { AdminConversationsDashboard } from '@/components/admin-conversations-dashboard';
import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminSectionBar } from '@/components/admin-section-nav';

export default function AdminOperacionPage() {
    return (
        <AdminProtectedPage>
            {(user) => (
                <>
                    <AdminSectionBar section="operacion" activeKey="conversaciones" role={user.role} />
                    <AdminConversationsDashboard />
                </>
            )}
        </AdminProtectedPage>
    );
}
