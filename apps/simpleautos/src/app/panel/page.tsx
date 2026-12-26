'use client';

import { useEffect, useState } from 'react';
import { fetchMyPanelListings, type PanelListing } from '@simple/utils';
import { PanelIntentSelector } from '@/components/panel/panel-intent-selector';
import { fetchAccountWorkspace, fetchCurrentAccountContext, fetchVerticalOnboarding, type AccountWorkspaceState } from '@simple/utils';
import { MarketplacePanelHome } from '@simple/ui/marketplace';

export default function PanelHomePage() {
    const [items, setItems] = useState<PanelListing[]>([]);
    const [loading, setLoading] = useState(true);
    const [workspaceState, setWorkspaceState] = useState<AccountWorkspaceState | null>(null);
    const [workspaceLoading, setWorkspaceLoading] = useState(true);
    const [workspaceAccountId, setWorkspaceAccountId] = useState('');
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
        }).catch(() => {
            setWorkspaceState({ workspace: null, canManage: true, memberRole: null });
            setWizardIntentAlreadyHandled(false);
        }).finally(() => setWorkspaceLoading(false));
    }, []);

    const workspace = workspaceState?.workspace;
    const action = { href: '/panel/publicar', label: 'Publicar un vehículo' };

    return (
        <div className="container-app panel-page py-4 lg:pt-0 lg:pb-8">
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
        </div>
    );
}
