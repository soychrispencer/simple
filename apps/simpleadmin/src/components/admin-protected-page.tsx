'use client';

import { Fragment, useEffect, useMemo } from 'react';
import { useAuth } from '@simple/auth';
import { PanelButton, PanelCard, PanelNotice } from '@simple/ui/panel';
import { BrandLogo } from '@simple/ui/brand';
import { SimpleLoading } from '@simple/ui/layout';
import { AdminShell } from '@/components/admin-shell';
import type { AdminSessionUser } from '@/lib/api';

export function AdminProtectedPage(props: { children: (user: AdminSessionUser) => React.ReactNode }) {
    const { user, authLoading, openAuth, logout } = useAuth();

    const isAdmin = useMemo(
        () => !!user && (user.role === 'admin' || user.role === 'superadmin') && user.status === 'verified',
        [user],
    );

    useEffect(() => {
        if (!authLoading && !user) openAuth('login');
    }, [authLoading, openAuth, user]);

    if (authLoading) {
        return (
            <div className="flex min-h-dvh items-center justify-center bg-(--bg) px-4">
                <SimpleLoading label="Abriendo la administración" />
            </div>
        );
    }

    if (!user) {
        return (
            <div className="flex min-h-dvh items-center justify-center bg-(--bg) px-4">
                <PanelCard className="w-full max-w-md text-center">
                    <div className="mb-6 flex justify-center">
                        <BrandLogo appId="simpleadmin" />
                    </div>
                    <h1 className="type-section-title">Acceso administrativo</h1>
                    <p className="type-page-subtitle mt-2">
                        Entra con una cuenta autorizada.
                    </p>
                    <PanelButton className="mt-6 w-full" onClick={() => openAuth('login')}>
                        Iniciar sesión
                    </PanelButton>
                </PanelCard>
            </div>
        );
    }

    if (!isAdmin) {
        return (
            <div className="flex min-h-dvh items-center justify-center bg-(--bg) px-4">
                <PanelCard className="w-full max-w-md text-center">
                    <h1 className="type-section-title">No tienes acceso</h1>
                    <PanelNotice tone="warning" className="mt-4 text-left">
                        Tu cuenta no es de administración.
                    </PanelNotice>
                    <PanelButton variant="secondary" className="mt-6 w-full" onClick={() => void logout()}>
                        Cerrar sesión
                    </PanelButton>
                </PanelCard>
            </div>
        );
    }

    return (
        <Fragment key={user.id}>
            <AdminShell user={user as AdminSessionUser}>{props.children(user as AdminSessionUser)}</AdminShell>
        </Fragment>
    );
}
