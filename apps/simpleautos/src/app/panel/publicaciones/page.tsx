'use client';

import { parseNumberFromString } from '@simple/utils';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
    IconEye,
    IconPlus,
    IconRefresh,
    IconTrash,
    IconPlayerPause,
    IconCopy,
    IconList,
    IconGridDots,
    IconEyeOff,
    IconCheck,
    IconPencil,
    IconVideo,
} from '@tabler/icons-react';
import PanelSectionHeader from '@/components/panel/panel-section-header';
import { ListingShareSheet } from '@/components/panel/listing-share-sheet';
import { ModernSelect } from '@simple/ui/forms';
import {
    deletePanelListing,
    generatePanelListingVideo,
    fetchMyPanelListings,
    publishListingToPortal,
    renewPanelListing,
    updatePanelListingStatus,
    type ListingStatus,
    type PanelListing,
    type PortalKey,
} from '@simple/utils';
import { useAuth } from '@simple/auth';
import { PanelNotice, PanelPillNav, PanelSegmentedToggle, MarketplaceMyCatalogPublications, getPanelButtonClassName, getPanelButtonStyle, usePanelConfirm } from '@simple/ui/panel';
import type { CatalogPublicationKind } from '@simple/ui/panel';
import { OwnerListingCard, orderVehicleCardTags } from '@simple/ui/listings';
import type { OwnerListingAction, OwnerListingStatus, ListingVariant } from '@simple/ui/listings';


type FilterKey = 'all' | 'active' | 'review_required' | 'paused' | 'sold' | 'draft';
type KindTab = 'listings' | 'services' | 'products';
type ManagedStatus = Extract<ListingStatus, 'draft' | 'active' | 'paused' | 'sold'>;

const STATUS_LABELS: Record<Exclude<ListingStatus, 'sold'>, string> = {
    active: 'Activa',
    paused: 'Pausada',
    draft: 'Borrador',
    archived: 'Archivada',
};


function listingStatusTone(status: ListingStatus): 'neutral' | 'success' | 'warning' | 'info' {
    if (status === 'active') return 'success';
    if (status === 'paused') return 'warning';
    if (status === 'sold') return 'info';
    return 'neutral';
}

function getClosedLabel(section: PanelListing['section']): string {
    if (section === 'rent') return 'Arrendado';
    if (section === 'auction') return 'Subastado';
    return 'Vendido';
}

function getFallbackHref(section: PanelListing['section']): string {
    if (section === 'rent') return '/arriendos';
    if (section === 'auction') return '/subastas';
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
    const basic = payload.basic || {};
    const summary: string[] = [];
    
    // Extract vehicle tags matching API logic
    if (basic.year) summary.push(String(basic.year));
    if (basic.bodyType) summary.push(String(basic.bodyType));
    
    if (basic.mileage) {
        const mileage = parseInt(String(basic.mileage).replace(/[^\d]/g, ''), 10);
        if (!isNaN(mileage)) summary.push(`${mileage.toLocaleString('es-CL')} km`);
    }
    
    if (basic.fuelType) summary.push(String(basic.fuelType));
    if (basic.transmission) summary.push(String(basic.transmission));
    if (basic.condition) summary.push(String(basic.condition));
    
    return orderVehicleCardTags(summary);
}

export default function PublicacionesPage() {
    const { confirm } = usePanelConfirm();
    const router = useRouter();
    const searchParams = useSearchParams();
    const { user, authLoading, requireAuth } = useAuth();
    const [listings, setListings] = useState<PanelListing[]>([]);
    const [loading, setLoading] = useState(true);
    const [viewMode, setViewMode] = useState<'horizontal' | 'vertical'>(() => {
        if (typeof window === 'undefined') return 'horizontal';
        const saved = window.localStorage.getItem('simpleautos:panel:publicaciones:viewMode');
        return saved === 'vertical' ? 'vertical' : 'horizontal';
    });
    useEffect(() => {
        if (typeof window !== 'undefined') {
            window.localStorage.setItem('simpleautos:panel:publicaciones:viewMode', viewMode);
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
    const [shareListing, setShareListing] = useState<PanelListing | null>(null);
    const [statusBusyKey, setStatusBusyKey] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    const loadListings = async () => {
        setLoading(true);
        const result = await fetchMyPanelListings('autos');
        if (result.unauthorized) {
            setListings([]);
            setLoading(false);
            setNotice('Tu sesión expiró. Vuelve a iniciar sesión.');
            requireAuth(() => {
                void loadListings();
            });
            return;
        }
        setListings(result.items);
        setLoading(false);
    };

    useEffect(() => {
        if (authLoading) return;
        if (!user) {
            setLoading(false);
            setListings([]);
            setNotice('Inicia sesión para ver tus publicaciones.');
            requireAuth(() => {
                void loadListings();
            });
            return;
        }
        void loadListings();
    }, [authLoading, user]);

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

    const filters = useMemo(
        () => [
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
        ],
        [listings]
    );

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

    const onChangeListingStatus = async (listing: PanelListing, nextStatus: ManagedStatus) => {
        if (!user) {
            setNotice('Tu sesión expiró. Vuelve a iniciar sesión para continuar.');
            requireAuth(() => {
                void onChangeListingStatus(listing, nextStatus);
            });
            return;
        }
        setStatusBusyKey(`${listing.id}:${nextStatus}`);
        const result = await updatePanelListingStatus(listing.id, nextStatus);
        setStatusBusyKey(null);
        if (!result.ok) {
            if (result.unauthorized) {
                setNotice('Tu sesión expiró. Vuelve a iniciar sesión para continuar.');
                requireAuth(() => {
                    void onChangeListingStatus(listing, nextStatus);
                });
                return;
            }
            setNotice(result.error || 'No se pudo cambiar el estado del aviso.');
            return;
        }

        if (nextStatus === 'active') {
            setNotice(listing.status === 'sold' ? 'Aviso reactivado.' : 'Aviso activado.');
        } else if (nextStatus === 'paused') {
            setNotice('Aviso pausado.');
        } else if (nextStatus === 'draft') {
            setNotice('Aviso movido a borrador.');
        } else {
            const closedLabel = getClosedLabel(listing.section);
            setNotice(`Aviso marcado como ${closedLabel.toLowerCase()}.`);
        }

        void loadListings();
    };

    const getListingImages = (listing: PanelListing): string[] => {
        const rawData = listing.rawData as any;
        const photos = rawData?.media?.photos ?? [];
        
        if (!Array.isArray(photos) || photos.length === 0) return [];
        
        return photos.map(p => {
            const url = typeof p === 'string' ? p.trim() : p?.url || p?.previewUrl || p?.dataUrl || '';
            return typeof url === 'string' && url.trim() ? url : null;
        }).filter(Boolean) as string[];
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

        const result = await deletePanelListing(listing.id);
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

    const toOwnerCardData = (listing: PanelListing, mode: 'grid' | 'list') => {
        const amount = parseNumberFromString(String(listing.price)) ?? 0;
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

        const closedLabel = getClosedLabel(listing.section);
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
        secondaryActions.push({
            key: 'delete',
            label: 'Eliminar',
            icon: <IconTrash size={14} />,
            tone: 'danger',
            onSelect: () => void onDeleteListing(listing),
        });

        const busyKey = statusBusyKey && statusBusyKey.startsWith(`${listing.id}:`)
            ? statusBusyKey.slice(listing.id.length + 1)
            : null;

        return {
            id: listing.id,
            href: listing.href || getFallbackHref(listing.section),
            title: listing.title,
            price: { amount: Number.isFinite(amount) ? amount : 0 },
            variant,
            mode,
            accent: 'autos' as const,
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
                title="Mis publicaciones"
                description={kindTab === 'listings'
                    ? `${listings.length} ${listings.length === 1 ? 'aviso' : 'avisos'} en total`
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
                    vertical="autos"
                    kind={kindTab as CatalogPublicationKind}
                />
            ) : (
            <>

            {notice ? <PanelNotice className="mb-4">{notice}</PanelNotice> : null}

            <div className="mb-5">
                <div className="sm:hidden flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                        <ModernSelect
                            value={filter}
                            onChange={(value) => setFilter(value as FilterKey)}
                            options={filters.map((item) => ({
                                value: item.id,
                                label: `${item.label} (${item.count})`,
                            }))}
                            ariaLabel="Filtrar publicaciones"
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
                            onChange={(key) => setFilter(key as FilterKey)}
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
                        <OwnerListingCard
                            key={listing.id}
                            {...toOwnerCardData(listing, viewMode === 'horizontal' ? 'list' : 'grid')}
                        />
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
