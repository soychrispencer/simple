'use client';

import { Suspense } from 'react';
import { AuthModal, AuthProvider } from '@simple/auth';
import { NavigationProvider } from '@simple/ui/navigation';
import { ToastProvider } from '@simple/ui/panel';
import { LogoutHomeRedirect } from '@/components/logout-home-redirect';
import { GroupInviteBootstrap } from '@/components/group-invite-bootstrap';
import { SerenataRequestModalProvider } from '@/components/serenata-request/serenata-request-modal-context';
import { SerenataRequestModal } from '@/components/serenata-request/serenata-request-modal';
import { SerenataRequestDeepLink } from '@/components/serenata-request/serenata-request-deep-link';

export function ClientProviders({ children }: { children: React.ReactNode }) {
    return (
        <AuthProvider appId="simpleserenatas">
            <NavigationProvider>
                <ToastProvider>
                <SerenataRequestModalProvider>
                    <LogoutHomeRedirect />
                    <Suspense fallback={null}>
                        <GroupInviteBootstrap />
                        <SerenataRequestDeepLink />
                    </Suspense>
                    {children}
                    <SerenataRequestModal />
                    <AuthModal
                        registerSubtitle="Pide una serenata o administra tu grupo con la misma cuenta."
                        registerPhoneHint="Para coordinar tus serenatas. Puedes agregarlo después."
                    />
                </SerenataRequestModalProvider>
                </ToastProvider>
            </NavigationProvider>
        </AuthProvider>
    );
}
