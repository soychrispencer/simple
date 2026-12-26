import type {
    AccountRecord,
    AccountUserRecord,
    ActiveSubscription,
    AddressBookEntry,
    AppUser,
    BoostOrder,
    FollowRecord,
    InstagramAccountRecord,
    InstagramPublicationRecord,
    TikTokAccountRecord,
    YouTubeAccountRecord,
    ListingRecord,
    PaymentOrderRecord,
    SavedListingRecord,
} from '../../lib/domain-types.js';
import { ActiveAccountMap } from '../accounts/active-account.js';
import { createPublicProfileCache } from '../public-profile/profile-cache.js';

/** Maps en memoria — bootstrap vía `loadDataFromDB` / escrituras dual-write. */
export const usersById = new Map<string, AppUser>();
export const accountsById = new Map<string, AccountRecord>();
export const accountUsersByUserId = new Map<string, AccountUserRecord[]>();
export const defaultAccountIdByUserId = new ActiveAccountMap();
export const savedByUser = new Map<string, SavedListingRecord[]>();
export const followsByUser = new Map<string, FollowRecord[]>();
export const boostOrdersByUser = new Map<string, BoostOrder[]>();
export const listingsById = new Map<string, ListingRecord>();
export const addressBookByUser = new Map<string, AddressBookEntry[]>();
export const addressBookByAccount = new Map<string, AddressBookEntry[]>();
export const paymentOrdersByUser = new Map<string, PaymentOrderRecord[]>();
export const activeSubscriptionsByUser = new Map<string, ActiveSubscription[]>();
export const activeSubscriptionsByAccount = new Map<string, ActiveSubscription[]>();
export const instagramAccountByUserVertical = new Map<string, InstagramAccountRecord>();
export const tiktokAccountByUserVertical = new Map<string, TikTokAccountRecord>();
export const youtubeAccountByUserVertical = new Map<string, YouTubeAccountRecord>();
export const instagramPublicationsByUser = new Map<string, InstagramPublicationRecord[]>();
export const socialPublicationsByUser = new Map<string, import('../../lib/domain-types.js').SocialPublicationRecord[]>();
export const listingIdsByUser = new Map<string, string[]>();

function getOwnedPersonalAccountId(userId: string): string | null {
    for (const account of accountsById.values()) {
        if (account.isPersonal && account.ownerUserId === userId) return account.id;
    }
    return null;
}

export const {
    publicProfilesByUserVertical,
    publicProfilesByAccountVertical,
    publicProfilesByVerticalSlug,
    upsertPublicProfileCache,
    getPublicProfileRecord,
    getPublishedPublicProfileBySlug,
} = createPublicProfileCache(
    (userId) => defaultAccountIdByUserId.get(userId) ?? null,
    getOwnedPersonalAccountId,
);
