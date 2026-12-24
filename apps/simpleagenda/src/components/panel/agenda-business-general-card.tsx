'use client';

import { useEffect, useMemo, useState } from 'react';
import { IconBriefcase, IconBuildingStore } from '@tabler/icons-react';
import {
    fetchAccountWorkspace,
    fetchCurrentAccountContext,
    getOperatorSubtypes,
    getOperatorTierOptions,
    isOperatorSubtypeOther,
    normalizeOperatorSubtype,
    OPERATOR_SUBTYPE_OTHER_ID,
    requiresOperatorSubtype,
    requiresOperatorSubtypeCustom,
    resolveAgendaOperatorFields,
    saveAccountWorkspace,
    type AccountWorkspaceState,
    type OperatorTier,
} from '@simple/utils';
import {
    PanelBlockHeader,
    PanelCard,
    PanelField,
    PanelNotice,
    PanelSectionSaveFooter,
} from '@simple/ui/panel';
import Link from 'next/link';
import { fetchAgendaProfile } from '@/lib/agenda-api';
import { useAgendaTeamAccess } from '@/components/panel/use-agenda-team-access';

/** Rubro, tipo de cuenta y nombre del equipo: definen cómo se adapta el panel. */
export function AgendaBusinessGeneralCard() {
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [error, setError] = useState('');

    const [operator, setOperator] = useState<{
        accountKind: OperatorTier;
        operatorSubtype: string | null;
        operatorSubtypeCustom: string;
    }>({ accountKind: 'individual', operatorSubtype: null, operatorSubtypeCustom: '' });
    const [workspaceState, setWorkspaceState] = useState<AccountWorkspaceState | null>(null);
    const [activeAccountIsPersonal, setActiveAccountIsPersonal] = useState<boolean | null>(null);
    const [accountName, setAccountName] = useState('');
    const [initialAccountName, setInitialAccountName] = useState('');

    useEffect(() => {
        let active = true;
        void Promise.all([
            fetchAgendaProfile(),
            fetchAccountWorkspace('agenda'),
            fetchCurrentAccountContext(),
        ]).then(([profile, loadedWorkspace, accountContext]) => {
            if (!active) return;
            setWorkspaceState(loadedWorkspace);
            setActiveAccountIsPersonal(accountContext?.account?.isPersonal ?? null);
            const currentAccountName = loadedWorkspace?.accountName ?? '';
            setAccountName(currentAccountName);
            setInitialAccountName(currentAccountName);
            const activity = loadedWorkspace?.workspace;
            const profileActivity = activity
                ? {
                    accountKind: activity.accountKind,
                    operatorSubtype: activity.operatorSubtype,
                    profession: activity.operatorSubtypeCustom,
                }
                : accountContext?.account?.isPersonal === true && profile
                    ? {
                        accountKind: profile.accountKind,
                        operatorSubtype: profile.operatorSubtype,
                        profession: profile.profession,
                    }
                    : { accountKind: 'company' as const, operatorSubtype: null, profession: null };
            setOperator(resolveAgendaOperatorFields(profileActivity));
            setLoading(false);
        }).catch(() => {
            if (active) setLoading(false);
        });
        return () => { active = false; };
    }, []);

    const workspace = workspaceState?.workspace;
    const canManage = workspaceState?.canManage === true;
    const canShowEditor = workspaceState !== null
        && (workspaceState.workspace !== null || (canManage && activeAccountIsPersonal !== null))
        && (canManage || Boolean(workspaceState.workspace?.onboardingCompletedAt));
    const tierLocked = activeAccountIsPersonal === false || (
        activeAccountIsPersonal === null && workspace?.accountKind === 'company'
    );
    const tierOptions = useMemo(() => getOperatorTierOptions('agenda'), []);
    // Centro o empresa es del plan Negocios: primero se contrata y después se cambia el tipo de cuenta.
    const teamAccess = useAgendaTeamAccess();
    const companyNeedsPlan = activeAccountIsPersonal === true
        && workspace?.accountKind !== 'company'
        && teamAccess !== null
        && !teamAccess.hasBusinessPlan;
    const subtypes = useMemo(
        () => getOperatorSubtypes('agenda', operator.accountKind),
        [operator.accountKind],
    );
    const showCustomSubtype = isOperatorSubtypeOther(operator.operatorSubtype);
    const customSubtype = operator.operatorSubtype === 'other' ? operator.operatorSubtypeCustom.trim() : '';
    const changed = canManage && (
        !workspace?.onboardingCompletedAt
        || workspace.accountKind !== operator.accountKind
        || workspace.operatorSubtype !== operator.operatorSubtype
        || (workspace.operatorSubtypeCustom ?? '') !== customSubtype
        || (operator.accountKind === 'company' && initialAccountName !== accountName.trim())
    );

    const touch = () => {
        setSaved(false);
        setError('');
    };

    const handleSave = async () => {
        if (saving || !canManage) return;
        touch();
        if (!changed) {
            setSaved(true);
            return;
        }
        if (requiresOperatorSubtype(operator.accountKind, subtypes) && !operator.operatorSubtype) {
            setError('Selecciona tu rubro principal.');
            return;
        }
        if (requiresOperatorSubtypeCustom(operator.operatorSubtype) && !operator.operatorSubtypeCustom.trim()) {
            setError('Describe tu rubro en el campo personalizado.');
            return;
        }
        if (operator.accountKind === 'company' && !accountName.trim()) {
            setError('Escribe el nombre de tu empresa o equipo.');
            return;
        }
        setSaving(true);
        try {
            const result = await saveAccountWorkspace('agenda', {
                accountKind: operator.accountKind,
                operatorSubtype: operator.operatorSubtype,
                operatorSubtypeCustom: customSubtype,
            }, operator.accountKind === 'company' ? accountName.trim() : undefined);
            if (!result.ok || !result.workspace) {
                setError(result.error ?? 'No pudimos actualizar tu rubro o tipo de cuenta.');
                return;
            }
            if (result.accountChanged) {
                window.location.reload();
                return;
            }
            setWorkspaceState({
                workspace: result.workspace,
                accountName: result.accountName,
                canManage: result.canManage ?? true,
                memberRole: result.memberRole ?? null,
            });
            if (operator.accountKind === 'company') {
                setAccountName(accountName.trim());
                setInitialAccountName(accountName.trim());
            }
            setSaved(true);
            window.dispatchEvent(new Event('simple:workspace-activity-changed'));
            window.dispatchEvent(new CustomEvent('simple:agenda-profile-changed'));
        } catch {
            setError('No pudimos comprobar el guardado. Revisa tu conexión e inténtalo de nuevo.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <PanelCard size="lg" className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <PanelBlockHeader
                    title="Rubro y tipo de cuenta"
                    description="Tu rubro adapta el panel: nombres, campos de la ficha y sugerencias."
                    className="mb-0"
                />
                {operator.accountKind === 'company' ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-(--border) bg-(--bg-subtle) px-3 py-1 text-xs font-medium text-fg-secondary">
                        <IconBuildingStore size={13} aria-hidden />
                        Cuenta de equipo
                    </span>
                ) : null}
            </div>

            {loading ? (
                <p role="status" className="text-sm text-fg-muted">Cargando…</p>
            ) : !canShowEditor ? (
                <PanelNotice tone="info">Solo quien administra la cuenta puede cambiar el rubro.</PanelNotice>
            ) : (
                <>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <PanelField label="Rubro principal" icon={<IconBriefcase size={14} />}>
                            <select
                                className="form-input"
                                value={operator.operatorSubtype ?? ''}
                                disabled={!canManage || saving}
                                onChange={(event) => {
                                    const nextVal = normalizeOperatorSubtype('agenda', operator.accountKind, event.target.value);
                                    touch();
                                    setOperator((curr) => ({
                                        ...curr,
                                        operatorSubtype: nextVal,
                                        operatorSubtypeCustom: nextVal === OPERATOR_SUBTYPE_OTHER_ID ? curr.operatorSubtypeCustom : '',
                                    }));
                                }}
                            >
                                <option value="">Selecciona tu rubro</option>
                                {subtypes.map((item) => (
                                    <option key={item.id} value={item.id}>{item.label}</option>
                                ))}
                            </select>
                        </PanelField>

                        {!tierLocked && canManage ? (
                            <PanelField label="Tipo de cuenta">
                                <select
                                    className="form-input"
                                    value={operator.accountKind}
                                    disabled={saving}
                                    onChange={(event) => {
                                        touch();
                                        setOperator({
                                            accountKind: event.target.value as OperatorTier,
                                            operatorSubtype: null,
                                            operatorSubtypeCustom: '',
                                        });
                                    }}
                                >
                                    {tierOptions.map((opt) => (
                                        <option key={opt.tier} value={opt.tier} disabled={opt.tier === 'company' && companyNeedsPlan}>
                                            {opt.tier === 'company' && companyNeedsPlan ? `${opt.label} · requiere plan Negocios` : opt.label}
                                        </option>
                                    ))}
                                </select>
                            </PanelField>
                        ) : null}

                        {!tierLocked && canManage && companyNeedsPlan ? (
                            <p className="text-xs leading-relaxed text-fg-muted sm:col-span-2">
                                ¿Vas a atender con más profesionales? Primero contrata el plan Negocios en{' '}
                                <Link href="/panel/configuracion/plan" className="font-semibold text-fg underline underline-offset-2">Plan y facturación</Link>
                                {' '}y luego cambia aquí el tipo de cuenta a centro o empresa. Tu plan pasa a la cuenta del centro.
                            </p>
                        ) : null}

                        {operator.accountKind === 'company' && canManage ? (
                            <PanelField label="Nombre del equipo o centro" required>
                                <input
                                    type="text"
                                    value={accountName}
                                    disabled={saving}
                                    onChange={(event) => { touch(); setAccountName(event.target.value); }}
                                    maxLength={160}
                                    placeholder="Ej. Centro Norte"
                                    className="form-input"
                                />
                            </PanelField>
                        ) : null}

                        {showCustomSubtype ? (
                            <PanelField label="Describe tu rubro" required className="sm:col-span-2">
                                <input
                                    type="text"
                                    value={operator.operatorSubtypeCustom}
                                    disabled={!canManage || saving}
                                    onChange={(event) => {
                                        touch();
                                        setOperator((curr) => ({ ...curr, operatorSubtypeCustom: event.target.value }));
                                    }}
                                    maxLength={80}
                                    placeholder="Ej. Fonoaudiología infantil"
                                    className="form-input"
                                />
                            </PanelField>
                        ) : null}
                    </div>

                    {canManage ? (
                        <PanelSectionSaveFooter
                            saving={saving}
                            saved={saved}
                            saveError={error || null}
                            onSave={() => void handleSave()}
                            saveLabel="Guardar"
                            savedMessage="Datos del negocio guardados."
                        />
                    ) : null}
                </>
            )}
        </PanelCard>
    );
}
