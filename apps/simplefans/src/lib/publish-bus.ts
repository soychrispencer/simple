'use client';

export type CreatorQuickProfile = {
    id: string;
    handle: string;
    displayName: string;
    avatarUrl?: string | null;
    studioRole?: string;
};

export const OPEN_PUBLISH_EVENT = 'simplefans:open-publish';
export const POST_CREATED_EVENT = 'simplefans:post-created';
export const CREATOR_STATE_EVENT = 'simplefans:creator-state';

let cachedCreatorProfile: CreatorQuickProfile | null = null;

export function setCachedCreatorProfile(profile: CreatorQuickProfile | null) {
    cachedCreatorProfile = profile;
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(CREATOR_STATE_EVENT, { detail: profile }));
    }
}

export function getCachedCreatorProfile(): CreatorQuickProfile | null {
    return cachedCreatorProfile;
}

export function openPublishModal(detail?: { profileId?: string }) {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent(OPEN_PUBLISH_EVENT, { detail: detail ?? {} }));
}

export function notifyPostPublished() {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent(POST_CREATED_EVENT));
}
