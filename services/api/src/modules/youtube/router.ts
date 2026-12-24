import {
    createSocialConnectRouter,
    type SocialConnectProvider,
    type SocialConnectRouterDeps,
} from '../integrations/social-connect-router.js';
import {
    buildYouTubeAuthorizationUrl,
    exchangeYouTubeCode,
    fetchYouTubeChannelProfile,
    isYouTubeConfigured,
} from './service.js';

type YouTubeStore = Pick<SocialConnectProvider, 'stateCookie' | 'getAccount' | 'accountToResponse' | 'saveAccount' | 'disconnect'>;

export function createYouTubeRouter(deps: SocialConnectRouterDeps, store: YouTubeStore) {
    return createSocialConnectRouter(deps, {
        ...store,
        key: 'youtube',
        label: 'YouTube',
        isConfigured: isYouTubeConfigured,
        buildAuthorizationUrl: buildYouTubeAuthorizationUrl,
        exchangeCode: exchangeYouTubeCode,
        loadProfile: async (tokens) => {
            const profile = await fetchYouTubeChannelProfile(tokens.accessToken);
            return {
                record: {
                    channelId: profile.channelId,
                    channelTitle: profile.channelTitle,
                    channelHandle: profile.channelHandle,
                    avatarUrl: profile.avatarUrl,
                },
                connectedMessage: `Canal ${profile.channelTitle} conectado correctamente.`,
            };
        },
    });
}
