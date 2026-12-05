'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
    fetchAgendaProfile,
    saveAgendaProfile,
} from '@/lib/agenda-api';
import {
    buildSocialPayload,
    loadSocialLinksFromProfile,
    type SocialLink,
} from '@/lib/agenda-mi-negocio-social';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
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
    emptyAgendaSiteExtras,
    normalizeAgendaSiteExtras,
    type AgendaSiteExtras,
    type AccountWorkspaceState,
    type OperatorTier,
} from '@simple/utils';
import {
    BUSINESS_DESCRIPTION_FIELD,
    BUSINESS_PUBLIC_NAME_FIELD,
    BusinessPublicContactCard,
    PanelCard,
    PanelField,
    PanelSectionSaveFooter,
    businessProfileSaveSuccessMessage,
    type BusinessPublicContactForm,
} from '@simple/ui/panel';
import { AgendaMiNegocioLoading, AgendaMiNegocioShell } from '@/components/panel/agenda-mi-negocio-shell';
import { AgendaCredentialsCard } from '@/components/panel/agenda-site-extras-editor';
import {
    IconBriefcase,
    IconBuildingStore,
    IconLoader2,
    IconNotebook,
    IconSparkles,
    IconUser,
} from '@tabler/icons-react';

export default function PerfilConfigPage() {
    const vocab = useAgendaVocab();

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [error, setError] = useState('');
    const [slug, setSlug] = useState('');

    const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
    const [initialAvatarUrl, setInitialAvatarUrl] = useState<string | null>(null);

    const [form, setForm] = useState({
        displayName: '',
        headline: '',
        bio: '',
    });

    const [operator, setOperator] = useState<{
        accountKind: OperatorTier;
        operatorSubtype: string | null;
        operatorSubtypeCustom: string;
    }>({
        accountKind: 'individual',
        operatorSubtype: null,
        operatorSubtypeCustom: '',
    });
    const [workspaceState, setWorkspaceState] = useState<AccountWorkspaceState | null>(null);
    const [activeAccountIsPersonal, setActiveAccountIsPersonal] = useState<boolean | null>(null);
    const [accountName, setAccountName] = useState('');
    const [initialAccountName, setInitialAccountName] = useState('');
    const [contactForm, setContactForm] = useState<BusinessPublicContactForm>({
        publicEmail: '',
        publicPhone: '',
        publicWhatsapp: '',
        websiteUrl: '',
    });
    const [socialLinks, setSocialLinks] = useState<SocialLink[]>([]);
    const [siteExtras, setSiteExtrasState] = useState<AgendaSiteExtras>(() => emptyAgendaSiteExtras());
    const setSiteExtras = (next: AgendaSiteExtras) => {
        setSaved(false);
        setError('');
        setSiteExtrasState(next);
    };

    useEffect(() => {
        const load = async () => {
            const [profile, loadedWorkspace, accountContext] = await Promise.all([
                fetchAgendaProfile(),
                fetchAccountWorkspace('agenda'),
                fetchCurrentAccountContext(),
            ]);
            setWorkspaceState(loadedWorkspace);
            setActiveAccountIsPersonal(accountContext?.account?.isPersonal ?? null);
            const currentAccountName = loadedWorkspace?.accountName ?? '';
            setAccountName(currentAccountName);
            setInitialAccountName(currentAccountName);
            if (profile) {
                setSlug(profile.slug ?? '');
                setAvatarUrl(profile.avatarUrl ?? null);
                setInitialAvatarUrl(profile.avatarUrl ?? null);
                setForm({
                    displayName: profile.displayName ?? '',
                    headline: profile.headline ?? '',
                    bio: profile.bio ?? '',
                });
                const activity = loadedWorkspace?.workspace;
                const profileActivity = activity
                    ? {
                        accountKind: activity.accountKind,
                        operatorSubtype: activity.operatorSubtype,
                        profession: activity.operatorSubtypeCustom,
                    }
                    : accountContext?.account?.isPersonal === true
                        ? {
                            accountKind: profile.accountKind,
                            operatorSubtype: profile.operatorSubtype,
                            profession: profile.profession,
                        }
                        : { accountKind: 'company' as const, operatorSubtype: null, profession: null };
                setOperator(resolveAgendaOperatorFields(profileActivity));
                setContactForm({
                    publicEmail: profile.publicEmail ?? '',
                    publicPhone: profile.publicPhone ?? '',
                    publicWhatsapp: profile.publicWhatsapp ?? '',
                    websiteUrl: profile.websiteUrl ?? '',
                });
                setSocialLinks(loadSocialLinksFromProfile(profile as unknown as Record<string, unknown>));
                setSiteExtrasState(normalizeAgendaSiteExtras(profile.siteExtras));
            }
            setLoading(false);
        };
        void load();
    }, []);

    const workspace = workspaceState?.workspace;
    const canShowActivityEditor = workspaceState !== null
        && (
            workspaceState.workspace !== null
            || (workspaceState.canManage && activeAccountIsPersonal !== null)
        )
        && (workspaceState.canManage || Boolean(workspaceState.workspace?.onboardingCompletedAt));
    const tierLocked = activeAccountIsPersonal === false || (
        activeAccountIsPersonal === null && workspaceState?.workspace?.accountKind === 'company'
    );
    const tierOptions = useMemo(() => getOperatorTierOptions('agenda'), []);
    const subtypes = useMemo(
        () => getOperatorSubtypes('agenda', operator.accountKind),
        [operator.accountKind],
    );
    const showCustomSubtype = isOperatorSubtypeOther(operator.operatorSubtype);

    const customSubtype = operator.operatorSubtype === 'other' ? operator.operatorSubtypeCustom.trim() : '';
    const workspaceChanged = workspaceState?.canManage === true && (
        !workspace?.onboardingCompletedAt
        || workspace.accountKind !== operator.accountKind
        || workspace.operatorSubtype !== operator.operatorSubtype
        || (workspace.operatorSubtypeCustom ?? '') !== customSubtype
        || (operator.accountKind === 'company' && initialAccountName !== accountName.trim())
    );

    const set = (key: keyof typeof form, value: string) => {
        setSaved(false);
        setError('');
        setForm((prev) => ({ ...prev, [key]: value }));
    };

    const setContact = (key: keyof BusinessPublicContactForm, value: string) => {
        setSaved(false);
        setError('');
        setContactForm((prev) => ({ ...prev, [key]: value }));
    };

    const handleSaveAll = async () => {
        if (saving) return;
        setError('');
        setSaved(false);

        if (workspaceChanged && workspaceState?.canManage) {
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
        }

        if (!form.displayName.trim()) {
            setError('Escribe el nombre público que verán tus clientes.');
            return;
        }

        setSaving(true);
        try {
            if (workspaceChanged && workspaceState?.canManage) {
                const workspaceResult = await saveAccountWorkspace('agenda', {
                    accountKind: operator.accountKind,
                    operatorSubtype: operator.operatorSubtype,
                    operatorSubtypeCustom: customSubtype,
                }, operator.accountKind === 'company' ? accountName.trim() : undefined);
                if (!workspaceResult.ok || !workspaceResult.workspace) {
                    setError(workspaceResult.error ?? 'No pudimos actualizar tu rubro o modalidad de cuenta.');
                    return;
                }
                if (workspaceResult.accountChanged) {
                    window.location.reload();
                    return;
                }
                setWorkspaceState({
                    workspace: workspaceResult.workspace,
                    accountName: workspaceResult.accountName,
                    canManage: workspaceResult.canManage ?? true,
                    memberRole: workspaceResult.memberRole ?? null,
                });
                if (operator.accountKind === 'company') {
                    setAccountName(accountName.trim());
                    setInitialAccountName(accountName.trim());
                }
                window.dispatchEvent(new Event('simple:workspace-activity-changed'));
            }

            const result = await saveAgendaProfile({
                ...form,
                headline: form.headline.trim() || null,
                ...(avatarUrl !== initialAvatarUrl ? { avatarUrl } : {}),
                ...contactForm,
                ...buildSocialPayload(socialLinks),
                // Solo trayectoria y convenios: las fotos se guardan en Página web.
                siteExtras: (({ gallery: _gallery, ...rest }) => rest)(normalizeAgendaSiteExtras(siteExtras)),
            });
            if (!result.ok) {
                setError(result.error ?? 'No pudimos guardar tu perfil.');
                return;
            }
            setInitialAvatarUrl(avatarUrl);
            setSaved(true);
            window.dispatchEvent(new CustomEvent('simple:agenda-profile-changed'));
        } catch {
            setError('No pudimos comprobar el guardado. Revisa tu conexión e inténtalo de nuevo.');
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return (
            <AgendaMiNegocioLoading
                activeKey="perfil"
                title="Perfil"
                description="Quién eres, tu trayectoria y cómo te contactan. Lo verán tus clientes en tu página."
                message="Cargando datos de tu perfil..."
            />
        );
    }

    return (
        <AgendaMiNegocioShell
            activeKey="perfil"
            title="Perfil"
            description="Quién eres, tu trayectoria y cómo te contactan. Lo verán tus clientes en tu página."
        >
            <div className="grid min-w-0 gap-6">
                {/* 1. Identidad pública */}
                <div id="agenda-public-profile" className="scroll-mt-24">
                    <PanelCard size="lg" className="space-y-6">
                        <div className="flex flex-wrap items-center justify-between gap-4">
                            <div>
                                <h2 className="text-base font-semibold text-fg">Identidad pública</h2>
                                <p className="text-xs text-fg-muted">
                                    Así te verán tus {vocab.clients} en tu ficha y en tus recordatorios.
                                </p>
                                <div className="mt-1.5">
                                    <Link
                                        href="/panel/mi-negocio/apariencia"
                                        className="text-xs font-semibold text-accent-ink hover:underline"
                                    >
                                        Logo, portada y fotos se editan en Página web →
                                    </Link>
                                </div>
                            </div>

                            {operator.accountKind === 'company' ? (
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-(--border) bg-(--bg-subtle) px-3 py-1 text-xs font-medium text-fg-secondary">
                                    <IconBuildingStore size={13} aria-hidden />
                                    Cuenta de equipo
                                </span>
                            ) : null}
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                            <PanelField
                                label={BUSINESS_PUBLIC_NAME_FIELD.label}
                                required
                                icon={<IconUser size={14} />}
                            >
                                <input
                                    type="text"
                                    value={form.displayName}
                                    onChange={(e) => set('displayName', e.target.value)}
                                    placeholder="Ej. Daniela Morales"
                                    className="form-input"
                                    disabled={saving}
                                />
                            </PanelField>

                            <PanelField
                                label="Especialidad o título corto"
                                icon={<IconSparkles size={14} />}
                            >
                                <input
                                    type="text"
                                    value={form.headline}
                                    onChange={(e) => set('headline', e.target.value)}
                                    maxLength={120}
                                    placeholder="Ej. Psicóloga Clínica · Terapia Adultos"
                                    className="form-input"
                                    disabled={saving}
                                />
                            </PanelField>

                            {/* Rubro / actividad compacto */}
                            {canShowActivityEditor ? (
                                <>
                                    <PanelField
                                        label="Rubro principal"
                                        icon={<IconBriefcase size={14} />}
                                    >
                                        <select
                                            className="form-input"
                                            value={operator.operatorSubtype ?? ''}
                                            disabled={workspaceState?.canManage !== true || saving}
                                            onChange={(event) => {
                                                const nextVal = normalizeOperatorSubtype('agenda', operator.accountKind, event.target.value);
                                                setSaved(false);
                                                setError('');
                                                setOperator((curr) => ({
                                                    ...curr,
                                                    operatorSubtype: nextVal,
                                                    operatorSubtypeCustom: nextVal === OPERATOR_SUBTYPE_OTHER_ID ? curr.operatorSubtypeCustom : '',
                                                }));
                                            }}
                                        >
                                            <option value="">Selecciona tu rubro</option>
                                            {subtypes.map((item) => (
                                                <option key={item.id} value={item.id}>
                                                    {item.label}
                                                </option>
                                            ))}
                                        </select>
                                    </PanelField>

                                    {!tierLocked && workspaceState?.canManage ? (
                                        <PanelField label="Modalidad de cuenta">
                                            <select
                                                className="form-input"
                                                value={operator.accountKind}
                                                disabled={saving}
                                                onChange={(event) => {
                                                    const nextTier = event.target.value as OperatorTier;
                                                    setSaved(false);
                                                    setError('');
                                                    setOperator({
                                                        accountKind: nextTier,
                                                        operatorSubtype: null,
                                                        operatorSubtypeCustom: '',
                                                    });
                                                }}
                                            >
                                                {tierOptions.map((opt) => (
                                                    <option key={opt.tier} value={opt.tier}>
                                                        {opt.label}
                                                    </option>
                                                ))}
                                            </select>
                                        </PanelField>
                                    ) : null}

                                    {operator.accountKind === 'company' && workspaceState?.canManage ? (
                                        <PanelField label="Nombre del equipo o centro" required>
                                            <input
                                                type="text"
                                                value={accountName}
                                                disabled={saving}
                                                onChange={(event) => {
                                                    setSaved(false);
                                                    setError('');
                                                    setAccountName(event.target.value);
                                                }}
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
                                                disabled={workspaceState?.canManage !== true || saving}
                                                onChange={(event) => {
                                                    setSaved(false);
                                                    setError('');
                                                    setOperator((curr) => ({ ...curr, operatorSubtypeCustom: event.target.value }));
                                                }}
                                                maxLength={80}
                                                placeholder="Ej. Fonoaudiología infantil"
                                                className="form-input"
                                            />
                                        </PanelField>
                                    ) : null}
                                </>
                            ) : null}

                            <PanelField
                                label={`${BUSINESS_DESCRIPTION_FIELD.label} (opcional)`}
                                hint="Aparecerá en tu ficha pública y página web."
                                icon={<IconNotebook size={14} />}
                                className="sm:col-span-2"
                            >
                                <textarea
                                    value={form.bio}
                                    onChange={(e) => set('bio', e.target.value)}
                                    placeholder={`Cuéntale a tus ${vocab.clients} sobre ti, tu enfoque y experiencia...`}
                                    rows={4}
                                    className="form-textarea"
                                    disabled={saving}
                                />
                            </PanelField>
                        </div>
                    </PanelCard>
                </div>

                {/* 2. Trayectoria y convenios */}
                <div id="trayectoria" className="scroll-mt-24">
                    <AgendaCredentialsCard value={siteExtras} onChange={setSiteExtras} disabled={saving} />
                </div>

                {/* 3. Contacto y redes */}
                <BusinessPublicContactCard
                    form={contactForm}
                    onFormChange={setContact}
                    socialLinks={socialLinks}
                    onSocialLinksChange={(links) => {
                        setSaved(false);
                        setError('');
                        setSocialLinks(links);
                    }}
                    disabled={saving}
                    contactResetKey={slug}
                />


                <PanelSectionSaveFooter
                    saving={saving}
                    saved={saved}
                    saveError={error || null}
                    onSave={() => void handleSaveAll()}
                    saveLabel="Guardar perfil"
                    savedMessage={businessProfileSaveSuccessMessage('datos')}
                />
            </div>
        </AgendaMiNegocioShell>
    );
}
