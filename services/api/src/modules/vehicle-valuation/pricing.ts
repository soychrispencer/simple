import { asString } from '../shared/index.js';

// Vehicle pricing utilities
export function detectVehiclePriceCurrency(value: unknown, fallback?: unknown): 'CLP' | 'USD' {
    const fallbackValue = asString(fallback).trim().toUpperCase();
    if (fallbackValue === 'USD') return 'USD';
    const raw = asString(value).trim().toUpperCase();
    if (raw.includes('USD') || raw.includes('US$')) return 'USD';
    return 'CLP';
}

export function conditionAdjustmentFactor(raw: unknown): number {
    const value = asString(raw).toLowerCase();
    if (!value) return 1;
    if (value.includes('nuevo')) return 1.08;
    if (value.includes('demo')) return 1.05;
    if (value.includes('seminuevo') || value.includes('certific')) return 1.04;
    if (value.includes('usado')) return 1;
    if (value.includes('restaur')) return 0.97;
    if (value.includes('sinies')) return 0.82;
    if (value.includes('repar')) return 0.75;
    if (value.includes('repuesto')) return 0.65;
    if (value.includes('classic') || value.includes('clasico')) return 1.02;
    return 1;
}
