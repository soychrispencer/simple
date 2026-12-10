import { formatRut, validateRut } from '@simple/utils';
import { phoneKey } from './client-advance-payment.js';

/** Una fila tal como viene del archivo (Encuadrado u otra planilla con las mismas columnas). */
export type ClientImportRow = {
    name?: unknown;
    lastName?: unknown;
    rut?: unknown;
    email?: unknown;
    phone?: unknown;
    birthDate?: unknown;
    address?: unknown;
    city?: unknown;
    debt?: unknown;
};

export type ClientImportValues = {
    firstName: string;
    lastName: string | null;
    email: string | null;
    phone: string | null;
    rut: string | null;
    dateOfBirth: string | null;
    address: string | null;
    city: string | null;
    internalNotes: string | null;
};

export const CLIENT_IMPORT_MAX_ROWS = 3000;

function text(value: unknown, max: number): string {
    if (typeof value === 'number' && Number.isFinite(value)) return String(value).slice(0, max);
    return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

/** «gustavo rosales» → «Gustavo Rosales». Respeta los nombres que ya vienen con mayúsculas. */
function tidyName(value: string): string {
    if (value !== value.toLowerCase() && value !== value.toUpperCase()) return value;
    return value.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_m, sep: string, ch: string) => sep + ch.toUpperCase());
}

function splitName(full: string): { firstName: string; lastName: string | null } {
    const parts = tidyName(full).split(' ').filter(Boolean);
    if (parts.length <= 1) return { firstName: parts[0] ?? '', lastName: null };
    // Encuadrado guarda el nombre completo en una columna: el primer nombre va aparte, el resto como apellidos.
    return { firstName: parts[0]!.slice(0, 100), lastName: parts.slice(1).join(' ').slice(0, 100) };
}

function normalizeRut(value: string): string | null {
    if (!value) return null;
    const formatted = formatRut(value).toUpperCase();
    return validateRut(formatted) ? formatted : null;
}

function normalizeEmail(value: string): string | null {
    const email = value.toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email.slice(0, 255) : null;
}

/** Celulares chilenos de 9 dígitos quedan como +569XXXXXXXX; otros números se guardan como vienen. */
function normalizePhone(value: string): string | null {
    const digits = value.replace(/\D/g, '');
    if (!digits) return null;
    if (digits.length === 9 && digits.startsWith('9')) return `+56${digits}`;
    if (digits.length === 11 && digits.startsWith('569')) return `+${digits}`;
    if (digits.length === 8) return `+569${digits}`;
    return value.slice(0, 30);
}

/** Acepta D-M-A (como lo exporta Encuadrado), D/M/A, A-M-D o una fecha de Excel (número de serie). */
export function normalizeBirthDate(value: unknown): string | null {
    if (typeof value === 'number' && value > 0 && value < 80000) {
        const date = new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 86_400_000);
        return date.toISOString().slice(0, 10);
    }
    const raw = text(value, 20);
    if (!raw) return null;
    let y: number, m: number, d: number;
    let match = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (match) { d = Number(match[1]); m = Number(match[2]); y = Number(match[3]); }
    else if ((match = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) { y = Number(match[1]); m = Number(match[2]); d = Number(match[3]); }
    else return null;
    const date = new Date(Date.UTC(y, m - 1, d));
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
    if (y < 1900 || date.getTime() > Date.now()) return null;
    return date.toISOString().slice(0, 10);
}

function normalizeDebt(value: unknown): number {
    if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
    const digits = text(value, 20).replace(/[^\d]/g, '');
    return digits ? Number(digits) : 0;
}

/** «Ñuñoa, Chile» es solo la comuna: va a Ciudad. Una dirección con calle va a Dirección. */
function splitAddress(value: string): { address: string | null; city: string | null } {
    if (!value) return { address: null, city: null };
    const commune = value.match(/^([^,\d]{2,60}),\s*Chile$/i);
    if (commune) return { address: null, city: commune[1]!.trim() };
    return { address: value.slice(0, 255), city: null };
}

const clp = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });

export function mapClientImportRow(
    row: ClientImportRow,
    sourceLabel: string,
): { ok: true; values: ClientImportValues } | { ok: false; reason: string } {
    // Si el archivo trae el apellido en su propia columna, se usa tal cual; si no, se separa del nombre completo.
    const lastNameColumn = tidyName(text(row.lastName, 100));
    const name = text(row.name, 200);
    const split = lastNameColumn ? { firstName: tidyName(name).slice(0, 100), lastName: null } : splitName(name);
    const firstName = split.firstName;
    const lastName = lastNameColumn || split.lastName;
    if (!firstName) return { ok: false, reason: 'Sin nombre' };
    const debt = normalizeDebt(row.debt);
    const place = splitAddress(text(row.address, 255));
    const address = place.address;
    const city = text(row.city, 100) || place.city;
    return {
        ok: true,
        values: {
            firstName,
            lastName,
            email: normalizeEmail(text(row.email, 255)),
            phone: normalizePhone(text(row.phone, 30)),
            rut: normalizeRut(text(row.rut, 20)),
            dateOfBirth: normalizeBirthDate(row.birthDate),
            address,
            city,
            internalNotes: debt > 0 ? `Importado desde ${sourceLabel} con deuda pendiente de ${clp.format(debt)}.` : null,
        },
    };
}

type ClientIdentity = { firstName: string; lastName: string | null; rut: string | null; email: string | null; phone: string | null };

function nameKey(values: ClientIdentity): string {
    return `${values.firstName} ${values.lastName ?? ''}`
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Claves para reconocer a la misma persona: el RUT, o el nombre junto con el correo o el celular.
 * Un correo o celular compartido (p. ej. una mamá y su hijo) no basta para darlos por repetidos.
 */
export function clientImportKeys(values: ClientIdentity): string[] {
    const keys: string[] = [];
    if (values.rut) keys.push(`rut:${values.rut.replace(/[^\dK]/gi, '').toUpperCase()}`);
    const name = nameKey(values);
    if (values.email) keys.push(`email:${name}|${values.email.trim().toLowerCase()}`);
    const phone = phoneKey(values.phone);
    if (phone) keys.push(`phone:${name}|${phone}`);
    return keys;
}

export type ClientImportPlan = {
    toCreate: ClientImportValues[];
    duplicates: number;
    invalid: Array<{ row: number; reason: string }>;
};

/** Decide qué filas crear: salta las inválidas y a quien ya está (en la agenda o repetido en el archivo). */
export function planClientImport(
    rows: ClientImportRow[],
    existing: ClientIdentity[],
    sourceLabel: string,
): ClientImportPlan {
    // Cada clave recuerda el RUT de la ficha que la tiene (o '' si no tiene RUT).
    const seen = new Map<string, Set<string>>();
    const remember = (client: ClientIdentity) => {
        const rut = client.rut ? client.rut.replace(/[^\dK]/gi, '').toUpperCase() : '';
        for (const key of clientImportKeys(client)) {
            if (!seen.has(key)) seen.set(key, new Set());
            seen.get(key)!.add(rut);
        }
    };
    for (const client of existing) remember(client);
    const plan: ClientImportPlan = { toCreate: [], duplicates: 0, invalid: [] };
    rows.forEach((row, index) => {
        const mapped = mapClientImportRow(row, sourceLabel);
        if (!mapped.ok) {
            plan.invalid.push({ row: index + 2, reason: mapped.reason });
            return;
        }
        const rut = mapped.values.rut ? mapped.values.rut.replace(/[^\dK]/gi, '').toUpperCase() : '';
        // Mismo RUT: es la misma persona. Mismo nombre y contacto: también, salvo que ambos tengan RUT distintos.
        const duplicate = clientImportKeys(mapped.values).some((key) => {
            const ruts = seen.get(key);
            if (!ruts) return false;
            if (key.startsWith('rut:')) return true;
            return !rut || ruts.has('') || ruts.has(rut);
        });
        if (duplicate) {
            plan.duplicates += 1;
            return;
        }
        remember(mapped.values);
        plan.toCreate.push(mapped.values);
    });
    return plan;
}
