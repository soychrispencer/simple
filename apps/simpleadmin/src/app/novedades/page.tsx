'use client';

import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminNews } from '@/components/admin-news';

export default function AdminNewsPage() {
    return (
        <AdminProtectedPage>
            {() => <AdminNews />}
        </AdminProtectedPage>
    );
}
