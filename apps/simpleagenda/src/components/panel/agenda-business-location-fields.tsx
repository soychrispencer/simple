'use client';

import type { StructuredLocation } from '@simple/types';
import { normalizeStructuredLocation } from '@simple/utils';


export function agendaBusinessLocationFromProfile(profile: {
    countryCode?: string | null;
    regionId?: string | null;
    region?: string | null;
    localityId?: string | null;
    city?: string | null;
    operatingLocation?: {
        countryCode?: string;
        regionId?: string | null;
        regionName?: string | null;
        localityId?: string | null;
        localityName?: string | null;
    };
}): StructuredLocation {
    return normalizeStructuredLocation({
        countryCode: profile.countryCode ?? profile.operatingLocation?.countryCode ?? 'CL',
        regionId: profile.regionId ?? profile.operatingLocation?.regionId ?? null,
        regionName: profile.region ?? profile.operatingLocation?.regionName ?? null,
        localityId: profile.localityId ?? profile.operatingLocation?.localityId ?? null,
        localityName: profile.city ?? profile.operatingLocation?.localityName ?? null,
    });
}

export function agendaBusinessLocationToProfilePayload(location: StructuredLocation) {
    const normalized = normalizeStructuredLocation(location);
    return {
        countryCode: normalized.countryCode,
        regionId: normalized.regionId,
        localityId: normalized.localityId,
        region: normalized.regionName,
        city: normalized.localityName,
    };
}
