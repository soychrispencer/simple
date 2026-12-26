'use client';

import { useLayoutEffect, useState } from 'react';
import type { SimpleAppId } from '@simple/config';
import { BrandLogo } from '../brand/brand-logo';
import { PanelPageFrame } from './panel-page-frame';
import { panelCollapsedKey } from './panel-shell';
import { Skeleton } from './skeleton';

/** La silueta de una página mientras llegan sus datos. Con `title={false}`, solo lo que va bajo el título. */
export function PanelPageLoading({ title = true, label = 'Cargando' }: { title?: boolean; label?: string }) {
    return (
        <div className="grid min-w-0 gap-4" role="status">
            <span className="sr-only">{label}</span>
            {title ? <Skeleton className="mb-5 h-10 w-3/5 rounded-button lg:w-1/3" /> : null}
            <Skeleton className="h-28 rounded-(--radius-block)" />
            <Skeleton className="h-64 rounded-(--radius-block)" />
        </div>
    );
}

/** La silueta del panel mientras se comprueba la sesión: el logo y el menú quedan donde van a estar. */
export function PanelLoadingFrame({ appId }: { appId: SimpleAppId }) {
    const [collapsed, setCollapsed] = useState(false);
    useLayoutEffect(() => {
        setCollapsed(window.localStorage.getItem(panelCollapsedKey(appId)) === '1');
    }, [appId]);

    return (
        <div className="min-h-dvh bg-(--bg) text-(--fg)">
            <div className="container-app flex h-16 items-center lg:hidden" aria-hidden>
                <BrandLogo appId={appId} size="md" wordmark="app" className="header-app-logo" />
            </div>
            <div className="simple-frame flex w-full" data-collapsed={collapsed || undefined}>
                <div className="simple-side" aria-hidden>
                    <div className="simple-side__head">
                        <div className="simple-side__brand"><BrandLogo appId={appId} size="lg" wordmark="app" className="header-app-logo" /></div>
                    </div>
                    <Skeleton className="h-(--side-row) shrink-0 rounded-button" />
                    <div className="grid gap-5 px-3 pt-2">
                        {['w-1/2', 'w-2/3', 'w-3/5', 'w-1/2', 'w-3/4', 'w-3/5'].map((width, index) => (
                            <Skeleton key={index} className={`h-4 rounded-full ${collapsed ? 'w-full' : width}`} />
                        ))}
                    </div>
                </div>
                <section className="min-w-0 flex-1">
                    <div className="panel-content-frame min-w-0 pt-3">
                        <PanelPageFrame><PanelPageLoading label="Abriendo tu panel" /></PanelPageFrame>
                    </div>
                </section>
            </div>
        </div>
    );
}
