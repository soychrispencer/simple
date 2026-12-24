import { API_BASE } from '@simple/config';
import { apiRequest } from './api-client.js';
import { buildIntegrationsReturnUrl } from './integration-return-url.js';

export type SocialPublishingVertical = 'autos' | 'propiedades';

export type InstagramPlanId = 'free' | 'basic' | 'pro' | 'enterprise';
export type InstagramTone = 'professional' | 'casual' | 'excited' | 'luxury' | 'urgent';
export type InstagramTargetAudience = 'young' | 'professional' | 'investors' | 'families' | 'general';
export type InstagramPublicationContentType = 'image' | 'carousel' | 'reel';
export type InstagramMediaFormat = 'auto' | 'carousel' | 'reel';

export type InstagramTemplateView = {
    id: string;
    name: string;
    category: 'auto' | 'propiedad' | 'agenda';
    style: 'modern' | 'classic' | 'sport' | 'luxury' | 'minimal';
    layout: 'carousel' | 'single' | 'story';
    layoutVariant: 'square' | 'portrait';
    overlayVariant: string;
    colors: {
        primary: string;
        secondary: string;
        accent: string;
        background: string;
        surface: string;
        textPrimary: string;
        textInverse: string;
    };
    score: number;
    adaptations: {
        colors: boolean;
        layout: boolean;
        content: boolean;
    };
    branding: {
        appId: 'simpleautos' | 'simplepropiedades';
        appName: string;
        badgeText: string;
    };
    eyebrow: string;
    headline: string;
    priceLabel: string;
    locationLabel: string;
    highlights: string[];
    ctaLabel: string;
};

export type InstagramPublishStyleView = {
    templateId: 'essential-watermark' | 'professional-centered' | 'signature-complete';
    layoutVariant: 'square' | 'portrait';
    tone: InstagramTone;
    targetAudience: InstagramTargetAudience;
    useAI: boolean;
};

export const DEFAULT_INSTAGRAM_PUBLISH_STYLE: InstagramPublishStyleView = {
    templateId: 'essential-watermark',
    layoutVariant: 'portrait',
    tone: 'professional',
    targetAudience: 'general',
    useAI: true,
};

export function parseInstagramPublishStyle(raw: unknown): InstagramPublishStyleView {
    if (!raw || typeof raw !== 'object') return DEFAULT_INSTAGRAM_PUBLISH_STYLE;
    const record = raw as Record<string, unknown>;
    const templateId = record.templateId;
    return {
        templateId: templateId === 'professional-centered' || templateId === 'signature-complete'
            ? templateId
            : 'essential-watermark',
        layoutVariant: record.layoutVariant === 'square' ? 'square' : 'portrait',
        tone: (typeof record.tone === 'string' ? record.tone : 'professional') as InstagramTone,
        targetAudience: (typeof record.targetAudience === 'string' ? record.targetAudience : 'general') as InstagramTargetAudience,
        useAI: record.useAI !== false,
    };
}

export type InstagramAccountView = {
    id: string;
    vertical: 'autos' | 'propiedades';
    instagramUserId: string;
    username: string;
    displayName: string | null;
    accountType: string | null;
    profilePictureUrl: string | null;
    scopes: string[];
    autoPublishEnabled: boolean;
    captionTemplate: string | null;
    publishStyle: InstagramPublishStyleView | null;
    status: 'connected' | 'error' | 'disconnected';
    lastSyncedAt: number | null;
    lastPublishedAt: number | null;
    lastError: string | null;
    createdAt: number;
    updatedAt: number;
};

export type InstagramPublicationView = {
    id: string;
    vertical: 'autos' | 'propiedades';
    listingId: string;
    listingTitle: string;
    instagramMediaId: string | null;
    instagramPermalink: string | null;
    caption: string;
    imageUrl: string;
    contentType: InstagramPublicationContentType;
    status: 'published' | 'failed';
    errorMessage: string | null;
    sourceUpdatedAt: number | null;
    publishedAt: number | null;
    createdAt: number;
    updatedAt: number;
};

export type InstagramIntegrationStatus = {
    ok: boolean;
    vertical: 'autos' | 'propiedades';
    configured: boolean;
    eligible: boolean;
    currentPlanId: InstagramPlanId;
    requiredPlanIds: Array<'pro' | 'enterprise'>;
    connectUrl: string | null;
    canManageIntegration?: boolean;
    account: InstagramAccountView | null;
    recentPublications: InstagramPublicationView[];
    error?: string;
};

export type SocialPublishTarget =
    | 'instagram_carousel'
    | 'instagram_reel'
    | 'facebook'
    | 'tiktok'
    | 'youtube'
    | 'all';

export type SocialPlatformStatus = {
    available: boolean;
    configured?: boolean;
    connected: boolean;
    username?: string | null;
    channelTitle?: string | null;
    pageName?: string | null;
    needsReconnect?: boolean;
    connectUrl?: string | null;
    message?: string;
};

export type SocialPublicationView = {
    id: string;
    listingId: string;
    listingTitle: string;
    platform: 'facebook' | 'tiktok' | 'youtube';
    contentType: 'video' | 'link' | 'image';
    permalink: string | null;
    status: 'published' | 'failed';
    errorMessage: string | null;
    publishedAt: number | null;
};

export type SocialHubStatus = {
    configured: boolean;
    eligible: boolean;
    currentPlanId: string;
    platforms: {
        instagram: SocialPlatformStatus;
        facebook: SocialPlatformStatus;
        tiktok: SocialPlatformStatus;
        youtube: SocialPlatformStatus;
    };
    recentPublications: SocialPublicationView[];
};

export type SocialHubPublishResult = {
    target: SocialPublishTarget;
    ok: boolean;
    message: string;
    permalink?: string | null;
};

const SESSION_EXPIRED = 'Tu sesión expiró. Vuelve a iniciar sesión.';

/** Conexión de una red de video: mismos pasos para TikTok y YouTube. */
function createVideoNetworkClient(vertical: SocialPublishingVertical, network: 'tiktok' | 'youtube', label: string) {
    const base = `/api/integrations/${network}`;
    return {
        async fetchStatus<TStatus extends object>(): Promise<TStatus | null> {
            const { data } = await apiRequest<TStatus & { ok: boolean }>(`${base}?vertical=${vertical}`, { method: 'GET' });
            return data?.ok ? data : null;
        },
        buildConnectUrl(returnTo: string): string {
            return `${API_BASE}${base}/connect?vertical=${vertical}&returnTo=${encodeURIComponent(returnTo)}`;
        },
        async disconnect(): Promise<{ ok: boolean; error?: string }> {
            const { status, data } = await apiRequest<{ ok: boolean; error?: string }>(`${base}/disconnect`, {
                method: 'POST',
                body: JSON.stringify({ vertical }),
            });
            if (status === 401) return { ok: false, error: SESSION_EXPIRED };
            return data ?? { ok: false, error: `No pudimos desconectar ${label}.` };
        },
    };
}

/** Todo lo que un aviso necesita para conectarse y publicarse en redes, por app. */
export function createSocialPublishingClient(vertical: SocialPublishingVertical) {
    async function fetchInstagramIntegrationStatus(): Promise<InstagramIntegrationStatus | null> {
        const { data } = await apiRequest<InstagramIntegrationStatus>(`/api/integrations/instagram?vertical=${vertical}`, {
            method: 'GET',
        });
        return data?.ok ? data : null;
    }

    function buildInstagramConnectUrl(returnTo = buildIntegrationsReturnUrl()): string {
        return `${API_BASE}/api/integrations/instagram/connect?vertical=${vertical}&returnTo=${encodeURIComponent(returnTo)}`;
    }

    async function saveInstagramPublishPreferences(input: {
        templateId: InstagramPublishStyleView['templateId'];
        layoutVariant: InstagramPublishStyleView['layoutVariant'];
        tone: InstagramTone;
        targetAudience: InstagramTargetAudience;
        useAI: boolean;
        captionTemplate: string | null;
    }): Promise<{ ok: boolean; account?: InstagramAccountView; error?: string }> {
        const { status, data } = await apiRequest<{ ok: boolean; account?: InstagramAccountView; error?: string }>(
            '/api/integrations/instagram/publish-preferences',
            {
                method: 'POST',
                body: JSON.stringify({
                    vertical,
                    templateId: input.templateId,
                    layoutVariant: input.layoutVariant,
                    tone: input.tone,
                    targetAudience: input.targetAudience,
                    useAI: input.useAI,
                    captionTemplate: input.captionTemplate,
                }),
            },
        );

        if (status === 401) return { ok: false, error: SESSION_EXPIRED };
        return data ?? { ok: false, error: 'No pudimos guardar tu estilo de publicación.' };
    }

    async function disconnectInstagram(): Promise<{ ok: boolean; error?: string }> {
        const { status, data } = await apiRequest<{ ok: boolean; error?: string }>('/api/integrations/instagram/disconnect', {
            method: 'POST',
            body: JSON.stringify({ vertical }),
        });

        if (status === 401) return { ok: false, error: SESSION_EXPIRED };
        return data ?? { ok: false, error: 'No pudimos desconectar Instagram.' };
    }

    async function publishListingToInstagramEnhanced(listingId: string, options: {
        useAI?: boolean;
        useTemplates?: boolean;
        tone?: InstagramTone;
        targetAudience?: InstagramTargetAudience;
        captionOverride?: string | null;
        templateId?: string | null;
        layoutVariant?: 'square' | 'portrait' | null;
        mediaFormat?: InstagramMediaFormat;
    } = {}): Promise<{
        ok: boolean;
        result?: InstagramPublicationView;
        publication?: InstagramPublicationView;
        template?: InstagramTemplateView | null;
        error?: string;
    }> {
        const { status, data } = await apiRequest<{
            ok: boolean;
            result?: InstagramPublicationView;
            publication?: InstagramPublicationView;
            template?: InstagramTemplateView | null;
            error?: string;
        }>('/api/integrations/instagram/publish-enhanced', {
            method: 'POST',
            body: JSON.stringify({
                vertical,
                listingId,
                captionOverride: options.captionOverride ?? null,
                templateId: options.templateId ?? null,
                layoutVariant: options.layoutVariant ?? null,
                mediaFormat: options.mediaFormat ?? 'carousel',
                options,
            }),
        });

        if (status === 401) return { ok: false, error: SESSION_EXPIRED };
        return data ?? { ok: false, error: 'No pudimos publicar en Instagram.' };
    }

    async function generateSmartTemplates(listingId: string): Promise<{
        ok: boolean;
        recommendedTemplate?: InstagramTemplateView;
        alternatives?: InstagramTemplateView[];
        adaptations?: {
            colors: boolean;
            layout: boolean;
            content: boolean;
        };
        score?: number;
        error?: string;
    }> {
        const { status, data } = await apiRequest<{
            ok: boolean;
            recommendedTemplate?: InstagramTemplateView;
            alternatives?: InstagramTemplateView[];
            adaptations?: {
                colors: boolean;
                layout: boolean;
                content: boolean;
            };
            score?: number;
            error?: string;
        }>('/api/integrations/instagram/templates', {
            method: 'POST',
            body: JSON.stringify({
                vertical,
                listingId,
            }),
        });

        if (status === 401) return { ok: false, error: SESSION_EXPIRED };
        return data ?? { ok: false, error: 'No se pudieron generar los templates.' };
    }

    async function fetchSocialHubStatus(): Promise<SocialHubStatus | null> {
        const { status, data } = await apiRequest<{
            ok: boolean;
            configured?: boolean;
            eligible?: boolean;
            currentPlanId?: string;
            platforms?: SocialHubStatus['platforms'];
            recentPublications?: SocialPublicationView[];
        }>(`/api/integrations/social?vertical=${vertical}`);

        if (status === 401 || !data?.ok) return null;
        return {
            configured: Boolean(data.configured),
            eligible: Boolean(data.eligible),
            currentPlanId: data.currentPlanId ?? 'free',
            platforms: data.platforms ?? {
                instagram: { available: true, connected: false },
                facebook: { available: true, connected: false },
                tiktok: { available: false, connected: false, configured: false },
                youtube: { available: false, connected: false, configured: false },
            },
            recentPublications: Array.isArray(data.recentPublications) ? data.recentPublications : [],
        };
    }

    async function publishListingToSocialHub(
        listingId: string,
        options: {
            publishAll?: boolean;
            targets?: SocialPublishTarget[];
            captionOverride?: string | null;
        } = {},
    ): Promise<{ ok: boolean; results: SocialHubPublishResult[]; error?: string }> {
        const { status, data } = await apiRequest<{
            ok: boolean;
            results?: SocialHubPublishResult[];
            error?: string;
        }>('/api/integrations/social/publish', {
            method: 'POST',
            body: JSON.stringify({
                vertical,
                listingId,
                publishAll: options.publishAll ?? false,
                targets: options.targets,
                captionOverride: options.captionOverride ?? null,
            }),
        });

        if (status === 401) return { ok: false, results: [], error: SESSION_EXPIRED };
        return {
            ok: Boolean(data?.ok),
            results: Array.isArray(data?.results) ? data.results : [],
            error: data?.error,
        };
    }

    return {
        vertical,
        fetchInstagramIntegrationStatus,
        buildInstagramConnectUrl,
        saveInstagramPublishPreferences,
        disconnectInstagram,
        publishListingToInstagramEnhanced,
        generateSmartTemplates,
        fetchSocialHubStatus,
        publishListingToSocialHub,
        tiktok: createVideoNetworkClient(vertical, 'tiktok', 'TikTok'),
        youtube: createVideoNetworkClient(vertical, 'youtube', 'YouTube'),
    };
}

export type SocialPublishingClient = ReturnType<typeof createSocialPublishingClient>;
