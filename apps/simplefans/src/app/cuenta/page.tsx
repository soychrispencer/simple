'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import {
    IconActivity,
    IconArrowRight,
    IconBan,
    IconBell,
    IconCheck,
    IconCompass,
    IconDevices,
    IconLock,
    IconMessageCircle,
    IconShieldCheck,
    IconSparkles,
    IconUpload,
    IconUserCheck,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import {
    PanelAccountPersonalDataSection,
    PanelAccountPersonalNotificationsConnected,
    bindAccountProfileSection,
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
import { StudioWalletPricing } from '@/components/studio-wallet-pricing';

type CuentaTab = 'personal' | 'security' | 'notifications' | 'verification' | 'plan';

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

const PLAN_LABEL_ES: Record<string, string> = {
    starter: 'Inicial',
    free: 'Inicial',
    impulse: 'Inicial',
    creator: 'Creador',
    pro: 'Creador',
    studio: 'Estudio / Agencia',
};

const statusEs = (s: string) =>
    s === 'verified' ? 'Verificado' : s === 'pending' ? 'Pendiente' : s === 'suspended' ? 'Suspendido' : s === 'approved' ? 'Aprobado' : s === 'rejected' ? 'Rechazado' : s;

const billingStatusEs = (s?: string) =>
    s === 'pending_verification' ? 'Pendiente verificación (sin iniciar prueba)'
        : s === 'trialing' ? 'Prueba gratis 14 días'
            : s === 'active' ? 'Suscripción activa'
                : s === 'grace' ? 'Período de gracia'
                    : s === 'paused' ? 'Pausado por renovación'
                        : s === 'suspended' ? 'Suspendido' : 'Activo';

const kycKindLabel = (k?: string | null) =>
    k === 'ai_operator_kyc' ? 'Operador IA' : k === 'ai_twin_consent' ? 'Gemelo IA autorizado' : 'Persona real (+18)';

function formatKycDate(value?: string | null): string {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' });
}

function resolveCuentaTab(raw: string | null): CuentaTab {
    if (raw === 'security' || raw === 'seguridad') return 'security';
    if (raw === 'notifications' || raw === 'notificaciones') return 'notifications';
    if (raw === 'verification' || raw === 'verificacion') return 'verification';
    if (raw === 'plan' || raw === 'pricing') return 'plan';
    return 'personal';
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
            const nextUrl = next === 'personal' ? '/cuenta' : `/cuenta?tab=${next}`;
            window.history.replaceState(null, '', nextUrl);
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
    const isAgencyPlan = activeProfile?.saasPlan === 'studio' || (overview?.profiles?.length ?? 0) > 1;
    const userAvatarUrl = resolveAccountAvatarUrl(user?.avatar);

    useEffect(() => {
        if (!loading && !activeProfile && (tab === 'verification' || tab === 'plan')) {
            switchTab('personal');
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
            setNotice('Preferencia actualizada.');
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
        setNotice(res.ok ? 'Se cerraron todas tus otras sesiones activas.' : (res.error || 'No se pudieron cerrar las sesiones.'));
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
            setNotice(res.updated ? 'Solicitud en revisión actualizada.' : 'Verificación enviada para revisión interna.');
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
        setNotice(res.ok ? 'Contenido +18 activado (cobro vía Dólar Digital USDC).' : (res.error || 'Se requiere verificación de identidad aprobada.'));
        void loadOverview();
    }

    const accountTabs: Array<{ id: CuentaTab; label: string; icon: typeof IconUserCheck; visible: boolean }> = [
        { id: 'personal', label: 'Perfil', icon: IconUserCheck, visible: true },
        { id: 'security', label: 'Seguridad', icon: IconLock, visible: true },
        { id: 'notifications', label: 'Notificaciones', icon: IconBell, visible: true },
        { id: 'verification', label: 'Verificación', icon: IconShieldCheck, visible: Boolean(activeProfile) },
        { id: 'plan', label: 'Plan', icon: IconSparkles, visible: Boolean(activeProfile) },
    ];

    const boundAccountProps = bindAccountProfileSection({
        user,
        appLabel: 'SimpleFans',
        activeSection: tab === 'security' ? 'security' : 'personal',
        roleLabel: activeProfile ? 'Creador SimpleFans' : 'Fan SimpleFans',
        refreshSession,
        logout,
        requireAuth,
    });

    return (
        <FansShell currency={currency} onCurrencyChange={setCurrency}>
            <div className="mx-auto max-w-4xl py-5 px-3 sm:px-0 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h1 className="text-xl font-bold">Mi cuenta</h1>
                        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                            {activeProfile
                                ? 'Perfil, preferencias, seguridad, notificaciones, verificación y plan.'
                                : 'Perfil, preferencias, seguridad y notificaciones en SimpleFans.'}
                        </p>
                    </div>
                    {activeProfile ? (
                        <Link
                            href="/studio"
                            className="h-9 rounded-(--radius-button) border px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-85"
                            style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                        >
                            Ir a Estudio <IconArrowRight size={14} />
                        </Link>
                    ) : null}
                </div>

                {notice ? (
                    <div className="rounded-2xl border px-4 py-2.5 text-xs font-medium flex items-center justify-between gap-2" style={{ borderColor: 'var(--accent)', background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}>
                        <span>{notice}</span>
                        <button type="button" onClick={() => setNotice(null)}>Cerrar</button>
                    </div>
                ) : null}

                {!authLoading && !user ? (
                    <div className="rounded-(--radius-card) border p-8 text-center space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                        <h2 className="text-base font-bold">Inicia sesión para ver tu cuenta</h2>
                        <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--fg-muted)' }}>
                            Administra tus datos, avatar, seguridad con Google, notificaciones y preferencias desde un solo lugar.
                        </p>
                        <button
                            type="button"
                            onClick={() => openAuth('login')}
                            className="h-10 rounded-(--radius-button) px-6 text-xs font-semibold"
                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                        >
                            Entrar / Crear cuenta
                        </button>
                    </div>
                ) : loading ? (
                    <div className="h-64 rounded-(--radius-card) border animate-pulse" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }} />
                ) : (
                    <>
                        {activeProfile && isAgencyPlan && (overview?.profiles?.length ?? 0) > 1 ? (
                            <div className="rounded-2xl border p-3 flex flex-wrap items-center justify-between gap-2 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                <span className="font-semibold" style={{ color: 'var(--fg-muted)' }}>Perfil consultado:</span>
                                <select
                                    value={selectedProfileId}
                                    onChange={(e) => void loadOverview(e.target.value)}
                                    className="h-8 rounded-(--radius-button) border px-2.5 text-xs font-semibold"
                                    style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                >
                                    {overview.profiles.map((p: any) => (
                                        <option key={p.id} value={p.id}>
                                            @{p.handle} · {p.displayName}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        ) : null}

                        {/* Account Section Tabs (1-word labels) */}
                        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-2xl border p-1" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                            {accountTabs.filter((t) => t.visible).map((t) => {
                                const Icon = t.icon;
                                return (
                                    <button
                                        key={t.id}
                                        type="button"
                                        onClick={() => switchTab(t.id)}
                                        className="h-9 shrink-0 sm:flex-1 rounded-(--radius-button) text-xs font-semibold px-3 flex items-center justify-center gap-1.5 whitespace-nowrap"
                                        style={{
                                            background: tab === t.id ? 'var(--accent-subtle)' : 'transparent',
                                            color: tab === t.id ? 'var(--accent-ink)' : 'var(--fg-muted)',
                                        }}
                                    >
                                        <Icon size={14} />
                                        <span>{t.label}</span>
                                    </button>
                                );
                            })}
                        </div>

                        {tab === 'personal' ? (
                            <div className="space-y-4">
                                <PanelAccountPersonalDataSection
                                    {...boundAccountProps}
                                    activeSection="personal"
                                    phoneMode="international"
                                    onEditEmail={() => switchTab('security')}
                                    personalDescription="Nombre, teléfono y foto de tu cuenta personal (comentarios, mensajes y compras)."
                                />

                                {activeProfile ? (
                                    <div className="rounded-(--radius-card) border p-4 flex flex-wrap items-center justify-between gap-3 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                        <div className="space-y-0.5 min-w-0">
                                            <div className="font-bold">Avatar personal vs perfil público @{activeProfile.handle}</div>
                                            <div style={{ color: 'var(--fg-muted)' }}>
                                                La foto de arriba es tu cuenta personal; la foto pública de tu página se edita en Estudio → Mi página.
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                            {userAvatarUrl ? (
                                                <button
                                                    type="button"
                                                    disabled={syncingCreatorAvatar}
                                                    onClick={() => void handleSyncCreatorAvatar()}
                                                    className="h-8 rounded-(--radius-button) border px-3 text-[11px] font-semibold disabled:opacity-50"
                                                    style={{ borderColor: 'var(--accent)', color: 'var(--accent-ink)', background: 'var(--accent-subtle)' }}
                                                >
                                                    {syncingCreatorAvatar ? 'Sincronizando…' : `Usar en @${activeProfile.handle}`}
                                                </button>
                                            ) : null}
                                            <Link
                                                href="/studio?tab=page"
                                                className="h-8 rounded-(--radius-button) border px-3 text-[11px] font-semibold inline-flex items-center"
                                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                            >
                                                Editar Mi página →
                                            </Link>
                                        </div>
                                    </div>
                                ) : null}

                                {/* Preferencias: Divisa, Contenido +18, Privacidad y Tema */}
                                <div className="rounded-(--radius-card) border p-5 space-y-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                    <div>
                                        <h2 className="text-sm font-bold">Preferencias</h2>
                                        <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                            Personaliza tu divisa de referencia, contenido +18 y privacidad.
                                        </p>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                        <div className="rounded-2xl border p-3.5 space-y-1.5" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                            <label className="text-xs font-bold block">Divisa</label>
                                            <select
                                                value={currency}
                                                onChange={(e) => setCurrency(e.target.value as FansCurrencyCode)}
                                                className="w-full h-9 rounded-(--radius-button) border px-2.5 text-xs font-semibold"
                                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                            >
                                                {Object.values(FANS_CURRENCY_RATES).map((c) => (
                                                    <option key={c.code} value={c.code}>{c.label}</option>
                                                ))}
                                            </select>
                                            <p className="text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                                                Precios base en USD con conversión visual aproximada.
                                            </p>
                                        </div>

                                        <label
                                            className="rounded-2xl border p-3.5 flex items-start justify-between gap-3 cursor-pointer"
                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                        >
                                            <div className="space-y-1">
                                                <div className="text-xs font-bold">Contenido +18</div>
                                                <p className="text-[10px] leading-snug" style={{ color: 'var(--fg-muted)' }}>
                                                    Mostrar perfiles y publicaciones +18 en Inicio y Explorar.
                                                </p>
                                            </div>
                                            <input
                                                type="checkbox"
                                                disabled={savingPrefs}
                                                checked={settings.showAdultContent}
                                                onChange={(e) => void handleUpdateSetting({ showAdultContent: e.target.checked })}
                                                className="mt-0.5 h-4 w-4 shrink-0"
                                            />
                                        </label>

                                        <label
                                            className="rounded-2xl border p-3.5 flex items-start justify-between gap-3 cursor-pointer"
                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                        >
                                            <div className="space-y-1">
                                                <div className="text-xs font-bold">Rankings públicos</div>
                                                <p className="text-[10px] leading-snug" style={{ color: 'var(--fg-muted)' }}>
                                                    Mostrar tu nombre en listas públicas de Top fans y aportes.
                                                </p>
                                            </div>
                                            <input
                                                type="checkbox"
                                                disabled={savingPrefs}
                                                checked={settings.showInRankings}
                                                onChange={(e) => void handleUpdateSetting({ showInRankings: e.target.checked })}
                                                className="mt-0.5 h-4 w-4 shrink-0"
                                            />
                                        </label>
                                    </div>
                                </div>

                                <AccountThemePreferenceSection
                                    title="Tema"
                                    description="Elige cómo se ve SimpleFans en este dispositivo."
                                />

                                {!activeProfile ? (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div className="rounded-(--radius-card) border p-5 space-y-2.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                            <h2 className="text-sm font-bold">Accesos</h2>
                                            <div className="space-y-2">
                                                <Link
                                                    href="/actividad"
                                                    className="flex items-center justify-between rounded-2xl border px-3.5 py-2.5 text-xs font-semibold hover:opacity-85"
                                                    style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                >
                                                    <span className="flex items-center gap-2">
                                                        <IconActivity size={15} style={{ color: 'var(--accent-ink)' }} />
                                                        <span>Suscripciones, compras y comprobantes</span>
                                                    </span>
                                                    <IconArrowRight size={14} style={{ color: 'var(--fg-muted)' }} />
                                                </Link>
                                                <Link
                                                    href="/mensajes"
                                                    className="flex items-center justify-between rounded-2xl border px-3.5 py-2.5 text-xs font-semibold hover:opacity-85"
                                                    style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                >
                                                    <span className="flex items-center gap-2">
                                                        <IconMessageCircle size={15} style={{ color: 'var(--accent-ink)' }} />
                                                        <span>Mensajes privados</span>
                                                    </span>
                                                    <IconArrowRight size={14} style={{ color: 'var(--fg-muted)' }} />
                                                </Link>
                                                <Link
                                                    href="/explorar"
                                                    className="flex items-center justify-between rounded-2xl border px-3.5 py-2.5 text-xs font-semibold hover:opacity-85"
                                                    style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                >
                                                    <span className="flex items-center gap-2">
                                                        <IconCompass size={15} style={{ color: 'var(--accent-ink)' }} />
                                                        <span>Explorar creadores</span>
                                                    </span>
                                                    <IconArrowRight size={14} style={{ color: 'var(--fg-muted)' }} />
                                                </Link>
                                            </div>
                                        </div>

                                        <div className="rounded-(--radius-card) border p-5 flex flex-col justify-between gap-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                            <div className="space-y-1.5">
                                                <h2 className="text-sm font-bold flex items-center gap-1.5">
                                                    <IconSparkles size={15} style={{ color: 'var(--accent-ink)' }} /> ¿Quieres publicar contenido?
                                                </h2>
                                                <p className="text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                                                    Cuando quieras monetizar tu comunidad con 0% comisión y cobro directo, crea tu página de creador.
                                                </p>
                                            </div>
                                            <div>
                                                <Link
                                                    href="/studio"
                                                    className="text-xs font-bold inline-flex items-center gap-1 hover:underline"
                                                    style={{ color: 'var(--accent-ink)' }}
                                                >
                                                    Conviértete en creador →
                                                </Link>
                                            </div>
                                        </div>
                                    </div>
                                ) : null}
                            </div>
                        ) : null}

                        {tab === 'security' ? (
                            <div className="space-y-4">
                                <PanelAccountPersonalDataSection
                                    {...boundAccountProps}
                                    activeSection="security"
                                    showEcosystemPlatforms={false}
                                />

                                {/* Sesiones */}
                                <div className="rounded-(--radius-card) border p-5 flex flex-wrap items-center justify-between gap-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                    <div className="space-y-1">
                                        <h2 className="text-sm font-bold flex items-center gap-1.5">
                                            <IconDevices size={16} style={{ color: 'var(--accent-ink)' }} /> Sesiones
                                        </h2>
                                        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                                            Tu sesión actual seguirá abierta aquí y se cerrará en cualquier otro dispositivo o navegador.
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        disabled={revokingSessions}
                                        onClick={() => void handleRevokeOtherSessions()}
                                        className="h-9 rounded-(--radius-button) border px-4 text-xs font-semibold disabled:opacity-50"
                                        style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                    >
                                        {revokingSessions ? 'Cerrando…' : 'Cerrar otras sesiones'}
                                    </button>
                                </div>

                                {/* Bloqueados */}
                                <div className="rounded-(--radius-card) border p-5 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                    <div>
                                        <h2 className="text-sm font-bold flex items-center gap-1.5">
                                            <IconBan size={16} style={{ color: 'var(--accent-ink)' }} /> Bloqueados ({blockedProfiles.length})
                                        </h2>
                                        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                                            Los perfiles bloqueados no aparecen en tu feed ni en Explorar.
                                        </p>
                                    </div>
                                    {blockedProfiles.length === 0 ? (
                                        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>No tienes perfiles bloqueados.</p>
                                    ) : (
                                        <div className="space-y-2">
                                            {blockedProfiles.map((bp) => (
                                                <div key={bp.id} className="rounded-2xl border p-3 flex items-center justify-between gap-3 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                                    <div className="flex items-center gap-2.5 min-w-0">
                                                        <div className="h-8 w-8 rounded-full overflow-hidden bg-slate-900 shrink-0 flex items-center justify-center text-white text-[10px] font-bold">
                                                            {bp.avatarUrl ? <img src={bp.avatarUrl} alt={bp.displayName} className="h-full w-full object-cover" /> : bp.displayName.slice(0, 2).toUpperCase()}
                                                        </div>
                                                        <div className="min-w-0">
                                                            <div className="font-bold truncate">{bp.displayName}</div>
                                                            <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>@{bp.handle}</div>
                                                        </div>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => void handleUnblockProfile(bp.profileId)}
                                                        className="h-8 rounded-(--radius-button) border px-3 text-[11px] font-semibold shrink-0"
                                                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                    >
                                                        Desbloquear
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        ) : null}

                        {tab === 'notifications' ? (
                            <div className="space-y-4">
                                <div className="rounded-(--radius-card) border p-5 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                    <div>
                                        <h2 className="text-sm font-bold">Alertas</h2>
                                        <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                            Elige qué avisos de SimpleFans quieres recibir en tu actividad.
                                        </p>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                        {([
                                            { key: 'notifyMessages', label: 'Mensajes privados', desc: 'Nuevos mensajes y archivos por chat.' },
                                            { key: 'notifyOrders', label: 'Pedidos personalizados', desc: 'Entregas, actualizaciones y reembolsos.' },
                                            { key: 'notifyBilling', label: 'Suscripciones y cobros', desc: 'Renovaciones, vencimientos y confirmaciones.' },
                                            { key: 'notifyCreators', label: 'Creadores seguidos', desc: 'Nuevas publicaciones y transmisiones en vivo.' },
                                        ] as const).map((item) => (
                                            <label
                                                key={item.key}
                                                className="rounded-2xl border p-3.5 flex items-start justify-between gap-3 cursor-pointer"
                                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                            >
                                                <div className="space-y-0.5">
                                                    <div className="text-xs font-bold">{item.label}</div>
                                                    <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>{item.desc}</p>
                                                </div>
                                                <input
                                                    type="checkbox"
                                                    disabled={savingPrefs}
                                                    checked={settings[item.key]}
                                                    onChange={(e) => void handleUpdateSetting({ [item.key]: e.target.checked })}
                                                    className="mt-0.5 h-4 w-4 shrink-0"
                                                />
                                            </label>
                                        ))}
                                    </div>
                                </div>

                                <PanelAccountPersonalNotificationsConnected appLabel="SimpleFans" />
                            </div>
                        ) : null}

                        {tab === 'verification' && activeProfile ? (() => {
                            const verifList = (overview?.verifications ?? []) as any[];
                            const latestVerif = verifList[0] ?? null;
                            const isProfileVerified = activeProfile.verificationStatus === 'verified';
                            const isPendingReview = !isProfileVerified && latestVerif?.status === 'pending';
                            const isRejected = !isProfileVerified && latestVerif?.status === 'rejected';

                            return (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="rounded-(--radius-card) border p-5 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                    <h3 className="text-sm font-bold flex items-center gap-1.5">
                                        <IconShieldCheck size={16} style={{ color: 'var(--accent-ink)' }} /> Estado
                                    </h3>
                                    <div className="text-xs space-y-1.5" style={{ color: 'var(--fg-muted)' }}>
                                        <div>Usuario: <strong style={{ color: 'var(--fg)' }}>{user?.name} ({user?.email})</strong></div>
                                        <div>Perfil activo: <strong style={{ color: 'var(--fg)' }}>@{activeProfile.handle}</strong></div>
                                        <div>
                                            Identidad:{' '}
                                            <span
                                                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                                    isProfileVerified
                                                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                                }`}
                                            >
                                                {statusEs(activeProfile.verificationStatus)}
                                            </span>
                                        </div>
                                        <div>Audiencia: <strong style={{ color: 'var(--fg)' }}>{activeProfile.contentLane === 'adult_verified' ? 'Solo adultos (+18)' : 'Todo público'}</strong></div>
                                        <div>
                                            Plan actual:{' '}
                                            <button type="button" onClick={() => switchTab('plan')} className="font-bold underline" style={{ color: 'var(--accent-ink)' }}>
                                                {PLAN_LABEL_ES[activeProfile.saasPlan] ?? activeProfile.saasPlan}
                                            </button>{' '}
                                            ({billingStatusEs(activeProfile.billingState?.effectiveStatus ?? activeProfile.saasStatus)}
                                            {activeProfile.billingState?.daysRemaining !== null && activeProfile.billingState?.daysRemaining !== undefined
                                                ? ` · ${activeProfile.billingState.daysRemaining}d`
                                                : ''})
                                        </div>
                                    </div>

                                    <div className="rounded-2xl border p-3 text-[11px] leading-relaxed" style={{ borderColor: 'var(--border)', background: 'var(--bg)', color: 'var(--fg-muted)' }}>
                                        Nuestro equipo revisa tu edad e identidad antes de habilitar publicaciones, ventas o contenido +18.
                                    </div>

                                    {activeProfile.contentLane !== 'adult_verified' && confirmAdultOpen ? (
                                        <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-3 space-y-2.5 text-xs">
                                            <div className="font-bold text-rose-700 dark:text-rose-300">
                                                Confirmar contenido +18
                                            </div>
                                            <p className="text-[11px] leading-relaxed text-rose-700/90 dark:text-rose-200">
                                                Al activar el modo +18, tus suscripciones y ventas se cobrarán únicamente con <strong>Dólar Digital (USDC)</strong> (Mercado Pago no procesa contenido adulto).
                                            </p>
                                            <div className="flex flex-wrap gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => void handleEnableAdultLane()}
                                                    className="h-8 rounded-(--radius-button) px-3.5 text-[11px] font-semibold bg-rose-600 text-white"
                                                >
                                                    Activar +18 (USDC)
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setConfirmAdultOpen(false)}
                                                    className="h-8 rounded-(--radius-button) border px-3 text-[11px] font-semibold"
                                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                >
                                                    Cancelar
                                                </button>
                                            </div>
                                        </div>
                                    ) : null}

                                    <div className="flex flex-wrap gap-2 pt-1">
                                        {activeProfile.contentLane !== 'adult_verified' && !confirmAdultOpen ? (
                                            <button
                                                type="button"
                                                onClick={() => setConfirmAdultOpen(true)}
                                                className="h-9 rounded-(--radius-button) px-4 text-xs font-semibold border"
                                                style={{ borderColor: 'var(--fans-adult)', color: 'var(--fans-adult)' }}
                                            >
                                                Habilitar contenido +18
                                            </button>
                                        ) : null}
                                        {canViewFinancials ? (
                                            <Link
                                                href="/studio?tab=payouts"
                                                className="h-9 rounded-(--radius-button) border px-3.5 text-xs font-semibold inline-flex items-center gap-1.5"
                                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                            >
                                                Ir a Finanzas en Estudio →
                                            </Link>
                                        ) : null}
                                    </div>
                                </div>

                                <div className="rounded-(--radius-card) border p-5 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                    <div className="flex items-center justify-between gap-2">
                                        <h3 className="text-sm font-bold">Identidad</h3>
                                        <span className="rounded-full px-2.5 py-0.5 text-[10px] font-bold" style={{ background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}>
                                            {kycKindLabel(
                                                activeProfile.creatorKind === 'ai_virtual'
                                                    ? 'ai_operator_kyc'
                                                    : activeProfile.creatorKind === 'ai_authorized_twin'
                                                        ? 'ai_twin_consent'
                                                        : 'human_2257',
                                            )}
                                        </span>
                                    </div>

                                    {isProfileVerified ? (
                                        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300 flex items-start gap-2">
                                            <IconCheck size={16} className="shrink-0 mt-0.5" />
                                            <div>
                                                <strong>Identidad verificada.</strong> Ya puedes publicar, cobrar en USD y solicitar contenido +18 si corresponde.
                                            </div>
                                        </div>
                                    ) : isRejected ? (
                                        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300 space-y-1">
                                            <div className="font-bold">Solicitud anterior rechazada</div>
                                            <div>{latestVerif.rejectionReason || 'Revisa tus datos o adjunta un respaldo más legible y vuelve a enviarla.'}</div>
                                        </div>
                                    ) : isPendingReview ? (
                                        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300 space-y-1">
                                            <div className="font-bold">Revisión en curso</div>
                                            <div>Nuestro equipo interno revisará tus datos para aprobar tu perfil. Si necesitas corregir algo, actualiza abajo.</div>
                                        </div>
                                    ) : (
                                        <div className="rounded-2xl border p-3 text-[11px] space-y-1" style={{ borderColor: 'var(--border)', background: 'var(--bg)', color: 'var(--fg-muted)' }}>
                                            <div className="font-bold" style={{ color: 'var(--fg)' }}>Cómo funciona</div>
                                            <div>1. Completa tus datos legales (+18).</div>
                                            <div>2. Adjunta una foto de tu documento y una selfie sosteniéndolo. Se guardan en resguardo privado.</div>
                                            <div>3. Nuestro equipo aprueba tu solicitud para iniciar los 14 días de prueba.</div>
                                        </div>
                                    )}

                                    {verifList.length > 0 ? (
                                        <div className="space-y-2">
                                            {verifList.map((v: any) => {
                                                const vStatus = isProfileVerified && v.status === 'pending' ? 'verified_demo' : v.status;
                                                return (
                                                    <div key={v.id} className="rounded-2xl border p-3 text-xs space-y-1.5" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                                        <div className="flex items-center justify-between gap-2">
                                                            <span className="font-bold truncate">{v.fullLegalName}</span>
                                                            <span
                                                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                                                                    vStatus === 'approved' || vStatus === 'verified_demo'
                                                                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                                                        : vStatus === 'rejected'
                                                                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                                                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                                                }`}
                                                            >
                                                                {vStatus === 'verified_demo' ? 'Perfil verificado' : statusEs(v.status)}
                                                            </span>
                                                        </div>
                                                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                            <span>{kycKindLabel(v.kind)}</span>
                                                            <span>· País {v.documentCountry || 'CL'}</span>
                                                            {v.documentLast4 ? <span>· ID ****{v.documentLast4}</span> : null}
                                                            {v.createdAt ? <span>· {formatKycDate(v.createdAt)}</span> : null}
                                                        </div>
                                                        {v.hasDocumentFront || v.hasSelfie ? (
                                                            <div className="flex flex-wrap gap-1.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                                                {v.hasDocumentFront ? <span>✓ Documento adjunto</span> : null}
                                                                {v.hasSelfie ? <span>✓ Selfie adjunta</span> : null}
                                                            </div>
                                                        ) : null}
                                                        {v.rejectionReason ? (
                                                            <div className="text-[11px] text-rose-600 dark:text-rose-400">
                                                                Motivo: {v.rejectionReason}
                                                            </div>
                                                        ) : null}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    ) : null}

                                    {!isProfileVerified ? (
                                        <form onSubmit={handleSubmitVerification} className="pt-2 border-t space-y-2.5" style={{ borderColor: 'var(--border)' }}>
                                            <div className="text-[11px] font-bold" style={{ color: 'var(--fg-muted)' }}>
                                                {isPendingReview ? 'Actualizar solicitud en revisión' : 'Enviar solicitud de verificación'}
                                            </div>
                                            <label className="grid gap-1 text-[11px] font-semibold" style={{ color: 'var(--fg-muted)' }}>
                                                Nombre completo, como aparece en tu documento
                                            <input
                                                required
                                                value={verifLegalName}
                                                onChange={(e) => setVerifLegalName(e.target.value)}
                                                placeholder="Nombre y apellidos"
                                                className="w-full h-9 rounded-(--radius-button) border px-3 text-xs font-normal"
                                                style={{ borderColor: 'var(--border)', background: 'var(--bg)', color: 'var(--fg)' }}
                                            />
                                            </label>
                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                                <label className="grid gap-1 text-[11px] font-semibold" style={{ color: 'var(--fg-muted)' }}>
                                                    Fecha de nacimiento
                                                <input
                                                    required
                                                    type="date"
                                                    value={verifBirthDate}
                                                    onChange={(e) => setVerifBirthDate(e.target.value)}
                                                    className="h-9 rounded-(--radius-button) border px-2 text-xs font-normal"
                                                    style={{ borderColor: 'var(--border)', background: 'var(--bg)', color: 'var(--fg)' }}
                                                />
                                                </label>
                                                <label className="grid gap-1 text-[11px] font-semibold" style={{ color: 'var(--fg-muted)' }}>
                                                    País del documento
                                                <select
                                                    value={verifCountry}
                                                    onChange={(e) => setVerifCountry(e.target.value)}
                                                    className="h-9 rounded-(--radius-button) border px-2 text-xs"
                                                    style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                >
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
                                                </label>
                                                <label className="grid gap-1 text-[11px] font-semibold" style={{ color: 'var(--fg-muted)' }}>
                                                    Últimos 4 del documento
                                                <input
                                                    maxLength={4}
                                                    value={verifLast4}
                                                    onChange={(e) => setVerifLast4(e.target.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4))}
                                                    placeholder="Ej: 4K21"
                                                    className="h-9 rounded-(--radius-button) border px-2.5 text-xs font-normal"
                                                    style={{ borderColor: 'var(--border)', background: 'var(--bg)', color: 'var(--fg)' }}
                                                />
                                                </label>
                                            </div>

                                            {activeProfile.creatorKind === 'ai_authorized_twin' ? (
                                                <input
                                                    required
                                                    type="email"
                                                    value={verifTwinEmail}
                                                    onChange={(e) => setVerifTwinEmail(e.target.value)}
                                                    placeholder="Correo de quien autoriza su imagen"
                                                    className="w-full h-9 rounded-(--radius-button) border px-3 text-xs"
                                                    style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                />
                                            ) : null}

                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                <label
                                                    className="h-9 rounded-(--radius-button) border px-3 text-[11px] font-semibold flex items-center justify-between gap-2 cursor-pointer"
                                                    style={{
                                                        borderColor: verifDocVaultId ? 'var(--accent)' : 'var(--border)',
                                                        background: verifDocVaultId ? 'var(--accent-subtle)' : 'var(--bg)',
                                                        color: verifDocVaultId ? 'var(--accent-ink)' : 'var(--fg)',
                                                    }}
                                                >
                                                    <span className="truncate">
                                                        {uploadingKycField === 'doc'
                                                            ? 'Subiendo documento…'
                                                            : verifDocName || 'Foto del documento *'}
                                                    </span>
                                                    <IconUpload size={13} className="shrink-0" />
                                                    <input
                                                        type="file"
                                                        accept="image/*"
                                                        className="hidden"
                                                        disabled={uploadingKycField !== null}
                                                        onChange={(e) => {
                                                            void handleUploadKycAsset('doc', e.target.files);
                                                            e.target.value = '';
                                                        }}
                                                    />
                                                </label>

                                                <label
                                                    className="h-9 rounded-(--radius-button) border px-3 text-[11px] font-semibold flex items-center justify-between gap-2 cursor-pointer"
                                                    style={{
                                                        borderColor: verifSelfieVaultId ? 'var(--accent)' : 'var(--border)',
                                                        background: verifSelfieVaultId ? 'var(--accent-subtle)' : 'var(--bg)',
                                                        color: verifSelfieVaultId ? 'var(--accent-ink)' : 'var(--fg)',
                                                    }}
                                                >
                                                    <span className="truncate">
                                                        {uploadingKycField === 'selfie'
                                                            ? 'Subiendo selfie…'
                                                            : verifSelfieName || 'Selfie con tu documento *'}
                                                    </span>
                                                    <IconUpload size={13} className="shrink-0" />
                                                    <input
                                                        type="file"
                                                        accept="image/*"
                                                        className="hidden"
                                                        disabled={uploadingKycField !== null}
                                                        onChange={(e) => {
                                                            void handleUploadKycAsset('selfie', e.target.files);
                                                            e.target.value = '';
                                                        }}
                                                    />
                                                </label>
                                            </div>

                                            <input
                                                value={verifNotes}
                                                onChange={(e) => setVerifNotes(e.target.value)}
                                                placeholder="Nota opcional para el equipo revisor…"
                                                className="w-full h-9 rounded-(--radius-button) border px-3 text-xs"
                                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                            />

                                            <label className="flex items-start gap-2 text-[11px] cursor-pointer" style={{ color: 'var(--fg-muted)' }}>
                                                <input
                                                    type="checkbox"
                                                    checked={verifAdultConfirmed}
                                                    onChange={(e) => setVerifAdultConfirmed(e.target.checked)}
                                                    className="mt-0.5"
                                                />
                                                <span>Confirmo ser mayor de 18 años y titular del documento ingresado.</span>
                                            </label>

                                            {activeProfile.creatorKind !== 'human_verified' ? (
                                                <label className="flex items-start gap-2 text-[11px] cursor-pointer" style={{ color: 'var(--fg-muted)' }}>
                                                    <input
                                                        type="checkbox"
                                                        checked={verifContractAccepted}
                                                        onChange={(e) => setVerifContractAccepted(e.target.checked)}
                                                        className="mt-0.5"
                                                    />
                                                    <span>Declaro cumplimiento de transparencia IA y autorización vigente de imagen.</span>
                                                </label>
                                            ) : null}

                                            <button
                                                type="submit"
                                                disabled={verifSubmitting || uploadingKycField !== null}
                                                className="w-full h-9 rounded-xl text-xs font-bold disabled:opacity-50"
                                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                            >
                                                {verifSubmitting
                                                    ? 'Enviando...'
                                                    : isPendingReview
                                                        ? 'Actualizar solicitud en revisión'
                                                        : 'Enviar verificación'}
                                            </button>
                                        </form>
                                    ) : null}
                                </div>
                            </div>
                            );
                        })() : null}

                        {tab === 'plan' && activeProfile ? (
                            canViewFinancials ? (
                                <StudioWalletPricing
                                    profile={activeProfile}
                                    wallet={overview?.wallet}
                                    analytics={overview?.analytics ?? null}
                                    plans={overview?.plans ?? []}
                                    packs={overview?.packs ?? []}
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
                                    onOpenCheckout={(target) => setCheckoutTarget(target)}
                                />
                            ) : (
                                <div className="rounded-(--radius-card) border p-6 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--fg-muted)' }}>
                                    Acceso restringido: solo Titular, Manager o Finanzas pueden gestionar el plan SimpleFans.
                                </div>
                            )
                        ) : null}
                    </>
                )}
            </div>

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
        <Suspense fallback={<div className="p-8 text-center text-sm">Cargando cuenta…</div>}>
            <CuentaContent />
        </Suspense>
    );
}
