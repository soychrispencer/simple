'use client';

import { useEffect, useState } from 'react';
import { fetchMyPanelListings, type PanelListing } from '@simple/utils';
import { PanelIntentSelector } from '@/components/panel/panel-intent-selector';
import { fetchAccountWorkspace, fetchCurrentAccountContext, fetchVerticalOnboarding, type AccountWorkspaceState } from '@simple/utils';
import { PanelPageHeader } from '@simple/ui/panel';
import { MarketplacePanelHome } from '@simple/ui/marketplace';

const WORKSPACE_SETUP_DISMISSED_PREFIX = 'simpleautos:workspace-setup-dismissed-session';

export default function PanelHomePage() {
    const [items, setItems] = useState<PanelListing[]>([]);
    const [loading, setLoading] = useState(true);
    const [workspaceState, setWorkspaceState] = useState<AccountWorkspaceState | null>(null);
    const [workspaceLoading, setWorkspaceLoading] = useState(true);
    const [workspaceAccountId, setWorkspaceAccountId] = useState('');
    const [workspaceSetupDismissed, setWorkspaceSetupDismissed] = useState(false);
    const [wizardIntentAlreadyHandled, setWizardIntentAlreadyHandled] = useState(false);

    useEffect(() => {
        void fetchMyPanelListings('autos').then((result) => {
            setItems(result.items);
            setLoading(false);
        });
    }, []);

    useEffect(() => {
        void Promise.all([
            fetchAccountWorkspace('autos'),
            fetchCurrentAccountContext(),
            fetchVerticalOnboarding('autos'),
        ]).then(([workspace, context, onboarding]) => {
            setWorkspaceState(workspace ?? { workspace: null, canManage: true, memberRole: null });
            const accountId = context?.account?.id ?? workspace?.workspace?.accountId ?? '';
            setWorkspaceAccountId(accountId);
            setWizardIntentAlreadyHandled(Boolean(onboarding && (
                onboarding.shouldShow
                || onboarding.status === 'deferred'
                || (typeof onboarding.answers.firstTask === 'string' && onboarding.answers.firstTask.length > 0)
            )));
            try {
                setWorkspaceSetupDismissed(Boolean(accountId && sessionStorage.getItem(`${WORKSPACE_SETUP_DISMISSED_PREFIX}:${accountId}`) === '1'));
            } catch {
                setWorkspaceSetupDismissed(false);
            }
        }).catch(() => {
            setWorkspaceState({ workspace: null, canManage: true, memberRole: null });
            setWorkspaceSetupDismissed(false);
            setWizardIntentAlreadyHandled(false);
        }).finally(() => setWorkspaceLoading(false));
    }, []);

    useEffect(() => {
        const onWorkspaceReady = () => setWorkspaceSetupDismissed(true);
        window.addEventListener('simple:marketplace-workspace-ready', onWorkspaceReady);
        return () => window.removeEventListener('simple:marketplace-workspace-ready', onWorkspaceReady);
    }, []);

    const workspaceReady = Boolean(
        workspaceState?.workspace?.onboardingCompletedAt
        || workspaceSetupDismissed
        || workspaceState?.canManage === false,
    );
    const workspace = workspaceState?.workspace;
    const action = { href: '/panel/publicar', label: 'Publicar un vehículo' };

    return (
        <div className="container-app panel-page py-4 lg:pt-0 lg:pb-8">
            {!workspaceLoading && !workspaceReady ? (
                <PanelPageHeader title="Configura tu espacio" description="Cuéntanos cómo trabajas para ver primero las herramientas que necesitas." />
            ) : (
                <MarketplacePanelHome
                    vertical="autos"
                    items={items}
                    loading={loading || workspaceLoading}
                    action={action}
                    emptyTitle="Publica tu primer vehículo"
                    agent={workspaceState?.memberRole === 'agent'}
                    showTeam={workspace?.accountKind === 'company' && Boolean(workspaceState?.canManage)}
                >
                    <PanelIntentSelector
                        hidden={items.length > 0 || wizardIntentAlreadyHandled}
                        accountId={workspaceAccountId}
                        operatorSubtype={workspace?.operatorSubtype}
                    />
                </MarketplacePanelHome>
            )}
        </div>
    );
}
