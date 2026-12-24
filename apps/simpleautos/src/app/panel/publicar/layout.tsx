'use client';

import { AuthGuard } from '@/components/auth/auth-guard';

export default function PublicarLayout({ children }: { children: React.ReactNode }) {
    return (
        <AuthGuard>
            <div className="min-h-dvh bg-(--bg)">
                {children}
            </div>
        </AuthGuard>
    );
}
