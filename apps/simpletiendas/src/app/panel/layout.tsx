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

export default function PanelLayout({ children }: { children: React.ReactNode }) {
    return (
        <PanelAuthGuard appLabel="SimpleTiendas" brandAppId="simpletiendas">
            <PanelUsageTracker vertical="tiendas" />
            <PanelConfirmProvider>
                <PanelUndoProvider>
                    <PanelInstallAppProvider>
                        <div className="flex min-h-dvh min-w-0 flex-col bg-(--bg) text-(--fg)">
                            <div className="shrink-0 lg:hidden">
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
