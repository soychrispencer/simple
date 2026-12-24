import type { z } from 'zod';
import type {
    GeoPoint,
    ValuationComparable,
    ValuationConfidenceBreakdown,
    ValuationSourceBreakdown,
} from '@simple/types';
import { asString, asObject } from '../shared/helpers.js';
type InternalListingForValuation = {
    id: string;
    vertical: string;
    section: string;
    status: string;
    title: string;
    price: string;
    location?: string;
    locationData?: unknown;
    href: string;
    rawData?: unknown;
    updatedAt: number;
};
import {
    geocodeListingLocation,
    makeGeoPoint,
    normalizeListingLocation,
} from '../listings/location.js';
import { MIN_COMPARABLES } from './partner-feeds.js';
import { getValuationFeedRecords } from './property-feeds.js';
import { daysSince, haversineDistanceKm } from './geo.js';
import { detectPriceCurrency, parseMoneyAmount } from './money.js';
import { propertyValuationRequestSchema } from './schemas.js';

export { propertyValuationRequestSchema } from './schemas.js';

let internalListingsSource: () => Iterable<InternalListingForValuation> = () => [];

export function configurePropertyValuationEstimate(deps: {
    getInternalListings: () => Iterable<InternalListingForValuation>;
}): void {
    internalListingsSource = deps.getInternalListings;
}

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

function isResidentialPropertyType(propertyType: string): boolean {
    return propertyType === 'departamento' || propertyType === 'casa';
}

function resolveEffectiveAreaM2(input: z.infer<typeof propertyValuationRequestSchema>, propertyType: string): number {
    if (isResidentialPropertyType(propertyType) && input.builtAreaM2 != null && input.builtAreaM2 > 0) {
        return 0.65 * input.builtAreaM2 + 0.35 * input.areaM2;
    }
    return input.areaM2;
}

function extractPropertyComparable(
    record: InternalListingForValuation,
    operationType: 'sale' | 'rent',
    targetGeoPoint?: GeoPoint,
): ValuationComparable | null {
    if (record.vertical !== 'propiedades') return null;
    // Solo avisos publicados: un borrador no es un precio de mercado.
    if (record.section !== operationType || record.status !== 'active') return null;

    const payload = asObject(record.rawData);
    const basic = asObject(payload.basic);
    const location = normalizeListingLocation(record.locationData ?? payload.location);
    const areaM2 = parseNumberFromString(basic.totalArea) ?? parseNumberFromString(basic.surface);
    const price = parseMoneyAmount(record.price);
    if (price == null || areaM2 == null || areaM2 <= 0) return null;

    return {
        source: 'simple_internal',
        externalId: record.id,
        title: record.title,
        price,
        currency: detectPriceCurrency(record.price),
        operationType,
        propertyType: normalizePropertyType(basic.propertyType || basic.type || record.title),
        regionId: location?.regionId ?? null,
        communeId: location?.communeId ?? null,
        addressLabel: location?.publicLabel || record.location || null,
        distanceKm: targetGeoPoint && location ? haversineDistanceKm(targetGeoPoint, location.geoPoint) : null,
        bedrooms: parseNumberFromString(basic.rooms),
        bathrooms: parseNumberFromString(basic.bathrooms),
        areaM2,
        publishedAt: record.updatedAt,
        url: record.href,
    };
}

function comparableSortScore(
    item: ValuationComparable,
    effectiveAreaM2: number,
    distancePenaltyMultiplier = 3,
): number {
    const areaA = item.areaM2 ?? effectiveAreaM2;
    const distanceA = item.distanceKm ?? 999;
    return Math.abs(areaA - effectiveAreaM2) + distanceA * distancePenaltyMultiplier;
}

function weightedMedian(values: Array<{ value: number; weight: number }>): number | null {
    if (values.length === 0) return null;
    const sorted = [...values].sort((a, b) => a.value - b.value);
    const totalWeight = sorted.reduce((sum, item) => sum + item.weight, 0);
    if (totalWeight <= 0) return sorted[Math.floor(sorted.length / 2)].value;

    let accumulated = 0;
    for (const item of sorted) {
        accumulated += item.weight;
        if (accumulated >= totalWeight / 2) return item.value;
    }
    return sorted[sorted.length - 1].value;
}

/** Devuelve `null` si no hay suficientes avisos reales para comparar. */
export function estimatePropertyValuation(input: z.infer<typeof propertyValuationRequestSchema>) {
    const propertyType = normalizePropertyType(input.propertyType);
    const operationType = input.operationType;
    const targetCurrency = operationType === 'sale' ? 'UF' : 'CLP';
    const effectiveAreaM2 = resolveEffectiveAreaM2(input, propertyType);
    const targetLocation = geocodeListingLocation({
        sourceMode: 'custom',
        sourceAddressId: null,
        countryCode: 'CL',
        regionId: input.regionId,
        regionName: null,
        communeId: input.communeId,
        communeName: null,
        neighborhood: input.neighborhood,
        addressLine1: input.addressLine1,
        addressLine2: null,
        postalCode: null,
        geoPoint: makeGeoPoint(null, null, 'none'),
        visibilityMode: 'exact',
        publicMapEnabled: true,
        publicGeoPoint: makeGeoPoint(null, null, 'none'),
        publicLabel: '',
    });

    const allInternalComparables = Array.from(internalListingsSource())
        .map((record) => extractPropertyComparable(record, operationType, targetLocation.geoPoint))
        .filter((item): item is ValuationComparable => Boolean(item))
        .filter((item) => item.currency === targetCurrency)
        .filter((item) => item.propertyType === propertyType)
        .filter((item) => item.regionId === input.regionId);

    const communeInternalComparables = allInternalComparables
        .filter((item) => item.communeId === input.communeId);

    const allFeedComparables = getValuationFeedRecords()
        .filter((record) => record.operationType === operationType)
        .filter((record) => record.currency === targetCurrency)
        .filter((record) => record.propertyType === propertyType)
        .filter((record) => record.regionId === input.regionId)
        .map((record) => {
            const feedLocation = geocodeListingLocation({
                sourceMode: 'custom',
                sourceAddressId: null,
                countryCode: 'CL',
                regionId: record.regionId,
                regionName: null,
                communeId: record.communeId,
                communeName: null,
                neighborhood: record.neighborhood,
                addressLine1: record.addressLabel,
                addressLine2: null,
                postalCode: null,
                geoPoint: makeGeoPoint(null, null, 'none'),
                visibilityMode: 'exact',
                publicMapEnabled: true,
                publicGeoPoint: makeGeoPoint(null, null, 'none'),
                publicLabel: record.addressLabel || '',
            });

            return {
                source: record.source,
                externalId: record.id,
                title: record.title,
                price: record.price,
                currency: record.currency,
                operationType: record.operationType,
                propertyType: record.propertyType,
                regionId: record.regionId,
                communeId: record.communeId,
                addressLabel: record.addressLabel,
                distanceKm: haversineDistanceKm(targetLocation.geoPoint, feedLocation.geoPoint),
                bedrooms: record.bedrooms,
                bathrooms: record.bathrooms,
                areaM2: record.areaM2,
                publishedAt: record.publishedAt,
                url: record.url,
            } satisfies ValuationComparable;
        });

    let comparables = [
        ...communeInternalComparables,
        ...allFeedComparables.filter((item) => item.communeId === input.communeId),
    ];
    let usedRegionalFallback = false;

    if (comparables.length < MIN_COMPARABLES) {
        const regionalInternalComparables = allInternalComparables
            .filter((item) => item.communeId !== input.communeId);
        const regionalFeedComparables = allFeedComparables
            .filter((item) => item.communeId !== input.communeId);

        if (regionalInternalComparables.length > 0 || regionalFeedComparables.length > 0) {
            usedRegionalFallback = true;
            comparables = [...comparables, ...regionalInternalComparables, ...regionalFeedComparables];
        }
    }

    comparables = comparables
        .sort((a, b) => {
            const scoreA = comparableSortScore(a, effectiveAreaM2, usedRegionalFallback ? 5 : 3);
            const scoreB = comparableSortScore(b, effectiveAreaM2, usedRegionalFallback ? 5 : 3);
            return scoreA - scoreB;
        })
        .slice(0, 10);

    const weightedPricePerM2 = comparables
        .map((item) => {
            if (!item.areaM2 || item.areaM2 <= 0) return null;
            const pricePerM2 = item.price / item.areaM2;
            const areaSimilarity = 1 / (1 + Math.abs(item.areaM2 - effectiveAreaM2) / Math.max(effectiveAreaM2, 1));
            const recencyDays = daysSince(item.publishedAt) ?? 90;
            const recencyWeight = 1 / (1 + recencyDays / 30);
            return {
                value: pricePerM2,
                weight: areaSimilarity * recencyWeight,
            };
        })
        .filter((value): value is { value: number; weight: number } => value != null && Number.isFinite(value.value));

    const medianComparablePricePerM2 = weightedMedian(weightedPricePerM2);
    if (weightedPricePerM2.length < MIN_COMPARABLES || medianComparablePricePerM2 == null) return null;

    let adjustmentFactor = 1;
    if ((input.parkingSpaces ?? 0) > 0) adjustmentFactor += 0.03;
    if ((input.storageUnits ?? 0) > 0) adjustmentFactor += 0.015;
    if ((input.bathrooms ?? 0) >= 2) adjustmentFactor += 0.02;
    if ((input.bedrooms ?? 0) >= 3) adjustmentFactor += 0.02;
    if (input.yearBuilt != null && input.yearBuilt >= 2018) adjustmentFactor += 0.04;
    if (asString(input.condition).toLowerCase().includes('remodel')) adjustmentFactor += 0.03;

    const estimatedPricePerM2 = medianComparablePricePerM2 * adjustmentFactor;
    const estimatedPrice = estimatedPricePerM2 * effectiveAreaM2;
    const variance = usedRegionalFallback ? 0.14 : 0.09;
    const sourceCounts = new Map<string, number>();
    for (const comparable of comparables) {
        sourceCounts.set(comparable.source, (sourceCounts.get(comparable.source) ?? 0) + 1);
    }
    const totalComparables = comparables.length;
    const sourceBreakdown: ValuationSourceBreakdown[] = Array.from(sourceCounts.entries()).map(([source, count]) => ({
        source,
        comparables: count,
        weight: Math.round((count / totalComparables) * 100) / 100,
        freshnessDays: Math.min(
            ...comparables
                .filter((item) => item.source === source)
                .map((item) => daysSince(item.publishedAt) ?? 999)
        ),
    }));
    const dataCoverageScore = Math.min(100, comparables.length * 12 + sourceBreakdown.length * 8);
    const locationAccuracyScore = usedRegionalFallback
        ? (targetLocation.geoPoint.precision === 'exact' ? 72 : targetLocation.geoPoint.precision === 'approximate' ? 58 : 38)
        : (targetLocation.geoPoint.precision === 'exact' ? 90 : targetLocation.geoPoint.precision === 'approximate' ? 70 : 45);
    const similarityScore = Math.min(100, 45 + weightedPricePerM2.length * 7 + ((input.bedrooms ?? 0) > 0 ? 8 : 0) + ((input.bathrooms ?? 0) > 0 ? 8 : 0));
    const recencyScore = Math.max(
        30,
        100 - Math.round(
            (comparables.reduce((sum, item) => sum + (daysSince(item.publishedAt) ?? 90), 0) / (comparables.length)) * 0.7
        )
    );
    const confidenceBreakdown: ValuationConfidenceBreakdown = {
        dataCoverage: Math.min(100, dataCoverageScore),
        locationAccuracy: Math.min(100, locationAccuracyScore),
        similarity: Math.min(100, similarityScore),
        recency: Math.min(100, recencyScore),
    };
    const confidenceScore = Math.max(
        35,
        Math.min(
            92,
            Math.round((confidenceBreakdown.dataCoverage + confidenceBreakdown.locationAccuracy + confidenceBreakdown.similarity + confidenceBreakdown.recency) / 4)
        )
    );
    const notes = [
        usedRegionalFallback
            ? `Se consideraron ${comparables.length} avisos; parte viene de otras comunas de la misma región porque hay pocos en la tuya.`
            : `Se consideraron ${comparables.length} avisos publicados en la misma comuna.`,
        operationType === 'sale'
            ? 'La estimación de venta se expresa en UF para mantener consistencia con publicaciones residenciales.'
            : 'La estimación de arriendo se expresa en CLP mensuales.',
        isResidentialPropertyType(propertyType) && input.builtAreaM2 != null
            ? 'Para residencial se ponderó superficie útil y total al calcular el valor por m².'
            : null,
        'La confianza mejora con la dirección exacta y con más avisos parecidos en la zona.',
        'Son precios publicados, no de cierre. No reemplaza una tasación profesional.',
    ].filter((note): note is string => Boolean(note));

    return {
        engineVersion: 'v4',
        currency: targetCurrency,
        minPrice: Math.round(estimatedPrice * (1 - variance)),
        estimatedPrice: Math.round(estimatedPrice),
        maxPrice: Math.round(estimatedPrice * (1 + variance)),
        estimatedPricePerM2: Math.round(estimatedPricePerM2 * 100) / 100,
        confidenceScore,
        confidenceBreakdown,
        comparablesUsed: comparables.length,
        comparables,
        sourceBreakdown,
        notes,
    };
}
