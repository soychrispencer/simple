'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AdminProtectedPage } from '@/components/admin-protected-page';
import { AdminOverviewDashboard } from '@/components/admin-overview-dashboard';
import { AdminSection } from '@/components/admin-section-nav';

function LegacyUserQueryRedirect() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const hasLegacyUserQuery = Boolean(searchParams.get('user') || searchParams.get('q') || searchParams.get('vertical'));

    useEffect(() => {
        if (!hasLegacyUserQuery) return;
        const qs = searchParams.toString();
        router.replace(qs ? `/cuentas?${qs}` : '/cuentas');
    }, [hasLegacyUserQuery, router, searchParams]);

    return null;
}

export default function AdminDashboardPage() {
    return (
        <AdminProtectedPage>
            {(user) => (
                <>
                    <Suspense fallback={null}>
                        <LegacyUserQueryRedirect />
                    </Suspense>
                    <AdminSection section="inicio" activeKey="resumen" role={user.role}>
                        <AdminOverviewDashboard />
                    </AdminSection>
                </>
            )}
        </AdminProtectedPage>
    );
}
