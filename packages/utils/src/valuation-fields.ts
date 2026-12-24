
export type ValuationSupplementField = {
    id: string;
    label: string;
    required: boolean;
    kind: 'number' | 'text' | 'select';
    placeholder?: string;
    hint?: string;
    options?: Array<{ value: string; label: string }>;
};

export const PROPERTY_TYPE_OPTIONS = [
    'Departamento',
    'Casa',
    'Oficina',
    'Local comercial',
    'Bodega',
    'Terreno',
    'Parcela',
].map((value) => ({ value, label: value }));

export type PropertyValuationContext = {
    operationType?: 'sale' | 'rent' | 'project';
    propertyType?: string;
    regionId?: string;
    communeId?: string;
    addressLine1?: string;
    totalArea?: string | number | null;
    usableArea?: string | number | null;
    rooms?: string | number | null;
    bathrooms?: string | number | null;
    condition?: string | null;
    parkingSpaces?: string | number | null;
    propertyAge?: string | number | null;
};

export type VehicleValuationContext = {
    operationType?: 'sale' | 'rent';
    vehicleType?: string;
    brand?: string;
    model?: string;
    year?: string | number | null;
    regionId?: string;
    communeId?: string;
    addressLine1?: string;
    mileageKm?: string | number | null;
    condition?: string | null;
    fuelType?: string | null;
    transmission?: string | null;
};

