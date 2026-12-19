'use client';

import { PanelAuthGuard } from '@simple/auth';
import {
    PanelConfirmProvider,
    PanelInstallAppProvider,
    PanelUndoProvider,
    PanelUsageTracker,
} from '@simple/ui/panel';
import { Header } from '@/components/layout/header';
import { TiendasPanelShell } from '@/components/panel/tiendas-panel-shell';
import './panel-identity.css';

export default function PanelLayout({ children }: { children: React.ReactNode }) {
    return (
        <PanelAuthGuard appLabel="SimpleTiendas" brandAppId="simpletiendas">
            <PanelUsageTracker vertical="tiendas" />
            <PanelConfirmProvider>
                <PanelUndoProvider>
                    <PanelInstallAppProvider>
                        <div className="tiendas-panel-workspace flex min-h-screen min-w-0 flex-col bg-(--bg) text-(--fg)">
                            <div className="shrink-0">
                                <Header variant="panel" />
                            </div>
                            <TiendasPanelShell>{children}</TiendasPanelShell>
                        </div>
                    </PanelInstallAppProvider>
                </PanelUndoProvider>
            </PanelConfirmProvider>
        </PanelAuthGuard>
    );
}
