import { API_BASE } from '@simple/config';
import type {
    PropertyValuationEstimate,
    PropertyValuationRequest,
    VehicleValuationEstimate,
    VehicleValuationRequest,
} from '@simple/types';

type ValuationResponse<TEstimate> = {
    ok: boolean;
    /** `null` cuando no hay suficientes avisos reales para comparar; `message` lo explica. */
    estimate?: TEstimate | null;
    message?: string;
    error?: string;
};

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
    try {
        const response = await fetch(`${API_BASE}${path}`, {
            credentials: 'include',
            headers: {
                'Content-Type': 'application/json',
                ...(init?.headers ?? {}),
            },
            ...init,
        });
        const data = await response.json().catch(() => null);
        return data || { ok: false, error: 'Respuesta invalida del servidor.' };
    } catch {
        return { ok: false, error: 'No pudimos conectar. Revisa tu internet e inténtalo de nuevo.' } as T;
    }
}

export async function estimatePropertyValue(request: PropertyValuationRequest): Promise<ValuationResponse<PropertyValuationEstimate>> {
    return apiRequest<ValuationResponse<PropertyValuationEstimate>>('/api/public/valuations/properties/estimate', {
        method: 'POST',
        body: JSON.stringify(request),
    });
}

export async function estimateVehicleValue(request: VehicleValuationRequest): Promise<ValuationResponse<VehicleValuationEstimate>> {
    return apiRequest<ValuationResponse<VehicleValuationEstimate>>('/api/public/valuations/vehicles/estimate', {
        method: 'POST',
        body: JSON.stringify(request),
    });
}

/** Las estimaciones anteriores a la v4 usaban referencias que no eran reales: no se vuelven a mostrar. */
export function keepRealEstimate(estimate: PropertyValuationEstimate | null | undefined): PropertyValuationEstimate | null {
    return estimate?.engineVersion === 'v4' ? estimate : null;
}
