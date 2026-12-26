'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
    fetchAccountWorkspace,
    fetchCurrentAccountContext,
    getOperatorSubtypes,
    getOperatorTierOptions,
    isOperatorSubtypeOther,
    normalizeOperatorSubtype,
    resolveOperatorDisplayLabel,
    saveAccountWorkspace,
    type AccountWorkspaceState,
    type OperatorTier,
    type WorkspaceVertical,
} from '@simple/utils';
import { PanelButton } from './panel-button.js';
import { PanelCard } from './panel-card.js';
import { PanelField } from './panel-display.js';
import { PanelBlockHeader, PanelChoiceCard, PanelNotice } from './panel-primitives.js';

export function BusinessActivitySettings({ vertical }: { vertical: WorkspaceVertical }) {
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [workspaceState, setWorkspaceState] = useState<AccountWorkspaceState | null>(null);
    const [accountIsPersonal, setAccountIsPersonal] = useState(true);
    const [accountName, setAccountName] = useState('');
    const [ownedBusinessNames, setOwnedBusinessNames] = useState<string[]>([]);
    const [accountKind, setAccountKind] = useState<OperatorTier>('individual');
    const [subtype, setSubtype] = useState<string | null>(null);
    const [subtypeCustom, setSubtypeCustom] = useState('');
    const [editing, setEditing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [saveError, setSaveError] = useState('');
    const [saveNeedsSubscriptionReview, setSaveNeedsSubscriptionReview] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        setLoadError('');
        try {
            const [nextWorkspaceState, accountContext] = await Promise.all([
                fetchAccountWorkspace(vertical),
                fetchCurrentAccountContext(),
            ]);
            if (!nextWorkspaceState) {
                setLoadError('No pudimos cargar tu actividad. Intenta nuevamente.');
                return;
            }

            const nextWorkspace = nextWorkspaceState.workspace;
            const isPersonal = accountContext?.account?.isPersonal ?? true;
            const initialKind = nextWorkspace?.accountKind ?? (isPersonal ? 'individual' : 'company');
            setWorkspaceState(nextWorkspaceState);
            setAccountKind(initialKind);
            setSubtype(nextWorkspace?.operatorSubtype ?? null);
            setSubtypeCustom(nextWorkspace?.operatorSubtypeCustom ?? '');
            setAccountIsPersonal(isPersonal);
            const businesses = accountContext?.ownedBusinessNames ?? [];
            setOwnedBusinessNames(businesses);
            setAccountName(isPersonal ? (businesses.length === 1 ? businesses[0]! : '') : accountContext?.account?.name ?? '');
        } catch {
            setLoadError('No pudimos cargar tu actividad. Intenta nuevamente.');
        } finally {
            setLoading(false);
        }
    }, [vertical]);

    useEffect(() => {
        void load();
    }, [load]);

    const tierOptions = useMemo(() => getOperatorTierOptions(vertical), [vertical]);
    const subtypeOptions = useMemo(() => getOperatorSubtypes(vertical, accountKind), [accountKind, vertical]);
    const currentWorkspace = workspaceState?.workspace ?? null;
    const currentLabel = resolveOperatorDisplayLabel(
        vertical,
        currentWorkspace?.accountKind ?? accountKind,
        currentWorkspace?.operatorSubtype ?? subtype,
        currentWorkspace?.operatorSubtypeCustom ?? subtypeCustom,
    );
    const showCustomSubtype = isOperatorSubtypeOther(subtype);
    const canManage = workspaceState?.canManage ?? false;
    // El dueño elige cómo trabaja; quien administra el negocio de otra persona solo ajusta la actividad.
    const canChooseKind = accountIsPersonal || (vertical !== 'agenda' && workspaceState?.memberRole === 'owner');
    const leavingBusiness = !accountIsPersonal && accountKind !== 'company';
    const openingBusiness = accountIsPersonal && accountKind === 'company';
    const hasWorkspaceSetup = Boolean(currentWorkspace?.onboardingCompletedAt);

    function beginEditing() {
        setSaved(false);
        setSaveError('');
        setSaveNeedsSubscriptionReview(false);
        setEditing(true);
    }

    function resetEditing() {
        setAccountKind(currentWorkspace?.accountKind ?? (accountIsPersonal ? 'individual' : 'company'));
        setSubtype(currentWorkspace?.operatorSubtype ?? null);
        setSubtypeCustom(currentWorkspace?.operatorSubtypeCustom ?? '');
        setSaveError('');
        setSaveNeedsSubscriptionReview(false);
        setEditing(false);
    }

    async function save() {
        setSaving(true);
        setSaveError('');
        setSaveNeedsSubscriptionReview(false);
        setSaved(false);
        try {
            const result = await saveAccountWorkspace(vertical, {
                accountKind,
                operatorSubtype: subtype,
                operatorSubtypeCustom: subtypeCustom,
            }, accountKind === 'company' ? accountName.trim() : undefined);
            if (!result.ok || !result.workspace) {
                setSaveError(result.error ?? 'No pudimos guardar el cambio. Intenta nuevamente.');
                setSaveNeedsSubscriptionReview(result.errorCode === 'active_plan_activity_conflict');
                return;
            }
            if (result.accountChanged) {
                window.location.reload();
                return;
            }
            const nextState = {
                workspace: result.workspace,
                canManage: result.canManage ?? true,
                memberRole: result.memberRole ?? null,
            };
            setWorkspaceState(nextState);
            setEditing(false);
            setSaved(true);
            setSaveNeedsSubscriptionReview(false);
            window.dispatchEvent(new CustomEvent('simple:workspace-activity-changed', { detail: { vertical } }));
        } catch {
            setSaveError('No pudimos guardar el cambio. Intenta nuevamente.');
        } finally {
            setSaving(false);
        }
    }

    return (
        <PanelCard size="md" className="space-y-4">
            <PanelBlockHeader
                title="Cómo trabajas"
                description={vertical === 'agenda'
                    ? 'SimpleAgenda usará esta actividad para adaptar tu agenda y perfil profesional. La actividad inmobiliaria y las visitas del equipo se configuran desde SimplePropiedades.'
                    : 'Simple te muestra primero lo que más usas.'}
                actions={canManage && !loading && !loadError && !editing ? (
                    <PanelButton type="button" variant="secondary" onClick={beginEditing}>
                        {hasWorkspaceSetup ? 'Cambiar actividad' : 'Configurar actividad'}
                    </PanelButton>
                ) : null}
            />

            {loading ? (
                <p className="text-sm text-fg-muted">Cargando actividad…</p>
            ) : loadError ? (
                <div className="space-y-3">
                    <PanelNotice tone="error">{loadError}</PanelNotice>
                    <PanelButton type="button" variant="secondary" onClick={() => void load()}>Intentar nuevamente</PanelButton>
                </div>
            ) : !canManage ? (
                <PanelNotice tone="neutral">
                    {hasWorkspaceSetup
                        ? `Este negocio está como ${currentLabel}. Quien lo administra puede cambiarlo.`
                        : 'Quien administra el negocio configurará su actividad. Puedes seguir trabajando.'}
                </PanelNotice>
            ) : editing ? (
                <div className="space-y-4">
                    {canChooseKind ? (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" role="group" aria-label="Tipo de actividad">
                            {tierOptions.map((option) => (
                                <PanelChoiceCard
                                    key={option.tier}
                                    selected={accountKind === option.tier}
                                    disabled={saving}
                                    onClick={() => {
                                        setAccountKind(option.tier);
                                        setSubtype(null);
                                        setSubtypeCustom('');
                                    }}
                                    className="min-h-20"
                                >
                                    <span className="block text-sm font-semibold text-fg">{option.label}</span>
                                    <span className="mt-1 block text-xs leading-5 text-fg-muted">{option.description}</span>
                                </PanelChoiceCard>
                            ))}
                        </div>
                    ) : null}

                    {leavingBusiness ? (
                        <PanelNotice tone="info">
                            Volverás a tu cuenta personal. Lo de {accountName} queda guardado: para verlo, elige de nuevo Empresa.
                        </PanelNotice>
                    ) : null}

                    {accountKind === 'company' ? (
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <PanelField label="Nombre del negocio" required>
                                <input
                                    value={accountName}
                                    maxLength={160}
                                    disabled={saving || (openingBusiness && ownedBusinessNames.length === 1)}
                                    onChange={(event) => setAccountName(event.target.value)}
                                    placeholder="Ej. Inmobiliaria del Valle"
                                    className="form-input"
                                />
                            </PanelField>
                            {openingBusiness ? (
                                <PanelNotice tone="info" className="self-end">
                                    Tu negocio tiene sus propias publicaciones y clientes. Lo de tu cuenta personal queda guardado.
                                </PanelNotice>
                            ) : null}
                        </div>
                    ) : null}

                    <div>
                        <p className="mb-2 text-sm font-medium text-fg">¿Qué describe mejor tu actividad?</p>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" role="group" aria-label="Actividad principal">
                            {subtypeOptions.map((option) => (
                                <PanelChoiceCard
                                    key={option.id}
                                    selected={subtype === option.id}
                                    disabled={saving}
                                    onClick={() => {
                                        const next = normalizeOperatorSubtype(vertical, accountKind, option.id);
                                        setSubtype(next);
                                        if (!isOperatorSubtypeOther(next)) setSubtypeCustom('');
                                    }}
                                    className="min-h-24"
                                >
                                    <span className="block text-sm font-semibold text-fg">{option.label}</span>
                                    {option.description ? (
                                        <span className="mt-1 block text-xs leading-5 text-fg-muted">{option.description}</span>
                                    ) : null}
                                </PanelChoiceCard>
                            ))}
                        </div>
                        <p className="mt-2 text-xs text-fg-muted">Simple usará esta actividad para priorizar las herramientas del panel.</p>
                    </div>

                    {showCustomSubtype ? (
                        <PanelField label="¿A qué te dedicas?" required>
                            <input
                                value={subtypeCustom}
                                maxLength={160}
                                disabled={saving}
                                onChange={(event) => setSubtypeCustom(event.target.value)}
                                placeholder="Describe tu actividad"
                                className="form-input"
                            />
                        </PanelField>
                    ) : null}

                    {saveError ? (
                        <div className="space-y-3">
                            <PanelNotice tone="error">{saveError}</PanelNotice>
                            {saveNeedsSubscriptionReview ? (
                                <Link href="/panel/mi-cuenta/suscripcion" className="inline-flex">
                                    <PanelButton type="button" variant="secondary">Revisar mi suscripción</PanelButton>
                                </Link>
                            ) : null}
                        </div>
                    ) : null}

                    <div className="flex flex-wrap justify-end gap-2 border-t pt-4 border-(--border)">
                        <PanelButton type="button" variant="ghost" onClick={resetEditing} disabled={saving}>Cancelar</PanelButton>
                        <PanelButton
                            type="button"
                            variant="primary"
                            onClick={() => void save()}
                            loading={saving}
                            disabled={!subtype || (showCustomSubtype && !subtypeCustom.trim()) || (accountKind === 'company' && !accountName.trim())}
                        >
                            Guardar actividad
                        </PanelButton>
                    </div>
                </div>
            ) : (
                <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex rounded-full bg-(--bg-muted) px-3 py-1.5 text-sm font-medium text-fg">{currentLabel}</span>
                    {currentWorkspace?.accountKind === 'company' && accountName ? (
                        <span className="text-sm text-fg-muted">{accountName}</span>
                    ) : null}
                    {saved ? <span className="text-sm text-(--color-success-text)">Cambios guardados.</span> : null}
                </div>
            )}
        </PanelCard>
    );
}
