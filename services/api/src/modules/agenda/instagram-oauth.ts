export type InstagramOAuthConfig = {
    appId: string;
    appSecret: string;
    redirectUri: string;
};

export type InstagramMediaItem = {
    id: string;
    mediaType: string;
    mediaUrl: string | null;
    thumbnailUrl: string | null;
    permalink: string | null;
    caption: string | null;
    timestamp: string | null;
};

export function getInstagramOAuthConfig(): InstagramOAuthConfig | null {
    const appId = (process.env.INSTAGRAM_APP_ID?.trim() || process.env.META_APP_ID?.trim() || '');
    const appSecret = (process.env.INSTAGRAM_APP_SECRET?.trim() || process.env.META_APP_SECRET?.trim() || '');
    if (!appId || !appSecret) return null;
    const apiBase = (process.env.API_BASE_URL?.trim() || 'https://api.simpleagenda.app').replace(/\/$/, '');
    return {
        appId,
        appSecret,
        redirectUri: `${apiBase}/api/agenda/instagram/callback`,
    };
}

export function buildInstagramAuthUrl(config: InstagramOAuthConfig, state: string): string {
    const params = new URLSearchParams({
        client_id: config.appId,
        redirect_uri: config.redirectUri,
        response_type: 'code',
        scope: 'instagram_business_basic',
        state,
    });
    return `https://www.instagram.com/oauth/authorize?${params.toString()}`;
}

export async function exchangeInstagramCode(
    config: InstagramOAuthConfig,
    code: string,
    fetchImpl: typeof fetch = fetch,
): Promise<{ accessToken: string; userId: string; username: string | null }> {
    const body = new URLSearchParams({
        client_id: config.appId,
        client_secret: config.appSecret,
        grant_type: 'authorization_code',
        redirect_uri: config.redirectUri,
        code,
    });
    const tokenRes = await fetchImpl('https://api.instagram.com/oauth/access_token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
    });
    const tokenData = (await tokenRes.json().catch(() => null)) as {
        access_token?: string;
        user_id?: string | number;
        error_message?: string;
    } | null;
    if (!tokenRes.ok || !tokenData?.access_token) {
        throw new Error(tokenData?.error_message || 'No pudimos conectar tu cuenta de Instagram.');
    }

    let accessToken = tokenData.access_token;
    const userId = String(tokenData.user_id ?? '');

    // Intentar canjear por token de larga duración (60 días)
    try {
        const longParams = new URLSearchParams({
            grant_type: 'ig_exchange_token',
            client_secret: config.appSecret,
            access_token: accessToken,
        });
        const longRes = await fetchImpl(`https://graph.instagram.com/access_token?${longParams.toString()}`);
        const longData = (await longRes.json().catch(() => null)) as { access_token?: string } | null;
        if (longRes.ok && longData?.access_token) {
            accessToken = longData.access_token;
        }
    } catch {
        // continuar con el token inicial
    }

    let username: string | null = null;
    try {
        const meRes = await fetchImpl(
            `https://graph.instagram.com/v21.0/me?fields=id,username&access_token=${encodeURIComponent(accessToken)}`,
        );
        const meData = (await meRes.json().catch(() => null)) as { username?: string } | null;
        if (meRes.ok && meData?.username) username = meData.username;
    } catch {
        // optional
    }

    return { accessToken, userId, username };
}

export async function fetchInstagramMedia(
    accessToken: string,
    limit = 9,
    fetchImpl: typeof fetch = fetch,
): Promise<InstagramMediaItem[]> {
    const params = new URLSearchParams({
        fields: 'id,media_type,media_url,thumbnail_url,permalink,caption,timestamp',
        limit: String(Math.min(Math.max(limit, 1), 24)),
        access_token: accessToken,
    });
    const res = await fetchImpl(`https://graph.instagram.com/v21.0/me/media?${params.toString()}`);
    const data = (await res.json().catch(() => null)) as {
        data?: Array<{
            id?: string;
            media_type?: string;
            media_url?: string;
            thumbnail_url?: string;
            permalink?: string;
            caption?: string;
            timestamp?: string;
        }>;
    } | null;
    if (!res.ok || !Array.isArray(data?.data)) return [];
    return data.data
        .filter((item): item is Required<Pick<typeof item, 'id'>> & typeof item => Boolean(item.id))
        .map((item) => ({
            id: item.id,
            mediaType: item.media_type ?? 'IMAGE',
            mediaUrl: item.media_url ?? null,
            thumbnailUrl: item.thumbnail_url ?? item.media_url ?? null,
            permalink: item.permalink ?? null,
            caption: item.caption ?? null,
            timestamp: item.timestamp ?? null,
        }));
}
