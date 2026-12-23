'use client';

import type { ReactNode } from 'react';
import type { SimpleAppId } from '@simple/config';
import { BrandLogo } from '@simple/ui/brand';
import { IconCheck, IconX } from '@tabler/icons-react';

/** Marco de pantalla completa para los pasos de acceso (correo, contraseña y Google). */
export function AuthScreen({ appId, children }: { appId: SimpleAppId; children: ReactNode }) {
    return (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-(--bg)">
            <div className="flex min-h-full flex-col items-center justify-center gap-7 px-4 py-10">
                <BrandLogo appId={appId} size="md" />
                <div className="w-full max-w-md animate-scale-in rounded-3xl border border-(--border) bg-(--surface) p-6 shadow-(--shadow-md) motion-reduce:animate-none sm:p-8">
                    {children}
                </div>
            </div>
        </div>
    );
}

type AuthStatusProps = {
    status: 'loading' | 'success' | 'error';
    title: string;
    children?: ReactNode;
};

/** Estado centrado con ícono: esperando, listo o con error. */
export function AuthStatus({ status, title, children }: AuthStatusProps) {
    return (
        <div className="text-center" role={status === 'error' ? 'alert' : 'status'}>
            {status === 'loading' ? (
                <span className="mx-auto mb-5 block size-12 animate-spin rounded-full border-2 border-(--border) border-t-(--accent)" aria-hidden="true" />
            ) : null}
            {status === 'success' ? (
                <span className="mx-auto mb-5 flex size-12 items-center justify-center rounded-full bg-(--accent-subtle) text-(--accent-ink,var(--accent))">
                    <IconCheck size={22} aria-hidden="true" />
                </span>
            ) : null}
            {status === 'error' ? (
                <span className="mx-auto mb-5 flex size-12 items-center justify-center rounded-full bg-(--color-error-subtle) text-(--color-error)">
                    <IconX size={22} aria-hidden="true" />
                </span>
            ) : null}
            <h1 className="text-xl font-semibold tracking-tight text-(--fg)">{title}</h1>
            {children}
        </div>
    );
}
