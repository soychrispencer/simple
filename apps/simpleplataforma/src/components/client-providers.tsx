'use client';

import { NavigationProvider } from '@simple/ui/navigation';

export function ClientProviders({ children }: { children: React.ReactNode }) {
    return (
        <NavigationProvider>{children}</NavigationProvider>
    );
}
