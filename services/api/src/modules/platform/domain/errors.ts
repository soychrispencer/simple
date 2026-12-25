/**
 * Modelo de errores de dominio. Toda ruta de commands responde con la misma forma:
 * `{ ok: false, error: { code, message, details? } }` y el status HTTP del código.
 */
export type DomainErrorCode =
    | 'unauthenticated'
    | 'forbidden'
    | 'not_found'
    | 'validation'
    | 'conflict'
    | 'version_conflict'
    | 'idempotency_conflict'
    | 'idempotency_in_progress'
    | 'precondition_failed'
    | 'feature_disabled'
    | 'internal';

const HTTP_STATUS: Record<DomainErrorCode, number> = {
    unauthenticated: 401,
    forbidden: 403,
    not_found: 404,
    validation: 400,
    conflict: 409,
    version_conflict: 409,
    idempotency_conflict: 422,
    idempotency_in_progress: 409,
    precondition_failed: 412,
    feature_disabled: 404,
    internal: 500,
};

export class DomainError extends Error {
    readonly code: DomainErrorCode;
    readonly details?: Record<string, unknown>;

    constructor(code: DomainErrorCode, message: string, details?: Record<string, unknown>) {
        super(message);
        this.name = 'DomainError';
        this.code = code;
        this.details = details;
    }

    get status(): number {
        return HTTP_STATUS[this.code];
    }
}

export function isDomainError(error: unknown): error is DomainError {
    return error instanceof DomainError;
}

export type DomainErrorBody = {
    ok: false;
    error: { code: DomainErrorCode; message: string; details?: Record<string, unknown> };
};

export function toDomainErrorBody(error: DomainError): DomainErrorBody {
    return {
        ok: false,
        error: {
            code: error.code,
            message: error.message,
            ...(error.details ? { details: error.details } : {}),
        },
    };
}

/** Convierte cualquier excepción en respuesta tipada; los errores inesperados no filtran detalles. */
export function resolveErrorResponse(error: unknown): { status: number; body: DomainErrorBody } {
    if (isDomainError(error)) return { status: error.status, body: toDomainErrorBody(error) };
    return {
        status: 500,
        body: { ok: false, error: { code: 'internal', message: 'Ocurrió un error inesperado. Intenta de nuevo.' } },
    };
}
