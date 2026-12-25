'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import {
    IconCheck,
    IconUpload,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { SimpleAction, SimpleLoading } from '@simple/ui/layout';
import {
    PanelAccountPersonalDataSection,
    PanelAccountPersonalNotificationsConnected,
    PanelField,
    PanelSwitch,
    PanelAccountHelp,
    PanelAccountPlatforms,
    PanelAccountShell,
    bindAccountProfileSection,
    pickAccountTabs,
    type PanelAccountKey,
} from '@simple/ui/panel';
import { AccountThemePreferenceSection } from '@simple/ui/theme';
import { resolveAccountAvatarUrl } from '@simple/utils';
import {
    FANS_CURRENCY_RATES,
    confirmMercadoPagoRedirectFromUrl,
    fansFetch,
    useFansDisplayCurrency,
    type FansCurrencyCode,
} from '@/lib/fans-api';
import { CheckoutBottomSheet, type CheckoutTarget } from '@/components/checkout-sheet';
import { FansShell } from '@/components/fans-shell';
import { CreatorAvatar, GuestAccessCard } from '@/components/fans-ui';
import { StudioWalletPricing } from '@/components/studio-wallet-pricing';

type CuentaTab = Extract<PanelAccountKey, 'datos' | 'seguridad' | 'notificaciones' | 'apariencia' | 'verificacion' | 'plan' | 'plataformas' | 'ayuda'>;

const CUENTA_HREFS: Record<CuentaTab, string> = {
    datos: '/cuenta',
    seguridad: '/cuenta?tab=security',
    notificaciones: '/cuenta?tab=notifications',
    apariencia: '/cuenta?tab=appearance',
    verificacion: '/cuenta?tab=verification',
    plan: '/cuenta?tab=plan',
    plataformas: '/cuenta?tab=platforms',
    ayuda: '/cuenta?tab=help',
};

type AccountSettings = {
    showAdultContent: boolean;
    showInRankings: boolean;
    notifyMessages: boolean;
    notifyOrders: boolean;
    notifyBilling: boolean;
    notifyCreators: boolean;
};

type BlockedProfile = {
    id: string;
    profileId: string;
    handle: string;
    displayName: string;
    avatarUrl?: string | null;
    createdAt: string;
};

const DEFAULT_SETTINGS: AccountSettings = {
    showAdultContent: true,
    showInRankings: true,
    notifyMessages: true,
    notifyOrders: true,
    notifyBilling: true,
    notifyCreators: true,
};

const statusEs = (s: string) =>
    s === 'verified' ? 'Verificada' : s === 'pending' ? 'En revisión' : s === 'suspended' ? 'Suspendida' : s === 'approved' ? 'Aprobada' : s === 'rejected' ? 'Rechazada' : s;

const kycKindLabel = (k?: string | null) =>
    k === 'ai_operator_kyc' ? 'Quien maneja el personaje' : k === 'ai_twin_consent' ? 'Imagen autorizada' : 'Persona real';

function formatKycDate(value?: string | null): string {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' });
}

function resolveCuentaTab(raw: string | null): CuentaTab {
    if (raw === 'pricing') return 'plan';
    return (Object.keys(CUENTA_HREFS) as CuentaTab[]).find((key) => key === raw || CUENTA_HREFS[key].endsWith(`tab=${raw}`)) ?? 'datos';
}

function CuentaContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { user, authLoading, openAuth, refreshSession, logout, requireAuth } = useAuth();
    const rawTab = searchParams.get('tab');

    const [currency, setCurrency] = useFansDisplayCurrency();
    const [tab, setTab] = useState<CuentaTab>(() => resolveCuentaTab(rawTab));
    const [loading, setLoading] = useState(true);
    const [overview, setOverview] = useState<any>(null);
    const [selectedProfileId, setSelectedProfileId] = useState('');
    const [notice, setNotice] = useState<string | null>(null);
    const [checkoutTarget, setCheckoutTarget] = useState<CheckoutTarget | null>(null);

    const [settings, setSettings] = useState<AccountSettings>(DEFAULT_SETTINGS);
    const [blockedProfiles, setBlockedProfiles] = useState<BlockedProfile[]>([]);
    const [savingPrefs, setSavingPrefs] = useState(false);
    const [revokingSessions, setRevokingSessions] = useState(false);
    const [syncingCreatorAvatar, setSyncingCreatorAvatar] = useState(false);
    const [confirmAdultOpen, setConfirmAdultOpen] = useState(false);

    const [verifLegalName, setVerifLegalName] = useState('');
    const [verifBirthDate, setVerifBirthDate] = useState('');
    const [verifCountry, setVerifCountry] = useState('CL');
    const [verifLast4, setVerifLast4] = useState('');
    const [verifTwinEmail, setVerifTwinEmail] = useState('');
    const [verifNotes, setVerifNotes] = useState('');
    const [verifAdultConfirmed, setVerifAdultConfirmed] = useState(false);
    const [verifContractAccepted, setVerifContractAccepted] = useState(false);
    const [verifDocVaultId, setVerifDocVaultId] = useState('');
    const [verifDocName, setVerifDocName] = useState('');
    const [verifSelfieVaultId, setVerifSelfieVaultId] = useState('');
    const [verifSelfieName, setVerifSelfieName] = useState('');
    const [uploadingKycField, setUploadingKycField] = useState<'doc' | 'selfie' | null>(null);
    const [verifSubmitting, setVerifSubmitting] = useState(false);

    const switchTab = useCallback((next: CuentaTab) => {
        setTab(next);
        if (typeof window !== 'undefined') {
            window.history.replaceState(null, '', CUENTA_HREFS[next]);
        }
    }, []);

    useEffect(() => {
        if (rawTab === 'payouts' || rawTab === 'wallet') {
            router.replace('/studio?tab=payouts');
            return;
        }
        if (rawTab) {
            setTab(resolveCuentaTab(rawTab));
        }
    }, [rawTab, router]);

    const loadOverview = useCallback(async (profileIdOverride?: string) => {
        if (!user) {
            setLoading(false);
            return;
        }
        setLoading(true);
        const targetId = profileIdOverride || selectedProfileId;
        const qs = targetId ? `?profileId=${encodeURIComponent(targetId)}` : '';
        const [studioRes, prefsRes] = await Promise.all([
            fansFetch<any>(`/api/fans/studio/overview${qs}`),
            fansFetch<{ settings?: AccountSettings; blockedProfiles?: BlockedProfile[] }>('/api/fans/account/preferences'),
        ]);
        if (studioRes.ok) {
            setOverview(studioRes);
            if (studioRes.activeProfile) {
                setSelectedProfileId(studioRes.activeProfile.id);
            }
        }
        if (prefsRes.ok) {
            if (prefsRes.settings) setSettings(prefsRes.settings);
            if (prefsRes.blockedProfiles) setBlockedProfiles(prefsRes.blockedProfiles);
        }
        setLoading(false);
    }, [user, selectedProfileId]);

    useEffect(() => {
        if (user) void loadOverview();
        else if (!authLoading) setLoading(false);
    }, [user, authLoading, loadOverview]);

    useEffect(() => {
        const mpStatus = searchParams.get('mp');
        if (mpStatus === 'connected' || mpStatus === 'error') {
            const qs = searchParams.toString();
            router.replace(`/studio?tab=payouts${qs ? `&${qs}` : ''}`);
            return;
        }
        if (!user || !searchParams.get('fans_order')) return;
        let active = true;
        void confirmMercadoPagoRedirectFromUrl(window.location.search).then((res) => {
            if (!active || !res.handled) return;
            switchTab('plan');
            setNotice(res.message ?? (res.ok ? 'Pago confirmado.' : 'Pago no completado.'));
            if (res.ok) void loadOverview();
        });
        return () => {
            active = false;
        };
    }, [searchParams, user, loadOverview, router, switchTab]);

    const activeProfile = overview?.activeProfile;
    const activeStudioRole = (activeProfile?.studioRole ?? overview?.studioRole ?? 'owner') as string;
    const canViewFinancials = ['owner', 'manager', 'accounting'].includes(activeStudioRole);
    const userAvatarUrl = resolveAccountAvatarUrl(user?.avatar);

    useEffect(() => {
        if (!loading && !activeProfile && (tab === 'verificacion' || tab === 'plan')) {
            switchTab('datos');
        }
    }, [loading, activeProfile, tab, switchTab]);

    async function handleUpdateSetting(patch: Partial<AccountSettings>) {
        const prev = settings;
        const next = { ...settings, ...patch };
        setSettings(next);
        setSavingPrefs(true);
        const res = await fansFetch<{ settings?: AccountSettings }>('/api/fans/account/preferences', {
            method: 'PATCH',
            body: JSON.stringify(patch),
        });
        setSavingPrefs(false);
        if (res.ok && res.settings) {
            setSettings(res.settings);
            setNotice('Guardado.');
        } else {
            setSettings(prev);
            setNotice(res.error || 'No se pudo guardar la preferencia.');
        }
    }

    async function handleSyncCreatorAvatar() {
        if (!activeProfile || !userAvatarUrl) return;
        setSyncingCreatorAvatar(true);
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ avatarUrl: userAvatarUrl }),
        });
        setSyncingCreatorAvatar(false);
        if (res.ok) {
            setNotice(`Foto sincronizada con @${activeProfile.handle}.`);
            void loadOverview();
        } else {
            setNotice(res.error || 'No se pudo sincronizar la foto.');
        }
    }

    async function handleRevokeOtherSessions() {
        setRevokingSessions(true);
        const res = await fansFetch('/api/auth/sessions/revoke-others', {
            method: 'POST',
            body: JSON.stringify({}),
        });
        setRevokingSessions(false);
        setNotice(res.ok ? 'Cerramos tu cuenta en los demás equipos.' : (res.error || 'No se pudieron cerrar las sesiones.'));
    }

    async function handleUnblockProfile(profileId: string) {
        const res = await fansFetch(`/api/fans/account/blocks/${encodeURIComponent(profileId)}`, {
            method: 'DELETE',
        });
        if (res.ok) {
            setBlockedProfiles((prev) => prev.filter((b) => b.profileId !== profileId));
            setNotice('Perfil desbloqueado.');
        } else {
            setNotice(res.error || 'No se pudo desbloquear.');
        }
    }

    async function handleUploadKycAsset(field: 'doc' | 'selfie', files: FileList | null) {
        const file = files?.[0];
        if (!activeProfile || !file) return;
        setUploadingKycField(field);
        const fd = new FormData();
        fd.append('file', file);
        fd.append('folderName', '__kyc_private__');
        fd.append('title', field === 'doc' ? 'KYC Documento' : 'KYC Selfie');
        const res = await fetch(`/api/fans/studio/profiles/${activeProfile.id}/vault/upload`, {
            method: 'POST',
            credentials: 'include',
            body: fd,
        });
        const json = await res.json().catch(() => ({ ok: false }));
        setUploadingKycField(null);
        if (res.ok && json.item?.id) {
            if (field === 'doc') {
                setVerifDocVaultId(json.item.id);
                setVerifDocName(file.name);
            } else {
                setVerifSelfieVaultId(json.item.id);
                setVerifSelfieName(file.name);
            }
            setNotice(field === 'doc' ? 'Documento adjuntado en resguardo privado.' : 'Selfie adjuntada en resguardo privado.');
        } else {
            setNotice(json.error || 'No se pudo subir el respaldo.');
        }
    }

    async function handleSubmitVerification(e: React.FormEvent) {
        e.preventDefault();
        if (!activeProfile || !verifLegalName.trim()) return;
        if (!verifAdultConfirmed) {
            setNotice('Debes confirmar que eres mayor de 18 años y titular del documento.');
            return;
        }
        if (activeProfile.creatorKind !== 'human_verified' && !verifContractAccepted) {
            setNotice('Debes aceptar la declaración de transparencia IA y autorización de imagen.');
            return;
        }
        const pendingVerif = ((overview?.verifications ?? []) as any[]).find((v) => v.status === 'pending');
        const hasDoc = Boolean(verifDocVaultId || pendingVerif?.hasDocumentFront);
        const hasSelfie = Boolean(verifSelfieVaultId || pendingVerif?.hasSelfie);
        if (!hasDoc || !hasSelfie) {
            setNotice('Adjunta la foto de tu documento y una selfie sosteniéndolo. Sin ellas no podemos comprobar tu edad.');
            return;
        }
        setVerifSubmitting(true);
        const kind = activeProfile.creatorKind === 'ai_virtual'
            ? 'ai_operator_kyc'
            : activeProfile.creatorKind === 'ai_authorized_twin'
                ? 'ai_twin_consent'
                : 'human_2257';
        const res = await fansFetch<{ updated?: boolean }>(`/api/fans/studio/profiles/${activeProfile.id}/kyc`, {
            method: 'POST',
            body: JSON.stringify({
                kind,
                fullLegalName: verifLegalName.trim(),
                birthDate: verifBirthDate,
                documentCountry: verifCountry,
                documentLast4: verifLast4.trim() || undefined,
                livenessSelfieConfirmed: verifAdultConfirmed,
                likenessContractAccepted: activeProfile.creatorKind === 'human_verified' ? true : verifContractAccepted,
                twinRealPersonEmail: activeProfile.creatorKind === 'ai_authorized_twin' ? (verifTwinEmail.trim() || null) : null,
                evidenceNotes: verifNotes.trim() || undefined,
                documentFrontVaultId: verifDocVaultId || undefined,
                selfieVaultId: verifSelfieVaultId || undefined,
            }),
        });
        setVerifSubmitting(false);
        if (res.ok) {
            setVerifLegalName('');
            setVerifLast4('');
            setVerifNotes('');
            setVerifDocVaultId('');
            setVerifDocName('');
            setVerifSelfieVaultId('');
            setVerifSelfieName('');
            setNotice(res.updated ? 'Actualizamos tus datos.' : 'Recibimos tus datos. Te avisaremos cuando estén revisados.');
            void loadOverview();
        } else {
            setNotice(res.error || 'No pudimos enviar tu verificación.');
        }
    }

    async function handleEnableAdultLane() {
        if (!activeProfile) return;
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ contentLane: 'adult_verified' }),
        });
        setConfirmAdultOpen(false);
        setNotice(res.ok ? 'Listo, ahora publicas para mayores de 18.' : (res.error || 'Se requiere verificación de identidad aprobada.'));
        void loadOverview();
    }

    const accountTabs = pickAccountTabs(CUENTA_HREFS).filter((item) => activeProfile || (item.key !== 'verificacion' && item.key !== 'plan'));

    const boundAccountProps = bindAccountProfileSection({
        user,
        appLabel: 'SimpleFans',
        activeSection: tab === 'seguridad' ? 'security' : 'personal',
        roleLabel: activeProfile ? 'Creador SimpleFans' : 'Fan SimpleFans',
        refreshSession,
        logout,
        requireAuth,
    });

    const setting = (key: keyof AccountSettings, title: string, detail: string) => (
        <div className="simple-row justify-between">
            <span className="min-w-0"><span className="simple-row__title simple-row__title--wrap">{title}</span><span className="block text-sm text-(--fg-muted)">{detail}</span></span>
            <PanelSwitch checked={settings[key]} disabled={savingPrefs} ariaLabel={title} onChange={(next) => void handleUpdateSetting({ [key]: next })} />
        </div>
    );
    const verifications = (overview?.verifications ?? []) as any[];
    const isVerified = activeProfile?.verificationStatus === 'verified';
    const lastVerification = isVerified ? null : verifications[0] ?? null;
    const isAdult = activeProfile?.contentLane === 'adult_verified';
    const fileField = (field: 'doc' | 'selfie', title: string, name: string) => (
        <label className="simple-option cursor-pointer items-center! bg-(--bg-subtle)!">
            {name ? <IconCheck size={22} className="shrink-0" aria-hidden /> : <IconUpload size={22} className="shrink-0" aria-hidden />}
            <span className="min-w-0"><span className="block font-semibold">{title}</span><span className="block truncate text-sm text-(--fg-muted)">{uploadingKycField === field ? 'Subiendo…' : name || 'Elegir foto'}</span></span>
            <input type="file" accept="image/*" className="sr-only" disabled={uploadingKycField !== null} onChange={(e) => { void handleUploadKycAsset(field, e.target.files); e.target.value = ''; }} />
        </label>
    );

    if (!authLoading && !user) {
        return (
            <FansShell currency={currency} onCurrencyChange={setCurrency}>
                <div className="container-app py-4 lg:pt-0 lg:pb-8"><GuestAccessCard title="Configuración" description="Entra para ver tus datos, avisos y seguridad." onCtaClick={() => openAuth('login')} /></div>
            </FansShell>
        );
    }

    return (
        <FansShell currency={currency} onCurrencyChange={setCurrency}>
            <PanelAccountShell tabs={accountTabs} activeKey={tab} onTabChange={(key) => switchTab(key as CuentaTab)}>
                {notice ? <div className="simple-notice" role="status"><span>{notice}</span><button type="button" className="simple-link" onClick={() => setNotice(null)}>Cerrar</button></div> : null}

                {loading && !overview ? <SimpleLoading /> : (
                    <>
                        {activeProfile && (tab === 'verificacion' || tab === 'plan') && (overview?.profiles?.length ?? 0) > 1 ? (
                            <select aria-label="Página" value={selectedProfileId} onChange={(e) => void loadOverview(e.target.value)} className="form-select bg-(--surface)!">
                                {overview.profiles.map((profile: any) => <option key={profile.id} value={profile.id}>{profile.displayName}</option>)}
                            </select>
                        ) : null}

                        {tab === 'datos' ? (
                            <>
                                <PanelAccountPersonalDataSection {...boundAccountProps} activeSection="personal" phoneMode="international" onEditEmail={() => switchTab('seguridad')} personalDescription="Así apareces en tus mensajes, comentarios y compras." />
                                <section className="simple-card px-5 py-2">
                                    {setting('showAdultContent', 'Contenido para mayores de 18', 'Aparece en Inicio y Explorar.')}
                                    {setting('showInRankings', 'Aparecer entre los mejores fans', 'Tu nombre se ve en las páginas de los creadores que apoyas.')}
                                </section>
                                {activeProfile ? (
                                    <section className="simple-card grid gap-4 p-5">
                                        <div><h2 className="type-section-title">Tu página de creador</h2><p className="mt-1 text-(--fg-muted)">Tiene su propia foto y su propio nombre.</p></div>
                                        <div className="flex flex-wrap gap-2">
                                            <Link href="/studio?tab=page" className="simple-chip simple-chip--ink">Editar mi página</Link>
                                            {userAvatarUrl ? <button type="button" disabled={syncingCreatorAvatar} onClick={() => void handleSyncCreatorAvatar()} className="simple-chip simple-chip--soft">{syncingCreatorAvatar ? 'Cambiando…' : 'Usar ahí mi foto personal'}</button> : null}
                                        </div>
                                    </section>
                                ) : (
                                    <section className="simple-card simple-card--signal grid gap-5 p-6">
                                        <div><h2 className="type-section-title">¿Quieres crear contenido?</h2><p className="mt-1">Abre tu página y cobra directo en tu cuenta.</p></div>
                                        <Link href="/studio" className="simple-card__button">Abrir mi página</Link>
                                    </section>
                                )}
                            </>
                        ) : null}

                        {tab === 'apariencia' ? (
                            <>
                                <AccountThemePreferenceSection />
                                <section className="simple-card px-5 py-2">
                                    <div className="simple-row justify-between">
                                        <label htmlFor="fans-moneda" className="font-semibold">Ver precios en</label>
                                        <select id="fans-moneda" value={currency} onChange={(e) => setCurrency(e.target.value as FansCurrencyCode)} className="form-select w-auto! max-w-[60%]">
                                            {Object.values(FANS_CURRENCY_RATES).map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
                                        </select>
                                    </div>
                                </section>
                            </>
                        ) : null}

                        {tab === 'plataformas' ? <PanelAccountPlatforms current="fans" /> : null}
                        {tab === 'ayuda' ? <PanelAccountHelp appLabel="SimpleFans" /> : null}

                        {tab === 'seguridad' ? (
                            <>
                                <PanelAccountPersonalDataSection {...boundAccountProps} activeSection="security" showEcosystemPlatforms={false} />
                                <section className="simple-card flex flex-wrap items-center justify-between gap-4 p-5">
                                    <div><h2 className="text-xl font-semibold tracking-tight">Otros equipos</h2><p className="text-(--fg-muted)">Cierra tu cuenta en todos lados menos aquí.</p></div>
                                    <button type="button" disabled={revokingSessions} onClick={() => void handleRevokeOtherSessions()} className="simple-chip simple-chip--soft">{revokingSessions ? 'Cerrando…' : 'Cerrar en los demás'}</button>
                                </section>
                                {blockedProfiles.length > 0 ? (
                                    <section className="grid gap-3">
                                        <h2 className="type-section-title">Bloqueados</h2>
                                        <ul className="simple-card px-5 py-2">
                                            {blockedProfiles.map((blocked) => (
                                                <li key={blocked.id} className="simple-row">
                                                    <CreatorAvatar src={blocked.avatarUrl} name={blocked.displayName} />
                                                    <span className="min-w-0 flex-1"><span className="simple-row__title">{blocked.displayName}</span><span className="simple-row__detail">@{blocked.handle}</span></span>
                                                    <button type="button" onClick={() => void handleUnblockProfile(blocked.profileId)} className="simple-chip simple-chip--soft">Desbloquear</button>
                                                </li>
                                            ))}
                                        </ul>
                                    </section>
                                ) : null}
                            </>
                        ) : null}

                        {tab === 'notificaciones' ? (
                            <>
                                <section className="simple-card px-5 py-2">
                                    {setting('notifyMessages', 'Mensajes', 'Cuando alguien te escribe.')}
                                    {setting('notifyOrders', 'Pedidos', 'Cuando cambia o llega un pedido.')}
                                    {setting('notifyBilling', 'Pagos y suscripciones', 'Cobros, vencimientos y devoluciones.')}
                                    {setting('notifyCreators', 'Creadores que sigues', 'Cuando publican o transmiten en vivo.')}
                                </section>
                                <PanelAccountPersonalNotificationsConnected appLabel="SimpleFans" />
                            </>
                        ) : null}

                        {tab === 'verificacion' && activeProfile ? (
                            <>
                                <section className="simple-card grid gap-3 p-5 lg:p-6">
                                    <h2 className="type-section-title">{isVerified ? 'Tu identidad está verificada' : lastVerification?.status === 'pending' ? 'Estamos revisando tus datos' : lastVerification?.status === 'rejected' ? 'Necesitamos que lo intentes otra vez' : 'Verifica quién eres'}</h2>
                                    <p className="text-(--fg-muted)">{isVerified ? 'Ya puedes publicar y cobrar.' : lastVerification?.status === 'pending' ? 'Te avisaremos cuando esté lista. Si algo quedó mal, puedes enviarla de nuevo.' : lastVerification?.status === 'rejected' ? lastVerification.rejectionReason || 'Revisa tus datos o usa una foto más clara.' : 'Lo pedimos una vez, antes de publicar o cobrar. Al aprobarla empiezan tus 14 días de prueba.'}</p>
                                    {verifications.length > 0 ? (
                                        <ul className="border-t border-(--border)">
                                            {verifications.map((item) => (
                                                <li key={item.id} className="simple-row justify-between">
                                                    <span className="min-w-0"><span className="simple-row__title">{item.fullLegalName}</span><span className="block text-sm text-(--fg-muted)">{[kycKindLabel(item.kind), item.documentLast4 ? `documento terminado en ${item.documentLast4}` : null, formatKycDate(item.createdAt)].filter(Boolean).join(', ')}</span></span>
                                                    <span className="shrink-0 text-sm">{isVerified && item.status === 'pending' ? 'Verificada' : statusEs(item.status)}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    ) : null}
                                </section>

                                {!isVerified ? (
                                    <form onSubmit={handleSubmitVerification} className="simple-card grid gap-5 p-5 lg:p-6">
                                        <PanelField label="Nombre completo, como en tu documento"><input required value={verifLegalName} onChange={(e) => setVerifLegalName(e.target.value)} autoComplete="name" className="form-input" /></PanelField>
                                        <div className="grid gap-4 sm:grid-cols-3">
                                            <PanelField label="Fecha de nacimiento"><input required type="date" value={verifBirthDate} onChange={(e) => setVerifBirthDate(e.target.value)} className="form-input" /></PanelField>
                                            <PanelField label="País del documento">
                                                <select value={verifCountry} onChange={(e) => setVerifCountry(e.target.value)} className="form-select">
                                                    <option value="AR">Argentina</option>
                                                    <option value="BR">Brasil</option>
                                                    <option value="CL">Chile</option>
                                                    <option value="CO">Colombia</option>
                                                    <option value="ES">España</option>
                                                    <option value="US">Estados Unidos</option>
                                                    <option value="MX">México</option>
                                                    <option value="PE">Perú</option>
                                                    <option value="UY">Uruguay</option>
                                                </select>
                                            </PanelField>
                                            <PanelField label="Últimos 4 del documento"><input maxLength={4} value={verifLast4} onChange={(e) => setVerifLast4(e.target.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4))} className="form-input" /></PanelField>
                                        </div>
                                        {activeProfile.creatorKind === 'ai_authorized_twin' ? <PanelField label="Correo de la persona que autoriza su imagen"><input required type="email" value={verifTwinEmail} onChange={(e) => setVerifTwinEmail(e.target.value)} className="form-input" /></PanelField> : null}
                                        <div className="grid gap-2 sm:grid-cols-2">
                                            {fileField('doc', 'Foto de tu documento', verifDocName)}
                                            {fileField('selfie', 'Foto tuya con el documento', verifSelfieName)}
                                        </div>
                                        <PanelField label="Algo que debamos saber, opcional"><input value={verifNotes} onChange={(e) => setVerifNotes(e.target.value)} className="form-input" /></PanelField>
                                        <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" checked={verifAdultConfirmed} onChange={(e) => setVerifAdultConfirmed(e.target.checked)} className="mt-1 size-5 shrink-0 accent-(--fg)" /><span>Tengo más de 18 años y el documento es mío.</span></label>
                                        {activeProfile.creatorKind !== 'human_verified' ? <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" checked={verifContractAccepted} onChange={(e) => setVerifContractAccepted(e.target.checked)} className="mt-1 size-5 shrink-0 accent-(--fg)" /><span>Avisaré que uso inteligencia artificial y tengo permiso para usar esta imagen.</span></label> : null}
                                        <SimpleAction type="submit" disabled={verifSubmitting || uploadingKycField !== null}>{verifSubmitting ? 'Enviando…' : 'Enviar'}</SimpleAction>
                                    </form>
                                ) : null}

                                <section className="simple-card grid gap-4 p-5 lg:p-6">
                                    <div><h2 className="type-section-title">Para quién publicas</h2><p className="mt-1 text-(--fg-muted)">{isAdult ? 'Solo para mayores de 18.' : 'Para todo público.'}</p></div>
                                    {!isAdult && confirmAdultOpen ? (
                                        <>
                                            <p>Si publicas para mayores de 18 no podrás cobrar con Mercado Pago, porque no acepta ese contenido. Cobrarás en dólares digitales.</p>
                                            <div className="flex flex-wrap gap-2">
                                                <button type="button" onClick={() => void handleEnableAdultLane()} className="simple-chip simple-chip--ink">Sí, activar</button>
                                                <button type="button" onClick={() => setConfirmAdultOpen(false)} className="simple-chip simple-chip--soft">Cancelar</button>
                                            </div>
                                        </>
                                    ) : !isAdult ? <button type="button" onClick={() => setConfirmAdultOpen(true)} className="simple-chip simple-chip--soft justify-self-start">Publicar para mayores de 18</button> : null}
                                </section>
                            </>
                        ) : null}

                        {tab === 'plan' && activeProfile ? (canViewFinancials ? (
                            <StudioWalletPricing
                                profile={activeProfile}
                                wallet={overview?.wallet}
                                plans={overview?.plans ?? []}
                                featuredBoosts={overview?.featuredBoosts ?? []}
                                studioCoverage={overview?.studioCoverage ?? null}
                                studioExtraProfileAddon={overview?.studioExtraProfileAddon ?? null}
                                platformBilling={overview?.platformBilling ?? null}
                                usdcNetworks={overview?.usdcNetworks ?? []}
                                section="plan"
                                displayCurrency={currency}
                                onGoToProfiles={() => router.push('/studio?tab=agency')}
                                onRefresh={() => void loadOverview()}
                                onNotice={setNotice}
                                onOpenCheckout={setCheckoutTarget}
                            />
                        ) : <p className="text-(--fg-muted)">Solo el dueño de la página o quien lleva sus finanzas puede cambiar el plan.</p>) : null}
                    </>
                )}
            </PanelAccountShell>

            <CheckoutBottomSheet
                target={checkoutTarget}
                onClose={() => setCheckoutTarget(null)}
                onSuccess={(msg) => {
                    setCheckoutTarget(null);
                    setNotice(msg || 'Pago confirmado.');
                    void loadOverview();
                }}
            />
        </FansShell>
    );
}

export default function CuentaPage() {
    return (
        <Suspense fallback={null}>
            <CuentaContent />
        </Suspense>
    );
}
