'use client';

import { parseNumberFromString } from '@simple/utils';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
    IconCopy,
    IconEye,
    IconGridDots,
    IconList,
    IconPlayerPause,
    IconPlus,
    IconRefresh,
    IconTrash,
    IconEyeOff,
    IconCheck,
    IconPencil,
    IconVideo,
} from '@tabler/icons-react';
import PanelSectionHeader from '@/components/panel/panel-section-header';
import { ListingShareSheet } from '@/components/panel/listing-share-sheet';
import { ModernSelect } from '@simple/ui/forms';
import {
    type ListingStatus,
    type PanelListing,
    type PanelListingAssignmentContext,
    type PortalKey,
    fetchMyPanelListings,
    fetchPanelListingAssignments,
    updatePanelListingAssignee,
    publishListingToPortal,
    renewPanelListing,
    updatePanelListingStatus,
    deletePanelListing,
    generatePanelListingVideo,
} from '@simple/utils';
import { useAuth } from '@simple/auth';
import { PanelNotice, PanelPillNav, PanelSegmentedToggle, MarketplaceMyCatalogPublications, getPanelButtonClassName, getPanelButtonStyle, usePanelConfirm } from '@simple/ui/panel';
import type { CatalogPublicationKind } from '@simple/ui/panel';
import { OwnerListingCard } from '@simple/ui/listings';
import type { OwnerListingAction, OwnerListingStatus, ListingVariant } from '@simple/ui/listings';


type FilterKey = 'all' | 'active' | 'review_required' | 'paused' | 'sold' | 'draft';
type KindTab = 'listings' | 'services' | 'products';
type ManagedStatus = Extract<ListingStatus, 'draft' | 'active' | 'paused' | 'sold'>;

const STATUS_LABELS: Record<ListingStatus, string> = {
    active: 'Activa',
    paused: 'Pausada',
    draft: 'Borrador',
    archived: 'Archivada',
    sold: 'Vendida',
};


function listingStatusTone(status: ListingStatus): 'neutral' | 'success' | 'warning' | 'info' {
    if (status === 'active') return 'success';
    if (status === 'paused') return 'warning';
    if (status === 'sold') return 'info';
    return 'neutral';
}

function getClosedLabel(section: PanelListing['section']): string {
    if (section === 'rent') return 'Arrendada';
    if (section === 'project') return 'Cerrada';
    return 'Vendida';
}

function getClosedActionLabel(section: PanelListing['section']): string {
    if (section === 'rent') return 'Arrendado';
    if (section === 'project') return 'Cerrar';
    return 'Vendido';
}

function getFallbackHref(section: PanelListing['section']): string {
    if (section === 'rent') return '/arriendos';
    if (section === 'project') return '/proyectos';
    return '/ventas';
}

function publicationBadgeMeta(listing: PanelListing): { label: string; tone: 'neutral' | 'success' | 'warning' | 'info' } {
    if (listing.status === 'sold') {
        return { label: getClosedLabel(listing.section), tone: 'info' };
    }
    if (listing.publicationLifecycle?.state === 'review_required') {
        return { label: 'Requiere renovación', tone: 'warning' };
    }
    if (listing.publicationLifecycle?.state === 'review_expired') {
        return { label: 'Vencido por revisión', tone: 'warning' };
    }
    return { label: STATUS_LABELS[listing.status] ?? 'Borrador', tone: listingStatusTone(listing.status) };
}

function listingHasVideo(listing: PanelListing): boolean {
    const media = (listing.rawData as { media?: { videoUrl?: unknown; discoverVideo?: unknown } } | null | undefined)?.media;
    return Boolean(media?.videoUrl || media?.discoverVideo);
}

function getListingTags(listing: PanelListing): string[] {
    const rawData = listing.rawData as any;
    const payload = rawData || {};
    const setup = payload.setup || {};
    const basic = payload.basic || {};
    const project = payload.project || {};
    const summary: string[] = [];
    const isProject = listing.section === 'project' || setup.operationType === 'project';

    if (isProject) {
        if (project.projectName) summary.push(String(project.projectName));
        if (project.availableUnits) {
            const units = parseInt(String(project.availableUnits).replace(/[^\d]/g, ''), 10);
            if (!isNaN(units)) summary.push(`${units.toLocaleString('es-CL')} unidades`);
        }
        if (project.usableAreaFrom) {
            const from = parseInt(String(project.usableAreaFrom).replace(/[^\d]/g, ''), 10);
            if (!isNaN(from)) summary.push(`Desde ${from.toLocaleString('es-CL')} m²`);
        }
        return summary.slice(0, 4);
    }

    const propertyType = String(basic.propertyType || '');
    const rooms = parseInt(String((basic.rooms ?? basic.bedrooms) || '').replace(/[^\d]/g, ''), 10);
    const bathrooms = parseInt(String(basic.bathrooms || '').replace(/[^\d]/g, ''), 10);
    const parking = parseInt(String(basic.parkingSpaces || '').replace(/[^\d]/g, ''), 10);
    const storage = parseInt(String(basic.storageUnits || '').replace(/[^\d]/g, ''), 10);
    const residential = /casa|depto|departamento|townhouse|loft|penthouse|duplex|dúplex|studio|estudio/i.test(propertyType)
        || Number.isFinite(rooms)
        || Number.isFinite(bathrooms);

    if (residential) {
        if (Number.isFinite(rooms)) summary.push(`${rooms}D`);
        if (Number.isFinite(bathrooms)) summary.push(`${bathrooms}B`);
        if (Number.isFinite(parking)) summary.push(`${parking}E`);
        if (Number.isFinite(storage)) summary.push(`${storage}Bo`);
        return summary.slice(0, 4);
    }

    if (propertyType) summary.push(propertyType);
    const surface = parseInt(String(basic.totalArea || basic.surface || '').replace(/[^\d]/g, ''), 10);
    if (Number.isFinite(surface)) summary.push(`${surface.toLocaleString('es-CL')} m²`);
    if (Number.isFinite(parking)) summary.push(`${parking}E`);
    return summary.slice(0, 4);
}

export default function PublicacionesPage() {
    const { confirm } = usePanelConfirm();
    const router = useRouter();
    const searchParams = useSearchParams();
    const { user, authLoading, requireAuth } = useAuth();
    const [listings, setListings] = useState<PanelListing[]>([]);
    const [listingAssignmentContext, setListingAssignmentContext] = useState<PanelListingAssignmentContext | null>(null);
    const [loading, setLoading] = useState(true);
    const [viewMode, setViewMode] = useState<'horizontal' | 'vertical'>(() => {
        if (typeof window === 'undefined') return 'horizontal';
        const saved = window.localStorage.getItem('simplepropiedades:panel:publicaciones:viewMode');
        return saved === 'vertical' ? 'vertical' : 'horizontal';
    });
    useEffect(() => {
        if (typeof window !== 'undefined') {
            window.localStorage.setItem('simplepropiedades:panel:publicaciones:viewMode', viewMode);
        }
    }, [viewMode]);
    const [filter, setFilter] = useState<FilterKey>('all');
    const [kindTab, setKindTab] = useState<KindTab>('listings');
    useEffect(() => {
        const tab = searchParams.get('tab');
        if (tab === 'services' || tab === 'products' || tab === 'listings') {
            setKindTab(tab);
        }
    }, [searchParams]);
    const [notice, setNotice] = useState<string | null>(null);
    const [statusBusyKey, setStatusBusyKey] = useState<string | null>(null);

    const [shareListing, setShareListing] = useState<PanelListing | null>(null);

    const loadListings = async () => {
        setLoading(true);
        const [result, assignmentResult] = await Promise.all([
            fetchMyPanelListings('propiedades'),
            fetchPanelListingAssignments('propiedades'),
        ]);
        if (result.unauthorized) {
            setNotice('Tu sesión expiró. Vuelve a iniciar sesión.');
            setListings([]);
            setLoading(false);
            requireAuth(() => void loadListings());
            return;
        }
        setListingAssignmentContext(assignmentResult);
        setListings(result.items);
        setLoading(false);
    };

    const onAssignListing = async (listing: PanelListing, assignedUserId: string | null) => {
        const busyKey = `${listing.id}:assignee`;
        setStatusBusyKey(busyKey);
        const result = await updatePanelListingAssignee(listing.id, 'propiedades', assignedUserId);
        setStatusBusyKey(null);
        if (!result.ok) {
            setNotice(result.error ?? 'No pudimos asignar esta publicación.');
            return;
        }
        setListingAssignmentContext((current) => current ? {
            ...current,
            assignments: [
                ...current.assignments.filter((assignment) => assignment.listingId !== listing.id),
                ...(assignedUserId ? [{ listingId: listing.id, assignedUserId }] : []),
            ],
        } : current);
        setNotice(assignedUserId ? 'Publicación asignada al integrante.' : 'Publicación sin responsable asignado.');
    };

    useEffect(() => {
        if (authLoading) return;
        if (!user) {
            setLoading(false);
            setListings([]);
            setNotice('Inicia sesión para ver tus publicaciones.');
            requireAuth(() => void loadListings());
            return;
        }
        void loadListings();
    }, [authLoading, user]);

    const onRenewListing = async (listing: PanelListing) => {
        if (!user) {
            setNotice('Tu sesión expiró. Vuelve a iniciar sesión para continuar.');
            requireAuth(() => {
                void onRenewListing(listing);
            });
            return;
        }
        setStatusBusyKey(`${listing.id}:renew`);
        const result = await renewPanelListing(listing.id);
        setStatusBusyKey(null);
        if (!result.ok) {
            if (result.unauthorized) {
                setNotice('Tu sesión expiró. Vuelve a iniciar sesión para continuar.');
                requireAuth(() => {
                    void onRenewListing(listing);
                });
                return;
            }
            setNotice(result.error || 'No se pudo renovar el aviso.');
            return;
        }
        setNotice('Aviso renovado correctamente.');
        void loadListings();
    };

    const onChangeListingStatus = async (listing: PanelListing, status: ManagedStatus) => {
        if (!user) {
            setNotice('Tu sesión expiró. Vuelve a iniciar sesión para continuar.');
            requireAuth(() => {
                void onChangeListingStatus(listing, status);
            });
            return;
        }
        setStatusBusyKey(`${listing.id}:${status}`);
        const result = await updatePanelListingStatus(listing.id, status);
        setStatusBusyKey(null);
        if (!result.ok) {
            if (result.unauthorized) {
                setNotice('Tu sesión expiró. Vuelve a iniciar sesión para continuar.');
                requireAuth(() => {
                    void onChangeListingStatus(listing, status);
                });
                return;
            }
            setNotice(result.error || 'No se pudo actualizar el estado.');
            return;
        }
        setNotice(`Estado actualizado a ${STATUS_LABELS[status]}.`);
        void loadListings();
    };

    const onCreateVideo = async (listing: PanelListing) => {
        const hasVideo = listingHasVideo(listing);
        if (hasVideo) {
            const confirmed = await confirm({
                title: 'Reemplazar video',
                message: `«${listing.title}» ya tiene un video. Si continúas, lo cambiamos por uno nuevo hecho con sus fotos.`,
                confirmLabel: 'Reemplazar',
            });
            if (!confirmed) return;
        }
        setStatusBusyKey(`${listing.id}:video`);
        setNotice('Estamos creando el video con tus fotos. Puede tardar hasta un minuto.');
        const result = await generatePanelListingVideo(listing.id, hasVideo);
        setStatusBusyKey(null);
        if (!result.ok) {
            setNotice(result.error || 'No se pudo crear el video.');
            if (result.unauthorized) requireAuth(() => { void onCreateVideo(listing); });
            return;
        }
        setNotice('Video listo. Ya se muestra en tu aviso.');
        void loadListings();
    };

    const onDeleteListing = async (listing: PanelListing) => {
        const confirmed = await confirm({
            title: 'Eliminar publicación',
            message: `¿Eliminar «${listing.title}»? Esta acción no se puede deshacer.`,
            confirmLabel: 'Eliminar',
            tone: 'danger',
        });
        if (!confirmed) return;

        if (!user) {
            setNotice('Tu sesión expiró. Vuelve a iniciar sesión para continuar.');
            requireAuth(() => {
                void onDeleteListing(listing);
            });
            return;
        }

        setStatusBusyKey(`${listing.id}:delete`);
        const result = await deletePanelListing(listing.id);
        setStatusBusyKey(null);
        if (!result.ok) {
            if (result.unauthorized) {
                setNotice('Tu sesión expiró. Vuelve a iniciar sesión para continuar.');
                requireAuth(() => {
                    void onDeleteListing(listing);
                });
                return;
            }
            setNotice(result.error || 'No se pudo eliminar la publicación.');
            return;
        }
        setNotice('Publicación eliminada correctamente.');
        void loadListings();
    };

    const onPublishPortal = async (listing: PanelListing, portal: PortalKey) => {
        if (!user) {
            setNotice('Tu sesión expiró. Vuelve a iniciar sesión para continuar.');
            requireAuth(() => {
                void onPublishPortal(listing, portal);
            });
            return;
        }
        const result = await publishListingToPortal(listing.id, portal);

        if (!result.ok) {
            if (result.unauthorized) {
                setNotice('Tu sesión expiró. Vuelve a iniciar sesión para continuar.');
                requireAuth(() => {
                    void onPublishPortal(listing, portal);
                });
                return;
            }
            if (result.missingRequired && result.missingRequired.length > 0) {
                setNotice(`Faltan campos para ${portal.toUpperCase()}: ${result.missingRequired.join(', ')}`);
            } else {
                setNotice(result.error || 'No se pudo publicar en el portal.');
            }
            return;
        }

        setNotice(`Publicación enviada a ${portal.toUpperCase()} correctamente.`);
        void loadListings();
    };


    const filters = useMemo(() => [
        { id: 'all' as const, label: 'Todas', count: listings.length },
        { id: 'active' as const, label: 'Activas', count: listings.filter((item) => item.status === 'active').length },
        {
            id: 'review_required' as const,
            label: 'Requieren renovación',
            count: listings.filter((item) =>
                item.publicationLifecycle?.state === 'review_required' ||
                item.publicationLifecycle?.state === 'review_expired'
            ).length,
            tone: 'warning' as const,
        },
        { id: 'paused' as const, label: 'Pausadas', count: listings.filter((item) => item.status === 'paused').length },
        { id: 'sold' as const, label: 'Finalizadas', count: listings.filter((item) => item.status === 'sold').length },
        { id: 'draft' as const, label: 'Borradores', count: listings.filter((item) => item.status === 'draft').length },
    ], [listings]);

    const getListingImages = (listing: PanelListing): string[] => {
        const rawData = listing.rawData as any;
        const photos = rawData?.media?.photos;
        if (!Array.isArray(photos) || photos.length === 0) return [];
        
        return photos.map(p => {
            const url = typeof p === 'string' ? p.trim() : p?.url || p?.previewUrl || p?.dataUrl || '';
            return typeof url === 'string' && url.trim() ? url.trim() : null;
        }).filter(Boolean) as string[];
    };

    const filtered = useMemo(() => {
        if (filter === 'all') return listings;
        if (filter === 'review_required') {
            return listings.filter((item) =>
                item.publicationLifecycle?.state === 'review_required' ||
                item.publicationLifecycle?.state === 'review_expired'
            );
        }
        return listings.filter((item) => item.status === filter);
    }, [filter, listings]);

    const toOwnerCardData = (listing: PanelListing, mode: 'grid' | 'list') => {
        const amount = parseNumberFromString(String(listing.price)) ?? 0;
        const priceCaption = /^UF\b/i.test(String(listing.price).trim())
            ? 'UF'
            : /^USD\b/i.test(String(listing.price).trim())
                ? 'USD'
                : undefined;
        const sectionToVariant: Record<PanelListing['section'], ListingVariant> = {
            sale: 'sale',
            rent: 'rent',
            auction: 'auction',
            project: 'project',
        };
        const variant = sectionToVariant[listing.section] ?? 'sale';

        const lifecycle = listing.publicationLifecycle?.state;
        const status: OwnerListingStatus =
            lifecycle === 'review_required'
                ? 'review_required'
                : lifecycle === 'review_expired'
                    ? 'expired'
                    : (listing.status as OwnerListingStatus);

        const closedLabel = getClosedActionLabel(listing.section);
        const needsRenewal = lifecycle === 'review_required' || lifecycle === 'review_expired';
        const badge = publicationBadgeMeta(listing);

        const secondaryActions: OwnerListingAction[] = [];

        // Editar
        secondaryActions.push({
            key: 'edit',
            label: 'Editar',
            icon: <IconPencil size={14} />,
            onSelect: () => {
                router.push(`/panel/publicar?edit=${encodeURIComponent(listing.id)}`);
            },
        });

        // Ver publicación
        secondaryActions.push({
            key: 'view',
            label: 'Ver publicación',
            icon: <IconEye size={14} />,
            onSelect: () => {
                window.open(listing.href || getFallbackHref(listing.section), '_blank');
            },
        });

        // Duplicar
        secondaryActions.push({
            key: 'duplicate',
            label: 'Duplicar',
            icon: <IconCopy size={14} />,
            onSelect: async () => {
                const { duplicatePanelListing } = await import('@simple/utils');
                const result = await duplicatePanelListing(listing.id);
                if (result.ok && result.item) {
                    setNotice(`Publicación duplicada: "${result.item.title}". Recargando…`);
                    await loadListings();
                } else {
                    setNotice(result.error ?? 'No se pudo duplicar la publicación');
                }
            },
        });

        if (needsRenewal) {
            secondaryActions.push({
                key: 'renew',
                label: 'Renovar',
                icon: <IconRefresh size={14} />,
                onSelect: () => void onRenewListing(listing),
            });
        }
        if (listing.status !== 'active') {
            secondaryActions.push({
                key: 'active',
                label: listing.status === 'sold' ? 'Reactivar' : 'Activar',
                icon: <IconCheck size={14} className="text-success" />,
                tone: 'primary',
                onSelect: () => void onChangeListingStatus(listing, 'active'),
            });
        }
        if (listing.status === 'active') {
            secondaryActions.push({
                key: 'video',
                label: 'Crear video con mis fotos',
                icon: <IconVideo size={14} />,
                onSelect: () => void onCreateVideo(listing),
            });
            secondaryActions.push({
                key: 'paused',
                label: 'Pausar',
                icon: <IconPlayerPause size={14} />,
                onSelect: () => void onChangeListingStatus(listing, 'paused'),
            });
        }
        if (listing.status !== 'sold') {
            secondaryActions.push({
                key: 'sold',
                label: closedLabel,
                icon: <IconCheck size={14} />,
                onSelect: () => void onChangeListingStatus(listing, 'sold'),
            });
        }
        if (listing.status !== 'draft') {
            secondaryActions.push({
                key: 'draft',
                label: 'Mover a borrador',
                icon: <IconEyeOff size={14} />,
                onSelect: () => void onChangeListingStatus(listing, 'draft'),
            });
        }
        if (listing.canDelete !== false) {
            secondaryActions.push({
                key: 'delete',
                label: 'Eliminar',
                icon: <IconTrash size={14} />,
                tone: 'danger',
                onSelect: () => void onDeleteListing(listing),
            });
        }

        const busyKey = statusBusyKey && statusBusyKey.startsWith(`${listing.id}:`)
            ? statusBusyKey.slice(listing.id.length + 1)
            : null;

        return {
            id: listing.id,
            href: listing.href || getFallbackHref(listing.section),
            title: listing.title,
            price: {
                amount: Number.isFinite(amount) ? amount : 0,
                caption: priceCaption,
            },
            variant,
            mode,
            accent: 'propiedades' as const,
            images: getListingImages(listing).map((src) => ({ src })),
            location: listing.location || 'Chile',
            metaTags: getListingTags(listing),
            status,
            statusLabel: badge.label,
            engagement: {
                views: listing.views,
                clicks: listing.clicks,
                saves: listing.favs,
                messages: listing.leads,
                conversionRate: listing.leads > 0 && listing.views > 0 ? (listing.leads / listing.views) * 100 : 0,
                listedSinceLabel: `${listing.days}d`,
            },
            secondaryActions,
            busyActionKey: busyKey,
            onBoost: () => {
                router.push(`/panel/publicidad?tab=boost&listingId=${encodeURIComponent(listing.id)}&section=${encodeURIComponent(listing.section)}`);
            },
            shareOptions: {
                onOpenSharePanel: () => setShareListing(listing),
            },
        };
    };

    return (
        <div className="container-app panel-page py-4 lg:py-8">
            <PanelSectionHeader
                title="Publicaciones"
                description={kindTab === 'listings'
                    ? `${listings.length} ${listings.length === 1 ? 'aviso' : 'avisos'}`
                    : kindTab === 'services'
                        ? 'Edita servicios, packs y promociones de tu catálogo'
                        : 'Edita stock, precios y visibilidad de tus productos'}
                actions={kindTab === 'listings' ? (
                    <Link
                        href="/panel/publicar"
                        className={getPanelButtonClassName({ size: 'sm', className: 'h-9 px-4 text-sm' })}
                        style={getPanelButtonStyle('primary')}
                    >
                        <IconPlus size={13} /> Nueva publicación
                    </Link>
                ) : undefined}
            />

            <div className="mb-4">
                <PanelPillNav
                    items={[
                        { key: 'listings', label: 'Avisos' },
                        { key: 'services', label: 'Servicios' },
                        { key: 'products', label: 'Productos' },
                    ]}
                    activeKey={kindTab}
                    onChange={(key) => setKindTab(key as KindTab)}
                    ariaLabel="Tipo de publicación"
                    breakpoint="sm"
                    showMobileDropdown={false}
                    size="sm"
                />
            </div>

            {kindTab === 'services' || kindTab === 'products' ? (
                <MarketplaceMyCatalogPublications
                    vertical="propiedades"
                    kind={kindTab as CatalogPublicationKind}
                />
            ) : (
            <>

            {notice ? <PanelNotice className="mb-4">{notice}</PanelNotice> : null}

            <div className="mb-5">
                <div className="sm:hidden flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                        <ModernSelect value={filter} onChange={(value) => setFilter(value as typeof filter)} options={filters.map((item) => ({ value: item.id, label: `${item.label} (${item.count})` }))} ariaLabel="Filtro" />
                    </div>
                    <PanelSegmentedToggle
                        className="shrink-0"
                        items={[
                            { key: 'vertical', label: 'Tarjetas', icon: <IconGridDots size={13} />, ariaLabel: 'Vista tarjetas' },
                            { key: 'horizontal', label: 'Lista', icon: <IconList size={13} />, ariaLabel: 'Vista lista' },
                        ]}
                        activeKey={viewMode}
                        onChange={(key) => setViewMode(key as 'horizontal' | 'vertical')}
                        iconOnly
                    />
                </div>
                <div className="hidden items-center gap-3 sm:flex">
                    <div className="min-w-0 flex-1 overflow-x-auto">
                        <PanelPillNav
                            items={filters.map((item) => ({
                                key: item.id,
                                label: `${item.label} (${item.count})`,
                                tone: item.id === 'review_required' && item.count > 0 ? item.tone : 'neutral',
                                badge: item.id === 'review_required' && item.count > 0 ? String(item.count) : undefined,
                            }))}
                            activeKey={filter}
                            onChange={(key) => setFilter(key as typeof filter)}
                            ariaLabel="Filtros de publicaciones"
                            breakpoint="sm"
                            showMobileDropdown={false}
                            size="sm"
                        />
                    </div>
                    <PanelSegmentedToggle
                        className="shrink-0"
                        items={[
                            { key: 'vertical', label: 'Tarjetas', icon: <IconGridDots size={13} />, ariaLabel: 'Vista tarjetas' },
                            { key: 'horizontal', label: 'Lista', icon: <IconList size={13} />, ariaLabel: 'Vista lista' },
                        ]}
                        activeKey={viewMode}
                        onChange={(key) => setViewMode(key as 'horizontal' | 'vertical')}
                        iconOnly
                    />
                </div>
            </div>

            {loading ? <PanelNotice tone="neutral">Cargando publicaciones…</PanelNotice> : null}
            {!loading && filtered.length === 0 ? <PanelNotice tone="neutral">No tienes publicaciones en este estado.</PanelNotice> : null}

            {!loading && filtered.length > 0 ? (
                <div
                    className={
                        viewMode === 'horizontal'
                            ? 'space-y-3'
                            : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4'
                    }
                >
                    {filtered.map((listing) => (
                        <div key={listing.id} className="space-y-2">
                            <OwnerListingCard
                                {...toOwnerCardData(listing, viewMode === 'horizontal' ? 'list' : 'grid')}
                            />
                            {listingAssignmentContext?.enabled && listingAssignmentContext.canManage ? (
                                <details className="rounded-lg border border-(--border) bg-(--surface)">
                                    <summary className="cursor-pointer px-3 py-2 text-xs font-medium text-fg-muted hover:text-(--fg)">
                                        Asignar responsable
                                    </summary>
                                    <div className="space-y-2 border-t border-(--border) px-3 py-3">
                                        <label className="block text-xs text-fg-muted" htmlFor={`listing-assignee-${listing.id}`}>
                                            Esta persona verá la publicación en su cartera.
                                        </label>
                                        <select
                                            id={`listing-assignee-${listing.id}`}
                                            aria-label={`Responsable de ${listing.title}`}
                                            value={listingAssignmentContext.assignments.find((item) => item.listingId === listing.id)?.assignedUserId ?? ''}
                                            disabled={statusBusyKey === `${listing.id}:assignee`}
                                            onChange={(event) => void onAssignListing(listing, event.target.value || null)}
                                            className="form-select"
                                        >
                                            <option value="">Sin responsable</option>
                                            {listingAssignmentContext.members.map((member) => (
                                                <option key={member.userId} value={member.userId}>
                                                    {member.name} · {member.role === 'owner' ? 'Dueño' : member.role === 'admin' ? 'Administrador' : 'Agente'}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </details>
                            ) : null}
                        </div>
                    ))}
                </div>
            ) : null}

            </>
            )}

            {shareListing ? (
                <ListingShareSheet
                    listing={shareListing}
                    onClose={() => setShareListing(null)}
                />
            ) : null}
        </div>
    );
}
