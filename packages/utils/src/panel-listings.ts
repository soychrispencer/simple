import type { PublicationLifecycleView } from '@simple/config';
import type { ListingLocation } from '@simple/types';
import { apiRequest } from './api-client.js';
import { deleteListingDraft, fetchListingDraft, saveListingDraft } from './listing-draft-client.js';
import type { ListingDistributionChannel } from './listing-distribution.js';

export type ListingSection = 'sale' | 'rent' | 'auction' | 'project';
export type ListingStatus = 'draft' | 'active' | 'paused' | 'sold' | 'archived';
export type PortalKey = 'yapo' | 'chileautos' | 'mercadolibre' | 'facebook';
export type PortalSyncStatus = 'missing' | 'ready' | 'published' | 'failed';

export type ListingPortalSync = {
    portal: PortalKey;
    label: string;
    status: PortalSyncStatus;
    missingRequired: string[];
    missingRecommended: string[];
    publishedAt: number | null;
    externalId: string | null;
    externalUrl: string | null;
    lastError: string | null;
};

export type PanelListing = {
    id: string;
    vertical: 'autos' | 'propiedades';
    section: ListingSection;
    title: string;
    description: string;
    price: string;
    status: ListingStatus;
    canDelete?: boolean;
    views: number;
    clicks?: number;
    favs: number;
    leads: number;
    days: number;
    href: string;
    location?: string;
    locationData?: ListingLocation;
    updatedAt: number;
    publicationLifecycle?: PublicationLifecycleView;
    integrations: ListingPortalSync[];
    distribution?: ListingDistributionChannel[];
    rawData?: unknown;
};

export type PanelListingAssignmentContext = {
    enabled: boolean;
    canManage: boolean;
    members: Array<{ userId: string; role: string; name: string; email: string | null }>;
    assignments: Array<{ listingId: string; assignedUserId: string }>;
};

export type CreatePanelListingInput = {
    vertical: 'autos' | 'propiedades';
    listingType: ListingSection;
    title: string;
    description: string;
    priceLabel: string;
    location?: string;
    locationData?: ListingLocation;
    href?: string;
    status?: ListingStatus;
    rawData?: unknown;
};

type ListResponse = {
    ok: boolean;
    items?: PanelListing[];
    error?: string;
};

type AssignmentResponse = {
    ok: boolean;
    enabled?: boolean;
    canManage?: boolean;
    members?: PanelListingAssignmentContext['members'];
    assignments?: PanelListingAssignmentContext['assignments'];
    error?: string;
};

type CreateResponse = {
    ok: boolean;
    item?: PanelListing;
    error?: string;
};

type DetailResponse = {
    ok: boolean;
    item?: PanelListing;
    error?: string;
};

type PublishPortalResponse = {
    ok: boolean;
    portal?: PortalKey;
    integration?: ListingPortalSync;
    error?: string;
    missingRequired?: string[];
    missingRecommended?: string[];
};

type TrackPortalResponse = {
    ok: boolean;
    portal?: PortalKey;
    integration?: ListingPortalSync;
    distribution?: ListingDistributionChannel[];
    error?: string;
};

type UpdateStatusResponse = {
    ok: boolean;
    item?: PanelListing;
    error?: string;
};

export async function fetchMyPanelListings(vertical: 'autos' | 'propiedades'): Promise<{ items: PanelListing[]; unauthorized?: boolean }> {
    const { status, data } = await apiRequest<ListResponse>(`/api/listings?vertical=${vertical}&mine=true`, { method: 'GET' });
    if (status === 401) return { items: [], unauthorized: true };
    if (!data?.ok || !Array.isArray(data.items)) return { items: [] };
    return { items: data.items };
}

export async function fetchPanelListingAssignments(
    vertical: 'autos' | 'propiedades',
): Promise<PanelListingAssignmentContext | null> {
    const { data } = await apiRequest<AssignmentResponse>(`/api/listings/assignments?vertical=${vertical}`, { method: 'GET' });
    if (!data?.ok) return null;
    return {
        enabled: Boolean(data.enabled),
        canManage: Boolean(data.canManage),
        members: data.members ?? [],
        assignments: data.assignments ?? [],
    };
}

export async function updatePanelListingAssignee(
    listingId: string,
    vertical: 'autos' | 'propiedades',
    assignedUserId: string | null,
): Promise<{ ok: boolean; error?: string }> {
    const { data } = await apiRequest<{ ok: boolean; error?: string }>(
        `/api/listings/assignments/${encodeURIComponent(listingId)}`,
        {
            method: 'PUT',
            body: JSON.stringify({ vertical, assignedUserIds: assignedUserId ? [assignedUserId] : [] }),
        },
    );
    return data?.ok ? { ok: true } : { ok: false, error: data?.error ?? 'No pudimos actualizar la asignación.' };
}

export async function createPanelListing(input: CreatePanelListingInput): Promise<{ ok: boolean; item?: PanelListing; error?: string; unauthorized?: boolean }> {
    const { status, data } = await apiRequest<CreateResponse>('/api/listings', {
        method: 'POST',
        body: JSON.stringify(input),
    });
    if (status === 401) return { ok: false, error: 'Tu sesión expiró. Vuelve a iniciar sesión.', unauthorized: true };
    if (!data) return { ok: false, error: 'No pudimos conectar. Revisa tu internet e inténtalo de nuevo.' };
    return { ok: !!data.ok, item: data.item, error: data.error };
}

export async function updatePanelListingStatus(
    listingId: string,
    status: ListingStatus
): Promise<{ ok: boolean; item?: PanelListing; error?: string; unauthorized?: boolean }> {
    const { status: responseStatus, data } = await apiRequest<UpdateStatusResponse>(`/api/listings/${encodeURIComponent(listingId)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
    });

    if (responseStatus === 401) return { ok: false, error: 'Tu sesión expiró. Vuelve a iniciar sesión.', unauthorized: true };
    if (!data) return { ok: false, error: 'No pudimos conectar. Revisa tu internet e inténtalo de nuevo.' };
    return { ok: !!data.ok, item: data.item, error: data.error };
}

/** Crea un video vertical con las fotos del aviso. Tarda hasta un par de minutos. */
export async function generatePanelListingVideo(
    listingId: string,
    replaceExisting: boolean
): Promise<{ ok: boolean; error?: string; unauthorized?: boolean }> {
    const { status, data } = await apiRequest<{ ok: boolean; error?: string }>(`/api/listings/${encodeURIComponent(listingId)}/generate-reel`, {
        method: 'POST',
        body: JSON.stringify({ replaceExisting }),
        timeoutMs: 180_000,
    });
    if (status === 401) return { ok: false, error: 'Tu sesión expiró. Vuelve a iniciar sesión.', unauthorized: true };
    if (!data) return { ok: false, error: 'El video está tardando más de lo normal. Recarga la página en unos minutos.' };
    return { ok: !!data.ok, error: data.error };
}

export async function deletePanelListing(
    listingId: string
): Promise<{ ok: boolean; error?: string; unauthorized?: boolean }> {
    const { status, data } = await apiRequest<{ ok: boolean; error?: string }>(`/api/listings/${encodeURIComponent(listingId)}`, {
        method: 'DELETE',
    });
    if (status === 401) return { ok: false, error: 'Tu sesión expiró. Vuelve a iniciar sesión.', unauthorized: true };
    if (!data) return { ok: false, error: 'No pudimos conectar. Revisa tu internet e inténtalo de nuevo.' };
    return { ok: !!data.ok, error: data.error };
}

export async function fetchPanelListingDetail(
    listingId: string
): Promise<{ ok: boolean; item?: PanelListing; error?: string; unauthorized?: boolean }> {
    const { status, data } = await apiRequest<DetailResponse>(`/api/listings/${encodeURIComponent(listingId)}`, {
        method: 'GET',
    });
    if (status === 401) return { ok: false, error: 'Tu sesión expiró. Vuelve a iniciar sesión.', unauthorized: true };
    if (!data) return { ok: false, error: 'No pudimos conectar. Revisa tu internet e inténtalo de nuevo.' };
    return { ok: !!data.ok, item: data.item, error: data.error };
}

export async function updatePanelListing(
    listingId: string,
    input: Omit<CreatePanelListingInput, 'vertical'>
): Promise<{ ok: boolean; item?: PanelListing; error?: string; unauthorized?: boolean }> {
    const { status, data } = await apiRequest<CreateResponse>(`/api/listings/${encodeURIComponent(listingId)}`, {
        method: 'PUT',
        body: JSON.stringify(input),
    });
    if (status === 401) return { ok: false, error: 'Tu sesión expiró. Vuelve a iniciar sesión.', unauthorized: true };
    if (!data) return { ok: false, error: 'No pudimos conectar. Revisa tu internet e inténtalo de nuevo.' };
    return { ok: !!data.ok, item: data.item, error: data.error };
}

export async function publishListingToPortal(
    listingId: string,
    portal: PortalKey
): Promise<{ ok: boolean; integration?: ListingPortalSync; error?: string; missingRequired?: string[]; unauthorized?: boolean }> {
    const { status, data } = await apiRequest<PublishPortalResponse>(`/api/listings/${encodeURIComponent(listingId)}/integrations/publish`, {
        method: 'POST',
        body: JSON.stringify({ portal }),
    });

    if (status === 401) {
        return { ok: false, error: 'Tu sesión expiró. Vuelve a iniciar sesión.', unauthorized: true };
    }
    if (!data) return { ok: false, error: 'No pudimos conectar. Revisa tu internet e inténtalo de nuevo.' };
    if (data.ok) return { ok: true, integration: data.integration };

    if (status === 422) {
        return {
            ok: false,
            error: data.error ?? 'Faltan campos requeridos para publicar en el portal.',
            missingRequired: data.missingRequired ?? [],
        };
    }

    return { ok: false, error: data.error ?? 'No se pudo publicar en el portal.' };
}

export async function trackPortalIntegration(
    listingId: string,
    portal: PortalKey,
    action: 'mark_published' | 'clear',
    externalUrl?: string | null,
): Promise<{ ok: boolean; integration?: ListingPortalSync; distribution?: ListingDistributionChannel[]; error?: string; unauthorized?: boolean }> {
    const { status, data } = await apiRequest<TrackPortalResponse>(`/api/listings/${encodeURIComponent(listingId)}/integrations/track`, {
        method: 'POST',
        body: JSON.stringify({ portal, action, externalUrl: externalUrl ?? null }),
    });

    if (status === 401) {
        return { ok: false, error: 'Tu sesión expiró. Vuelve a iniciar sesión.', unauthorized: true };
    }
    if (!data) return { ok: false, error: 'No pudimos conectar. Revisa tu internet e inténtalo de nuevo.' };
    if (data.ok) return { ok: true, integration: data.integration, distribution: data.distribution };
    return { ok: false, error: data.error ?? 'No se pudo actualizar el registro del portal.' };
}

export async function renewPanelListing(
    listingId: string
): Promise<{ ok: boolean; item?: PanelListing; error?: string; unauthorized?: boolean }> {
    const { status: responseStatus, data } = await apiRequest<UpdateStatusResponse>(`/api/listings/${encodeURIComponent(listingId)}/renew`, {
        method: 'POST',
    });

    if (responseStatus === 401) return { ok: false, error: 'Tu sesión expiró. Vuelve a iniciar sesión.', unauthorized: true };
    if (!data) return { ok: false, error: 'No pudimos conectar. Revisa tu internet e inténtalo de nuevo.' };
    return { ok: !!data.ok, item: data.item, error: data.error };
}


export async function fetchPanelListingDraft(
    vertical: 'autos' | 'propiedades'
): Promise<{ ok: boolean; draft?: unknown; unauthorized?: boolean; error?: string }> {
    return fetchListingDraft(vertical);
}

export async function savePanelListingDraft(
    vertical: 'autos' | 'propiedades',
    draft: unknown
): Promise<{ ok: boolean; unauthorized?: boolean; error?: string }> {
    return saveListingDraft(vertical, draft);
}

export async function deletePanelListingDraft(
    vertical: 'autos' | 'propiedades'
): Promise<{ ok: boolean; unauthorized?: boolean; error?: string }> {
    return deleteListingDraft(vertical);
}

export async function duplicatePanelListing(
    listingId: string
): Promise<{ ok: boolean; item?: PanelListing; error?: string; unauthorized?: boolean }> {
    // Step 1: Fetch the original listing details
    const detailResult = await fetchPanelListingDetail(listingId);
    if (!detailResult.ok || !detailResult.item) {
        return { ok: false, error: detailResult.error ?? 'No se pudo obtener la publicación original.', unauthorized: detailResult.unauthorized };
    }

    const original = detailResult.item;

    // Step 2: Create new listing with copied data (excluding id, views, favs, leads, days, href, integrations)
    const newListingInput: CreatePanelListingInput = {
        vertical: original.vertical,
        listingType: original.section,
        title: `${original.title} (Copia)`,
        description: original.description,
        priceLabel: original.price,
        location: original.location,
        locationData: original.locationData,
        rawData: original.rawData,
    };

    return await createPanelListing(newListingInput);
}
