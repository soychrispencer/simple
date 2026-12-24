import { asString, asObject } from '../shared/helpers.js';
import type { ValuationFeedRecord } from '../shared/types.js';
import { createPartnerFeeds } from './partner-feeds.js';

function parseNumberFromString(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value !== 'string') return null;
    const normalized = value.replace(/[^\d.,-]/g, '').replace(/\./g, '').replace(',', '.');
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : null;
}

function normalizePropertyType(raw: unknown): string {
    const value = asString(raw).toLowerCase();
    if (value.includes('depto') || value.includes('departamento')) return 'departamento';
    if (value.includes('casa')) return 'casa';
    if (value.includes('oficina')) return 'oficina';
    if (value.includes('local')) return 'local';
    if (value.includes('terreno')) return 'terreno';
    if (value.includes('bodega')) return 'bodega';
    return value || 'propiedad';
}

function feedIdHash(value: string): string {
    let hash = 0;
    for (let i = 0; i < value.length; i += 1) {
        hash = ((hash << 5) - hash) + value.charCodeAt(i);
        hash |= 0;
    }
    return Math.abs(hash).toString(36);
}

function parseFeedRecord(sourceId: string, raw: unknown): ValuationFeedRecord | null {
    const item = asObject(raw);
    const operationType = asString(item.operationType).toLowerCase() === 'rent' ? 'rent' : asString(item.operationType).toLowerCase() === 'sale' ? 'sale' : null;
    const propertyType = normalizePropertyType(item.propertyType ?? item.type ?? item.category ?? '');
    const regionId = asString(item.regionId);
    const communeId = asString(item.communeId);
    const price = typeof item.price === 'number' ? item.price : parseNumberFromString(item.price);
    const areaM2 = typeof item.areaM2 === 'number' ? item.areaM2 : parseNumberFromString(item.areaM2 ?? item.surface ?? item.totalArea);
    const publishedAt = typeof item.publishedAt === 'number'
        ? item.publishedAt
        : (typeof item.updatedAt === 'number' ? item.updatedAt : Date.now());

    if (!operationType || !propertyType || !regionId || !communeId || price == null || areaM2 == null) {
        return null;
    }

    return {
        id: asString(item.id) || `${sourceId}-${feedIdHash(JSON.stringify(item))}`,
        source: sourceId,
        operationType,
        propertyType,
        regionId,
        communeId,
        neighborhood: asString(item.neighborhood) || null,
        title: asString(item.title) || `${propertyType} ${operationType}`,
        price,
        currency: asString(item.currency) || (operationType === 'sale' ? 'UF' : 'CLP'),
        areaM2,
        bedrooms: typeof item.bedrooms === 'number' ? item.bedrooms : parseNumberFromString(item.bedrooms),
        bathrooms: typeof item.bathrooms === 'number' ? item.bathrooms : parseNumberFromString(item.bathrooms),
        publishedAt,
        addressLabel: asString(item.addressLabel) || null,
        url: asString(item.url) || null,
    };
}

const propertyFeeds = createPartnerFeeds([
    { id: 'portalinmobiliario_partner', envUrlKey: 'VALUATION_FEED_PORTALINMOBILIARIO_URL' },
    { id: 'toctoc_partner', envUrlKey: 'VALUATION_FEED_TOCTOC_URL' },
    { id: 'mercadolibre_partner', envUrlKey: 'VALUATION_FEED_MERCADOLIBRE_URL' },
], parseFeedRecord);

export const refreshValuationFeeds = propertyFeeds.refresh;
export const getValuationFeedRecords = propertyFeeds.getRecords;
