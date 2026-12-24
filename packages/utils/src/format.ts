/**
 * Utilidades de formato de fecha y moneda compartidas entre todas las apps.
 * Unifica funciones que estaban duplicadas entre apps y el API.
 */

const CLP_FORMATTER = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });

/** Formatea un monto en CLP con el número completo: $60.000 / $1.250.000 (sin abreviar en K o M). */
export function formatClp(amount: string | number | null | undefined): string {
    return CLP_FORMATTER.format(Math.round(Number(amount) || 0));
}

/**
 * Normaliza un monto CLP escrito por el usuario (ej. "150.000", "$ 35.000", "150,000")
 * o retornado por PostgreSQL numeric (ej. "150000.00") a dígitos enteros ("150000").
 * Devuelve '' si está vacío o no contiene dígitos válidos.
 */
export function parseClpDigits(raw: string | number | null | undefined): string {
    if (raw === null || raw === undefined) return '';
    if (typeof raw === 'number') {
        return Number.isFinite(raw) && raw >= 0 ? String(Math.round(raw)) : '';
    }
    const cleaned = raw.trim().replace(/\$/g, '').replace(/\s+/g, '');
    if (!cleaned) return '';
    // Formato decimal de DB o monto con 1–2 decimales (ej. "150000.00", "35000.50")
    if (/^\d+\.\d{1,2}$/.test(cleaned)) {
        const n = Number(cleaned);
        return Number.isFinite(n) && n >= 0 ? String(Math.round(n)) : '';
    }
    // Separador de miles chileno o anglosajón (ej. "150.000", "1.250.000", "150,000")
    if (/^\d{1,3}(\.\d{3})+$/.test(cleaned) || /^\d{1,3}(,\d{3})+$/.test(cleaned)) {
        return cleaned.replace(/[.,]/g, '');
    }
    // Fallback: quedarse solo con los dígitos (ej. "150.000.-", "$35.000 CLP")
    return cleaned.replace(/\D+/g, '');
}

/** Formatea dígitos CLP para mostrar dentro de un input (ej. "150000" → "150.000"). */
export function formatClpInput(raw: string | number | null | undefined): string {
    const digits = parseClpDigits(raw);
    if (!digits) return '';
    const n = Number(digits);
    if (!Number.isFinite(n) || n < 0) return '';
    return n.toLocaleString('es-CL');
}

/** Número escrito a la chilena: «$15.000.000», «UF 4.200,5», «45.000 km». Vacío o ilegible → null. */
export function parseNumberFromString(value: unknown): number | null {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value !== 'string') return null;
    // Solo el primer número del texto: en «100 m2» el 2 es parte de la unidad.
    const first = value.match(/-?\d[\d.,]*/)?.[0];
    if (!first) return null;
    const parsed = Number(first.replace(/\.(?=\d{3}(?!\d))/g, '').replace(/[.,]+$/, '').replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : null;
}

/** Precio de una publicación como número y moneda («UF 4.200,5» → 4200.5 CLF). */
export function parseListingPrice(value: string): { price: number; currency: 'CLP' | 'CLF' | 'USD' } | null {
    const price = parseNumberFromString(value);
    if (price == null || price <= 0) return null;
    return { price, currency: /\bUF\b/i.test(value) ? 'CLF' : /\bUSD\b/i.test(value) ? 'USD' : 'CLP' };
}

/** Precio de publicación con separador chileno, respetando UF, USD o CLP. */
export function formatListingPrice(price: string): string {
    const trimmed = price.trim();
    if (!trimmed) return '';

    const suffixMatch = trimmed.match(/(\s*\/\s*.+)$/i);
    const suffix = suffixMatch?.[1] ?? '';
    const core = suffix ? trimmed.slice(0, -suffix.length).trim() : trimmed;

    if (!/\d/.test(core)) return trimmed;

    if (/\s+-\s+/.test(core)) {
        return core
            .split(/\s+-\s+/)
            .map((part) => formatListingPriceCore(part))
            .join(' - ') + suffix;
    }

    return formatListingPriceCore(core) + suffix;
}

function formatListingPriceCore(value: string): string {
    const trimmed = value.trim();
    if (!trimmed) return '';

    const desdeMatch = trimmed.match(/^(desde)\s+(.+)$/i);
    if (desdeMatch) {
        return `Desde ${formatListingPriceCore(desdeMatch[2])}`;
    }

    const ufMatch = trimmed.match(/^UF\s*(.+)$/i);
    if (ufMatch) {
        const amount = formatListingAmountDigits(ufMatch[1]);
        return amount ? `UF ${amount}` : trimmed;
    }

    const usdMatch = trimmed.match(/^USD\s*(.+)$/i);
    if (usdMatch) {
        const amount = formatListingAmountDigits(usdMatch[1]);
        return amount ? `USD ${amount}` : trimmed;
    }

    const clpBody = trimmed.replace(/^\$\s*/, '').trim();
    const amount = formatListingAmountDigits(clpBody);
    if (!amount) return trimmed;
    return `$${amount}`;
}

function formatListingAmountDigits(value: string): string | null {
    return parseNumberFromString(value)?.toLocaleString('es-CL', { maximumFractionDigits: 2 }) ?? null;
}

/** Formatea una fecha corta: "lun. 3 abr." */
export function fmtDateShort(iso: string | Date, tz?: string): string {
    return new Date(iso).toLocaleDateString('es-CL', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        ...(tz ? { timeZone: tz } : {}),
    });
}

/** Formatea una fecha larga: "3 de abril de 2026" */
export function fmtDateLong(iso: string | Date, tz?: string): string {
    return new Date(iso).toLocaleDateString('es-CL', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        ...(tz ? { timeZone: tz } : {}),
    });
}

/** Formatea una fecha media: "3 abr. 2026" */
export function fmtDateMedium(iso: string | Date, tz?: string): string {
    return new Date(iso).toLocaleDateString('es-CL', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        ...(tz ? { timeZone: tz } : {}),
    });
}

/** Formatea una hora: "14:30" */
export function fmtTime(iso: string | Date, tz?: string): string {
    return new Date(iso).toLocaleTimeString('es-CL', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        ...(tz ? { timeZone: tz } : {}),
    });
}

/** Formatea una fecha con timezone: "lunes 3 de abril" */
export function fmtDateTz(iso: string | Date, tz: string): string {
    return new Date(iso).toLocaleDateString('es-CL', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: tz,
    });
}

/** Formatea fecha y hora juntas: "lun. 3 abr. a las 14:30" */
export function fmtDateTimeShort(iso: string | Date, tz?: string): string {
    const zone = tz ?? undefined;
    return `${fmtDateShort(iso, zone)} a las ${fmtTime(iso, zone)}`;
}

/** Fecha calendario (YYYY-MM-DD) en la zona indicada — para eventos sin timestamp UTC. */
export function fmtCalendarDateYmd(ymd: string, tz: string): string {
    const trimmed = ymd.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        return new Date(`${trimmed}T12:00:00Z`).toLocaleDateString('es-CL', {
            weekday: 'short',
            day: '2-digit',
            month: 'short',
            timeZone: tz,
        });
    }
    return fmtDateShort(trimmed, tz);
}

/** Etiqueta de «hoy» en la zona del usuario: "miércoles 27 de mayo" */
export function fmtTodayLabel(tz?: string): string {
    return new Date().toLocaleDateString('es-CL', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        ...(tz ? { timeZone: tz } : {}),
    });
}

/** Formatea fecha completa con timezone: "lunes 3 de abril a las 14:30" */
export function fmtDateTimeLong(iso: string | Date, tz: string): string {
    return `${fmtDateTz(iso, tz)} a las ${fmtTime(iso, tz)}`;
}

/** Tiempo transcurrido corto: «Hace 5 min», «Hace 3 h», «Hace 2 d». */
export function fmtTimeAgo(timestamp: number, now = Date.now()): string {
    const minutes = Math.max(1, Math.floor((now - timestamp) / 60_000));
    if (minutes < 60) return `Hace ${minutes} min`;
    const hours = Math.floor(minutes / 60);
    return hours < 24 ? `Hace ${hours} h` : `Hace ${Math.floor(hours / 24)} d`;
}

/** Alias para compatibilidad con el frontend */
export { fmtDateMedium as formatDate, formatClp as formatCurrency };