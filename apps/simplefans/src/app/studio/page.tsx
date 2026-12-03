'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import {
    IconAlertTriangle,
    IconCalendar,
    IconCheck,
    IconClock,
    IconCopy,
    IconExternalLink,
    IconGift,
    IconLink,
    IconMessage,
    IconPackage,
    IconPencil,
    IconPlus,
    IconRobot,
    IconSparkles,
    IconTrash,
    IconUpload,
    IconUsers,
    IconX,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import {
    confirmMercadoPagoRedirectFromUrl,
    fansFetch,
    formatApproximateCurrency,
    formatBytes,
    useFansDisplayCurrency,
    type FansCreatorKind,
    type FansCurrencyCode,
} from '@/lib/fans-api';
import { CheckoutBottomSheet, type CheckoutTarget } from '@/components/checkout-sheet';
import { ContentLaneBadge, CreatorKindBadge } from '@/components/creator-badge';
import { FansShell } from '@/components/fans-shell';
import { CreatorAvatar, StudioSkeleton } from '@/components/fans-ui';
import { StudioPostsManager } from '@/components/studio-composer-vault';
import { StudioMetricsDashboard } from '@/components/studio-metrics';
import { StudioPageEditor } from '@/components/studio-page-editor';
import { StudioWalletPricing } from '@/components/studio-wallet-pricing';
import { POST_CREATED_EVENT, openPublishModal } from '@/lib/publish-bus';

type StudioTab = 'metrics' | 'posts' | 'growth' | 'payouts' | 'page' | 'agency';
type GrowthSubTab = 'catalog' | 'campaigns' | 'orders';
type StudioCreateModalKind = 'tier' | 'tip' | 'collection' | 'promo' | 'vip_pass';

function resolveStudioTab(raw: string | null): StudioTab {
    if (raw === 'posts' || raw === 'publicaciones') return 'posts';
    if (raw === 'payouts' || raw === 'wallet' || raw === 'finanzas') return 'payouts';
    if (raw === 'growth' || raw === 'store' || raw === 'tienda' || raw === 'orders' || raw === 'campaigns' || raw === 'catalog') return 'growth';
    if (raw === 'page') return 'page';
    if (raw === 'agency' || raw === 'profiles') return 'agency';
    return 'metrics';
}

function resolveGrowthSubTab(tabParam: string | null, sectionParam: string | null): GrowthSubTab {
    const val = sectionParam || tabParam;
    if (val === 'campaigns' || val === 'promos') return 'campaigns';
    if (val === 'orders' || val === 'pedidos') return 'orders';
    return 'catalog';
}

function formatOrderDate(value?: string | null): string {
    if (!value) return 'Fecha reciente';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return 'Fecha reciente';
    return d.toLocaleDateString('es-CL', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function getOrderDeadlineMeta(req: { createdAt?: string | null; deliveryDays?: number | null }) {
    const days = Number(req.deliveryDays) > 0 ? Number(req.deliveryDays) : 3;
    const createdMs = req.createdAt ? new Date(req.createdAt).getTime() : NaN;
    if (Number.isNaN(createdMs)) {
        return { label: `Plazo: ${days} días`, tone: 'neutral' as const };
    }
    const dueMs = createdMs + days * 24 * 60 * 60 * 1000;
    const daysLeft = Math.ceil((dueMs - Date.now()) / (24 * 60 * 60 * 1000));
    if (daysLeft < 0) {
        return { label: `Atrasado ${Math.abs(daysLeft)}d`, tone: 'danger' as const };
    }
    if (daysLeft === 0) {
        return { label: 'Vence hoy', tone: 'warn' as const };
    }
    if (daysLeft === 1) {
        return { label: 'Vence mañana', tone: 'warn' as const };
    }
    return { label: `Plazo: ${days}d (${daysLeft}d rest.)`, tone: 'neutral' as const };
}

function StudioContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { user, authLoading, openAuth } = useAuth();
    const rawTabParam = searchParams.get('tab');

    const [currency, setCurrency] = useFansDisplayCurrency();
    const [tab, setTab] = useState<StudioTab>(() => resolveStudioTab(rawTabParam));
    const [growthSubTab, setGrowthSubTab] = useState<GrowthSubTab>(() =>
        resolveGrowthSubTab(rawTabParam, searchParams.get('section')),
    );
    const [loading, setLoading] = useState(true);
    const [overview, setOverview] = useState<any>(null);
    const [selectedProfileId, setSelectedProfileId] = useState<string>('');
    const [notice, setNotice] = useState<string | null>(null);
    const [checkoutTarget, setCheckoutTarget] = useState<CheckoutTarget | null>(null);

    // Onboarding form state
    const [showCreateForm, setShowCreateForm] = useState(false);
    const [handle, setHandle] = useState('');
    const [displayName, setDisplayName] = useState('');
    const [headline, setHeadline] = useState('');
    const [bio, setBio] = useState('');
    const [creatorKind, setCreatorKind] = useState<FansCreatorKind>('human_verified');
    const [kycName, setKycName] = useState('');
    const [kycBirth, setKycBirth] = useState('1996-05-10');
    const [aiDisclosure, setAiDisclosure] = useState('Perfil IA transparente operado con control humano.');
    const [twinEmail, setTwinEmail] = useState('');

    // Monetization, Campaigns & Agency quick forms (USD base)
    const [activeCreateModal, setActiveCreateModal] = useState<StudioCreateModalKind | null>(null);
    const [tierName, setTierName] = useState('');
    const [tierPrice, setTierPrice] = useState('12');
    const [tierPeriodDays, setTierPeriodDays] = useState(30);
    const [tierTrialDays, setTierTrialDays] = useState(0);
    const [tierDesc, setTierDesc] = useState('');
    const [tierPerksInput, setTierPerksInput] = useState('');

    const [tipTitle, setTipTitle] = useState('');
    const [tipPrice, setTipPrice] = useState('5');
    const [tipDesc, setTipDesc] = useState('');

    const [promoCode, setPromoCode] = useState('');
    const [promoSource, setPromoSource] = useState('TikTok Bio');
    const [promoDiscountPct, setPromoDiscountPct] = useState('15');
    const [promoMaxRedemptions, setPromoMaxRedemptions] = useState('');
    const [promoExpiresHours, setPromoExpiresHours] = useState('');

    const [collectionTitle, setCollectionTitle] = useState('');
    const [collectionDesc, setCollectionDesc] = useState('');
    const [collectionPrice, setCollectionPrice] = useState('15');
    const [collectionVaultIds, setCollectionVaultIds] = useState<string[]>([]);

    const [vipPassLabel, setVipPassLabel] = useState('Acceso exclusivo 24 horas');
    const [vipPassCode, setVipPassCode] = useState('');
    const [vipPassHours, setVipPassHours] = useState(24);
    const [vipPassMaxUses, setVipPassMaxUses] = useState('25');

    const [agendaSlugDraft, setAgendaSlugDraft] = useState('');
    const [memberEmail, setMemberEmail] = useState('');
    const [memberRole, setMemberRole] = useState<'manager' | 'chatter' | 'editor' | 'accounting'>('chatter');
    const [memberSplit, setMemberSplit] = useState('10');
    const [operatorEmailDraft, setOperatorEmailDraft] = useState('');
    const [savingOperator, setSavingOperator] = useState(false);
    const [crDeliveryMap, setCrDeliveryMap] = useState<Record<string, { vaultItemId: string; note: string }>>({});
    const [ordersFilter, setOrdersFilter] = useState<'all' | 'open' | 'delivered' | 'rejected'>('all');
    const [activeOrderModal, setActiveOrderModal] = useState<{ mode: 'deliver' | 'reject'; request: any } | null>(null);
    const [submittingOrderId, setSubmittingOrderId] = useState<string | null>(null);
    const [openingOrderChatId, setOpeningOrderChatId] = useState<string | null>(null);
    const [confirmDeleteCampaignKey, setConfirmDeleteCampaignKey] = useState<string | null>(null);
    const [togglingCampaignKey, setTogglingCampaignKey] = useState<string | null>(null);
    const [uploadingOfferMedia, setUploadingOfferMedia] = useState(false);

    // Inline editing for tiers & tip menu
    const [editingTierId, setEditingTierId] = useState<string | null>(null);
    const [editTierName, setEditTierName] = useState('');
    const [editTierPrice, setEditTierPrice] = useState('');
    const [editTierPeriodDays, setEditTierPeriodDays] = useState(30);
    const [editTierTrialDays, setEditTierTrialDays] = useState(0);
    const [editTierDesc, setEditTierDesc] = useState('');
    const [editTierPerksInput, setEditTierPerksInput] = useState('');
    const [editingTipId, setEditingTipId] = useState<string | null>(null);
    const [editTipTitle, setEditTipTitle] = useState('');
    const [editTipPrice, setEditTipPrice] = useState('');
    const [editTipDesc, setEditTipDesc] = useState('');
    const [editingCollectionId, setEditingCollectionId] = useState<string | null>(null);
    const [editCollectionTitle, setEditCollectionTitle] = useState('');
    const [editCollectionDesc, setEditCollectionDesc] = useState('');
    const [editCollectionPrice, setEditCollectionPrice] = useState('');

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
                setAgendaSlugDraft(res.activeProfile.agendaSlug || '');
            }
        }
        setLoading(false);
    }, [user, selectedProfileId]);

    useEffect(() => {
        if (user) void loadOverview();
        else if (!authLoading) setLoading(false);
    }, [user, authLoading, loadOverview]);

    useEffect(() => {
        if (rawTabParam === 'plan' || rawTabParam === 'pricing') {
            const qs = searchParams.toString();
            router.replace(`/cuenta?tab=plan${qs ? `&${qs}` : ''}`);
            return;
        }
        const mpStatus = searchParams.get('mp');
        const mpMsg = searchParams.get('mpMessage');
        if (mpStatus === 'connected' || mpStatus === 'error') {
            setTab('payouts');
            setNotice(mpMsg || (mpStatus === 'connected' ? 'Mercado Pago conectado.' : 'Error conectando Mercado Pago.'));
            window.history.replaceState(null, '', '/studio?tab=payouts');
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
    const canEditContent = ['owner', 'manager', 'editor'].includes(activeStudioRole);
    const canViewGrowth = ['owner', 'manager', 'chatter'].includes(activeStudioRole);
    const canViewFinancials = ['owner', 'manager', 'accounting'].includes(activeStudioRole);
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
    const totalTierSubscribers = (overview?.tiers ?? []).reduce(
        (sum: number, t: any) => sum + (Number(t.subscribersCount) || 0),
        0,
    );
    const catalogProductsCount =
        (overview?.tiers?.length ?? 0)
        + (overview?.collections?.length ?? 0)
        + (overview?.tipMenu?.length ?? 0);
    const campaignsCount =
        (overview?.promoLinks?.length ?? 0) + (overview?.vipPasses?.length ?? 0);

    useEffect(() => {
        if (!user) return;
        const onCreated = () => {
            void loadOverview();
        };
        window.addEventListener(POST_CREATED_EVENT, onCreated);
        return () => window.removeEventListener(POST_CREATED_EVENT, onCreated);
    }, [user, loadOverview]);

    useEffect(() => {
        if (!activeCreateModal && !activeOrderModal) return;
        const onKeyDown = (ev: KeyboardEvent) => {
            if (ev.key === 'Escape') {
                setActiveCreateModal(null);
                setActiveOrderModal(null);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [activeCreateModal, activeOrderModal]);

    useEffect(() => {
        if (!activeProfile) return;
        if (rawTabParam === 'publish') {
            openPublishModal({ profileId: activeProfile.id });
            router.replace('/studio');
        }
    }, [activeProfile, rawTabParam, router]);

    useEffect(() => {
        if (!activeProfile) return;
        if (tab === 'agency' && !canManageAgency) {
            setTab(canViewFinancials ? 'metrics' : canEditContent ? 'posts' : 'growth');
        } else if (!canEditContent && !canViewGrowth && canViewFinancials && tab === 'metrics') {
            setTab('payouts');
        }
    }, [activeProfile, canManageAgency, canEditContent, canViewGrowth, canViewFinancials, tab]);

    const roleEs = (role: string) =>
        role === 'owner'
            ? 'Titular'
            : role === 'manager'
                ? 'Manager'
                : role === 'chatter'
                    ? 'Mensajes'
                    : role === 'editor'
                        ? 'Editor'
                        : 'Finanzas';
    const statusEs = (s: string) =>
        s === 'verified' ? 'Verificado' : s === 'pending' ? 'Pendiente' : s === 'suspended' ? 'Suspendido' : s === 'approved' ? 'Aprobado' : s === 'rejected' ? 'Rechazado' : s === 'in_progress' ? 'En curso' : s === 'delivered' ? 'Entregado' : s;

    const PLAN_LABEL_ES: Record<string, string> = {
        starter: 'Inicial',
        free: 'Inicial',
        impulse: 'Inicial',
        creator: 'Creador',
        pro: 'Creador',
        studio: 'Estudio / Agencia',
    };

    async function handleCreateProfile(e: React.FormEvent) {
        e.preventDefault();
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
                kycFullLegalName: kycName || displayName,
                kycBirthDate: kycBirth,
                twinRealPersonEmail: creatorKind === 'ai_authorized_twin' && twinEmail ? twinEmail : null,
                kycLikenessContractAccepted: creatorKind === 'ai_authorized_twin',
            }),
        });
        if (!res.ok) {
            setNotice(res.error || 'Error creando perfil.');
            return;
        }
        setShowCreateForm(false);
        setHandle('');
        setDisplayName('');
        setNotice('Perfil creador creado y enviado a revisión de identidad.');
        void loadOverview(res.profile?.id);
    }

    async function handleRespondCollab(collabId: string, decision: 'accepted' | 'rejected') {
        const res = await fansFetch(`/api/fans/studio/collabs/${collabId}/respond`, {
            method: 'POST',
            body: JSON.stringify({ decision }),
        });
        if (res.ok) {
            setNotice(decision === 'accepted' ? 'Consentimiento firmado: colaboración publicada con reparto automático.' : 'Colaboración rechazada.');
            void loadOverview();
        }
    }

    function parsePerksList(raw: string): string[] {
        return raw
            .split(/[,;\n]/)
            .map((item) => item.trim())
            .filter(Boolean)
            .slice(0, 8);
    }

    async function handleCreateTier(e: React.FormEvent) {
        e.preventDefault();
        if (!activeProfile || !tierName.trim()) return;
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}/tiers`, {
            method: 'POST',
            body: JSON.stringify({
                name: tierName.trim(),
                description: tierDesc.trim() || null,
                priceAmount: Number(tierPrice) || 12,
                billingPeriodDays: tierPeriodDays,
                trialDays: tierTrialDays,
                perks: parsePerksList(tierPerksInput),
            }),
        });
        if (res.ok) {
            setTierName('');
            setTierDesc('');
            setTierPerksInput('');
            setActiveCreateModal(null);
            setNotice('Plan de suscripción creado.');
            void loadOverview();
        } else {
            setNotice(res.error || 'No se pudo crear el plan.');
        }
    }

    async function handleCreateTipMenu(e: React.FormEvent) {
        e.preventDefault();
        if (!activeProfile || !tipTitle.trim()) return;
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}/tip-menu`, {
            method: 'POST',
            body: JSON.stringify({
                title: tipTitle.trim(),
                description: tipDesc.trim() || null,
                priceAmount: Number(tipPrice) || 5,
            }),
        });
        if (res.ok) {
            setTipTitle('');
            setTipDesc('');
            setActiveCreateModal(null);
            setNotice('Opción de aporte agregada.');
            void loadOverview();
        } else {
            setNotice(res.error || 'No se pudo crear el aporte.');
        }
    }

    async function handleSaveTierEdit(tierId: string) {
        if (!activeProfile || !editTierName.trim()) return;
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}/tiers/${tierId}`, {
            method: 'PATCH',
            body: JSON.stringify({
                name: editTierName.trim(),
                description: editTierDesc.trim() || null,
                priceAmount: Number(editTierPrice) || 1,
                billingPeriodDays: editTierPeriodDays,
                trialDays: editTierTrialDays,
                perks: parsePerksList(editTierPerksInput),
            }),
        });
        if (res.ok) {
            setEditingTierId(null);
            setNotice('Plan actualizado correctamente.');
            void loadOverview();
        } else {
            setNotice(res.error || 'No se pudo actualizar el plan.');
        }
    }

    async function handleSaveTipEdit(itemId: string) {
        if (!activeProfile || !editTipTitle.trim()) return;
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}/tip-menu/${itemId}`, {
            method: 'PATCH',
            body: JSON.stringify({
                title: editTipTitle.trim(),
                description: editTipDesc.trim() || null,
                priceAmount: Number(editTipPrice) || 1,
            }),
        });
        if (res.ok) {
            setEditingTipId(null);
            setNotice('Opción de aporte actualizada.');
            void loadOverview();
        } else {
            setNotice(res.error || 'No se pudo actualizar la opción.');
        }
    }

    async function handleCreatePromo(e: React.FormEvent) {
        e.preventDefault();
        if (!activeProfile) return;
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}/promo-links`, {
            method: 'POST',
            body: JSON.stringify({
                code: promoCode,
                sourceLabel: promoSource,
                discountPct: Math.max(0, Math.min(80, Number(promoDiscountPct) || 0)),
                maxRedemptions: Number(promoMaxRedemptions) > 0 ? Number(promoMaxRedemptions) : null,
                expiresInHours: Number(promoExpiresHours) > 0 ? Number(promoExpiresHours) : null,
            }),
        });
        if (res.ok) {
            setPromoCode('');
            setPromoMaxRedemptions('');
            setPromoExpiresHours('');
            setActiveCreateModal(null);
            setNotice('Campaña promocional creada.');
            void loadOverview();
        } else {
            setNotice(res.error || 'No pudimos crear el código promocional.');
        }
    }

    async function handleCreateCollection(e: React.FormEvent) {
        e.preventDefault();
        if (!activeProfile || !collectionTitle.trim() || collectionVaultIds.length === 0) {
            setNotice('Elige un título y al menos un archivo para crear el pack.');
            return;
        }
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}/collections`, {
            method: 'POST',
            body: JSON.stringify({
                title: collectionTitle.trim(),
                description: collectionDesc.trim(),
                priceAmount: Math.max(1, Number(collectionPrice) || 1),
                vaultItemIds: collectionVaultIds,
            }),
        });
        if (res.ok) {
            setCollectionTitle('');
            setCollectionDesc('');
            setCollectionVaultIds([]);
            setActiveCreateModal(null);
            setNotice('Pack publicado en tu perfil.');
            void loadOverview();
        } else {
            setNotice(res.error || 'No se pudo crear el pack.');
        }
    }

    async function handleSaveCollectionEdit(collectionId: string) {
        if (!activeProfile || !editCollectionTitle.trim()) return;
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}/collections/${collectionId}`, {
            method: 'PATCH',
            body: JSON.stringify({
                title: editCollectionTitle.trim(),
                description: editCollectionDesc.trim(),
                priceAmount: Math.max(1, Number(editCollectionPrice) || 1),
            }),
        });
        if (res.ok) {
            setEditingCollectionId(null);
            setNotice('Pack actualizado correctamente.');
            void loadOverview();
        } else {
            setNotice(res.error || 'No se pudo actualizar el pack.');
        }
    }

    async function handleToggleCollectionActive(collectionId: string, nextActive: boolean) {
        if (!activeProfile) return;
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}/collections/${collectionId}`, {
            method: 'PATCH',
            body: JSON.stringify({ isActive: nextActive }),
        });
        if (res.ok) {
            setNotice(nextActive ? 'Pack reactivado en tu perfil.' : 'Pack pausado temporalmente.');
            void loadOverview();
        }
    }

    async function handleToggleTierActive(tierId: string, nextActive: boolean) {
        if (!activeProfile) return;
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}/tiers/${tierId}`, {
            method: 'PATCH',
            body: JSON.stringify({ isActive: nextActive }),
        });
        if (res.ok) {
            setNotice(nextActive ? 'Suscripción reactivada.' : 'Suscripción pausada temporalmente.');
            void loadOverview();
        }
    }

    async function handleCreateVipPass(e: React.FormEvent) {
        e.preventDefault();
        if (!activeProfile) return;
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}/vip-passes`, {
            method: 'POST',
            body: JSON.stringify({
                code: vipPassCode,
                label: vipPassLabel.trim() || `Acceso exclusivo ${vipPassHours}h`,
                durationHours: vipPassHours,
                maxRedemptions: Math.max(1, Number(vipPassMaxUses) || 20),
            }),
        });
        if (res.ok) {
            setVipPassCode('');
            setActiveCreateModal(null);
            setNotice('Enlace de acceso exclusivo creado.');
            void loadOverview();
        } else {
            setNotice(res.error || 'No se pudo crear el pase exclusivo.');
        }
    }

    async function handleSaveAgendaIntegration(nextAgendaSlug?: string | null) {
        if (!activeProfile) return;
        const slugValue = nextAgendaSlug !== undefined ? nextAgendaSlug : (agendaSlugDraft.trim() || null);
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ agendaSlug: slugValue }),
        });
        if (res.ok) {
            setNotice(slugValue ? 'Reservas 1 a 1 activadas en tu perfil.' : 'Reservas 1 a 1 desactivadas.');
            void loadOverview();
        } else {
            setNotice(res.error || 'No pudimos actualizar las reservas 1 a 1.');
        }
    }

    async function handleDirectOfferUpload(
        files: FileList | null,
        onUploaded: (ids: string[]) => void,
        folderName = 'Campañas y packs',
    ) {
        if (!activeProfile || !files || files.length === 0) return;
        setUploadingOfferMedia(true);
        const ids: string[] = [];
        let err = '';
        for (const file of Array.from(files)) {
            const fd = new FormData();
            fd.append('file', file);
            fd.append('folderName', folderName);
            fd.append('title', file.name.replace(/\.[^.]+$/, '') || 'Media');
            const res = await fetch(`/api/fans/studio/profiles/${activeProfile.id}/vault/upload`, {
                method: 'POST',
                credentials: 'include',
                body: fd,
            });
            const json = await res.json().catch(() => ({ ok: false }));
            if (res.ok && json.item?.id) {
                ids.push(json.item.id);
            } else {
                err = json.error || `Error subiendo ${file.name}`;
            }
        }
        setUploadingOfferMedia(false);
        if (ids.length > 0) {
            onUploaded(ids);
            setNotice(ids.length === 1 ? 'Archivo subido y listo para usar.' : `${ids.length} archivos subidos.`);
            void loadOverview();
        } else if (err) {
            setNotice(err);
        }
    }

    async function handleRespondCustomRequest(requestId: string, action: 'deliver' | 'reject') {
        if (!activeProfile) return;
        const entry = crDeliveryMap[requestId] ?? { vaultItemId: '', note: '' };
        if (action === 'deliver' && !entry.vaultItemId) {
            setNotice('Elige o sube el archivo del pedido antes de entregar.');
            return;
        }
        setSubmittingOrderId(requestId);
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}/custom-requests/${requestId}/respond`, {
            method: 'POST',
            body: JSON.stringify({
                action,
                deliveredVaultItemId: action === 'deliver' ? entry.vaultItemId : undefined,
                creatorNote: entry.note.trim() || undefined,
            }),
        });
        setSubmittingOrderId(null);
        setNotice(res.ok ? (action === 'deliver' ? 'Pedido entregado por DM y pago liberado.' : 'Pedido rechazado y pago reembolsado al fan.') : (res.error || 'Error respondiendo pedido.'));
        if (res.ok) {
            setActiveOrderModal(null);
            setCrDeliveryMap((prev) => {
                const next = { ...prev };
                delete next[requestId];
                return next;
            });
            void loadOverview();
        }
    }

    async function handleOpenOrderChat(req: any) {
        if (req.conversationId) {
            router.push(`/mensajes?conv=${encodeURIComponent(req.conversationId)}`);
            return;
        }
        if (!activeProfile || !req.fanUserId) {
            router.push('/mensajes');
            return;
        }
        setOpeningOrderChatId(req.id);
        const res = await fansFetch<{ conversation?: { id: string } }>('/api/fans/messages/conversations', {
            method: 'POST',
            body: JSON.stringify({ creatorProfileId: activeProfile.id, fanUserId: req.fanUserId }),
        });
        setOpeningOrderChatId(null);
        if (res.ok && res.conversation?.id) {
            router.push(`/mensajes?conv=${encodeURIComponent(res.conversation.id)}`);
        } else {
            setNotice(res.error || 'No se pudo abrir el chat con este fan.');
        }
    }

    async function handleToggleCampaignActive(kind: 'promo' | 'pass', id: string, nextActive: boolean) {
        if (!activeProfile) return;
        const key = `${kind}:${id}`;
        setTogglingCampaignKey(key);
        const path = kind === 'promo'
            ? `/api/fans/studio/profiles/${activeProfile.id}/promo-links/${id}`
            : `/api/fans/studio/profiles/${activeProfile.id}/vip-passes/${id}`;
        const res = await fansFetch(path, {
            method: 'PATCH',
            body: JSON.stringify({ isActive: nextActive }),
        });
        setTogglingCampaignKey(null);
        if (res.ok) {
            setNotice(nextActive ? (kind === 'promo' ? 'Campaña reactivada.' : 'Pase reactivado.') : (kind === 'promo' ? 'Campaña pausada.' : 'Pase pausado.'));
            void loadOverview();
        } else {
            setNotice(res.error || 'No se pudo actualizar el estado.');
        }
    }

    async function handleDeleteCampaignItem(kind: 'promo' | 'pass', id: string) {
        if (!activeProfile) return;
        const path = kind === 'promo'
            ? `/api/fans/studio/profiles/${activeProfile.id}/promo-links/${id}`
            : `/api/fans/studio/profiles/${activeProfile.id}/vip-passes/${id}`;
        const res = await fansFetch(path, { method: 'DELETE' });
        setConfirmDeleteCampaignKey(null);
        if (res.ok) {
            setNotice(kind === 'promo' ? 'Campaña eliminada.' : 'Pase eliminado.');
            void loadOverview();
        } else {
            setNotice(res.error || 'No se pudo eliminar.');
        }
    }

    async function handleInviteMember(e: React.FormEvent) {
        e.preventDefault();
        if (!activeProfile || !memberEmail) return;
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}/agency/members`, {
            method: 'POST',
            body: JSON.stringify({ email: memberEmail, role: memberRole, splitPct: Number(memberSplit) || 0 }),
        });
        setNotice(res.ok ? 'Operador añadido al equipo.' : (res.error || 'No se pudo agregar al miembro.'));
        if (res.ok) {
            setMemberEmail('');
            void loadOverview();
        }
    }

    async function handleRemoveMember(memberId: string) {
        if (!activeProfile) return;
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}/agency/members/${memberId}`, {
            method: 'DELETE',
        });
        setNotice(res.ok ? 'Acceso de equipo revocado.' : (res.error || 'No se pudo quitar al miembro.'));
        if (res.ok) void loadOverview();
    }

    async function handleUpdateOperator(clear = false) {
        if (!activeProfile) return;
        setSavingOperator(true);
        const res = await fansFetch<{ message?: string }>(`/api/fans/studio/profiles/${activeProfile.id}/operator`, {
            method: 'PATCH',
            body: JSON.stringify({ operatorEmail: clear ? '' : operatorEmailDraft.trim() }),
        });
        setSavingOperator(false);
        setNotice(res.ok ? (res.message || 'Delegación de agencia actualizada.') : (res.error || 'No se pudo actualizar la delegación.'));
        if (res.ok) {
            if (clear) setOperatorEmailDraft('');
            void loadOverview();
        }
    }

    return (
        <FansShell currency={currency} onCurrencyChange={setCurrency}>
            <div className="mx-auto max-w-4xl px-3 sm:px-0 py-4 space-y-5">
                {notice ? (
                    <div
                        className="rounded-2xl border px-4 py-2.5 text-xs font-semibold flex items-center justify-between"
                        style={{ borderColor: 'var(--accent)', background: 'var(--accent-subtle)', color: 'var(--accent)' }}
                    >
                        <span>{notice}</span>
                        <button type="button" onClick={() => setNotice(null)}>Cerrar</button>
                    </div>
                ) : null}

                {!authLoading && !user ? (
                    <div className="rounded-3xl border p-8 text-center space-y-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                        <span
                            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold"
                            style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}
                        >
                            <IconSparkles size={13} /> Para creadores
                        </span>
                        <h1 className="text-xl font-extrabold">Conviértete en creador en SimpleFans</h1>
                        <p className="text-xs max-w-md mx-auto leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                            Publica contenido, crea tus suscripciones en USD y cobra directo con <strong>0% comisión siempre</strong>. Incluye 14 días de prueba gratis sin pago adelantado al aprobar tu verificación.
                        </p>
                        <button
                            type="button"
                            onClick={() => openAuth('register')}
                            className="h-10 rounded-full px-6 text-xs font-bold"
                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                        >
                            Comenzar 14 días de prueba
                        </button>
                    </div>
                ) : loading ? (
                    <StudioSkeleton />
                ) : (
                    <>
                        {/* Studio Header (solo visible cuando ya existe un perfil de creador) */}
                        {activeProfile ? (
                            <div className="rounded-3xl border p-4 flex flex-wrap items-center justify-between gap-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                <div className="flex items-center gap-3 flex-wrap">
                                    {isAgencyPlan && ownedProfilesList.length > 0 ? (
                                        <select
                                            value={selectedProfileId}
                                            onChange={(e) => void loadOverview(e.target.value)}
                                            className="h-10 rounded-full border px-3.5 text-xs font-bold"
                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                        >
                                            {overview.profiles.map((p: any) => (
                                                <option key={p.id} value={p.id}>
                                                    @{p.handle} · {p.displayName} ({roleEs(p.studioRole)})
                                                </option>
                                            ))}
                                        </select>
                                    ) : (
                                        <div className="flex items-center gap-2.5">
                                            <CreatorAvatar
                                                src={activeProfile.avatarUrl}
                                                name={activeProfile.displayName}
                                                size="md"
                                                isAi={Boolean(activeProfile.isAiProfile)}
                                            />
                                            <div>
                                                <div className="text-xs font-extrabold">{activeProfile.displayName}</div>
                                                <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>@{activeProfile.handle}</div>
                                            </div>
                                        </div>
                                    )}
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                        <CreatorKindBadge creatorKind={activeProfile.creatorKind} verificationStatus={activeProfile.verificationStatus} compact />
                                        <ContentLaneBadge lane={activeProfile.contentLane} />
                                        <Link
                                            href={`/creador/${activeProfile.handle}`}
                                            className="inline-flex items-center gap-1 text-xs font-semibold hover:underline pl-1"
                                            style={{ color: 'var(--accent)' }}
                                        >
                                            Ver perfil <IconExternalLink size={13} />
                                        </Link>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 flex-wrap">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const customUrl = activeProfile.customDomain && activeProfile.customDomainStatus === 'active'
                                                ? `https://${activeProfile.customDomain}`
                                                : `${window.location.origin}/creador/${activeProfile.handle}`;
                                            void navigator.clipboard?.writeText(customUrl);
                                            setNotice(`Enlace copiado: ${customUrl}`);
                                        }}
                                        className="h-9 rounded-full border px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 transition hover:bg-(--bg-subtle)"
                                        style={{ borderColor: 'var(--border)', background: 'var(--bg)', color: 'var(--fg)' }}
                                    >
                                        <IconCopy size={14} /> Copiar enlace
                                    </button>
                                    {canManageAgency && ownedProfilesList.length < maxProfileSlots ? (
                                        <button
                                            type="button"
                                            onClick={() => setShowCreateForm((v) => !v)}
                                            className="h-9 rounded-full border px-3.5 text-xs font-bold inline-flex items-center gap-1 transition hover:bg-(--bg-subtle)"
                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)', color: 'var(--fg)' }}
                                        >
                                            <IconPlus size={14} /> Nuevo perfil
                                        </button>
                                    ) : null}
                                    {canEditContent ? (
                                        <button
                                            type="button"
                                            onClick={() => openPublishModal({ profileId: activeProfile.id })}
                                            className="h-9 rounded-full px-4 text-xs font-bold inline-flex items-center gap-1 transition hover:opacity-90"
                                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                        >
                                            <IconPlus size={14} /> Publicar
                                        </button>
                                    ) : null}
                                </div>
                            </div>
                        ) : !showCreateForm ? (
                            <div className="rounded-3xl border p-6 sm:p-8 space-y-5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                <div className="space-y-2 max-w-2xl">
                                    <span
                                        className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold"
                                        style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}
                                    >
                                        <IconSparkles size={13} /> Conviértete en creador
                                    </span>
                                    <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                                        Monetiza tu contenido y comunidad con 0% comisión
                                    </h1>
                                    <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                                        Crea tu página de creador para ofrecer suscripciones mensuales en USD, packs de contenido, aportes y pedidos personalizados, cobrando directo en tu cuenta.
                                    </p>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div className="rounded-2xl p-3.5 space-y-1 bg-(--bg-subtle)">
                                        <div className="text-xs font-extrabold" style={{ color: 'var(--accent)' }}>0% comisión siempre</div>
                                        <p className="text-[11px] leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                                            Cada venta de suscripciones, packs, aportes o pedidos va directo para ti.
                                        </p>
                                    </div>
                                    <div className="rounded-2xl p-3.5 space-y-1 bg-(--bg-subtle)">
                                        <div className="text-xs font-extrabold" style={{ color: 'var(--accent)' }}>Cobro directo</div>
                                        <p className="text-[11px] leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                                            Conecta Mercado Pago o tu billetera USDC y recibe sin intermediarios.
                                        </p>
                                    </div>
                                    <div className="rounded-2xl p-3.5 space-y-1 bg-(--bg-subtle)">
                                        <div className="text-xs font-extrabold" style={{ color: 'var(--accent)' }}>14 días de prueba gratis</div>
                                        <p className="text-[11px] leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                                            Diseña tu página y catálogo sin pagar por adelantado hasta aprobar tu verificación.
                                        </p>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-3 pt-1">
                                    <button
                                        type="button"
                                        onClick={() => setShowCreateForm(true)}
                                        className="h-10 rounded-full px-6 text-xs font-bold inline-flex items-center gap-1.5"
                                        style={{ background: 'var(--fans-ink)', color: 'var(--fans-ink-contrast)' }}
                                    >
                                        <IconSparkles size={14} /> Quiero ser creador
                                    </button>
                                    <Link
                                        href="/explorar"
                                        className="h-10 rounded-full border px-5 text-xs font-semibold inline-flex items-center"
                                        style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                    >
                                        Explorar creadores
                                    </Link>
                                </div>
                            </div>
                        ) : null}

                        {activeProfile && activeProfile.billingState?.effectiveStatus !== 'active' ? (
                            <div
                                className="rounded-3xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-3"
                                style={{
                                    borderColor: activeProfile.billingState?.effectiveStatus === 'paused' || activeProfile.billingState?.effectiveStatus === 'grace'
                                        ? 'rgba(245,158,11,0.45)'
                                        : 'rgba(14,165,233,0.35)',
                                    background: activeProfile.billingState?.effectiveStatus === 'paused' || activeProfile.billingState?.effectiveStatus === 'grace'
                                        ? 'rgba(245,158,11,0.08)'
                                        : 'rgba(14,165,233,0.08)',
                                }}
                            >
                                <div className="space-y-0.5">
                                    <div className="font-bold">
                                        {activeProfile.billingState?.effectiveStatus === 'pending_verification'
                                            ? 'Verifica tu identidad para iniciar tus 14 días de prueba gratis'
                                            : activeProfile.billingState?.effectiveStatus === 'trialing'
                                                ? `Prueba gratis activa · Quedan ${activeProfile.billingState.daysRemaining ?? 14} días`
                                                : activeProfile.billingState?.effectiveStatus === 'grace'
                                                    ? `Período de gracia · Quedan ${activeProfile.billingState.daysRemaining ?? 0} días para renovar`
                                                    : 'Perfil comercial pausado · Renueva un plan para reactivar ventas'}
                                    </div>
                                    <div style={{ color: 'var(--fg-muted)' }}>
                                        {activeProfile.billingState?.effectiveStatus === 'pending_verification'
                                            ? 'Configura tu perfil, precios y contenido sin pago adelantado. Los 14 días comienzan al aprobar tu verificación en Mi cuenta.'
                                            : activeProfile.billingState?.effectiveStatus === 'trialing'
                                                ? 'Ya apareces en Explorar y puedes cobrar directo sin comisiones. Elige tu plan antes del vencimiento.'
                                                : activeProfile.billingState?.effectiveStatus === 'grace'
                                                    ? 'Tus ventas siguen activas durante la gracia. Renueva en Mi cuenta con Mercado Pago o USDC.'
                                                    : 'Tus fans conservan lo que ya compraron, pero nuevas publicaciones y ventas están pausadas hasta activar un plan.'}
                                    </div>
                                </div>
                                <Link
                                    href={activeProfile.billingState?.effectiveStatus === 'pending_verification' ? '/cuenta?tab=verification' : '/cuenta?tab=plan'}
                                    className="h-8 rounded-xl px-3.5 text-xs font-bold shrink-0 inline-flex items-center"
                                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                >
                                    {activeProfile.billingState?.effectiveStatus === 'pending_verification' ? 'Ir a verificación →' : 'Ver planes en Mi cuenta →'}
                                </Link>
                            </div>
                        ) : null}

                        {/* Create Creator / AI Profile Card */}
                        {showCreateForm && (!activeProfile || canManageAgency) ? (
                            <form
                                onSubmit={handleCreateProfile}
                                className="rounded-3xl border p-5 space-y-3"
                                style={{ borderColor: 'var(--accent)', background: 'var(--surface)' }}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <h2 className="text-base font-extrabold">
                                        {activeProfile ? 'Crear nuevo perfil' : 'Configura tu perfil de creador'}
                                    </h2>
                                    <button
                                        type="button"
                                        onClick={() => setShowCreateForm(false)}
                                        className="h-8 rounded-full border px-3 text-xs font-semibold"
                                        style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                    >
                                        Cancelar
                                    </button>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                    {([
                                        { id: 'human_verified', label: 'Persona real' },
                                        { id: 'ai_virtual', label: 'Perfil IA' },
                                        { id: 'ai_authorized_twin', label: 'Gemelo IA autorizado' },
                                    ] as const).map((opt) => (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => setCreatorKind(opt.id)}
                                            className="h-10 rounded-xl border px-3 text-xs font-bold"
                                            style={{
                                                borderColor: creatorKind === opt.id ? 'var(--accent)' : 'var(--border)',
                                                background: creatorKind === opt.id ? 'var(--accent-subtle)' : 'var(--bg)',
                                                color: creatorKind === opt.id ? 'var(--accent)' : 'var(--fg)',
                                            }}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    <input required value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="usuario (ej: luna_studio)" className="h-10 rounded-xl border px-3 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }} />
                                    <input required value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Nombre público" className="h-10 rounded-xl border px-3 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }} />
                                </div>
                                <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                    Moneda base: <strong style={{ color: 'var(--fg)' }}>USD (US$)</strong> · Acepta pagos 1:1 en USDC y conversión automática a moneda local en Mercado Pago.
                                </div>
                                <input value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="Titular breve..." className="w-full h-10 rounded-xl border px-3 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }} />
                                <textarea rows={2} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Cuéntales a tus fans de qué trata tu perfil..." className="w-full rounded-xl border p-3 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }} />

                                {creatorKind !== 'human_verified' ? (
                                    <div className="rounded-2xl p-3 space-y-2 text-xs" style={{ background: 'var(--fans-ai-subtle)' }}>
                                        <div className="font-bold flex items-center gap-1" style={{ color: 'var(--fans-ai)' }}>
                                            <IconRobot size={15} /> Aviso visible de Perfil IA
                                        </div>
                                        <input value={aiDisclosure} onChange={(e) => setAiDisclosure(e.target.value)} className="w-full h-9 rounded-lg border px-2.5 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }} />
                                        {creatorKind === 'ai_authorized_twin' ? (
                                            <input type="email" value={twinEmail} onChange={(e) => setTwinEmail(e.target.value)} placeholder="Correo de quien autoriza la imagen" className="w-full h-9 rounded-lg border px-2.5 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }} />
                                        ) : null}
                                    </div>
                                ) : null}

                                <div className="grid grid-cols-2 gap-2.5">
                                    <input required value={kycName} onChange={(e) => setKycName(e.target.value)} placeholder="Nombre completo (+18)" className="h-9 rounded-xl border px-3 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }} />
                                    <input value={kycBirth} onChange={(e) => setKycBirth(e.target.value)} placeholder="Nacimiento AAAA-MM-DD" className="h-9 rounded-xl border px-3 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }} />
                                </div>

                                <button type="submit" className="h-10 rounded-xl px-5 text-xs font-bold" style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}>
                                    Crear perfil y verificar identidad
                                </button>
                            </form>
                        ) : null}

                        {/* Pending Collaboration Consent Inbox */}
                        {overview?.pendingCollabInvites?.length > 0 ? (
                            <div className="rounded-3xl border p-4 space-y-2.5" style={{ borderColor: 'var(--accent)', background: 'var(--accent-soft)' }}>
                                <div className="text-xs font-bold flex items-center gap-1.5" style={{ color: 'var(--accent)' }}>
                                    <IconUsers size={16} /> Invitaciones de colaboración pendientes ({overview.pendingCollabInvites.length})
                                </div>
                                {overview.pendingCollabInvites.map((inv: any) => (
                                    <div key={inv.id} className="rounded-2xl border p-3 flex flex-wrap items-center justify-between gap-2 bg-white/80 dark:bg-slate-900/70" style={{ borderColor: 'var(--border)' }}>
                                        <div className="text-xs">
                                            <strong>@{inv.authorHandle}</strong> te invitó con <strong>{inv.revenueSharePct}%</strong> de ganancia: &ldquo;{inv.postCaption?.slice(0, 60)}&rdquo;
                                        </div>
                                        <div className="flex gap-2">
                                            <button type="button" onClick={() => void handleRespondCollab(inv.id, 'accepted')} className="h-8 rounded-lg px-3 text-xs font-bold text-white bg-emerald-600">
                                                Aceptar
                                            </button>
                                            <button type="button" onClick={() => void handleRespondCollab(inv.id, 'rejected')} className="h-8 rounded-lg px-3 text-xs font-bold text-rose-600 border border-rose-500/30">
                                                Rechazar
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : null}

                        {activeProfile ? (
                            <>
                                {/* Studio Tabs — 5 pilares de 1 palabra; KYC y Plan SaaS viven en /cuenta */}
                                <div className="flex items-center gap-1 overflow-x-auto rounded-2xl border p-1" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                    {([
                                        { id: 'metrics', label: 'Métricas', allowed: canEditContent || canViewGrowth || canViewFinancials },
                                        { id: 'posts', label: `Publicaciones (${overview?.posts?.length ?? 0})`, allowed: canEditContent },
                                        {
                                            id: 'growth',
                                            label: pendingCustomRequestsCount > 0
                                                ? `Tienda (${pendingCustomRequestsCount})`
                                                : 'Tienda',
                                            allowed: canViewGrowth,
                                        },
                                        { id: 'payouts', label: 'Finanzas', allowed: canViewFinancials },
                                        { id: 'page', label: 'Mi página', allowed: canEditContent || activeStudioRole === 'owner' || activeStudioRole === 'manager' },
                                        { id: 'agency', label: `Agencia (${ownedProfilesList.length}/${maxProfileSlots})`, allowed: canManageAgency },
                                    ] as const).filter((t) => t.allowed).map((t) => (
                                        <button
                                            key={t.id}
                                            type="button"
                                            onClick={() => setTab(t.id)}
                                            className="h-9 shrink-0 sm:flex-1 rounded-xl text-[11px] sm:text-xs font-bold px-2.5 whitespace-nowrap"
                                            style={{
                                                background: tab === t.id ? 'var(--accent-subtle)' : 'transparent',
                                                color: tab === t.id ? 'var(--accent)' : 'var(--fg-muted)',
                                            }}
                                        >
                                            {t.label}
                                        </button>
                                    ))}
                                </div>

                                {tab === 'metrics' ? (
                                    <StudioMetricsDashboard
                                        profile={activeProfile}
                                        analytics={overview?.analytics ?? null}
                                        wallet={overview?.wallet ?? null}
                                        posts={overview?.posts ?? []}
                                        tiers={overview?.tiers ?? []}
                                        collections={overview?.collections ?? []}
                                        promoLinks={overview?.promoLinks ?? []}
                                        vipPasses={overview?.vipPasses ?? []}
                                        pendingOrdersCount={pendingCustomRequestsCount}
                                        displayCurrency={currency}
                                        canEditContent={canEditContent}
                                        canViewStore={canViewGrowth}
                                        canViewFinanzas={canViewFinancials}
                                        onGoToPosts={() => setTab('posts')}
                                        onGoToStore={(sub) => {
                                            if (sub) setGrowthSubTab(sub);
                                            setTab('growth');
                                        }}
                                        onGoToFinanzas={() => setTab('payouts')}
                                        onNewPost={() => openPublishModal({ profileId: activeProfile.id })}
                                    />
                                ) : null}

                                {tab === 'payouts' && canViewFinancials ? (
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
                                        section="wallet"
                                        displayCurrency={currency}
                                        onRefresh={() => void loadOverview()}
                                        onNotice={setNotice}
                                        onOpenCheckout={(target) => setCheckoutTarget(target)}
                                    />
                                ) : null}

                                {tab === 'page' ? (
                                    <StudioPageEditor
                                        activeProfile={activeProfile}
                                        canUseCustomDomain={canUseCustomDomain}
                                        onRefresh={() => void loadOverview()}
                                        onNotice={setNotice}
                                    />
                                ) : null}

                                {tab === 'posts' ? (
                                    <StudioPostsManager
                                        profile={activeProfile}
                                        posts={overview?.posts ?? []}
                                        displayCurrency={currency}
                                        onNewPost={() => openPublishModal({ profileId: activeProfile.id })}
                                        onGoToMetrics={() => setTab('metrics')}
                                        onRefresh={() => void loadOverview()}
                                        onNotice={setNotice}
                                    />
                                ) : null}

                                {tab === 'growth' ? (
                                    <div className="space-y-4">
                                        {/* Summary + Sub-navigation */}
                                        <div className="rounded-3xl border p-3.5 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    {([
                                                        { id: 'catalog', label: `Catálogo (${catalogProductsCount})` },
                                                        { id: 'campaigns', label: `Campañas (${campaignsCount})` },
                                                        {
                                                            id: 'orders',
                                                            label: pendingCustomRequestsCount > 0
                                                                ? `Pedidos (${pendingCustomRequestsCount})`
                                                                : `Pedidos (${overview?.customRequests?.length ?? 0})`,
                                                            highlight: pendingCustomRequestsCount > 0,
                                                        },
                                                    ] as Array<{ id: GrowthSubTab; label: string; highlight?: boolean }>).map((sub) => (
                                                        <button
                                                            key={sub.id}
                                                            type="button"
                                                            onClick={() => setGrowthSubTab(sub.id)}
                                                            className="h-8 rounded-full px-3.5 text-xs font-bold border transition"
                                                            style={{
                                                                borderColor: growthSubTab === sub.id ? 'var(--accent)' : 'var(--border)',
                                                                background: growthSubTab === sub.id ? 'var(--accent-subtle)' : 'var(--bg)',
                                                                color: growthSubTab === sub.id
                                                                    ? 'var(--accent)'
                                                                    : sub.highlight
                                                                        ? '#d97706'
                                                                        : 'var(--fg-muted)',
                                                            }}
                                                        >
                                                            {sub.label}
                                                        </button>
                                                    ))}
                                                </div>
                                                <div className="flex items-center gap-3 text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                    <span><strong>{totalTierSubscribers}</strong> suscriptor{totalTierSubscribers === 1 ? '' : 'es'} activo{totalTierSubscribers === 1 ? '' : 's'}</span>
                                                    <span>·</span>
                                                    <Link href="/mensajes?broadcast=1" className="font-semibold hover:underline" style={{ color: 'var(--accent)' }}>
                                                        Difusión masiva y Top fans →
                                                    </Link>
                                                </div>
                                            </div>
                                        </div>

                                        {growthSubTab === 'catalog' ? (
                                            <div className="space-y-4">
                                                {/* Subscription Tiers (full-width section, 2-col inner cards) */}
                                                <div className="rounded-3xl border p-4 sm:p-5 space-y-3.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                                    <div className="flex items-center justify-between gap-3">
                                                        <div className="min-w-0">
                                                            <h3 className="text-sm font-bold">Suscripciones ({overview?.tiers?.length ?? 0})</h3>
                                                            <p className="text-[11px] truncate" style={{ color: 'var(--fg-muted)' }}>Planes recurrentes con acceso exclusivo a tu contenido.</p>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => setActiveCreateModal('tier')}
                                                            className="h-8 sm:h-9 shrink-0 rounded-full px-3.5 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap border transition hover:opacity-85"
                                                            style={{ background: 'var(--accent-subtle)', color: 'var(--accent)', borderColor: 'var(--accent-border)' }}
                                                        >
                                                            <IconPlus size={14} /> Nueva suscripción
                                                        </button>
                                                    </div>

                                                    {(overview?.tiers?.length ?? 0) === 0 ? (
                                                        <p className="text-xs rounded-2xl border border-dashed p-3.5 text-center" style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}>
                                                            Aún no tienes planes de suscripción. Toca <strong>Nueva suscripción</strong> para crear el primero.
                                                        </p>
                                                    ) : (
                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                        {(overview?.tiers ?? []).map((t: any) => {
                                                            const tierCurr = (t.currency || activeProfile.currency || 'USD') as FansCurrencyCode;
                                                            const perksList: string[] = Array.isArray(t.perksJson) ? t.perksJson : [];
                                                            return (
                                                                <div key={t.id} className="text-xs p-3 rounded-2xl space-y-2 border" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                                                    {editingTierId === t.id ? (
                                                                        <div className="space-y-2">
                                                                            <div className="flex gap-1.5">
                                                                                <input
                                                                                    value={editTierName}
                                                                                    onChange={(e) => setEditTierName(e.target.value)}
                                                                                    placeholder="Nombre del plan"
                                                                                    className="flex-1 min-w-0 h-8 rounded-lg border px-2 text-xs"
                                                                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                                />
                                                                                <div className="relative w-24 shrink-0">
                                                                                    <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-bold" style={{ color: 'var(--fg-muted)' }}>US$</span>
                                                                                    <input
                                                                                        type="number"
                                                                                        min={1}
                                                                                        value={editTierPrice}
                                                                                        onChange={(e) => setEditTierPrice(e.target.value)}
                                                                                        className="w-full h-8 rounded-lg border pl-8 pr-1.5 text-xs font-semibold"
                                                                                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                                    />
                                                                                </div>
                                                                            </div>
                                                                            <div className="grid grid-cols-2 gap-1.5">
                                                                                <select
                                                                                    value={editTierPeriodDays}
                                                                                    onChange={(e) => setEditTierPeriodDays(Number(e.target.value))}
                                                                                    className="h-8 rounded-lg border px-2 text-[11px]"
                                                                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                                >
                                                                                    <option value={30}>30 días</option>
                                                                                    <option value={90}>90 días</option>
                                                                                    <option value={180}>180 días</option>
                                                                                </select>
                                                                                <select
                                                                                    value={editTierTrialDays}
                                                                                    onChange={(e) => setEditTierTrialDays(Number(e.target.value))}
                                                                                    className="h-8 rounded-lg border px-2 text-[11px]"
                                                                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                                >
                                                                                    <option value={0}>Sin prueba</option>
                                                                                    <option value={3}>3 días gratis</option>
                                                                                    <option value={7}>7 días gratis</option>
                                                                                </select>
                                                                            </div>
                                                                            <input
                                                                                value={editTierDesc}
                                                                                onChange={(e) => setEditTierDesc(e.target.value)}
                                                                                placeholder="Descripción del plan (opcional)"
                                                                                className="w-full h-8 rounded-lg border px-2 text-xs"
                                                                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                            />
                                                                            <input
                                                                                value={editTierPerksInput}
                                                                                onChange={(e) => setEditTierPerksInput(e.target.value)}
                                                                                placeholder="Beneficios separados por coma"
                                                                                className="w-full h-8 rounded-lg border px-2 text-xs"
                                                                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                            />
                                                                            <div className="flex items-center gap-1.5 justify-end">
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => setEditingTierId(null)}
                                                                                    className="h-8 rounded-lg border px-2.5 text-[11px] font-semibold"
                                                                                    style={{ borderColor: 'var(--border)' }}
                                                                                >
                                                                                    Cancelar
                                                                                </button>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => void handleSaveTierEdit(t.id)}
                                                                                    className="h-8 rounded-lg px-3 text-[11px] font-bold"
                                                                                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                                                                >
                                                                                    Guardar cambios
                                                                                </button>
                                                                            </div>
                                                                        </div>
                                                                    ) : (
                                                                        <>
                                                                            <div className="flex justify-between items-start gap-2">
                                                                                <div className="min-w-0 space-y-0.5">
                                                                                    <div className="font-bold truncate flex items-center gap-1.5">
                                                                                        <span className="truncate">{t.name} · {formatApproximateCurrency(t.priceAmount, tierCurr, currency)}</span>
                                                                                        {t.isActive === false ? (
                                                                                            <span className="rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 px-1.5 py-0.5 text-[9px] font-bold shrink-0">
                                                                                                Pausado
                                                                                            </span>
                                                                                        ) : null}
                                                                                    </div>
                                                                                    <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                                                        Cada {t.billingPeriodDays}d{t.trialDays ? ` · ${t.trialDays}d gratis` : ''} · {t.subscribersCount ?? 0} suscriptor(es)
                                                                                    </div>
                                                                                </div>
                                                                                <div className="flex items-center gap-1.5 shrink-0">
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={() => void handleToggleTierActive(t.id, t.isActive === false)}
                                                                                        className="h-6 rounded-lg border px-2 text-[10px] font-bold"
                                                                                        style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: t.isActive === false ? '#10B981' : 'var(--fg-muted)' }}
                                                                                    >
                                                                                        {t.isActive === false ? 'Activar' : 'Pausar'}
                                                                                    </button>
                                                                                    <button
                                                                                        type="button"
                                                                                        title="Editar plan"
                                                                                        onClick={() => {
                                                                                            setEditingTierId(t.id);
                                                                                            setEditTierName(t.name);
                                                                                            setEditTierPrice(String(t.priceAmount));
                                                                                            setEditTierPeriodDays(t.billingPeriodDays || 30);
                                                                                            setEditTierTrialDays(t.trialDays || 0);
                                                                                            setEditTierDesc(t.description || '');
                                                                                            setEditTierPerksInput(perksList.join(', '));
                                                                                        }}
                                                                                        style={{ color: 'var(--accent)' }}
                                                                                    >
                                                                                        <IconPencil size={14} />
                                                                                    </button>
                                                                                    <button
                                                                                        type="button"
                                                                                        title="Eliminar plan"
                                                                                        onClick={() => void fansFetch(`/api/fans/studio/profiles/${activeProfile.id}/tiers/${t.id}`, { method: 'DELETE' }).then(() => loadOverview())}
                                                                                        className="text-rose-500"
                                                                                    >
                                                                                        <IconTrash size={14} />
                                                                                    </button>
                                                                                </div>
                                                                            </div>
                                                                            {t.description ? (
                                                                                <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>{t.description}</p>
                                                                            ) : null}
                                                                            {perksList.length > 0 ? (
                                                                                <div className="flex flex-wrap gap-1.5 pt-0.5">
                                                                                    {perksList.map((perk, idx) => (
                                                                                        <span key={`${t.id}-p-${idx}`} className="rounded-full border px-2 py-0.5 text-[10px] font-medium" style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--fg-muted)' }}>
                                                                                            ✓ {perk}
                                                                                        </span>
                                                                                    ))}
                                                                                </div>
                                                                            ) : null}
                                                                        </>
                                                                    )}
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                    )}
                                                </div>

                                                {/* Packs de contenido */}
                                                <div className="rounded-3xl border p-4 sm:p-5 space-y-3.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                                    <div className="flex items-center justify-between gap-3">
                                                        <div className="min-w-0">
                                                            <h3 className="text-sm font-bold flex items-center gap-1.5">
                                                                <IconPackage size={15} style={{ color: 'var(--accent)' }} /> Packs de contenido ({overview?.collections?.length ?? 0})
                                                            </h3>
                                                            <p className="text-[11px] truncate" style={{ color: 'var(--fg-muted)' }}>
                                                                Sets completos de fotos, videos o audios para venta única en tu perfil.
                                                            </p>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => setActiveCreateModal('collection')}
                                                            className="h-8 sm:h-9 shrink-0 rounded-full px-3.5 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap border transition hover:opacity-85"
                                                            style={{ background: 'var(--accent-subtle)', color: 'var(--accent)', borderColor: 'var(--accent-border)' }}
                                                        >
                                                            <IconPlus size={14} /> Nuevo pack
                                                        </button>
                                                    </div>

                                                    {(overview?.collections?.length ?? 0) === 0 ? (
                                                        <p className="text-xs rounded-2xl border border-dashed p-3.5 text-center" style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}>
                                                            Aún no tienes packs publicados. Toca <strong>Nuevo pack</strong> para agrupar fotos, videos o audios.
                                                        </p>
                                                    ) : (
                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                        {(overview?.collections ?? []).map((col: any) => {
                                                            const colCurr = (col.currency || activeProfile.currency || 'USD') as FansCurrencyCode;
                                                            const rev = col.revenueAmount ?? ((col.salesCount ?? 0) * col.priceAmount);
                                                            const isEditingCol = editingCollectionId === col.id;
                                                            return (
                                                                <div key={col.id} className="text-xs p-2.5 rounded-2xl border space-y-2" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                                                    {isEditingCol ? (
                                                                        <div className="space-y-2">
                                                                            <div className="flex gap-1.5">
                                                                                <input
                                                                                    value={editCollectionTitle}
                                                                                    onChange={(e) => setEditCollectionTitle(e.target.value)}
                                                                                    placeholder="Título del pack"
                                                                                    className="flex-1 min-w-0 h-8 rounded-lg border px-2 text-xs"
                                                                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                                />
                                                                                <div className="relative w-24 shrink-0">
                                                                                    <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-bold" style={{ color: 'var(--fg-muted)' }}>US$</span>
                                                                                    <input
                                                                                        type="number"
                                                                                        min={1}
                                                                                        value={editCollectionPrice}
                                                                                        onChange={(e) => setEditCollectionPrice(e.target.value)}
                                                                                        className="w-full h-8 rounded-lg border pl-8 pr-1.5 text-xs font-semibold"
                                                                                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                                    />
                                                                                </div>
                                                                            </div>
                                                                            <input
                                                                                value={editCollectionDesc}
                                                                                onChange={(e) => setEditCollectionDesc(e.target.value)}
                                                                                placeholder="Descripción del pack (opcional)"
                                                                                className="w-full h-8 rounded-lg border px-2 text-xs"
                                                                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                            />
                                                                            <div className="flex items-center justify-end gap-1.5">
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => setEditingCollectionId(null)}
                                                                                    className="h-7 rounded-lg border px-2.5 text-[11px] font-semibold"
                                                                                    style={{ borderColor: 'var(--border)' }}
                                                                                >
                                                                                    Cancelar
                                                                                </button>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => void handleSaveCollectionEdit(col.id)}
                                                                                    className="h-7 rounded-lg px-3 text-[11px] font-bold"
                                                                                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                                                                >
                                                                                    Guardar
                                                                                </button>
                                                                            </div>
                                                                        </div>
                                                                    ) : (
                                                                    <div className="flex items-center justify-between gap-2.5">
                                                                        <div className="flex items-center gap-2.5 min-w-0">
                                                                            {col.coverUrl ? (
                                                                                <img src={col.coverUrl} alt={col.title} className="h-11 w-11 rounded-xl object-cover shrink-0 bg-slate-900" />
                                                                            ) : (
                                                                                <div className="h-11 w-11 rounded-xl shrink-0 flex items-center justify-center" style={{ background: 'var(--surface)', color: 'var(--fg-muted)' }}>
                                                                                    <IconPackage size={16} />
                                                                                </div>
                                                                            )}
                                                                            <div className="min-w-0">
                                                                                <div className="font-bold truncate flex items-center gap-1.5">
                                                                                    <span className="truncate">{col.title}</span>
                                                                                    {col.isActive === false ? (
                                                                                        <span className="rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 px-1.5 py-0.5 text-[9px] font-bold shrink-0">
                                                                                            Pausado
                                                                                        </span>
                                                                                    ) : null}
                                                                                </div>
                                                                                <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                                                    {col.itemsCount} archivos · {formatApproximateCurrency(col.priceAmount, colCurr, currency)}
                                                                                </div>
                                                                                <div className="text-[10px] font-semibold" style={{ color: 'var(--accent)' }}>
                                                                                    {col.salesCount ?? 0} vendido(s){rev > 0 ? ` · ${formatApproximateCurrency(rev, colCurr, currency)}` : ''}
                                                                                </div>
                                                                            </div>
                                                                        </div>
                                                                        <div className="flex items-center gap-1.5 shrink-0">
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => void handleToggleCollectionActive(col.id, col.isActive === false)}
                                                                                className="h-6 rounded-lg border px-2 text-[10px] font-bold"
                                                                                style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: col.isActive === false ? '#10B981' : 'var(--fg-muted)' }}
                                                                            >
                                                                                {col.isActive === false ? 'Activar' : 'Pausar'}
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                title="Editar pack"
                                                                                onClick={() => {
                                                                                    setEditingCollectionId(col.id);
                                                                                    setEditCollectionTitle(col.title);
                                                                                    setEditCollectionDesc(col.description || '');
                                                                                    setEditCollectionPrice(String(col.priceAmount));
                                                                                }}
                                                                                style={{ color: 'var(--accent)' }}
                                                                            >
                                                                                <IconPencil size={14} />
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => void fansFetch(`/api/fans/studio/profiles/${activeProfile.id}/collections/${col.id}`, { method: 'DELETE' }).then(() => loadOverview())}
                                                                                className="text-rose-500 p-0.5"
                                                                                title="Eliminar pack"
                                                                            >
                                                                                <IconTrash size={14} />
                                                                            </button>
                                                                        </div>
                                                                    </div>
                                                                    )}
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                    )}
                                                </div>

                                                {/* Tip Menu (full-width section, 2-col inner cards) */}
                                                <div className="rounded-3xl border p-4 sm:p-5 space-y-3.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                                    <div className="flex items-center justify-between gap-3">
                                                        <div className="min-w-0">
                                                            <h3 className="text-sm font-bold">Lista de aportes ({overview?.tipMenu?.length ?? 0})</h3>
                                                            <p className="text-[11px] truncate" style={{ color: 'var(--fg-muted)' }}>Detalles rápidos o regalos que tus fans compran al instante.</p>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => setActiveCreateModal('tip')}
                                                            className="h-8 sm:h-9 shrink-0 rounded-full px-3.5 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap border transition hover:opacity-85"
                                                            style={{ background: 'var(--accent-subtle)', color: 'var(--accent)', borderColor: 'var(--accent-border)' }}
                                                        >
                                                            <IconPlus size={14} /> Nuevo aporte
                                                        </button>
                                                    </div>

                                                    {(overview?.tipMenu?.length ?? 0) === 0 ? (
                                                        <p className="text-xs rounded-2xl border border-dashed p-3.5 text-center" style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}>
                                                            Aún no tienes opciones de aporte. Toca <strong>Nuevo aporte</strong> para crear la primera.
                                                        </p>
                                                    ) : (
                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                        {(overview?.tipMenu ?? []).map((m: any) => {
                                                            const tipCurr = (m.currency || activeProfile.currency || 'USD') as FansCurrencyCode;
                                                            return (
                                                                <div key={m.id} className="text-xs p-3 rounded-2xl border space-y-1.5" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                                                    {editingTipId === m.id ? (
                                                                        <div className="space-y-2">
                                                                            <div className="flex items-center gap-1.5">
                                                                                <input
                                                                                    value={editTipTitle}
                                                                                    onChange={(e) => setEditTipTitle(e.target.value)}
                                                                                    className="flex-1 min-w-0 h-8 rounded-lg border px-2 text-xs"
                                                                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                                />
                                                                                <div className="relative w-24 shrink-0">
                                                                                    <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-bold" style={{ color: 'var(--fg-muted)' }}>US$</span>
                                                                                    <input
                                                                                        type="number"
                                                                                        min={1}
                                                                                        value={editTipPrice}
                                                                                        onChange={(e) => setEditTipPrice(e.target.value)}
                                                                                        className="w-full h-8 rounded-lg border pl-8 pr-1.5 text-xs font-semibold"
                                                                                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                                    />
                                                                                </div>
                                                                            </div>
                                                                            <input
                                                                                value={editTipDesc}
                                                                                onChange={(e) => setEditTipDesc(e.target.value)}
                                                                                placeholder="Descripción (opcional)"
                                                                                className="w-full h-8 rounded-lg border px-2 text-xs"
                                                                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                            />
                                                                            <div className="flex items-center justify-end gap-1.5">
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => setEditingTipId(null)}
                                                                                    className="h-8 rounded-lg border px-2.5 text-[11px] font-semibold"
                                                                                    style={{ borderColor: 'var(--border)' }}
                                                                                >
                                                                                    Cancelar
                                                                                </button>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => void handleSaveTipEdit(m.id)}
                                                                                    className="h-8 rounded-lg px-3 text-[11px] font-bold"
                                                                                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                                                                >
                                                                                    Guardar
                                                                                </button>
                                                                            </div>
                                                                        </div>
                                                                    ) : (
                                                                        <div className="flex justify-between items-start gap-2">
                                                                            <div className="min-w-0">
                                                                                <div className="font-bold">
                                                                                    {m.title} · {formatApproximateCurrency(m.priceAmount, tipCurr, currency)}
                                                                                </div>
                                                                                {m.description ? (
                                                                                    <p className="text-[11px] mt-0.5" style={{ color: 'var(--fg-muted)' }}>{m.description}</p>
                                                                                ) : null}
                                                                            </div>
                                                                            <div className="flex items-center gap-1.5 shrink-0">
                                                                                <button
                                                                                    type="button"
                                                                                    title="Editar opción"
                                                                                    onClick={() => {
                                                                                        setEditingTipId(m.id);
                                                                                        setEditTipTitle(m.title);
                                                                                        setEditTipPrice(String(m.priceAmount));
                                                                                        setEditTipDesc(m.description || '');
                                                                                    }}
                                                                                    style={{ color: 'var(--accent)' }}
                                                                                >
                                                                                    <IconPencil size={14} />
                                                                                </button>
                                                                                <button
                                                                                    type="button"
                                                                                    title="Eliminar opción"
                                                                                    onClick={() => void fansFetch(`/api/fans/studio/profiles/${activeProfile.id}/tip-menu/${m.id}`, { method: 'DELETE' }).then(() => loadOverview())}
                                                                                    className="text-rose-500"
                                                                                >
                                                                                    <IconTrash size={14} />
                                                                                </button>
                                                                            </div>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                    )}
                                                </div>

                                                {/* Optional 1-on-1 Sessions Integration */}
                                                {overview?.availableAgendaProfile || activeProfile.agendaSlug ? (
                                                    <div className="rounded-3xl border p-4 sm:p-5 space-y-2.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                                            <h3 className="text-sm font-bold flex items-center gap-1.5">
                                                                <IconCalendar size={15} style={{ color: 'var(--accent)' }} /> Sesiones y reservas 1 a 1
                                                            </h3>
                                                            {activeProfile.agendaSlug ? (
                                                                <span className="rounded-full bg-emerald-500/15 text-emerald-500 px-2 py-0.5 text-[10px] font-bold">
                                                                    Conectado ✓
                                                                </span>
                                                            ) : null}
                                                        </div>
                                                        <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                            Opcional: permite que tus fans reserven videollamadas o asesorías 1 a 1 desde tu perfil usando tu agenda conectada.
                                                        </p>
                                                        <div className="flex flex-wrap gap-2">
                                                            <input
                                                                value={agendaSlugDraft}
                                                                onChange={(e) => setAgendaSlugDraft(e.target.value)}
                                                                placeholder={overview?.availableAgendaProfile?.slug || 'tu-usuario-agenda'}
                                                                className="flex-1 min-w-[180px] h-9 rounded-xl border px-3 text-xs"
                                                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                            />
                                                            {overview?.availableAgendaProfile && agendaSlugDraft !== overview.availableAgendaProfile.slug ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setAgendaSlugDraft(overview.availableAgendaProfile.slug);
                                                                        void handleSaveAgendaIntegration(overview.availableAgendaProfile.slug);
                                                                    }}
                                                                    className="h-9 rounded-xl border px-3 text-xs font-bold"
                                                                    style={{ borderColor: 'var(--accent)', color: 'var(--accent)' }}
                                                                >
                                                                    Usar {overview.availableAgendaProfile.slug}
                                                                </button>
                                                            ) : null}
                                                            <button
                                                                type="button"
                                                                onClick={() => void handleSaveAgendaIntegration()}
                                                                className="h-9 rounded-xl px-4 text-xs font-bold"
                                                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                                            >
                                                                Guardar
                                                            </button>
                                                            {activeProfile.agendaSlug ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setAgendaSlugDraft('');
                                                                        void handleSaveAgendaIntegration(null);
                                                                    }}
                                                                    className="h-9 rounded-xl border px-3 text-xs font-semibold text-rose-500"
                                                                    style={{ borderColor: 'var(--border)' }}
                                                                >
                                                                    Desconectar
                                                                </button>
                                                            ) : null}
                                                        </div>
                                                    </div>
                                                ) : null}
                                            </div>
                                        ) : null}

                                        {growthSubTab === 'campaigns' ? (() => {
                                            const promoList = (overview?.promoLinks ?? []) as any[];
                                            const passList = (overview?.vipPasses ?? []) as any[];
                                            const totalClicks = promoList.reduce((acc, pl) => acc + (Number(pl.clicksCount) || 0), 0);
                                            const totalPromoUses = promoList.reduce((acc, pl) => acc + (Number(pl.conversionsCount) || 0), 0);
                                            const totalPassUses = passList.reduce((acc, vp) => acc + (Number(vp.redemptionsCount) || 0), 0);
                                            const avgConvPct = totalClicks > 0 ? ((totalPromoUses / totalClicks) * 100).toFixed(1) : '0.0';

                                            const renderCampaignStatusPill = (opts: { isPaused: boolean; isExpired: boolean; isExhausted: boolean }) => {
                                                if (opts.isPaused) {
                                                    return (
                                                        <span className="rounded-full px-2.5 py-0.5 text-[10px] font-bold" style={{ background: 'var(--surface)', color: 'var(--fg-muted)', border: '1px solid var(--border)' }}>
                                                            Pausado
                                                        </span>
                                                    );
                                                }
                                                if (opts.isExpired) {
                                                    return <span className="rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 px-2.5 py-0.5 text-[10px] font-bold">Vencido</span>;
                                                }
                                                if (opts.isExhausted) {
                                                    return <span className="rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 px-2.5 py-0.5 text-[10px] font-bold">Agotado</span>;
                                                }
                                                return <span className="rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2.5 py-0.5 text-[10px] font-bold">Activo</span>;
                                            };

                                            return (
                                                <div className="space-y-4">
                                                    {promoList.length > 0 || passList.length > 0 ? (
                                                        <div className="grid grid-cols-3 gap-2.5">
                                                            <div className="rounded-2xl border px-3.5 py-2.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                                                <div className="text-[11px] font-semibold" style={{ color: 'var(--fg-muted)' }}>Clics totales</div>
                                                                <div className="text-base font-extrabold">{totalClicks}</div>
                                                            </div>
                                                            <div className="rounded-2xl border px-3.5 py-2.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                                                <div className="text-[11px] font-semibold" style={{ color: 'var(--fg-muted)' }}>Canjes totales</div>
                                                                <div className="text-base font-extrabold">{totalPromoUses + totalPassUses}</div>
                                                            </div>
                                                            <div className="rounded-2xl border px-3.5 py-2.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                                                <div className="text-[11px] font-semibold" style={{ color: 'var(--fg-muted)' }}>Conversión media</div>
                                                                <div className="text-base font-extrabold" style={{ color: 'var(--accent)' }}>{avgConvPct}%</div>
                                                            </div>
                                                        </div>
                                                    ) : null}

                                                    {/* Promo Links & Ad Campaign Tracking */}
                                                    <div className="rounded-3xl border p-4 sm:p-5 space-y-3.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                                        <div className="flex items-center justify-between gap-3">
                                                            <div className="min-w-0">
                                                                <h3 className="text-sm font-bold flex items-center gap-1.5"><IconLink size={15} /> Cupones y campañas</h3>
                                                                <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>Mide clics, tasa de conversión y cupos desde tus redes o anuncios.</p>
                                                            </div>
                                                            <button
                                                                type="button"
                                                                onClick={() => setActiveCreateModal('promo')}
                                                                className="h-8 sm:h-9 shrink-0 rounded-full px-3.5 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap border transition hover:opacity-85"
                                                                style={{ background: 'var(--accent-subtle)', color: 'var(--accent)', borderColor: 'var(--accent-border)' }}
                                                            >
                                                                <IconPlus size={14} /> Nueva campaña
                                                            </button>
                                                        </div>

                                                        {promoList.length === 0 ? (
                                                            <p className="text-xs rounded-2xl border border-dashed p-4 text-center" style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}>
                                                                Aún no tienes enlaces o cupones activos. Toca <strong>Nueva campaña</strong> para crear el primero.
                                                            </p>
                                                        ) : (
                                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                                {promoList.map((pl: any) => {
                                                                    const clicks = Number(pl.clicksCount) || 0;
                                                                    const uses = Number(pl.conversionsCount) || 0;
                                                                    const convPct = clicks > 0 ? ((uses / clicks) * 100).toFixed(1) : '0.0';
                                                                    const hasLimit = pl.maxRedemptions != null && Number(pl.maxRedemptions) > 0;
                                                                    const maxUses = hasLimit ? Number(pl.maxRedemptions) : 0;
                                                                    const remaining = hasLimit ? Math.max(0, maxUses - uses) : null;
                                                                    const usedPct = hasLimit ? Math.min(100, Math.round((uses / maxUses) * 100)) : null;
                                                                    const isExpired = Boolean(pl.expiresAt && new Date(pl.expiresAt).getTime() <= Date.now());
                                                                    const isExhausted = hasLimit && uses >= maxUses;
                                                                    const isPaused = pl.isActive === false;
                                                                    const itemKey = `promo:${pl.id}`;
                                                                    const confirmDel = confirmDeleteCampaignKey === itemKey;
                                                                    const isToggling = togglingCampaignKey === itemKey;

                                                                    return (
                                                                        <div
                                                                            key={pl.id}
                                                                            className={`rounded-2xl border p-3.5 space-y-2.5 text-xs flex flex-col justify-between transition ${isPaused ? 'opacity-75' : ''}`}
                                                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                                        >
                                                                            <div className="space-y-2">
                                                                                <div className="flex items-start justify-between gap-2">
                                                                                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                                                                        <span className="font-extrabold text-sm tracking-tight">{pl.code}</span>
                                                                                        <span
                                                                                            className="rounded-full px-2 py-0.5 text-[10px] font-extrabold whitespace-nowrap"
                                                                                            style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}
                                                                                        >
                                                                                            {pl.discountPct > 0 ? `-${pl.discountPct}%` : 'Solo link'}
                                                                                        </span>
                                                                                    </div>
                                                                                    {renderCampaignStatusPill({ isPaused, isExpired, isExhausted })}
                                                                                </div>

                                                                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                                                    <span className="font-semibold" style={{ color: 'var(--fg)' }}>{pl.sourceLabel}</span>
                                                                                    {pl.expiresAt ? (
                                                                                        <span className="whitespace-nowrap">
                                                                                            · Vence {new Date(pl.expiresAt).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' })}
                                                                                        </span>
                                                                                    ) : null}
                                                                                </div>

                                                                                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                                                                    <span className="rounded-lg border px-2 py-0.5 font-semibold" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                                                                        {clicks} clics
                                                                                    </span>
                                                                                    <span className="rounded-lg border px-2 py-0.5 font-semibold" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                                                                        {uses} usos
                                                                                    </span>
                                                                                    <span className="rounded-lg border px-2 py-0.5 font-bold" style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--accent)' }}>
                                                                                        {convPct}% conv.
                                                                                    </span>
                                                                                </div>

                                                                                {hasLimit && usedPct !== null ? (
                                                                                    <div className="space-y-1">
                                                                                        <div className="flex items-center justify-between text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                                                                                            <span>Cupos usados: {uses} / {maxUses}</span>
                                                                                            <span>Quedan {remaining}</span>
                                                                                        </div>
                                                                                        <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--surface)' }}>
                                                                                            <div className="h-full rounded-full transition-all" style={{ width: `${usedPct}%`, background: 'var(--accent)' }} />
                                                                                        </div>
                                                                                    </div>
                                                                                ) : null}
                                                                            </div>

                                                                            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                                                                                <div className="flex items-center gap-1.5">
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={() => {
                                                                                            const url = `${window.location.origin}/creador/${activeProfile.handle}?promo=${encodeURIComponent(pl.code)}`;
                                                                                            void navigator.clipboard?.writeText(url);
                                                                                            setNotice(`Link copiado: ?promo=${pl.code}`);
                                                                                        }}
                                                                                        className="h-7 rounded-full border px-2.5 text-[11px] font-bold inline-flex items-center gap-1"
                                                                                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                                    >
                                                                                        <IconCopy size={11} /> Copiar link
                                                                                    </button>
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={() => {
                                                                                            void navigator.clipboard?.writeText(pl.code);
                                                                                            setNotice(`Código copiado: ${pl.code}`);
                                                                                        }}
                                                                                        className="h-7 rounded-full border px-2.5 text-[11px] font-semibold inline-flex items-center gap-1"
                                                                                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                                    >
                                                                                        Código
                                                                                    </button>
                                                                                </div>

                                                                                {confirmDel ? (
                                                                                    <div className="flex items-center gap-1">
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => void handleDeleteCampaignItem('promo', pl.id)}
                                                                                            className="h-7 rounded-full px-2.5 text-[10px] font-bold bg-rose-600 text-white"
                                                                                        >
                                                                                            Confirmar
                                                                                        </button>
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => setConfirmDeleteCampaignKey(null)}
                                                                                            className="h-7 rounded-full border px-2 text-[10px] font-semibold"
                                                                                            style={{ borderColor: 'var(--border)' }}
                                                                                        >
                                                                                            Cancelar
                                                                                        </button>
                                                                                    </div>
                                                                                ) : (
                                                                                    <div className="flex items-center gap-1.5">
                                                                                        <button
                                                                                            type="button"
                                                                                            disabled={isToggling}
                                                                                            onClick={() => void handleToggleCampaignActive('promo', pl.id, isPaused)}
                                                                                            className="h-7 rounded-full border px-2.5 text-[11px] font-semibold disabled:opacity-50"
                                                                                            style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                                        >
                                                                                            {isPaused ? 'Activar' : 'Pausar'}
                                                                                        </button>
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => setConfirmDeleteCampaignKey(itemKey)}
                                                                                            className="h-7 w-7 rounded-full border inline-flex items-center justify-center text-rose-500"
                                                                                            style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                                            title="Eliminar campaña"
                                                                                        >
                                                                                            <IconTrash size={12} />
                                                                                        </button>
                                                                                    </div>
                                                                                )}
                                                                            </div>
                                                                        </div>
                                                                    );
                                                                })}
                                                            </div>
                                                        )}
                                                    </div>

                                                    {/* Exclusive Trial Passes */}
                                                    <div className="rounded-3xl border p-4 sm:p-5 space-y-3.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                                        <div className="flex items-center justify-between gap-3">
                                                            <div className="min-w-0">
                                                                <h3 className="text-sm font-bold flex items-center gap-1.5">
                                                                    <IconGift size={15} style={{ color: 'var(--accent)' }} /> Pases de acceso exclusivo
                                                                </h3>
                                                                <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>Invita gratis por tiempo limitado (24h, 48h o 72h) para que conozcan tu contenido exclusivo.</p>
                                                            </div>
                                                            <button
                                                                type="button"
                                                                onClick={() => setActiveCreateModal('vip_pass')}
                                                                className="h-8 sm:h-9 shrink-0 rounded-full px-3.5 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap border transition hover:opacity-85"
                                                                style={{ background: 'var(--accent-subtle)', color: 'var(--accent)', borderColor: 'var(--accent-border)' }}
                                                            >
                                                                <IconPlus size={14} /> Nuevo pase
                                                            </button>
                                                        </div>

                                                        {passList.length === 0 ? (
                                                            <p className="text-xs rounded-2xl border border-dashed p-4 text-center" style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}>
                                                                Aún no tienes pases creados. Toca <strong>Nuevo pase</strong> para invitar gratis por tiempo limitado.
                                                            </p>
                                                        ) : (
                                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                                {passList.map((vp: any) => {
                                                                    const used = Number(vp.redemptionsCount) || 0;
                                                                    const max = Math.max(1, Number(vp.maxRedemptions) || 1);
                                                                    const remaining = Math.max(0, max - used);
                                                                    const usedPct = Math.min(100, Math.round((used / max) * 100));
                                                                    const isPaused = vp.isActive === false;
                                                                    const isExpired = Boolean(vp.expiresAt && new Date(vp.expiresAt).getTime() <= Date.now());
                                                                    const isExhausted = used >= max;
                                                                    const itemKey = `pass:${vp.id}`;
                                                                    const confirmDel = confirmDeleteCampaignKey === itemKey;
                                                                    const isToggling = togglingCampaignKey === itemKey;

                                                                    return (
                                                                        <div
                                                                            key={vp.id}
                                                                            className={`rounded-2xl border p-3.5 space-y-2.5 text-xs flex flex-col justify-between transition ${isPaused ? 'opacity-75' : ''}`}
                                                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                                        >
                                                                            <div className="space-y-2">
                                                                                <div className="flex items-start justify-between gap-2">
                                                                                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                                                                        <span className="font-extrabold text-sm tracking-tight">{vp.code}</span>
                                                                                        <span
                                                                                            className="rounded-full px-2 py-0.5 text-[10px] font-extrabold whitespace-nowrap"
                                                                                            style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}
                                                                                        >
                                                                                            {vp.durationHours}h gratis
                                                                                        </span>
                                                                                    </div>
                                                                                    {renderCampaignStatusPill({ isPaused, isExpired, isExhausted })}
                                                                                </div>

                                                                                <div className="text-[11px] font-medium leading-snug" style={{ color: 'var(--fg-muted)' }}>
                                                                                    {vp.label}
                                                                                </div>

                                                                                <div className="space-y-1">
                                                                                    <div className="flex items-center justify-between text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                                                                                        <span>Canjes usados: {used} / {max}</span>
                                                                                        <span>Quedan {remaining}</span>
                                                                                    </div>
                                                                                    <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--surface)' }}>
                                                                                        <div className="h-full rounded-full transition-all" style={{ width: `${usedPct}%`, background: 'var(--accent)' }} />
                                                                                    </div>
                                                                                </div>
                                                                            </div>

                                                                            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                                                                                <div className="flex items-center gap-1.5">
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={() => {
                                                                                            const url = `${window.location.origin}/creador/${activeProfile.handle}?pass=${encodeURIComponent(vp.code)}`;
                                                                                            void navigator.clipboard?.writeText(url);
                                                                                            setNotice(`Link copiado: ?pass=${vp.code}`);
                                                                                        }}
                                                                                        className="h-7 rounded-full border px-2.5 text-[11px] font-bold inline-flex items-center gap-1"
                                                                                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                                    >
                                                                                        <IconCopy size={11} /> Copiar link
                                                                                    </button>
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={() => {
                                                                                            void navigator.clipboard?.writeText(vp.code);
                                                                                            setNotice(`Código copiado: ${vp.code}`);
                                                                                        }}
                                                                                        className="h-7 rounded-full border px-2.5 text-[11px] font-semibold inline-flex items-center gap-1"
                                                                                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                                    >
                                                                                        Código
                                                                                    </button>
                                                                                </div>

                                                                                {confirmDel ? (
                                                                                    <div className="flex items-center gap-1">
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => void handleDeleteCampaignItem('pass', vp.id)}
                                                                                            className="h-7 rounded-full px-2.5 text-[10px] font-bold bg-rose-600 text-white"
                                                                                        >
                                                                                            Confirmar
                                                                                        </button>
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => setConfirmDeleteCampaignKey(null)}
                                                                                            className="h-7 rounded-full border px-2 text-[10px] font-semibold"
                                                                                            style={{ borderColor: 'var(--border)' }}
                                                                                        >
                                                                                            Cancelar
                                                                                        </button>
                                                                                    </div>
                                                                                ) : (
                                                                                    <div className="flex items-center gap-1.5">
                                                                                        <button
                                                                                            type="button"
                                                                                            disabled={isToggling}
                                                                                            onClick={() => void handleToggleCampaignActive('pass', vp.id, isPaused)}
                                                                                            className="h-7 rounded-full border px-2.5 text-[11px] font-semibold disabled:opacity-50"
                                                                                            style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                                        >
                                                                                            {isPaused ? 'Activar' : 'Pausar'}
                                                                                        </button>
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => setConfirmDeleteCampaignKey(itemKey)}
                                                                                            className="h-7 w-7 rounded-full border inline-flex items-center justify-center text-rose-500"
                                                                                            style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                                            title="Eliminar pase"
                                                                                        >
                                                                                            <IconTrash size={12} />
                                                                                        </button>
                                                                                    </div>
                                                                                )}
                                                                            </div>
                                                                        </div>
                                                                    );
                                                                })}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })() : null}

                                        {growthSubTab === 'orders' ? (() => {
                                            const allOrders = (overview?.customRequests ?? []) as any[];
                                            const openOrdersCount = allOrders.filter((r) => r.status === 'pending' || r.status === 'in_progress').length;
                                            const deliveredOrdersCount = allOrders.filter((r) => r.status === 'delivered').length;
                                            const rejectedOrdersCount = allOrders.filter((r) => r.status === 'rejected').length;
                                            const filteredOrders = allOrders
                                                .filter((r) => {
                                                    if (ordersFilter === 'open') return r.status === 'pending' || r.status === 'in_progress';
                                                    if (ordersFilter === 'delivered') return r.status === 'delivered';
                                                    if (ordersFilter === 'rejected') return r.status === 'rejected';
                                                    return true;
                                                })
                                                .sort((a, b) => {
                                                    const aOpen = a.status === 'pending' || a.status === 'in_progress' ? 0 : 1;
                                                    const bOpen = b.status === 'pending' || b.status === 'in_progress' ? 0 : 1;
                                                    if (aOpen !== bOpen) return aOpen - bOpen;
                                                    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
                                                });

                                            return (
                                                <div className="rounded-3xl border p-4 sm:p-5 space-y-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                                        <div>
                                                            <h3 className="text-sm font-bold">Pedidos personalizados ({allOrders.length})</h3>
                                                            <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                                Contenido a pedido solicitado desde tu perfil · Pago retenido hasta la entrega · 0% comisión.
                                                            </p>
                                                        </div>
                                                        {openOrdersCount > 0 ? (
                                                            <span className="rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 px-3 py-1 text-[11px] font-bold">
                                                                {openOrdersCount} por entregar
                                                            </span>
                                                        ) : null}
                                                    </div>

                                                    {allOrders.length > 0 ? (
                                                        <div className="flex flex-wrap gap-1.5">
                                                            {[
                                                                { id: 'all' as const, label: `Todos (${allOrders.length})` },
                                                                { id: 'open' as const, label: `Por entregar (${openOrdersCount})` },
                                                                { id: 'delivered' as const, label: `Entregados (${deliveredOrdersCount})` },
                                                                { id: 'rejected' as const, label: `Rechazados (${rejectedOrdersCount})` },
                                                            ].map((pill) => {
                                                                const active = ordersFilter === pill.id;
                                                                return (
                                                                    <button
                                                                        key={pill.id}
                                                                        type="button"
                                                                        onClick={() => setOrdersFilter(pill.id)}
                                                                        className="h-8 rounded-full border px-3 text-[11px] font-bold transition"
                                                                        style={{
                                                                            borderColor: active ? 'var(--accent)' : 'var(--border)',
                                                                            background: active ? 'var(--accent-subtle)' : 'var(--bg)',
                                                                            color: active ? 'var(--accent)' : 'var(--fg-muted)',
                                                                        }}
                                                                    >
                                                                        {pill.label}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    ) : null}

                                                    {allOrders.length === 0 ? (
                                                        <p className="text-xs py-6 text-center" style={{ color: 'var(--fg-muted)' }}>
                                                            No tienes pedidos personalizados todavía.
                                                        </p>
                                                    ) : filteredOrders.length === 0 ? (
                                                        <p className="text-xs py-6 text-center" style={{ color: 'var(--fg-muted)' }}>
                                                            No hay pedidos en esta categoría.
                                                        </p>
                                                    ) : (
                                                        <div className="space-y-3">
                                                            {filteredOrders.map((req: any) => {
                                                                const isOpen = req.status === 'pending' || req.status === 'in_progress';
                                                                const isDelivered = req.status === 'delivered';
                                                                const reqCurr = (req.currency || activeProfile.currency || 'USD') as FansCurrencyCode;
                                                                const deadline = getOrderDeadlineMeta(req);
                                                                const draftVaultId = crDeliveryMap[req.id]?.vaultItemId || '';
                                                                const draftFile = draftVaultId
                                                                    ? (overview?.vaultItems ?? []).find((v: any) => v.id === draftVaultId)
                                                                    : null;

                                                                return (
                                                                    <div
                                                                        key={req.id}
                                                                        className="rounded-2xl border p-4 space-y-3 text-xs"
                                                                        style={{
                                                                            borderColor: isOpen ? 'var(--accent-border)' : 'var(--border)',
                                                                            background: 'var(--bg)',
                                                                        }}
                                                                    >
                                                                        <div className="flex flex-wrap items-start justify-between gap-2">
                                                                            <div className="space-y-1">
                                                                                <div className="flex flex-wrap items-center gap-2">
                                                                                    <span className="text-sm font-bold">{req.fanName || 'Fan'}</span>
                                                                                    <span
                                                                                        className="rounded-full px-2.5 py-0.5 text-[11px] font-extrabold"
                                                                                        style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}
                                                                                    >
                                                                                        {formatApproximateCurrency(req.offeredAmount, reqCurr, currency)}
                                                                                    </span>
                                                                                </div>
                                                                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                                                    <span>Pedido el {formatOrderDate(req.createdAt)}</span>
                                                                                    {isOpen ? (
                                                                                        <span
                                                                                            className={`inline-flex items-center gap-1 font-semibold ${
                                                                                                deadline.tone === 'danger'
                                                                                                    ? 'text-rose-600 dark:text-rose-400'
                                                                                                    : deadline.tone === 'warn'
                                                                                                        ? 'text-amber-600 dark:text-amber-400'
                                                                                                        : ''
                                                                                            }`}
                                                                                        >
                                                                                            <IconClock size={12} /> {deadline.label}
                                                                                        </span>
                                                                                    ) : null}
                                                                                </div>
                                                                            </div>
                                                                            {isOpen ? (
                                                                                <span className="rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 px-2.5 py-1 text-[10px] font-bold">
                                                                                    Por entregar · Pago retenido
                                                                                </span>
                                                                            ) : isDelivered ? (
                                                                                <span className="rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2.5 py-1 text-[10px] font-bold inline-flex items-center gap-1">
                                                                                    <IconCheck size={11} /> Entregado
                                                                                </span>
                                                                            ) : (
                                                                                <span className="rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 px-2.5 py-1 text-[10px] font-bold">
                                                                                    Rechazado · Reembolsado
                                                                                </span>
                                                                            )}
                                                                        </div>

                                                                        <div
                                                                            className="rounded-xl border px-3 py-2.5 text-xs leading-relaxed"
                                                                            style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                        >
                                                                            {req.prompt}
                                                                        </div>

                                                                        {isOpen ? (
                                                                            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                                                                                <div className="flex flex-wrap items-center gap-2">
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={() => setActiveOrderModal({ mode: 'deliver', request: req })}
                                                                                        className="h-9 rounded-full px-4 text-xs font-bold inline-flex items-center gap-1.5"
                                                                                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                                                                    >
                                                                                        <IconGift size={14} /> {draftFile ? 'Continuar entrega' : 'Entregar pedido'}
                                                                                    </button>
                                                                                    <button
                                                                                        type="button"
                                                                                        disabled={openingOrderChatId === req.id}
                                                                                        onClick={() => void handleOpenOrderChat(req)}
                                                                                        className="h-9 rounded-full border px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                                                                                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                                    >
                                                                                        <IconMessage size={13} /> {openingOrderChatId === req.id ? 'Abriendo…' : 'Ir al chat'}
                                                                                    </button>
                                                                                </div>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => setActiveOrderModal({ mode: 'reject', request: req })}
                                                                                    className="h-9 rounded-full border px-3.5 text-xs font-bold text-rose-600 dark:text-rose-400"
                                                                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                                >
                                                                                    Rechazar
                                                                                </button>
                                                                            </div>
                                                                        ) : (
                                                                            <div
                                                                                className="rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                                                                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                            >
                                                                                <div className="space-y-0.5 min-w-0">
                                                                                    {isDelivered && req.deliveredVaultItemTitle ? (
                                                                                        <div className="font-semibold">
                                                                                            Archivo entregado: <span style={{ color: 'var(--accent)' }}>{req.deliveredVaultItemTitle}</span>
                                                                                        </div>
                                                                                    ) : null}
                                                                                    {req.creatorNote ? (
                                                                                        <div style={{ color: 'var(--fg-muted)' }}>Nota: {req.creatorNote}</div>
                                                                                    ) : null}
                                                                                </div>
                                                                                <button
                                                                                    type="button"
                                                                                    disabled={openingOrderChatId === req.id}
                                                                                    onClick={() => void handleOpenOrderChat(req)}
                                                                                    className="h-7 rounded-full border px-3 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 disabled:opacity-50"
                                                                                    style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                                                >
                                                                                    <IconMessage size={12} /> Ver chat
                                                                                </button>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })() : null}
                                    </div>
                                ) : null}

                                {tab === 'agency' && canManageAgency ? (
                                    <div className="space-y-4">
                                        {/* Agency Consolidated Profiles & Slots Manager */}
                                        <div className="rounded-3xl border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div>
                                                    <h3 className="text-sm font-bold flex items-center gap-1.5">
                                                        <IconUsers size={16} style={{ color: 'var(--accent)' }} /> Perfiles de tu estudio ({ownedProfilesList.length} / {maxProfileSlots})
                                                    </h3>
                                                    <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                        {overview?.consolidatedSummary
                                                            ? `Espacio compartido ${formatBytes(overview.consolidatedSummary.sharedStorageUsedBytes)} / ${formatBytes(overview.consolidatedSummary.sharedStorageQuotaBytes)} · ${overview.consolidatedSummary.totalSubscribers} suscriptores · ${overview.consolidatedSummary.totalUnreadMessages} mensajes sin leer`
                                                            : `Plan ${PLAN_LABEL_ES[activeProfile.saasPlan] ?? activeProfile.saasPlan}: opera hasta ${maxProfileSlots} perfiles desde un mismo estudio.`}
                                                    </p>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    {ownedProfilesList.length < maxProfileSlots ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => setShowCreateForm(true)}
                                                            className="h-9 rounded-xl px-3.5 text-xs font-bold inline-flex items-center gap-1"
                                                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                                        >
                                                            <IconPlus size={14} /> Crear nuevo perfil
                                                        </button>
                                                    ) : (
                                                        <Link
                                                            href="/cuenta?tab=plan"
                                                            className="h-9 rounded-xl px-3.5 text-xs font-bold inline-flex items-center"
                                                            style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                                                        >
                                                            Ampliar cupos en Mi plan →
                                                        </Link>
                                                    )}
                                                </div>
                                            </div>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                                {ownedProfilesList.map((pr: any) => {
                                                    const summaryItem = overview?.consolidatedSummary?.perProfile?.find((c: any) => c.id === pr.id);
                                                    const isCurrent = pr.id === activeProfile.id;
                                                    return (
                                                        <div
                                                            key={pr.id}
                                                            className="rounded-2xl border p-3 flex items-center justify-between gap-2"
                                                            style={{
                                                                borderColor: isCurrent ? 'var(--accent)' : 'var(--border)',
                                                                background: isCurrent ? 'var(--accent-soft)' : 'var(--bg)',
                                                            }}
                                                        >
                                                            <div className="flex items-center gap-2.5 min-w-0">
                                                                <div className="h-10 w-10 rounded-full overflow-hidden bg-slate-900 shrink-0 flex items-center justify-center text-white text-xs font-bold">
                                                                    {pr.avatarUrl ? <img src={pr.avatarUrl} alt={pr.displayName} className="h-full w-full object-cover" /> : pr.displayName?.slice(0, 2).toUpperCase()}
                                                                </div>
                                                                <div className="min-w-0">
                                                                    <div className="text-xs font-bold truncate">{pr.displayName}</div>
                                                                    <div className="text-[11px] truncate" style={{ color: 'var(--fg-muted)' }}>
                                                                        @{pr.handle} · {summaryItem ? `${summaryItem.subscribersCount} subs` : roleEs(pr.studioRole)}
                                                                    </div>
                                                                </div>
                                                            </div>
                                                            {isCurrent ? (
                                                                <span className="rounded-full px-2.5 py-1 text-[10px] font-bold shrink-0" style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}>
                                                                    Activo
                                                                </span>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => void loadOverview(pr.id)}
                                                                    className="h-8 rounded-xl border px-2.5 text-[11px] font-bold shrink-0"
                                                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                                >
                                                                    Seleccionar
                                                                </button>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        {/* Team, Manager, Chatter Sales Attribution & Operator Delegation */}
                                        <div className="rounded-3xl border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                            <form onSubmit={handleInviteMember} className="space-y-2">
                                                <h3 className="text-sm font-bold">Equipo y roles ({overview?.agencyMembers?.length ?? 0})</h3>
                                                <div className="flex gap-2 flex-wrap">
                                                    <input type="email" value={memberEmail} onChange={(e) => setMemberEmail(e.target.value)} placeholder="correo@usuario.cl" className="flex-1 min-w-[140px] h-9 rounded-xl border px-2.5 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }} />
                                                    <select value={memberRole} onChange={(e) => setMemberRole(e.target.value as any)} className="h-9 rounded-xl border px-2 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                                        <option value="chatter">Mensajes (Chatter)</option>
                                                        <option value="editor">Editor contenido</option>
                                                        <option value="manager">Manager (Coordinador)</option>
                                                        <option value="accounting">Finanzas</option>
                                                    </select>
                                                    <div className="relative w-20">
                                                        <input type="number" value={memberSplit} onChange={(e) => setMemberSplit(e.target.value)} className="w-full h-9 rounded-xl border pl-2 pr-6 text-xs text-center" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }} title="% participación / comisión" />
                                                        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold" style={{ color: 'var(--fg-muted)' }}>%</span>
                                                    </div>
                                                    <button type="submit" className="h-9 rounded-xl px-3 text-xs font-bold" style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}><IconCheck size={14} /></button>
                                                </div>
                                                {(overview?.agencyMembers ?? []).length > 0 ? (
                                                    <div className="space-y-1.5 pt-1">
                                                        {overview.agencyMembers.map((m: any) => (
                                                            <div key={m.id} className="rounded-xl p-2 text-xs flex items-center justify-between gap-2" style={{ background: 'var(--bg)' }}>
                                                                <div className="min-w-0">
                                                                    <div className="font-bold truncate">{m.memberName || m.memberEmail}</div>
                                                                    <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                                        {roleEs(m.role)} · {m.splitPct}% reparto/comisión
                                                                    </div>
                                                                </div>
                                                                <button type="button" onClick={() => void handleRemoveMember(m.id)} className="text-rose-500 p-1" title="Revocar acceso">
                                                                    <IconTrash size={13} />
                                                                </button>
                                                            </div>
                                                        ))}
                                                    </div>
                                                ) : null}
                                            </form>

                                            {(overview?.chatterSalesReport ?? []).length > 0 ? (
                                                <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--border)' }}>
                                                    <h4 className="text-xs font-bold">Ventas por mensajes (atribución por chatter)</h4>
                                                    <div className="space-y-1.5 max-h-44 overflow-y-auto">
                                                        {overview.chatterSalesReport.map((cs: any) => (
                                                            <div key={cs.userId} className="rounded-xl p-2 text-xs flex items-center justify-between gap-2" style={{ background: 'var(--bg)' }}>
                                                                <div className="min-w-0">
                                                                    <div className="font-bold truncate">{cs.name} <span className="font-normal text-[11px]" style={{ color: 'var(--fg-muted)' }}>({roleEs(cs.role)})</span></div>
                                                                    <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                                        {cs.messagesSentCount} mensajes · {cs.ppvSentCount} PPVs · {cs.attributedSalesCount} vendidos
                                                                    </div>
                                                                </div>
                                                                <div className="text-right shrink-0">
                                                                    <div className="font-extrabold">{formatApproximateCurrency(cs.attributedGrossAmount, activeProfile.currency || 'USD', currency)}</div>
                                                                    {cs.estimatedCommissionAmount > 0 ? (
                                                                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                                                                            Comisión ({cs.splitPct}%): {formatApproximateCurrency(cs.estimatedCommissionAmount, activeProfile.currency || 'USD', currency)}
                                                                        </div>
                                                                    ) : null}
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            ) : null}

                                            {activeProfile.isLegalOwner ? (
                                                <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--border)' }}>
                                                    <h4 className="text-xs font-bold">Delegación de operación a Agencia</h4>
                                                    <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                        {activeProfile.operatorEmail
                                                            ? `Actualmente operado por ${activeProfile.operatorEmail}. Conservas tu titularidad y auditoría completa.`
                                                            : 'Opcional: autoriza a una agencia verificada a operar este perfil manteniendo tus ingresos auditables.'}
                                                    </p>
                                                    <div className="flex gap-2">
                                                        <input
                                                            type="email"
                                                            value={operatorEmailDraft}
                                                            onChange={(e) => setOperatorEmailDraft(e.target.value)}
                                                            placeholder={activeProfile.operatorEmail || 'agencia@correo.cl'}
                                                            className="flex-1 min-w-0 h-8 rounded-xl border px-2.5 text-xs"
                                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                        />
                                                        <button
                                                            type="button"
                                                            disabled={savingOperator || !operatorEmailDraft.trim()}
                                                            onClick={() => void handleUpdateOperator(false)}
                                                            className="h-8 rounded-xl px-3 text-[11px] font-bold disabled:opacity-50"
                                                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                                        >
                                                            Autorizar
                                                        </button>
                                                        {activeProfile.operatorEmail ? (
                                                            <button
                                                                type="button"
                                                                disabled={savingOperator}
                                                                onClick={() => void handleUpdateOperator(true)}
                                                                className="h-8 rounded-xl border px-2.5 text-[11px] font-bold text-rose-500"
                                                                style={{ borderColor: 'var(--border)' }}
                                                            >
                                                                Revocar
                                                            </button>
                                                        ) : null}
                                                    </div>
                                                </div>
                                            ) : null}

                                            {(overview?.auditLogs ?? []).length > 0 ? (
                                                <div className="pt-2 border-t space-y-1.5" style={{ borderColor: 'var(--border)' }}>
                                                    <h4 className="text-xs font-bold">Bitácora de actividad del equipo</h4>
                                                    <div className="space-y-1 max-h-28 overflow-y-auto text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                        {overview.auditLogs.slice(0, 6).map((log: any) => (
                                                            <div key={log.id} className="truncate">
                                                                <strong style={{ color: 'var(--fg)' }}>{log.actorName}</strong> ({roleEs(log.actorRole)}): {log.summary}
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            ) : null}
                                        </div>
                                    </div>
                                ) : null}
                            </>
                        ) : null}
                    </>
                )}
            </div>
            {activeCreateModal ? (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
                    onClick={() => setActiveCreateModal(null)}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        className={`w-full ${activeCreateModal === 'collection' ? 'max-w-lg' : 'max-w-md'} rounded-3xl border p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto`}
                        style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--fg)' }}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <h3 className="text-base font-extrabold">
                                    {activeCreateModal === 'tier'
                                        ? 'Nueva suscripción'
                                        : activeCreateModal === 'tip'
                                            ? 'Nuevo aporte rápido'
                                            : activeCreateModal === 'collection'
                                                ? 'Nuevo pack de contenido'
                                                : activeCreateModal === 'promo'
                                                    ? 'Nueva campaña / cupón'
                                                    : 'Nuevo pase de acceso exclusivo'}
                                </h3>
                                <p className="text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>
                                    {activeCreateModal === 'tier'
                                        ? 'Define precio base en USD, duración del ciclo y beneficios exclusivos.'
                                        : activeCreateModal === 'tip'
                                            ? 'Crea un regalo o aporte rápido con precio directo.'
                                            : activeCreateModal === 'collection'
                                                ? 'Agrupa fotos, videos o audios para venta única en tu perfil.'
                                                : activeCreateModal === 'promo'
                                                    ? 'Mide clics y conversiones desde tus redes o anuncios.'
                                                    : 'Regala acceso temporal sin tarjeta para convertir nuevos suscriptores.'}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setActiveCreateModal(null)}
                                className="h-8 w-8 rounded-full border flex items-center justify-center shrink-0 hover:opacity-80"
                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                aria-label="Cerrar ventana"
                            >
                                <IconX size={15} />
                            </button>
                        </div>

                        {activeCreateModal === 'tier' ? (
                            <form onSubmit={handleCreateTier} className="space-y-3">
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                    <div className="sm:col-span-2 space-y-1">
                                        <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>Nombre</label>
                                        <input
                                            required
                                            autoFocus
                                            value={tierName}
                                            onChange={(e) => setTierName(e.target.value)}
                                            placeholder="Ej: Acceso Mensual"
                                            className="w-full h-10 rounded-xl border px-3 text-xs"
                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>Precio (USD)</label>
                                        <div className="relative">
                                            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold" style={{ color: 'var(--fg-muted)' }}>US$</span>
                                            <input
                                                required
                                                type="number"
                                                min={1}
                                                value={tierPrice}
                                                onChange={(e) => setTierPrice(e.target.value)}
                                                className="w-full h-10 rounded-xl border pl-10 pr-2.5 text-xs font-semibold"
                                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                            />
                                        </div>
                                    </div>
                                </div>
                                <div className="grid grid-cols-2 gap-2.5">
                                    <div className="space-y-1">
                                        <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>Ciclo de cobro</label>
                                        <select value={tierPeriodDays} onChange={(e) => setTierPeriodDays(Number(e.target.value))} className="w-full h-10 rounded-xl border px-2.5 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                            <option value={30}>Mensual (30 días)</option>
                                            <option value={90}>Trimestral (90 días)</option>
                                            <option value={180}>Semestral (180 días)</option>
                                        </select>
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>Prueba gratis</label>
                                        <select value={tierTrialDays} onChange={(e) => setTierTrialDays(Number(e.target.value))} className="w-full h-10 rounded-xl border px-2.5 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                            <option value={0}>Sin prueba gratis</option>
                                            <option value={3}>3 días gratis</option>
                                            <option value={7}>7 días gratis</option>
                                        </select>
                                    </div>
                                </div>
                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>Descripción (opcional)</label>
                                    <input
                                        value={tierDesc}
                                        onChange={(e) => setTierDesc(e.target.value)}
                                        placeholder="Qué incluye este plan"
                                        className="w-full h-10 rounded-xl border px-3 text-xs"
                                        style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                    />
                                </div>
                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>Beneficios separados por coma</label>
                                    <input
                                        value={tierPerksInput}
                                        onChange={(e) => setTierPerksInput(e.target.value)}
                                        placeholder="Ej: Chat directo, Fotos semanales, Descuento en packs"
                                        className="w-full h-10 rounded-xl border px-3 text-xs"
                                        style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                    />
                                </div>
                                <div className="flex justify-end gap-2 pt-2">
                                    <button type="button" onClick={() => setActiveCreateModal(null)} className="h-10 rounded-full border px-4 text-xs font-semibold" style={{ borderColor: 'var(--border)' }}>
                                        Cancelar
                                    </button>
                                    <button type="submit" className="h-10 rounded-full px-5 text-xs font-bold" style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}>
                                        Crear suscripción
                                    </button>
                                </div>
                            </form>
                        ) : null}

                        {activeCreateModal === 'tip' ? (
                            <form onSubmit={handleCreateTipMenu} className="space-y-3">
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                    <div className="sm:col-span-2 space-y-1">
                                        <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>Título del aporte</label>
                                        <input
                                            required
                                            autoFocus
                                            value={tipTitle}
                                            onChange={(e) => setTipTitle(e.target.value)}
                                            placeholder="Ej: Saludo personalizado"
                                            className="w-full h-10 rounded-xl border px-3 text-xs"
                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>Precio (USD)</label>
                                        <div className="relative">
                                            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold" style={{ color: 'var(--fg-muted)' }}>US$</span>
                                            <input
                                                required
                                                type="number"
                                                min={1}
                                                value={tipPrice}
                                                onChange={(e) => setTipPrice(e.target.value)}
                                                className="w-full h-10 rounded-xl border pl-10 pr-2.5 text-xs font-semibold"
                                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                            />
                                        </div>
                                    </div>
                                </div>
                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>Qué incluye (opcional)</label>
                                    <input
                                        value={tipDesc}
                                        onChange={(e) => setTipDesc(e.target.value)}
                                        placeholder="Ej: Te envío un audio dedicándote tu rutina"
                                        className="w-full h-10 rounded-xl border px-3 text-xs"
                                        style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                    />
                                </div>
                                <div className="flex justify-end gap-2 pt-2">
                                    <button type="button" onClick={() => setActiveCreateModal(null)} className="h-10 rounded-full border px-4 text-xs font-semibold" style={{ borderColor: 'var(--border)' }}>
                                        Cancelar
                                    </button>
                                    <button type="submit" className="h-10 rounded-full px-5 text-xs font-bold" style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}>
                                        Agregar aporte
                                    </button>
                                </div>
                            </form>
                        ) : null}

                        {activeCreateModal === 'collection' ? (
                            <form onSubmit={handleCreateCollection} className="space-y-3">
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                    <div className="sm:col-span-2 space-y-1">
                                        <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>Nombre del pack</label>
                                        <input
                                            required
                                            autoFocus
                                            value={collectionTitle}
                                            onChange={(e) => setCollectionTitle(e.target.value)}
                                            placeholder="Ej: Set Verano"
                                            className="w-full h-10 rounded-xl border px-3 text-xs"
                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>Precio (USD)</label>
                                        <div className="relative">
                                            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold" style={{ color: 'var(--fg-muted)' }}>US$</span>
                                            <input
                                                required
                                                type="number"
                                                min={1}
                                                value={collectionPrice}
                                                onChange={(e) => setCollectionPrice(e.target.value)}
                                                className="w-full h-10 rounded-xl border pl-10 pr-2.5 text-xs font-semibold"
                                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                            />
                                        </div>
                                    </div>
                                </div>
                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>Descripción (opcional)</label>
                                    <input
                                        value={collectionDesc}
                                        onChange={(e) => setCollectionDesc(e.target.value)}
                                        placeholder="Qué incluye este pack…"
                                        className="w-full h-10 rounded-xl border px-3 text-xs"
                                        style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-[11px] font-bold" style={{ color: 'var(--fg-muted)' }}>
                                            Archivos incluidos ({collectionVaultIds.length} elegido(s))
                                        </span>
                                        <label
                                            className="h-8 rounded-full border px-3 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                            style={{ borderColor: 'var(--accent)', color: 'var(--accent)', background: 'var(--bg)' }}
                                        >
                                            <IconUpload size={13} /> {uploadingOfferMedia ? 'Subiendo…' : 'Subir media'}
                                            <input
                                                type="file"
                                                multiple
                                                accept="image/*,video/*,audio/*"
                                                className="hidden"
                                                disabled={uploadingOfferMedia}
                                                onChange={(e) => {
                                                    const files = e.target.files;
                                                    void handleDirectOfferUpload(files, (ids) => {
                                                        setCollectionVaultIds((prev) => Array.from(new Set([...prev, ...ids])));
                                                    });
                                                    e.target.value = '';
                                                }}
                                            />
                                        </label>
                                    </div>
                                    {(overview?.vaultItems ?? []).length > 0 ? (
                                        <div className="max-h-36 overflow-y-auto flex flex-wrap gap-1.5 p-2.5 rounded-2xl border" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                            {overview.vaultItems.map((vi: any) => {
                                                const picked = collectionVaultIds.includes(vi.id);
                                                return (
                                                    <button
                                                        key={vi.id}
                                                        type="button"
                                                        onClick={() => setCollectionVaultIds((prev) => picked ? prev.filter((id) => id !== vi.id) : [...prev, vi.id])}
                                                        className="rounded-full px-2.5 py-1 text-[11px] font-bold border transition"
                                                        style={{
                                                            borderColor: picked ? 'var(--accent)' : 'var(--border)',
                                                            background: picked ? 'var(--accent-subtle)' : 'var(--surface)',
                                                            color: picked ? 'var(--accent)' : 'var(--fg-muted)',
                                                        }}
                                                    >
                                                        {picked ? '✓ ' : ''}{vi.title}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    ) : (
                                        <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                            Sube una o más fotos/videos con el botón de arriba para armar tu pack.
                                        </p>
                                    )}
                                </div>
                                <div className="flex justify-end gap-2 pt-2">
                                    <button type="button" onClick={() => setActiveCreateModal(null)} className="h-10 rounded-full border px-4 text-xs font-semibold" style={{ borderColor: 'var(--border)' }}>
                                        Cancelar
                                    </button>
                                    <button type="submit" className="h-10 rounded-full px-5 text-xs font-bold" style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}>
                                        Publicar pack
                                    </button>
                                </div>
                            </form>
                        ) : null}

                        {activeCreateModal === 'promo' ? (
                            <form onSubmit={handleCreatePromo} className="space-y-3">
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                    <div className="sm:col-span-2 space-y-1">
                                        <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>Código</label>
                                        <input
                                            autoFocus
                                            value={promoCode}
                                            onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                                            placeholder="Ej: PROMO20"
                                            className="w-full h-10 rounded-xl border px-3 text-xs uppercase"
                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>Descuento (%)</label>
                                        <div className="relative">
                                            <input
                                                type="number"
                                                min={0}
                                                max={80}
                                                value={promoDiscountPct}
                                                onChange={(e) => setPromoDiscountPct(e.target.value)}
                                                className="w-full h-10 rounded-xl border pl-3 pr-7 text-xs font-semibold"
                                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                            />
                                            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold" style={{ color: 'var(--fg-muted)' }}>%</span>
                                        </div>
                                    </div>
                                </div>
                                <div className="space-y-1">
                                    <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>Canal u origen</label>
                                    <input
                                        value={promoSource}
                                        onChange={(e) => setPromoSource(e.target.value)}
                                        placeholder="Ej: TikTok Bio, Instagram Ads"
                                        className="w-full h-10 rounded-xl border px-3 text-xs"
                                        style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-2.5">
                                    <div className="space-y-1">
                                        <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>Cupo máximo</label>
                                        <input
                                            type="number"
                                            min={1}
                                            value={promoMaxRedemptions}
                                            onChange={(e) => setPromoMaxRedemptions(e.target.value)}
                                            placeholder="Sin límite"
                                            className="w-full h-10 rounded-xl border px-3 text-xs"
                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>Vigencia</label>
                                        <select
                                            value={promoExpiresHours}
                                            onChange={(e) => setPromoExpiresHours(e.target.value)}
                                            className="w-full h-10 rounded-xl border px-2.5 text-xs"
                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                        >
                                            <option value="">Permanente</option>
                                            <option value="24">Flash 24h</option>
                                            <option value="48">Flash 48h</option>
                                            <option value="168">7 días</option>
                                        </select>
                                    </div>
                                </div>
                                <div className="flex justify-end gap-2 pt-2">
                                    <button type="button" onClick={() => setActiveCreateModal(null)} className="h-10 rounded-full border px-4 text-xs font-semibold" style={{ borderColor: 'var(--border)' }}>
                                        Cancelar
                                    </button>
                                    <button type="submit" className="h-10 rounded-full px-5 text-xs font-bold" style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}>
                                        Crear campaña
                                    </button>
                                </div>
                            </form>
                        ) : null}

                        {activeCreateModal === 'vip_pass' ? (
                            <form onSubmit={handleCreateVipPass} className="space-y-3">
                                <div className="grid grid-cols-2 gap-2.5">
                                    <div className="space-y-1">
                                        <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>Código (opcional)</label>
                                        <input
                                            autoFocus
                                            value={vipPassCode}
                                            onChange={(e) => setVipPassCode(e.target.value.toUpperCase())}
                                            placeholder="Automático"
                                            className="w-full h-10 rounded-xl border px-3 text-xs uppercase"
                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>Duración</label>
                                        <select
                                            value={vipPassHours}
                                            onChange={(e) => setVipPassHours(Number(e.target.value))}
                                            className="w-full h-10 rounded-xl border px-2.5 text-xs"
                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                        >
                                            <option value={24}>24 horas</option>
                                            <option value={48}>48 horas</option>
                                            <option value={72}>72 horas</option>
                                        </select>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                    <div className="sm:col-span-2 space-y-1">
                                        <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>Etiqueta visible</label>
                                        <input
                                            value={vipPassLabel}
                                            onChange={(e) => setVipPassLabel(e.target.value)}
                                            placeholder="Ej: Invitación exclusiva"
                                            className="w-full h-10 rounded-xl border px-3 text-xs"
                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>Cupos</label>
                                        <input
                                            type="number"
                                            min={1}
                                            max={500}
                                            value={vipPassMaxUses}
                                            onChange={(e) => setVipPassMaxUses(e.target.value)}
                                            className="w-full h-10 rounded-xl border px-3 text-xs font-semibold"
                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                        />
                                    </div>
                                </div>
                                <div className="flex justify-end gap-2 pt-2">
                                    <button type="button" onClick={() => setActiveCreateModal(null)} className="h-10 rounded-full border px-4 text-xs font-semibold" style={{ borderColor: 'var(--border)' }}>
                                        Cancelar
                                    </button>
                                    <button type="submit" className="h-10 rounded-full px-5 text-xs font-bold" style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}>
                                        Crear pase
                                    </button>
                                </div>
                            </form>
                        ) : null}
                    </div>
                </div>
            ) : null}

            {activeOrderModal ? (() => {
                const req = activeOrderModal.request;
                const reqCurr = (req.currency || activeProfile?.currency || 'USD') as FansCurrencyCode;
                const draft = crDeliveryMap[req.id] ?? { vaultItemId: '', note: '' };
                const selectedVaultItem = (overview?.vaultItems ?? []).find((v: any) => v.id === draft.vaultItemId) ?? null;
                const isSubmitting = submittingOrderId === req.id;

                return (
                    <div
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
                        onClick={() => setActiveOrderModal(null)}
                        role="dialog"
                        aria-modal="true"
                        aria-label={activeOrderModal.mode === 'deliver' ? 'Entregar pedido personalizado' : 'Rechazar pedido personalizado'}
                    >
                        <div
                            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl border p-5 space-y-4 shadow-xl"
                            style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className="flex items-start justify-between gap-3">
                                <div>
                                    <h3 className="text-base font-extrabold">
                                        {activeOrderModal.mode === 'deliver' ? 'Entregar pedido personalizado' : 'Rechazar pedido'}
                                    </h3>
                                    <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                        {req.fanName || 'Fan'} · {formatApproximateCurrency(req.offeredAmount, reqCurr, currency)} · Pedido el {formatOrderDate(req.createdAt)}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setActiveOrderModal(null)}
                                    className="h-8 w-8 rounded-full border inline-flex items-center justify-center shrink-0"
                                    style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                    aria-label="Cerrar ventana"
                                >
                                    <IconX size={15} />
                                </button>
                            </div>

                            <div className="rounded-2xl border p-3 text-xs space-y-1" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                <div className="text-[10px] font-bold uppercase tracking-wide" style={{ color: 'var(--fg-muted)' }}>
                                    Lo que pidió el fan
                                </div>
                                <p className="leading-relaxed">{req.prompt}</p>
                            </div>

                            {activeOrderModal.mode === 'deliver' ? (
                                <div className="space-y-3">
                                    <div className="space-y-2">
                                        <div className="flex items-center justify-between gap-2">
                                            <label className="text-[11px] font-bold" style={{ color: 'var(--fg-muted)' }}>
                                                1. Archivo del pedido
                                            </label>
                                            <label
                                                className="h-8 rounded-full border px-3 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                                style={{ borderColor: 'var(--accent)', color: 'var(--accent)', background: 'var(--accent-subtle)' }}
                                            >
                                                <IconUpload size={13} /> {uploadingOfferMedia ? 'Subiendo archivo…' : 'Subir video, foto o audio'}
                                                <input
                                                    type="file"
                                                    accept="image/*,video/*,audio/*"
                                                    className="hidden"
                                                    disabled={uploadingOfferMedia}
                                                    onChange={(e) => {
                                                        const files = e.target.files;
                                                        void handleDirectOfferUpload(
                                                            files,
                                                            (ids) => {
                                                                if (ids[0]) {
                                                                    setCrDeliveryMap((prev) => ({
                                                                        ...prev,
                                                                        [req.id]: { ...draft, vaultItemId: ids[0] },
                                                                    }));
                                                                }
                                                            },
                                                            'Pedidos personalizados',
                                                        );
                                                        e.target.value = '';
                                                    }}
                                                />
                                            </label>
                                        </div>

                                        <select
                                            value={draft.vaultItemId}
                                            onChange={(e) => setCrDeliveryMap((prev) => ({
                                                ...prev,
                                                [req.id]: { ...draft, vaultItemId: e.target.value },
                                            }))}
                                            className="w-full h-10 rounded-xl border px-3 text-xs"
                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                        >
                                            <option value="">Sin archivo elegido — selecciona uno o súbelo arriba…</option>
                                            {(overview?.vaultItems ?? []).map((vi: any) => (
                                                <option key={vi.id} value={vi.id}>{vi.title} ({vi.mediaType})</option>
                                            ))}
                                        </select>

                                        {selectedVaultItem ? (
                                            <div
                                                className="rounded-2xl border p-2.5 flex items-center justify-between gap-3"
                                                style={{ borderColor: 'var(--accent-border)', background: 'var(--accent-subtle)' }}
                                            >
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    {selectedVaultItem.mediaType === 'image' && selectedVaultItem.url ? (
                                                        <img
                                                            src={selectedVaultItem.url}
                                                            alt={selectedVaultItem.title}
                                                            className="h-10 w-10 rounded-lg object-cover shrink-0 border"
                                                            style={{ borderColor: 'var(--border)' }}
                                                        />
                                                    ) : (
                                                        <div
                                                            className="h-10 w-10 rounded-lg border flex items-center justify-center text-[10px] font-extrabold uppercase shrink-0"
                                                            style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                        >
                                                            {selectedVaultItem.mediaType || 'FILE'}
                                                        </div>
                                                    )}
                                                    <div className="min-w-0">
                                                        <div className="text-xs font-bold truncate">{selectedVaultItem.title}</div>
                                                        <div className="text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                                                            Listo para desbloquear al fan · {selectedVaultItem.mediaType}
                                                        </div>
                                                    </div>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => setCrDeliveryMap((prev) => ({
                                                        ...prev,
                                                        [req.id]: { ...draft, vaultItemId: '' },
                                                    }))}
                                                    className="text-[11px] font-bold shrink-0"
                                                    style={{ color: 'var(--fg-muted)' }}
                                                >
                                                    Quitar
                                                </button>
                                            </div>
                                        ) : (
                                            <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                Debes subir o elegir un archivo específico antes de poder confirmar la entrega.
                                            </p>
                                        )}
                                    </div>

                                    <div className="space-y-1">
                                        <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>
                                            2. Nota de entrega para el fan (opcional)
                                        </label>
                                        <textarea
                                            rows={3}
                                            value={draft.note}
                                            onChange={(e) => setCrDeliveryMap((prev) => ({
                                                ...prev,
                                                [req.id]: { ...draft, note: e.target.value },
                                            }))}
                                            placeholder="Ej: ¡Hola! Aquí tienes tu video personalizado con los tips que me pediste."
                                            className="w-full rounded-xl border p-3 text-xs resize-none"
                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                        />
                                    </div>

                                    <div className="rounded-xl border px-3 py-2 text-[11px]" style={{ borderColor: 'var(--border)', background: 'var(--bg)', color: 'var(--fg-muted)' }}>
                                        Al enviar, este archivo se entregará directamente por chat al fan y el pago retenido pasará a tu saldo disponible.
                                    </div>

                                    <div className="flex justify-end gap-2 pt-1">
                                        <button
                                            type="button"
                                            onClick={() => setActiveOrderModal(null)}
                                            className="h-10 rounded-full border px-4 text-xs font-semibold"
                                            style={{ borderColor: 'var(--border)' }}
                                        >
                                            Cancelar
                                        </button>
                                        <button
                                            type="button"
                                            disabled={!draft.vaultItemId || isSubmitting || uploadingOfferMedia}
                                            onClick={() => void handleRespondCustomRequest(req.id, 'deliver')}
                                            className="h-10 rounded-full px-5 text-xs font-bold disabled:opacity-40"
                                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                        >
                                            {isSubmitting ? 'Enviando entrega…' : 'Enviar por chat y liberar pago'}
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-300">
                                        <IconAlertTriangle size={16} className="shrink-0 mt-0.5" />
                                        <div>
                                            Si rechazas este pedido, se cancelará definitivamente, avisaremos al fan y se reembolsará el pago retenido ({formatApproximateCurrency(req.offeredAmount, reqCurr, currency)}).
                                        </div>
                                    </div>

                                    <div className="space-y-1">
                                        <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>
                                            Motivo del rechazo (opcional, lo verá el fan)
                                        </label>
                                        <textarea
                                            rows={3}
                                            value={draft.note}
                                            onChange={(e) => setCrDeliveryMap((prev) => ({
                                                ...prev,
                                                [req.id]: { ...draft, note: e.target.value },
                                            }))}
                                            placeholder="Ej: En este momento no puedo grabar ese formato, ¡disculpa!"
                                            className="w-full rounded-xl border p-3 text-xs resize-none"
                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                        />
                                    </div>

                                    <div className="flex justify-end gap-2 pt-1">
                                        <button
                                            type="button"
                                            onClick={() => setActiveOrderModal(null)}
                                            className="h-10 rounded-full border px-4 text-xs font-semibold"
                                            style={{ borderColor: 'var(--border)' }}
                                        >
                                            Volver
                                        </button>
                                        <button
                                            type="button"
                                            disabled={isSubmitting}
                                            onClick={() => void handleRespondCustomRequest(req.id, 'reject')}
                                            className="h-10 rounded-full px-5 text-xs font-bold bg-rose-600 text-white disabled:opacity-50"
                                        >
                                            {isSubmitting ? 'Rechazando…' : 'Confirmar rechazo y reembolsar'}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                );
            })() : null}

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
        <Suspense fallback={<div className="p-8 text-center text-sm">Cargando Creator Studio…</div>}>
            <StudioContent />
        </Suspense>
    );
}
