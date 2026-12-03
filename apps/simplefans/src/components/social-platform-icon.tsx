'use client';

import {
    IconBrandDiscord,
    IconBrandFacebook,
    IconBrandInstagram,
    IconBrandLinkedin,
    IconBrandSpotify,
    IconBrandTelegram,
    IconBrandTiktok,
    IconBrandTwitch,
    IconBrandWhatsapp,
    IconBrandX,
    IconBrandYoutube,
    IconWorld,
} from '@tabler/icons-react';

export type DetectedLinkPlatform =
    | 'instagram'
    | 'tiktok'
    | 'youtube'
    | 'twitter'
    | 'facebook'
    | 'linkedin'
    | 'twitch'
    | 'spotify'
    | 'whatsapp'
    | 'telegram'
    | 'discord'
    | 'web';

export function detectLinkPlatform(urlOrLabel: string): DetectedLinkPlatform {
    const value = urlOrLabel.toLowerCase();
    if (value.includes('instagram.com') || value === 'instagram') return 'instagram';
    if (value.includes('tiktok.com') || value === 'tiktok') return 'tiktok';
    if (value.includes('youtube.com') || value.includes('youtu.be') || value === 'youtube') return 'youtube';
    if (value.includes('x.com') || value.includes('twitter.com') || value === 'twitter' || value === 'x / twitter') return 'twitter';
    if (value.includes('facebook.com') || value.includes('fb.com') || value === 'facebook') return 'facebook';
    if (value.includes('linkedin.com') || value === 'linkedin') return 'linkedin';
    if (value.includes('twitch.tv') || value === 'twitch') return 'twitch';
    if (value.includes('spotify.com') || value === 'spotify') return 'spotify';
    if (value.includes('wa.me') || value.includes('whatsapp.com') || value === 'whatsapp') return 'whatsapp';
    if (value.includes('t.me') || value.includes('telegram') || value === 'telegram') return 'telegram';
    if (value.includes('discord.gg') || value.includes('discord.com') || value === 'discord') return 'discord';
    return 'web';
}

export function SocialPlatformIcon({
    platform,
    url,
    size = 14,
    className,
    style,
}: {
    platform?: string;
    url?: string;
    size?: number;
    className?: string;
    style?: React.CSSProperties;
}) {
    const resolved = detectLinkPlatform(platform || url || '');
    switch (resolved) {
        case 'instagram':
            return <IconBrandInstagram size={size} className={className} style={style} />;
        case 'tiktok':
            return <IconBrandTiktok size={size} className={className} style={style} />;
        case 'youtube':
            return <IconBrandYoutube size={size} className={className} style={style} />;
        case 'twitter':
            return <IconBrandX size={size} className={className} style={style} />;
        case 'facebook':
            return <IconBrandFacebook size={size} className={className} style={style} />;
        case 'linkedin':
            return <IconBrandLinkedin size={size} className={className} style={style} />;
        case 'twitch':
            return <IconBrandTwitch size={size} className={className} style={style} />;
        case 'spotify':
            return <IconBrandSpotify size={size} className={className} style={style} />;
        case 'whatsapp':
            return <IconBrandWhatsapp size={size} className={className} style={style} />;
        case 'telegram':
            return <IconBrandTelegram size={size} className={className} style={style} />;
        case 'discord':
            return <IconBrandDiscord size={size} className={className} style={style} />;
        default:
            return <IconWorld size={size} className={className} style={style} />;
    }
}
