'use client';

import {
    InstagramIntegrationCard as SharedInstagramIntegrationCard,
    TikTokIntegrationCard as SharedTikTokIntegrationCard,
    YouTubeIntegrationCard as SharedYouTubeIntegrationCard,
} from '@simple/ui/integrations';
import { social } from '@/lib/social';

export function InstagramIntegrationCard() {
    return (
        <SharedInstagramIntegrationCard
            buildConnectUrl={social.buildInstagramConnectUrl}
            fetchStatus={social.fetchInstagramIntegrationStatus}
            disconnect={social.disconnectInstagram}
        />
    );
}

export function TikTokIntegrationCard() {
    return <SharedTikTokIntegrationCard {...social.tiktok} />;
}

export function YouTubeIntegrationCard() {
    return <SharedYouTubeIntegrationCard {...social.youtube} />;
}
