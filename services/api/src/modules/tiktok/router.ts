import {
    createSocialConnectRouter,
    type SocialConnectProvider,
    type SocialConnectRouterDeps,
} from '../integrations/social-connect-router.js';
import {
    buildTikTokAuthorizationUrl,
    exchangeTikTokCode,
    fetchTikTokUserProfile,
    isTikTokConfigured,
} from './service.js';

type TikTokStore = Pick<SocialConnectProvider, 'stateCookie' | 'getAccount' | 'accountToResponse' | 'saveAccount' | 'disconnect'>;

export function createTikTokRouter(deps: SocialConnectRouterDeps, store: TikTokStore) {
    return createSocialConnectRouter(deps, {
        ...store,
        key: 'tiktok',
        label: 'TikTok',
        isConfigured: isTikTokConfigured,
        buildAuthorizationUrl: buildTikTokAuthorizationUrl,
        exchangeCode: exchangeTikTokCode,
        loadProfile: async (tokens) => {
            const profile = await fetchTikTokUserProfile(tokens.accessToken);
            return {
                record: {
                    openId: profile.openId || tokens.openId,
                    username: profile.username,
                    displayName: profile.displayName,
                    avatarUrl: profile.avatarUrl,
                },
                connectedMessage: `Cuenta @${profile.username} conectada correctamente.`,
            };
        },
    });
}
