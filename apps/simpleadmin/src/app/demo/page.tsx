'use client';

import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminDemoAccounts } from '@/components/admin-demo-accounts';

export default function AdminDemoPage() {
    return (
        <AdminProtectedPage>
            {() => <AdminDemoAccounts />}
        </AdminProtectedPage>
    );
}
