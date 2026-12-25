'use client';

import { PanelAuthGuard } from '@simple/auth';

export function AuthGuard({ children }: { children: React.ReactNode }) {
    return (
        <PanelAuthGuard appLabel="SimpleSerenatas" brandAppId="simpleserenatas">
            {children}
        </PanelAuthGuard>
    );
}
