'use client';

import { useEffect, useState } from 'react';
import { fetchMyPanelListings, type PanelListing } from '@simple/utils';
import { PanelIntentSelector } from '@/components/panel/panel-intent-selector';
import { fetchAccountWorkspace, fetchCurrentAccountContext, fetchVerticalOnboarding, type AccountWorkspaceState } from '@simple/utils';
import { MarketplacePanelHome } from '@simple/ui/marketplace';

const WORKSPACE_INTENT_DISMISSED_PREFIX = 'simplepropiedades-panel-intent-dismissed-v1';

export default function PanelHomePage() {
    const [items, setItems] = useState<PanelListing[]>([]);
    const [loading, setLoading] = useState(true);
    const [workspaceState, setWorkspaceState] = useState<AccountWorkspaceState | null>(null);
    const [workspaceLoading, setWorkspaceLoading] = useState(true);
    const [workspaceAccountId, setWorkspaceAccountId] = useState('');
    const [workspaceIntentDismissed, setWorkspaceIntentDismissed] = useState(false);

    useEffect(() => {
        void fetchMyPanelListings('propiedades').then((result) => {
            setItems(result.items);
            setLoading(false);
        });
    }, []);

    useEffect(() => {
        void Promise.all([
            fetchAccountWorkspace('propiedades'),
            fetchCurrentAccountContext(),
            fetchVerticalOnboarding('propiedades'),
        ]).then(([workspace, context, onboarding]) => {
            const accountId = context?.account?.id ?? workspace?.workspace?.accountId ?? '';
            setWorkspaceAccountId(accountId);
            setWorkspaceState(workspace ?? { workspace: null, canManage: true, memberRole: null });
            const activityKey = workspace?.workspace?.operatorSubtype?.trim() || 'default';
            const wizardIntentAlreadyHandled = Boolean(onboarding && (
                onboarding.shouldShow
                || onboarding.status === 'deferred'
                || (typeof onboarding.answers.firstTask === 'string' && onboarding.answers.firstTask.length > 0)
            ));
            try {
                setWorkspaceIntentDismissed(wizardIntentAlreadyHandled || Boolean(accountId && (
                    localStorage.getItem(`${WORKSPACE_INTENT_DISMISSED_PREFIX}:${accountId}:${activityKey}`) === '1'
                    || localStorage.getItem(`${WORKSPACE_INTENT_DISMISSED_PREFIX}:${accountId}`) === '1'
                )));
            } catch {
                setWorkspaceIntentDismissed(false);
            }
        }).catch(() => {
            setWorkspaceState({ workspace: null, canManage: true, memberRole: null });
            setWorkspaceIntentDismissed(false);
        }).finally(() => setWorkspaceLoading(false));
    }, []);

    const workspace = workspaceState?.workspace;
    const action = workspace?.operatorSubtype === 'developer'
        ? { href: '/panel/publicar?op=project', label: 'Publicar un proyecto' }
        : workspace?.operatorSubtype === 'appraiser'
            ? { href: '/panel/mi-negocio', label: 'Completar mi perfil' }
            : { href: '/panel/publicar', label: 'Publicar una propiedad' };

    return (
        <div className="container-app panel-page py-4 lg:pt-0 lg:pb-8">
            <MarketplacePanelHome
                vertical="propiedades"
                items={items}
                loading={loading || workspaceLoading}
                action={action}
                emptyTitle="Publica tu primera propiedad"
                agent={workspaceState?.memberRole === 'agent'}
                showTeam={workspace?.accountKind === 'company' && Boolean(workspaceState?.canManage)}
            >
                <PanelIntentSelector
                    hidden={items.length > 0 || workspaceIntentDismissed}
                    accountId={workspaceAccountId}
                    operatorSubtype={workspace?.operatorSubtype}
                    memberRole={workspaceState?.memberRole}
                    onDismiss={() => setWorkspaceIntentDismissed(true)}
                />
            </MarketplacePanelHome>
        </div>
    );
}
