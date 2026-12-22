import { z } from 'zod';

/**
 * API de OpenFactura (Haulmer) para documentos tributarios chilenos.
 * Referencia: https://docsapi-openfactura.haulmer.com. Límite: 3 consultas por segundo y 100 por minuto.
 */
const BASE = { live: 'https://api.haulmer.com', test: 'https://dev-api.haulmer.com' } as const;
const TIMEOUT_MS = 25_000;

export type OpenFacturaAuth = { apiKey: string; testMode: boolean };

export type OpenFacturaOrganization = {
    rut: string;
    legalName: string;
    activity: string;
    activityCode: number;
    address: string;
    commune: string;
    branchCode: string | null;
};

export type OpenFacturaSiiStatus = 'pending' | 'accepted' | 'rejected';

/**
 * `definitive`: el proveedor respondió que NO emitió. Si es falso (sin respuesta,
 * caída), el documento pudo quedar emitido y solo se repite con la misma clave.
 */
export class OpenFacturaError extends Error {
    constructor(message: string, readonly status: number, readonly code: string | null, readonly definitive: boolean) {
        super(message);
        this.name = 'OpenFacturaError';
    }
}

export interface OpenFacturaGateway {
    getOrganization(auth: OpenFacturaAuth): Promise<OpenFacturaOrganization>;
    /** Folios disponibles por tipo de documento. */
    getFolios(auth: OpenFacturaAuth): Promise<Map<number, number>>;
    /** Repetir con la misma clave dentro de 24 horas nunca emite dos veces. */
    issue(auth: OpenFacturaAuth, dte: Record<string, unknown>, idempotencyKey: string): Promise<{ token: string; folio: number }>;
    getSiiStatus(auth: OpenFacturaAuth, token: string): Promise<OpenFacturaSiiStatus>;
    getPdf(auth: OpenFacturaAuth, token: string): Promise<Buffer>;
}

/** El proveedor manda números como texto en algunas respuestas. */
const organizationSchema = z.object({
    rut: z.string().min(3),
    razonSocial: z.string().min(1),
    direccion: z.string().nullish(),
    comuna: z.string().nullish(),
    cdgSIISucur: z.union([z.string(), z.number()]).nullish(),
    glosaDescriptiva: z.string().nullish(),
    actividades: z.array(z.object({
        giro: z.string().nullish(),
        codigoActividadEconomica: z.coerce.number().int(),
        actividadPrincipal: z.boolean().nullish(),
    })).default([]),
});

const errorSchema = z.object({
    message: z.string().optional(),
    error: z.object({
        message: z.string().optional(),
        code: z.string().optional(),
        token: z.string().optional(),
        details: z.array(z.object({ field: z.string().optional(), issue: z.string().optional() })).nullish().catch(null),
    }).optional(),
});

/** Fallas del proveedor o del SII que se resuelven esperando, aunque respondan 4xx. */
const TEMPORARY_CODES = new Set(['OF-13', 'OF-21', 'OF-22', 'OF-31']);

async function request(auth: OpenFacturaAuth, method: 'GET' | 'POST', path: string, body?: unknown, idempotencyKey?: string): Promise<{ status: number; json: unknown }> {
    let response: Response;
    try {
        response = await fetch(`${auth.testMode ? BASE.test : BASE.live}/v2/dte/${path}`, {
            method,
            headers: {
                apikey: auth.apiKey,
                Accept: 'application/json',
                ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
                ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
            },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
    } catch (error) {
        throw new OpenFacturaError(error instanceof Error ? error.message : 'Sin respuesta', 0, null, false);
    }
    const json: unknown = await response.json().catch(() => null);
    if (response.ok && json !== null && !(typeof json === 'object' && 'error' in json)) return { status: response.status, json };
    const parsed = errorSchema.safeParse(json);
    const detail = parsed.success ? parsed.data : {};
    const code = detail.error?.code ?? null;
    if (code === 'OF-06' && detail.error?.token) return { status: response.status, json: { TOKEN: detail.error.token } };
    const issues = (detail.error?.details ?? []).map((item) => [item.field, item.issue].filter(Boolean).join(': ')).filter(Boolean);
    const message = [detail.error?.message ?? detail.message ?? `Error ${response.status}`, ...issues.slice(0, 3)].join(' · ');
    const definitive = response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429 && !TEMPORARY_CODES.has(code ?? '');
    throw new OpenFacturaError(message, response.status, code, definitive);
}

const folioSchema = z.object({ TOKEN: z.string().min(8), FOLIO: z.coerce.number().int().positive().optional() });

export const openFacturaGateway: OpenFacturaGateway = {
    async getOrganization(auth) {
        const { json } = await request(auth, 'GET', 'organization');
        const org = organizationSchema.parse(json);
        const activity = org.actividades.find((item) => item.actividadPrincipal) ?? org.actividades[0];
        return {
            rut: org.rut,
            legalName: org.razonSocial,
            activity: activity?.giro || org.glosaDescriptiva || '',
            activityCode: activity?.codigoActividadEconomica ?? 0,
            address: org.direccion ?? '',
            commune: org.comuna ?? '',
            branchCode: org.cdgSIISucur ? String(org.cdgSIISucur) : null,
        };
    },
    async getFolios(auth) {
        const { json } = await request(auth, 'GET', 'organization/document');
        const parsed = z.object({ documentos: z.array(z.object({ dte: z.coerce.number(), disponibles: z.coerce.number() })) }).parse(json);
        return new Map(parsed.documentos.map((item) => [item.dte, item.disponibles]));
    },
    async issue(auth, dte, idempotencyKey) {
        const { json } = await request(auth, 'POST', 'document', { response: ['FOLIO', '80MM'], dte }, idempotencyKey);
        const issued = folioSchema.safeParse(json);
        // Respondió bien pero no se entiende: pudo emitir, así que no se da por fallado.
        if (!issued.success) throw new OpenFacturaError('Respuesta inesperada al emitir', 200, null, false);
        if (issued.data.FOLIO) return { token: issued.data.TOKEN, folio: issued.data.FOLIO };
        const { json: found } = await request(auth, 'GET', `document/${encodeURIComponent(issued.data.TOKEN)}/json`);
        const document = z.object({ json: z.object({ Encabezado: z.object({ IdDoc: z.object({ Folio: z.coerce.number().int().positive() }) }) }) }).safeParse(found);
        if (!document.success) throw new OpenFacturaError('Emitido, pero aún sin folio', 200, null, false);
        return { token: issued.data.TOKEN, folio: document.data.json.Encabezado.IdDoc.Folio };
    },
    async getSiiStatus(auth, token) {
        const { json } = await request(auth, 'GET', `document/${encodeURIComponent(token)}/status`);
        const raw = z.object({ estado: z.string().optional(), status: z.string().optional() }).parse(json);
        const status = (raw.estado ?? raw.status ?? '').toLowerCase();
        if (status.startsWith('aceptado')) return 'accepted';
        return status.startsWith('rechazado') ? 'rejected' : 'pending';
    },
    async getPdf(auth, token) {
        const { json } = await request(auth, 'GET', `document/${encodeURIComponent(token)}/pdf`);
        return Buffer.from(z.object({ pdf: z.string().min(1) }).parse(json).pdf, 'base64');
    },
};
