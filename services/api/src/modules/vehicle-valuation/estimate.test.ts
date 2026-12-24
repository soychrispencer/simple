import { afterEach, describe, expect, it } from 'vitest';
import { configureVehicleValuationEstimate, estimateVehicleValuation } from './estimate.js';

const REQUEST = {
    operationType: 'sale' as const,
    vehicleType: 'car',
    brand: 'toyota',
    model: 'rav4',
    version: null,
    year: 2022,
    mileageKm: 40_000,
    condition: null,
    fuelType: null,
    transmission: null,
    traction: null,
    bodyType: null,
    regionId: 'rm',
    communeId: 'las-condes',
    addressLine1: null,
};

function listing(id: number, modelId = 'rav4', status = 'active') {
    return {
        id: `aviso-${id}`,
        vertical: 'autos',
        section: 'sale',
        status,
        title: `Toyota ${modelId}`,
        price: '$20.000.000',
        href: `/vehiculo/${id}`,
        locationData: { regionId: 'rm', communeId: 'las-condes' },
        rawData: { setup: { vehicleType: 'car' }, basic: { brandId: 'toyota', modelId, year: '2022', mileage: '40000' } },
        updatedAt: Date.now(),
    };
}

describe('estimateVehicleValuation', () => {
    afterEach(() => configureVehicleValuationEstimate({ getInternalListings: () => [] }));

    it('no inventa un precio cuando faltan avisos reales del mismo modelo', () => {
        expect(estimateVehicleValuation(REQUEST)).toBeNull();
        configureVehicleValuationEstimate({ getInternalListings: () => [listing(1), listing(2), listing(3, 'yaris'), listing(4, 'rav4', 'draft')] });
        expect(estimateVehicleValuation(REQUEST)).toBeNull();
    });

    it('estima con los avisos publicados del mismo modelo', () => {
        configureVehicleValuationEstimate({ getInternalListings: () => [listing(1), listing(2), listing(3)] });
        expect(estimateVehicleValuation(REQUEST)).toMatchObject({ engineVersion: 'v4', estimatedPrice: 20_000_000, comparablesUsed: 3 });
    });
});
