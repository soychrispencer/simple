import { afterEach, describe, expect, it } from 'vitest';
import { configurePropertyValuationEstimate, estimatePropertyValuation } from './property-estimate.js';

const REQUEST = {
    operationType: 'sale' as const,
    propertyType: 'departamento',
    regionId: 'rm',
    communeId: 'providencia',
    neighborhood: null,
    addressLine1: null,
    areaM2: 80,
    builtAreaM2: null,
    bedrooms: 2,
    bathrooms: 1,
    parkingSpaces: 0,
    storageUnits: 0,
    yearBuilt: 2015,
    condition: null,
};

function listing(id: number, status = 'active') {
    return {
        id: `aviso-${id}`,
        vertical: 'propiedades',
        section: 'sale',
        status,
        title: `Departamento ${id}`,
        price: 'UF 4.000',
        href: `/propiedad/${id}`,
        locationData: { regionId: 'rm', communeId: 'providencia' },
        rawData: { basic: { propertyType: 'Departamento', totalArea: '80' } },
        updatedAt: Date.now(),
    };
}

describe('estimatePropertyValuation', () => {
    afterEach(() => configurePropertyValuationEstimate({ getInternalListings: () => [] }));

    it('no inventa un precio cuando faltan avisos reales', () => {
        expect(estimatePropertyValuation(REQUEST)).toBeNull();
        configurePropertyValuationEstimate({ getInternalListings: () => [listing(1), listing(2)] });
        expect(estimatePropertyValuation(REQUEST)).toBeNull();
    });

    it('no cuenta los borradores ni los avisos pausados', () => {
        configurePropertyValuationEstimate({ getInternalListings: () => [listing(1), listing(2), listing(3, 'draft'), listing(4, 'paused')] });
        expect(estimatePropertyValuation(REQUEST)).toBeNull();
    });

    it('estima con los avisos publicados', () => {
        configurePropertyValuationEstimate({ getInternalListings: () => [listing(1), listing(2), listing(3)] });
        const result = estimatePropertyValuation(REQUEST);
        expect(result).toMatchObject({ engineVersion: 'v4', currency: 'UF', estimatedPrice: 4000, comparablesUsed: 3 });
        expect(result?.sourceBreakdown.map((item) => item.source)).toEqual(['simple_internal']);
    });
});
