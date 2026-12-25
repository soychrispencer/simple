'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { IconCopy, IconPlus } from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { SimpleAction } from '@simple/ui/layout';
import { PanelField, PanelMiNegocioShell, PanelPageFrame, PanelPageHeader, panelSectionLabel, type PanelBusinessKey, type PanelSectionId } from '@simple/ui/panel';
import {
    confirmMercadoPagoRedirectFromUrl,
    fansFetch,
    useFansDisplayCurrency,
    type FansCreatorKind,
} from '@/lib/fans-api';
import { CheckoutBottomSheet, type CheckoutTarget } from '@/components/checkout-sheet';
import { FansShell } from '@/components/fans-shell';
import { GuestAccessCard, StudioSkeleton } from '@/components/fans-ui';
import { StudioPostsManager } from '@/components/studio-posts';
import { StudioMetricsDashboard } from '@/components/studio-metrics';
import { StudioAgencyAccess } from '@/components/studio-agency-access';
import { StudioPageEditor } from '@/components/studio-page-editor';
import { StudioStore, type StoreSection } from '@/components/studio-store';
import { StudioWalletPricing } from '@/components/studio-wallet-pricing';
import { POST_CREATED_EVENT, openPublishModal } from '@/lib/publish-bus';
import { fansAccess, studioBusinessTabs } from '@/lib/studio-sections';

type StudioTab = 'metrics' | 'posts' | 'growth' | 'payouts' | 'page';

/** Cada parte es una sección del menú. */
const SECTION_OF: Record<StudioTab, PanelSectionId> = {
    metrics: 'estadisticas',
    posts: 'publicaciones',
    growth: 'tienda',
    payouts: 'finanzas',
    page: 'mi-negocio',
};

const PAYMENTS_HREF = '/studio?tab=page&s=pagos';

const BUSINESS_COPY: Partial<Record<PanelBusinessKey, string>> = {
    apariencia: 'Lo que ven tus fans.',
    configuraciones: 'Dónde recibes el dinero de tus fans.',
    equipo: 'Quién te ayuda a manejar tu página.',
};

/** Misma regla que la API (sanitizeFansHandle): minúsculas, sin tildes, solo a-z 0-9 y guion bajo. */
function suggestFansHandle(raw: string, opts: { keepTrailing?: boolean } = {}): string {
    const base = raw
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/^@+/, '')
        .replace(/[^a-z0-9_]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+/, '');
    return (opts.keepTrailing ? base : base.replace(/_+$/, '')).slice(0, 40);
}

function resolveStudioTab(raw: string | null): StudioTab {
    if (raw === 'posts' || raw === 'publicaciones') return 'posts';
    if (raw === 'payouts' || raw === 'wallet' || raw === 'finanzas') return 'payouts';
    if (raw === 'growth' || raw === 'store' || raw === 'tienda' || raw === 'orders' || raw === 'campaigns' || raw === 'catalog') return 'growth';
    if (raw === 'page' || raw === 'agencia') return 'page';
    return 'metrics';
}

function resolveGrowthSubTab(tabParam: string | null, sectionParam: string | null): StoreSection {
    const val = sectionParam || tabParam;
    if (val === 'campaigns' || val === 'promos') return 'campaigns';
    if (val === 'orders' || val === 'pedidos') return 'orders';
    return 'catalog';
}

function StudioContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { user, authLoading, openAuth } = useAuth();
    const rawTabParam = searchParams.get('tab');

    const [currency, setCurrency] = useFansDisplayCurrency();
    const [tab, setTab] = useState<StudioTab>(() => resolveStudioTab(rawTabParam));
    const [growthSubTab, setGrowthSubTab] = useState<StoreSection>(() =>
        resolveGrowthSubTab(rawTabParam, searchParams.get('section')),
    );
    const [loading, setLoading] = useState(true);
    const [overview, setOverview] = useState<any>(null);
    const [selectedProfileId, setSelectedProfileId] = useState<string>(() => searchParams.get('profileId') ?? '');
    const [inviteAgencyId, setInviteAgencyId] = useState<string | null>(() => searchParams.get('agencia'));
    const [notice, setNotice] = useState<string | null>(null);
    const [checkoutTarget, setCheckoutTarget] = useState<CheckoutTarget | null>(null);

    // Onboarding form state
    const [showCreateForm, setShowCreateForm] = useState(() => searchParams.get('nuevo') === '1');
    const [handle, setHandle] = useState('');
    const [displayName, setDisplayName] = useState('');
    const [headline, setHeadline] = useState('');
    const [bio, setBio] = useState('');
    const [creatorKind, setCreatorKind] = useState<FansCreatorKind>('human_verified');
    const [handleTouched, setHandleTouched] = useState(false);
    const [creatingProfile, setCreatingProfile] = useState(false);
    const [aiDisclosure, setAiDisclosure] = useState('Perfil IA transparente operado con control humano.');
    const [twinEmail, setTwinEmail] = useState('');

    // La página que administra y la invitación de una agencia que llega por enlace.
    const loadOverview = useCallback(async (profileIdOverride?: string) => {
        if (!user) return;
        setLoading(true);
        const targetId = profileIdOverride ?? selectedProfileId;
        const query = targetId ? `?profileId=${encodeURIComponent(targetId)}` : '';
        const res = await fansFetch(`/api/fans/studio/overview${query}`);
        if (res.ok) {
            setOverview(res);
            if (res.activeProfile?.id) {
                setSelectedProfileId(res.activeProfile.id);
            }
        }
        setLoading(false);
    }, [user, selectedProfileId]);

    useEffect(() => {
        if (user) void loadOverview();
        else if (!authLoading) setLoading(false);
    }, [user, authLoading, loadOverview]);

    // El primer perfil parte con el nombre de la cuenta y un @usuario sugerido (se pueden cambiar).
    const accountName = user?.name ?? '';
    useEffect(() => {
        if (!showCreateForm || overview?.profiles?.length) return;
        setDisplayName((current) => current || accountName);
        setHandle((current) => current || suggestFansHandle(accountName));
    }, [showCreateForm, accountName, overview?.profiles?.length]);

    useEffect(() => {
        if (rawTabParam === 'agency' || rawTabParam === 'profiles') {
            router.replace('/agencia');
            return;
        }
        if (rawTabParam === 'plan' || rawTabParam === 'pricing') {
            const qs = searchParams.toString();
            router.replace(`/cuenta?tab=plan${qs ? `&${qs}` : ''}`);
            return;
        }
        const mpStatus = searchParams.get('mp');
        const mpMsg = searchParams.get('mpMessage');
        if (mpStatus === 'connected' || mpStatus === 'error') {
            setTab('page');
            setNotice(mpMsg || (mpStatus === 'connected' ? 'Mercado Pago conectado.' : 'Error conectando Mercado Pago.'));
            window.history.replaceState(null, '', PAYMENTS_HREF);
            return;
        }
        if (user && searchParams.get('fans_order')) {
            let active = true;
            void confirmMercadoPagoRedirectFromUrl(window.location.search).then((res) => {
                if (!active || !res.handled) return;
                setTab('payouts');
                setNotice(res.message ?? (res.ok ? 'Pago confirmado.' : 'Pago no completado.'));
                window.history.replaceState(null, '', '/studio?tab=payouts');
                if (res.ok) void loadOverview();
            });
            return () => {
                active = false;
            };
        }
        if (rawTabParam) {
            setTab(resolveStudioTab(rawTabParam));
            setGrowthSubTab(resolveGrowthSubTab(rawTabParam, searchParams.get('section')));
        }
    }, [rawTabParam, searchParams, router, user, loadOverview]);

    const activeProfile = overview?.activeProfile;
    const activeStudioRole = (activeProfile?.studioRole ?? overview?.studioRole ?? 'owner') as string;
    const access = fansAccess(activeStudioRole);
    const { edit: canEditContent, sell: canViewGrowth, money: canViewFinancials } = access;
    const activePlanMeta = (overview?.plans ?? []).find((pl: any) => pl.id === activeProfile?.saasPlan);
    const maxProfileSlots = overview?.studioCoverage?.maxProfiles ?? activePlanMeta?.maxProfiles ?? 1;
    const ownedProfilesList = overview?.profiles ?? [];
    const isAgencyPlan = Boolean(activeProfile?.saasPlan === 'studio' || overview?.studioCoverage?.active || ownedProfilesList.length > 1);
    const canManageAgency = isAgencyPlan && (activeStudioRole === 'owner' || activeStudioRole === 'manager');
    const canUseCustomDomain = Boolean(
        activePlanMeta?.customDomainAllowed
        || activeProfile?.saasPlan === 'creator'
        || activeProfile?.saasPlan === 'studio'
        || activeProfile?.saasPlan === 'pro',
    );
    const pendingCustomRequestsCount = (overview?.customRequests ?? []).filter(
        (r: any) => r.status === 'pending' || r.status === 'in_progress',
    ).length;
    useEffect(() => {
        if (!user) return;
        const onCreated = () => {
            void loadOverview();
        };
        window.addEventListener(POST_CREATED_EVENT, onCreated);
        return () => window.removeEventListener(POST_CREATED_EVENT, onCreated);
    }, [user, loadOverview]);

    useEffect(() => {
        if (!activeProfile) return;
        if (rawTabParam === 'publish') {
            openPublishModal({ profileId: activeProfile.id });
            router.replace('/studio');
        }
    }, [activeProfile, rawTabParam, router]);

    useEffect(() => {
        if (!activeProfile) return;
        if (!canEditContent && !canViewGrowth && canViewFinancials && tab === 'metrics') {
            setTab('payouts');
        }
    }, [activeProfile, canEditContent, canViewGrowth, canViewFinancials, tab]);

    // La parte abierta queda en la dirección, para poder volver a ella o compartirla.
    function switchTab(next: StudioTab, section?: StoreSection) {
        setTab(next);
        if (section) setGrowthSubTab(section);
        window.history.replaceState(null, '', `/studio?tab=${next}${section ? `&section=${section}` : ''}`);
    }

    const clearAgencyInvite = useCallback(() => {
        setInviteAgencyId(null);
        if (searchParams.get('agencia')) router.replace('/studio?tab=page&s=equipo');
    }, [router, searchParams]);

    async function handleCreateProfile(e: React.FormEvent) {
        e.preventDefault();
        if (creatingProfile) return;
        setCreatingProfile(true);
        // La verificación de identidad (documento, selfie, fecha de nacimiento) se envía después en Mi cuenta.
        const res = await fansFetch<{ profile?: any }>('/api/fans/studio/profiles', {
            method: 'POST',
            body: JSON.stringify({
                handle,
                displayName,
                headline,
                bio,
                currency: 'USD',
                creatorKind,
                contentLane: 'sfw',
                aiDisclosureText: creatorKind !== 'human_verified' ? aiDisclosure : null,
                twinRealPersonEmail: creatorKind === 'ai_authorized_twin' && twinEmail ? twinEmail : null,
            }),
        });
        setCreatingProfile(false);
        if (!res.ok) {
            setNotice(res.error || 'No pudimos crear tu perfil. Revisa los datos e inténtalo de nuevo.');
            return;
        }
        setShowCreateForm(false);
        setHandle('');
        setHandleTouched(false);
        setDisplayName('');
        setNotice('Tu página ya existe. Ahora verifica tu identidad para empezar a publicar.');
        void loadOverview(res.profile?.id);
    }

    async function handleRespondCollab(collabId: string, decision: 'accepted' | 'rejected') {
        const res = await fansFetch(`/api/fans/studio/collabs/${collabId}/respond`, {
            method: 'POST',
            body: JSON.stringify({ decision }),
        });
        if (res.ok) {
            setNotice(decision === 'accepted' ? 'Aceptaste la publicación. Tu parte se calcula sola.' : 'Rechazaste la invitación.');
            void loadOverview();
        }
    }

    const allowed: Record<StudioTab, boolean> = {
        metrics: true,
        posts: canEditContent,
        growth: canViewGrowth,
        payouts: canViewFinancials,
        page: canEditContent || canViewFinancials,
    };
    const businessTabs = studioBusinessTabs(access);
    const wantedBusiness: PanelBusinessKey = searchParams.get('s') === 'pagos' ? 'configuraciones' : searchParams.get('s') === 'equipo' || inviteAgencyId ? 'equipo' : 'apariencia';
    const businessKey = businessTabs.find((item) => item.key === wantedBusiness)?.key ?? businessTabs[0]?.key;
    const billing = activeProfile?.billingState;
    const billingNote = !activeProfile || billing?.effectiveStatus === 'active' ? null
        : billing?.effectiveStatus === 'pending_verification' ? { title: 'Verifica tu identidad para publicar', body: 'Al aprobarla empiezan tus 14 días gratis. Mientras tanto puedes armar tu página.', href: '/cuenta?tab=verification', action: 'Verificar' }
        : billing?.effectiveStatus === 'trialing' ? { title: `Te quedan ${billing.daysRemaining ?? 14} días gratis`, body: 'Elige un plan antes de que terminen.', href: '/cuenta?tab=plan', action: 'Ver planes' }
        : billing?.effectiveStatus === 'grace' ? { title: `Tu plan venció, quedan ${billing.daysRemaining ?? 0} días`, body: 'Renuévalo para que tu página no se pause.', href: '/cuenta?tab=plan', action: 'Renovar' }
        : { title: 'Tu página está en pausa', body: 'Tus fans siguen viendo lo que compraron. Elige un plan para volver a vender.', href: '/cuenta?tab=plan', action: 'Ver planes' };

    async function copyPageLink() {
        const url = activeProfile.customDomain && activeProfile.customDomainStatus === 'active' ? `https://${activeProfile.customDomain}` : `${window.location.origin}/creador/${activeProfile.handle}`;
        await navigator.clipboard?.writeText(url);
        setNotice('Copiamos el enlace de tu página.');
    }

    const pageLinks = activeProfile ? (
        <>
            <Link href={`/creador/${activeProfile.handle}`} className="simple-chip">Ver página</Link>
            <button type="button" className="simple-chip" onClick={() => void copyPageLink()}><IconCopy size={18} aria-hidden /> Copiar enlace</button>
        </>
    ) : null;

    const walletSection = (section: 'wallet' | 'methods') => (
        <StudioWalletPricing
            profile={activeProfile}
            wallet={overview.wallet}
            plans={overview.plans ?? []}
            usdcNetworks={overview.usdcNetworks ?? []}
            section={section}
            displayCurrency={currency}
            onRefresh={() => void loadOverview()}
            onNotice={setNotice}
            onOpenCheckout={setCheckoutTarget}
        />
    );

    const banners = activeProfile ? (
        <>
            {isAgencyPlan && ownedProfilesList.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                    {ownedProfilesList.length > 1 ? <select aria-label="Página que administras" value={selectedProfileId} onChange={(e) => void loadOverview(e.target.value)} className="form-select w-auto! min-w-48 flex-1 bg-(--surface)! sm:flex-none">{ownedProfilesList.map((profile: any) => <option key={profile.id} value={profile.id}>{profile.displayName}</option>)}</select> : null}
                    {canManageAgency ? <Link href="/agencia" className="simple-chip">Todas tus páginas</Link> : null}
                    {canManageAgency && ownedProfilesList.length < maxProfileSlots ? <button type="button" className="simple-chip" onClick={() => setShowCreateForm(true)}>Nueva página</button> : null}
                </div>
            ) : null}

            {notice ? <div className="simple-notice" role="status"><span>{notice}</span><button type="button" className="simple-link" onClick={() => setNotice(null)}>Cerrar</button></div> : null}

            {billingNote ? (
                <section className="simple-card flex flex-wrap items-center justify-between gap-4 p-5 lg:p-6">
                    <div className="min-w-0 flex-1 basis-64"><h2 className="text-xl font-semibold tracking-tight">{billingNote.title}</h2><p className="mt-1 text-(--fg-muted)">{billingNote.body}</p></div>
                    <Link href={billingNote.href} className="simple-chip simple-chip--ink">{billingNote.action}</Link>
                </section>
            ) : null}

            {(overview.pendingCollabInvites ?? []).map((invite: any) => (
                <section key={invite.id} className="simple-card grid gap-4 p-5">
                    <div><h2 className="font-semibold">@{invite.authorHandle} te invita a una publicación</h2><p className="text-(--fg-muted)">Recibes el {invite.revenueSharePct}% de lo que venda. {invite.postCaption?.slice(0, 80)}</p></div>
                    <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => void handleRespondCollab(invite.id, 'accepted')} className="simple-chip simple-chip--ink">Aceptar</button>
                        <button type="button" onClick={() => void handleRespondCollab(invite.id, 'rejected')} className="simple-chip simple-chip--soft">Rechazar</button>
                    </div>
                </section>
            ))}
        </>
    ) : null;

    if (!authLoading && !user) {
        return (
            <FansShell currency={currency} onCurrencyChange={setCurrency}>
                <div className="container-app py-4 lg:pt-0 lg:pb-8"><GuestAccessCard title="Vive de lo que creas" description="Abre tu página, pon tus precios y cobra directo en tu cuenta. Los primeros 14 días son gratis." ctaLabel="Crear mi cuenta" onCtaClick={() => openAuth('register')} /></div>
            </FansShell>
        );
    }

    return (
        <FansShell currency={currency} onCurrencyChange={setCurrency} section={overview && !activeProfile ? 'hazte-creador' : SECTION_OF[tab]} profile={activeProfile}>
            <PanelPageFrame className="simple-enter grid grid-cols-[minmax(0,1fr)] gap-5">
                {loading && !overview ? <StudioSkeleton /> : showCreateForm && (!activeProfile || canManageAgency) ? (
                    <form onSubmit={handleCreateProfile} className="grid w-full max-w-xl gap-6">
                        <h1 className="type-page-title">{activeProfile ? 'Nueva página' : 'Abre tu página'}</h1>
                        {notice ? <p className="simple-notice simple-notice--error" role="alert">{notice}</p> : null}
                        <div className="simple-card grid gap-5 p-5 lg:p-6">
                            <PanelField label="Nombre">
                                <input
                                    required
                                    minLength={2}
                                    value={displayName}
                                    onChange={(e) => {
                                        setDisplayName(e.target.value);
                                        if (!handleTouched) setHandle(suggestFansHandle(e.target.value));
                                    }}
                                    placeholder="Como te verán tus fans"
                                    className="form-input"
                                />
                            </PanelField>
                            <PanelField label="Usuario" hint={`simplefans.app/creador/${handle || 'tu_usuario'}`}>
                                <input
                                    required
                                    minLength={3}
                                    value={handle}
                                    onChange={(e) => {
                                        setHandleTouched(true);
                                        setHandle(suggestFansHandle(e.target.value, { keepTrailing: true }));
                                    }}
                                    placeholder="tu_usuario"
                                    className="form-input"
                                />
                            </PanelField>
                            <PanelField label="De qué se trata, opcional"><input value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="Rutinas de fuerza y comida real" className="form-input" /></PanelField>
                            <PanelField label="Sobre ti, opcional"><textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} className="form-textarea" /></PanelField>
                        </div>
                        <div className="grid gap-3">
                            <h2 className="font-semibold">Quién aparece</h2>
                            <div className="flex flex-wrap gap-2">
                                {([['human_verified', 'Yo'], ['ai_virtual', 'Un personaje con IA'], ['ai_authorized_twin', 'Alguien más, con IA']] as const).map(([id, label]) => <button key={id} type="button" aria-pressed={creatorKind === id} onClick={() => setCreatorKind(id)} className="simple-chip">{label}</button>)}
                            </div>
                            {creatorKind !== 'human_verified' ? (
                                <div className="simple-card animate-slide-down grid gap-5 p-5">
                                    <PanelField label="Aviso que verán tus fans"><input value={aiDisclosure} onChange={(e) => setAiDisclosure(e.target.value)} className="form-input" /></PanelField>
                                    {creatorKind === 'ai_authorized_twin' ? <PanelField label="Correo de la persona que autoriza su imagen"><input type="email" value={twinEmail} onChange={(e) => setTwinEmail(e.target.value)} className="form-input" /></PanelField> : null}
                                </div>
                            ) : null}
                        </div>
                        <p className="text-(--fg-muted)">Después te pediremos tu documento y una foto tuya. Con eso aprobado puedes publicar y empiezan tus 14 días gratis.</p>
                        <SimpleAction type="submit" disabled={creatingProfile}>{creatingProfile ? 'Creando…' : 'Crear mi página'}</SimpleAction>
                        <button type="button" onClick={() => setShowCreateForm(false)} className="simple-chip w-full">Cancelar</button>
                    </form>
                ) : !activeProfile ? (
                    <div className="grid w-full max-w-xl gap-6">
                        <div><h1 className="type-page-title">Vive de lo que creas</h1><p className="mt-3 text-lg text-(--fg-muted)">Vende suscripciones, packs y pedidos desde tu propia página.</p></div>
                        <ul className="simple-card px-6 py-2">
                            <li className="simple-row">Lo que vendes es tuyo. No cobramos comisión.</li>
                            <li className="simple-row">El pago llega directo a tu cuenta.</li>
                            <li className="simple-row">Pruebas 14 días gratis, sin pagar antes.</li>
                        </ul>
                        <SimpleAction onClick={() => setShowCreateForm(true)}>Abrir mi página</SimpleAction>
                    </div>
                ) : (
                    <>
                        {tab === 'page' && businessKey ? (
                            <PanelMiNegocioShell tabs={businessTabs} activeKey={businessKey} description={BUSINESS_COPY[businessKey]} headerActions={pageLinks}>
                                {banners}
                                {businessKey === 'apariencia' ? (
                                    <StudioPageEditor activeProfile={activeProfile} canUseCustomDomain={canUseCustomDomain} onRefresh={() => void loadOverview()} onNotice={setNotice} />
                                ) : businessKey === 'configuraciones' ? walletSection('methods') : (
                                    <StudioAgencyAccess activeProfile={activeProfile} auditLogs={overview.auditLogs ?? []} inviteAgencyId={inviteAgencyId} onInviteHandled={clearAgencyInvite} onRefresh={() => void loadOverview()} onNotice={setNotice} />
                                )}
                            </PanelMiNegocioShell>
                        ) : (
                            <>
                                <PanelPageHeader
                                    className="mb-0! lg:mb-0!"
                                    title={panelSectionLabel(SECTION_OF[tab])}
                                    actions={tab === 'posts' && canEditContent ? <button type="button" className="simple-chip simple-chip--ink" onClick={() => openPublishModal({ profileId: activeProfile.id })}><IconPlus size={18} aria-hidden /> Publicar</button> : tab === 'metrics' ? pageLinks : null}
                                />
                                {banners}
                                {!allowed[tab] ? <p className="text-(--fg-muted)">Tu rol en esta página no incluye esta sección.</p> : null}
                            </>
                        )}

                        {tab === 'metrics' ? (
                            <StudioMetricsDashboard
                                profile={activeProfile}
                                analytics={overview.analytics ?? null}
                                wallet={overview.wallet ?? null}
                                posts={overview.posts ?? []}
                                tiers={overview.tiers ?? []}
                                collections={overview.collections ?? []}
                                promoLinks={overview.promoLinks ?? []}
                                vipPasses={overview.vipPasses ?? []}
                                pendingOrdersCount={pendingCustomRequestsCount}
                                displayCurrency={currency}
                                canEditContent={canEditContent}
                                canViewStore={canViewGrowth}
                                canViewFinanzas={canViewFinancials}
                                onGoToPosts={() => switchTab('posts')}
                                onGoToStore={(section) => {
                                    switchTab('growth', section);
                                }}
                                onGoToFinanzas={() => switchTab('payouts')}
                                paymentsHref={PAYMENTS_HREF}
                                onNewPost={() => openPublishModal({ profileId: activeProfile.id })}
                            />
                        ) : null}

                        {tab === 'payouts' && allowed.payouts ? walletSection('wallet') : null}

                        {tab === 'posts' && allowed.posts ? (
                            <StudioPostsManager profile={activeProfile} posts={overview.posts ?? []} displayCurrency={currency} onRefresh={() => void loadOverview()} onNotice={setNotice} />
                        ) : null}

                        {tab === 'growth' && allowed.growth ? <StudioStore key={activeProfile.id} overview={overview} section={growthSubTab} displayCurrency={currency} onSectionChange={(section) => switchTab('growth', section)} onRefresh={() => void loadOverview()} onNotice={setNotice} /> : null}
                    </>
                )}
            </PanelPageFrame>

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

export default function StudioPage() {
    return (
        <Suspense fallback={null}>
            <StudioContent />
        </Suspense>
    );
}
