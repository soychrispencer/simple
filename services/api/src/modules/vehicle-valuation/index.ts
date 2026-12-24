import { asString } from '../shared/helpers.js';
import type { VehicleValuationFeedRecord } from '../shared/types.js';
import { createPartnerFeeds } from '../valuation/partner-feeds.js';

// Utility functions
function hashString(str: string): string {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        const char = str.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash).toString(36);
}

function parseNumberFromString(value: unknown): number | null {
    if (typeof value === 'number') return value;
    if (typeof value === 'string') {
        const parsed = parseFloat(value.replace(/[^\d.,]/g, '').replace(',', '.'));
        return isNaN(parsed) ? null : parsed;
    }
    return null;
}

export function normalizeVehicleType(raw: unknown): string {
    const value = asString(raw).toLowerCase();
    if (value.includes('moto')) return 'motorcycle';
    if (value.includes('camion')) return 'truck';
    if (value.includes('bus')) return 'bus';
    if (value.includes('maquinaria')) return 'machinery';
    if (value.includes('naut')) return 'nautical';
    if (value.includes('aer')) return 'aerial';
    return value || 'car';
}

export function normalizeVehicleSlug(raw: unknown): string {
    return asString(raw)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

export function parseVehicleFeedRecord(sourceId: string, raw: unknown): VehicleValuationFeedRecord | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const item = raw as Record<string, any>;

    const operationType = asString(item.operationType).toLowerCase() === 'rent' ? 'rent' : asString(item.operationType).toLowerCase() === 'sale' ? 'sale' : null;
    const brand = normalizeVehicleSlug(item.brand ?? item.make);
    const model = normalizeVehicleSlug(item.model);
    const vehicleType = normalizeVehicleType(item.vehicleType ?? item.category ?? item.type);
    const regionId = asString(item.regionId);
    const communeId = asString(item.communeId);
    const price = typeof item.price === 'number' ? item.price : parseNumberFromString(item.price);

    if (!operationType || !brand || !model || !vehicleType || !regionId || !communeId || price == null) {
        return null;
    }

    return {
        id: asString(item.id) || `${sourceId}-${hashString(JSON.stringify(item))}`,
        source: sourceId,
        operationType,
        vehicleType,
        brand,
        model,
        version: asString(item.version) || null,
        year: typeof item.year === 'number' ? item.year : parseNumberFromString(item.year),
        mileageKm: typeof item.mileageKm === 'number' ? item.mileageKm : parseNumberFromString(item.mileageKm ?? item.kilometers ?? item.mileage),
        fuelType: asString(item.fuelType) || null,
        transmission: asString(item.transmission) || null,
        bodyType: asString(item.bodyType) || null,
        regionId,
        communeId,
        title: asString(item.title) || `${brand} ${model}`,
        price,
        currency: asString(item.currency) || 'CLP',
        publishedAt: typeof item.publishedAt === 'number' ? item.publishedAt : Date.now(),
        addressLabel: asString(item.addressLabel) || null,
        url: asString(item.url) || null,
    };
}

const vehicleFeeds = createPartnerFeeds([
    { id: 'chileautos_partner', envUrlKey: 'VEHICLE_VALUATION_FEED_CHILEAUTOS_URL' },
    { id: 'mercadolibre_vehicles_partner', envUrlKey: 'VEHICLE_VALUATION_FEED_MERCADOLIBRE_URL' },
    { id: 'yapo_partner', envUrlKey: 'VEHICLE_VALUATION_FEED_YAPO_URL' },
    { id: 'kavak_partner', envUrlKey: 'VEHICLE_VALUATION_FEED_KAVAK_URL' },
], parseVehicleFeedRecord);

export const refreshVehicleValuationFeeds = vehicleFeeds.refresh;
export const getVehicleValuationFeedRecords = vehicleFeeds.getRecords;

export * from './pricing.js';
