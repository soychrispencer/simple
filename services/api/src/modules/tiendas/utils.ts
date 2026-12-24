import { randomBytes } from 'node:crypto';
import type {
    TiendaCouponView,
    TiendaDeliveryMethod,
    TiendaPlanCatalogItem,
    TiendaPlanId,
    TiendaShippingConfig,
} from '@simple/types';

export class TiendaDomainError extends Error {
    readonly code: string;
    readonly status: number;

    constructor(message: string, code = 'TIENDA_DOMAIN_ERROR', status = 400) {
        super(message);
        this.name = 'TiendaDomainError';
        this.code = code;
        this.status = status;
    }
}

export const TIENDA_PLAN_CATALOG: Record<TiendaPlanId, TiendaPlanCatalogItem> = {
    free: {
        id: 'free',
        name: 'Gratis',
        description: 'Para personas que venden artículos propios o prueban su primera vitrina.',
        priceMonthlyClp: 0,
        maxActiveProducts: 10,
        maxImagesPerProduct: 5,
        variantsEnabled: false,
        couponsEnabled: false,
        csvImportEnabled: false,
        analyticsEnabled: false,
        verifiedBadgeEligible: false,
        freeBoostsPerMonth: 0,
        features: [
            'Hasta 10 productos activos',
            '5 fotos por producto',
            '0% comisión por venta',
            'Cobro directo por Mercado Pago o transferencia',
        ],
    },
    pro: {
        id: 'pro',
        name: 'Pro',
        description: 'Para emprendedores y pymes con catálogo activo, variantes y promociones.',
        priceMonthlyClp: 19990,
        maxActiveProducts: 150,
        maxImagesPerProduct: 12,
        variantsEnabled: true,
        couponsEnabled: true,
        csvImportEnabled: true,
        analyticsEnabled: true,
        verifiedBadgeEligible: true,
        freeBoostsPerMonth: 2,
        recommended: true,
        features: [
            'Hasta 150 productos activos',
            '12 fotos por producto',
            'Variantes (talla, color) y cupones de descuento',
            'Estadísticas de ventas e importación CSV',
            '2 impulsos gratis al mes',
            'Elegible para sello Tienda Verificada',
        ],
    },
    enterprise: {
        id: 'enterprise',
        name: 'Negocios',
        description: 'Para tiendas consolidadas y equipos con catálogo ilimitado.',
        priceMonthlyClp: 49990,
        maxActiveProducts: null,
        maxImagesPerProduct: 20,
        variantsEnabled: true,
        couponsEnabled: true,
        csvImportEnabled: true,
        analyticsEnabled: true,
        verifiedBadgeEligible: true,
        freeBoostsPerMonth: 10,
        features: [
            'Productos activos ilimitados',
            '20 fotos + video por producto',
            'Variantes, colecciones y cupones ilimitados',
            'Equipo multiusuario e importación masiva',
            '10 impulsos gratis al mes',
            'Prioridad de verificación y soporte',
        ],
    },
};

export function resolveTiendasAppOrigin(): string {
    return (
        process.env.TIENDAS_APP_URL?.trim()
        || process.env.MERCADO_PAGO_PUBLIC_ORIGIN_TIENDAS?.trim()
        || 'http://localhost:3009'
    ).replace(/\/$/, '');
}

export function resolveTiendasBillingWebhookUrl(): string | undefined {
    const base = (process.env.API_BASE_URL || process.env.API_PUBLIC_URL || '').trim();
    if (!base) return undefined;
    try {
        const url = new URL(
            '/api/public/tiendas/webhooks/mercadopago-billing',
            base.endsWith('/') ? base : `${base}/`,
        );
        if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') {
            return undefined;
        }
        return url.toString();
    } catch {
        return undefined;
    }
}

export function evaluateTiendaSubscriptionPayment(input: {
    expectedOrderId: string;
    expectedAmountClp: number;
    paymentStatus: string;
    paymentExternalRef: string;
    paymentTransactionAmount: number;
    paymentCurrency?: string;
}): { ok: true } | { ok: false; reason: 'NOT_APPROVED' | 'REFERENCE_MISMATCH' | 'AMOUNT_MISMATCH' | 'CURRENCY_MISMATCH' } {
    const status = (input.paymentStatus || '').trim().toLowerCase();
    if (status !== 'approved' && status !== 'authorized') {
        return { ok: false, reason: 'NOT_APPROVED' };
    }
    const ref = (input.paymentExternalRef || '').trim();
    if (ref !== input.expectedOrderId) {
        return { ok: false, reason: 'REFERENCE_MISMATCH' };
    }
    const currency = (input.paymentCurrency || 'CLP').trim().toUpperCase();
    if (currency !== 'CLP') {
        return { ok: false, reason: 'CURRENCY_MISMATCH' };
    }
    if (!Number.isFinite(input.paymentTransactionAmount) || Math.round(input.paymentTransactionAmount) < Math.round(input.expectedAmountClp)) {
        return { ok: false, reason: 'AMOUNT_MISMATCH' };
    }
    return { ok: true };
}

export function slugifyTiendaText(input: string, fallback = 'tienda'): string {
    const normalized = input
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80);
    return normalized || fallback;
}

export function generateTiendaOrderNumber(now = new Date()): string {
    const year = now.getUTCFullYear();
    // Sin letras ni números que se confundan. Con seis dígitos, dos pedidos terminaban chocando.
    const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    const randomPart = Array.from(randomBytes(8), (byte) => alphabet[byte % alphabet.length]).join('');
    return `ST-${year}-${randomPart}`;
}

export function maskTaxId(taxId?: string | null): string | null {
    const clean = (taxId ?? '').trim();
    if (!clean) return null;
    if (clean.length <= 4) return '****';
    const prefix = clean.slice(0, 2);
    const suffix = clean.slice(-2);
    return `${prefix}.***.***${suffix.startsWith('-') ? suffix : `-${suffix.slice(-1)}`}`;
}

export function calculateTiendaShippingCost(input: {
    shippingConfig: TiendaShippingConfig;
    storeRegionId?: string | null;
    storeRegionName?: string | null;
    buyerRegionId?: string | null;
    buyerRegionName?: string | null;
    subtotalAfterDiscountClp: number;
    deliveryMethod: TiendaDeliveryMethod;
}): number {
    if (input.deliveryMethod === 'pickup') {
        if (!input.shippingConfig.pickupEnabled) {
            throw new TiendaDomainError('Esta tienda no tiene habilitado el retiro presencial.', 'PICKUP_DISABLED', 400);
        }
        return 0;
    }

    if (!input.shippingConfig.shippingEnabled) {
        throw new TiendaDomainError('Esta tienda solo ofrece retiro presencial.', 'SHIPPING_DISABLED', 400);
    }

    const threshold = input.shippingConfig.freeShippingOverClp;
    if (threshold != null && threshold >= 0 && input.subtotalAfterDiscountClp >= threshold) {
        return 0;
    }

    const sameRegionById = Boolean(
        input.storeRegionId && input.buyerRegionId && input.storeRegionId.trim().toLowerCase() === input.buyerRegionId.trim().toLowerCase(),
    );
    const sameRegionByName = Boolean(
        input.storeRegionName && input.buyerRegionName && input.storeRegionName.trim().toLowerCase() === input.buyerRegionName.trim().toLowerCase(),
    );

    if (sameRegionById || sameRegionByName) {
        return Math.max(0, Math.round(input.shippingConfig.localRateClp || 0));
    }

    return Math.max(0, Math.round(input.shippingConfig.nationalRateClp || input.shippingConfig.localRateClp || 0));
}

export function calculateTiendaCouponDiscount(input: {
    coupon: Pick<TiendaCouponView, 'isActive' | 'discountType' | 'discountValue' | 'minOrderClp' | 'maxUses' | 'usedCount'> & {
        startsAt?: Date | string | null;
        endsAt?: Date | string | null;
    };
    subtotalClp: number;
    now?: Date;
}): number {
    const now = input.now ?? new Date();
    const { coupon, subtotalClp } = input;

    if (!coupon.isActive) {
        throw new TiendaDomainError('El cupón ingresado no está activo.', 'COUPON_INACTIVE', 400);
    }
    if (coupon.startsAt && new Date(coupon.startsAt) > now) {
        throw new TiendaDomainError('Este cupón aún no entra en vigencia.', 'COUPON_NOT_STARTED', 400);
    }
    if (coupon.endsAt && new Date(coupon.endsAt) < now) {
        throw new TiendaDomainError('Este cupón ya expiró.', 'COUPON_EXPIRED', 400);
    }
    if (coupon.maxUses != null && coupon.usedCount >= coupon.maxUses) {
        throw new TiendaDomainError('Este cupón alcanzó su límite máximo de usos.', 'COUPON_EXHAUSTED', 400);
    }
    if (subtotalClp < (coupon.minOrderClp || 0)) {
        throw new TiendaDomainError(
            `Este cupón requiere una compra mínima de $${(coupon.minOrderClp || 0).toLocaleString('es-CL')}.`,
            'COUPON_MIN_ORDER',
            400,
        );
    }

    if (coupon.discountType === 'percent') {
        const pct = Math.min(100, Math.max(0, coupon.discountValue));
        return Math.min(subtotalClp, Math.round((subtotalClp * pct) / 100));
    }

    return Math.min(subtotalClp, Math.max(0, Math.round(coupon.discountValue)));
}

export function evaluateTiendaPlanEntitlement(input: {
    plan: TiendaPlanCatalogItem;
    currentActiveProducts: number;
    isActivatingNewProduct: boolean;
    imagesCount: number;
    hasVariants: boolean;
}): { ok: true } | { ok: false; code: string; message: string } {
    const { plan } = input;

    if (
        input.isActivatingNewProduct
        && plan.maxActiveProducts != null
        && input.currentActiveProducts >= plan.maxActiveProducts
    ) {
        return {
            ok: false,
            code: 'PLAN_MAX_PRODUCTS_REACHED',
            message: `Tu plan ${plan.name} permite hasta ${plan.maxActiveProducts} productos activos. Mejora tu plan para publicar más sin comisiones.`,
        };
    }

    if (input.imagesCount > plan.maxImagesPerProduct) {
        return {
            ok: false,
            code: 'PLAN_MAX_IMAGES_EXCEEDED',
            message: `Tu plan ${plan.name} permite hasta ${plan.maxImagesPerProduct} fotos por producto.`,
        };
    }

    if (input.hasVariants && !plan.variantsEnabled) {
        return {
            ok: false,
            code: 'PLAN_VARIANTS_REQUIRES_PRO',
            message: 'Las variantes (talla, color, formato) están disponibles desde el Plan Pro.',
        };
    }

    return { ok: true };
}

export function parseSimpleCsvRows(csvText: string): Array<Record<string, string>> {
    const lines = csvText
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
    if (lines.length < 2) return [];

    const parseLine = (line: string): string[] => {
        const cells: string[] = [];
        let current = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i += 1) {
            const ch = line[i]!;
            if (ch === '"') {
                if (inQuotes && line[i + 1] === '"') {
                    current += '"';
                    i += 1;
                } else {
                    inQuotes = !inQuotes;
                }
            } else if ((ch === ',' || ch === ';') && !inQuotes) {
                cells.push(current.trim());
                current = '';
            } else {
                current += ch;
            }
        }
        cells.push(current.trim());
        return cells;
    };

    const headers = parseLine(lines[0]!).map((h) => h.toLowerCase().trim());
    const rows: Array<Record<string, string>> = [];
    for (let idx = 1; idx < lines.length; idx += 1) {
        const values = parseLine(lines[idx]!);
        const record: Record<string, string> = {};
        headers.forEach((header, colIdx) => {
            if (header) record[header] = values[colIdx] ?? '';
        });
        rows.push(record);
    }
    return rows;
}

export function buildChileanCourierTrackingUrl(
    courierName?: string | null,
    trackingCode?: string | null,
): string | null {
    const code = (trackingCode ?? '').trim();
    if (!code) return null;
    const courier = (courierName ?? '').trim().toLowerCase();
    const encoded = encodeURIComponent(code);

    if (courier.includes('starken')) {
        return `https://www.starken.cl/seguimiento?codigo=${encoded}`;
    }
    if (courier.includes('chilexpress')) {
        return `https://www.chilexpress.cl/Views/ChilexpressCL/Resultado-busqueda.aspx?DATA=${encoded}`;
    }
    if (courier.includes('blue')) {
        return `https://www.blue.cl/seguimiento/?n_seguimiento=${encoded}`;
    }
    if (courier.includes('correos')) {
        return `https://www.correos.cl/web/guest/seguimiento-en-linea?codigos=${encoded}`;
    }
    return null;
}

export function buildDeterministicProductAiDraft(input: {
    title: string;
    condition?: string;
    categories: Array<{ id: string; slug: string; name: string }>;
}): {
    suggestedTitle: string;
    suggestedCategoryId: string | null;
    suggestedDescription: string;
    suggestedAttributes: Record<string, string>;
} {
    const cleanTitle = input.title
        .trim()
        .replace(/\s+/g, ' ')
        .replace(/^./, (c) => c.toUpperCase());

    const lower = cleanTitle.toLowerCase();
    const keywordMap: Array<{ slug: string; words: string[] }> = [
        { slug: 'tecnologia', words: ['audifono', 'audífono', 'teclado', 'monitor', 'mouse', 'notebook', 'laptop', 'usb', 'cargador', 'bluetooth', 'gamer', 'ssd', 'tablet', 'celular'] },
        { slug: 'gourmet-y-despensa', words: ['cafe', 'café', 'grano', 'molido', 'te ', 'té ', 'chocolate', 'aceite', 'miel', 'gourmet', 'vino'] },
        { slug: 'hogar-y-deco', words: ['cafetera', 'hervidor', 'freidora', 'cuchillo', 'cocina', 'lampara', 'lámpara', 'silla', 'mesa', 'sarten', 'olla', 'deco'] },
        { slug: 'deportes-y-outdoor', words: ['zapatilla', 'trail', 'carpa', 'trekking', 'bicicleta', 'outdoor', 'pesa', 'yoga', 'camping', 'botella'] },
        { slug: 'moda-y-calzado', words: ['mochila', 'polera', 'chaqueta', 'pantalon', 'jeans', 'bolso', 'camisa', 'poleron', 'vestido'] },
        { slug: 'belleza-y-cuidado', words: ['serum', 'sérum', 'vitamina', 'crema', 'facial', 'perfume', 'secador', 'skincare', 'shampoo', 'dermo'] },
        { slug: 'herramientas', words: ['taladro', 'atornillador', 'sierra', 'herramienta', 'llave', 'alicate'] },
        { slug: 'mascotas', words: ['perro', 'gato', 'mascota', 'collar', 'arnes', 'alimento'] },
        { slug: 'infantil-y-juguetes', words: ['juguete', 'bebe', 'bebé', 'cuna', 'coche', 'lego', 'infantil'] },
    ];

    let matchedCatId: string | null = input.categories[0]?.id ?? null;
    for (const rule of keywordMap) {
        if (rule.words.some((w) => lower.includes(w))) {
            const cat = input.categories.find((c) => c.slug === rule.slug);
            if (cat) {
                matchedCatId = cat.id;
                break;
            }
        }
    }

    const condLabel =
        input.condition === 'used'
            ? 'Usado en excelente estado operativo'
            : input.condition === 'refurbished'
                ? 'Reacondicionado y revisado'
                : 'Nuevo, sellado y con garantía directa';

    const suggestedDescription = [
        `${cleanTitle} disponible con stock verificado en línea y venta directa sin comisiones de intermediación.`,
        `• Estado: ${condLabel}.`,
        '• Despacho rápido a todo Chile con seguimiento o retiro presencial sin costo coordinado directamente con nuestra vitrina.',
        '• Compra protegida con Cuenta Simple verificada y atención directa para consultas o facturación.',
    ].join('\n');

    return {
        suggestedTitle: cleanTitle,
        suggestedCategoryId: matchedCatId,
        suggestedDescription,
        suggestedAttributes: {
            Estado: condLabel,
            Garantía: input.condition === 'used' ? 'Garantía directa de funcionamiento' : 'Garantía oficial en Chile',
            Modalidad: 'Venta directa · 0% comisión',
        },
    };
}

export type ExternalCatalogParsedItem = {
    sourceFormat: 'shopify' | 'mercadolibre' | 'simple';
    title: string;
    description: string;
    originalPriceClp: number;
    adjustedPriceClp: number;
    compareAtPriceClp: number | null;
    extraNetMarginClp: number;
    stock: number;
    sku: string | null;
    condition: 'new' | 'used' | 'refurbished';
    images: string[];
    variants: Array<{
        title: string;
        options: Record<string, string>;
        priceClp: number | null;
        stock: number;
        imageUrl: string | null;
    }>;
};

function parseClpNumber(raw?: string): number {
    const clean = (raw ?? '').trim();
    if (!clean) return 0;
    // Soporta "24990.00" (Shopify decimal) y "$24.990" (formato chileno)
    if (/^\d+\.\d{1,2}$/.test(clean)) {
        return Math.max(0, Math.round(Number(clean)));
    }
    const digits = clean.replace(/[^\d]/g, '');
    return digits ? Math.max(0, Number(digits)) : 0;
}

function stripHtmlTags(html?: string): string {
    return (html ?? '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

export function parseExternalCatalogProducts(
    csvText: string,
    priceAdjustmentPct = 0,
): {
    detectedFormat: 'shopify' | 'mercadolibre' | 'simple';
    items: ExternalCatalogParsedItem[];
    errors: string[];
} {
    const rows = parseSimpleCsvRows(csvText);
    if (!rows.length) {
        return { detectedFormat: 'simple', items: [], errors: ['El archivo no contiene filas válidas.'] };
    }

    const sampleKeys = Object.keys(rows[0]!);
    const isShopify = sampleKeys.includes('handle') || sampleKeys.includes('variant price');
    const isMercadoLibre =
        !isShopify
        && (sampleKeys.some((k) => k.includes('publicaci') || k.includes('item_id') || k.includes('mla') || k.includes('mlc'))
            || (sampleKeys.some((k) => k === 'título' || k === 'titulo') && sampleKeys.some((k) => k.includes('cantidad'))));

    const detectedFormat: 'shopify' | 'mercadolibre' | 'simple' = isShopify
        ? 'shopify'
        : isMercadoLibre
            ? 'mercadolibre'
            : 'simple';

    const clampedPct = Math.max(-40, Math.min(40, priceAdjustmentPct));
    const applyPriceRule = (origClp: number, explicitCompare?: number) => {
        const adjusted = Math.max(100, Math.round(origClp * (1 + clampedPct / 100)));
        const compareAt =
            explicitCompare && explicitCompare > adjusted
                ? explicitCompare
                : adjusted < origClp
                    ? origClp
                    : null;
        // Frente a un marketplace tradicional con ~16% de comisión sobre origClp:
        const netInTraditional = Math.round(origClp * 0.84);
        const extraNetMarginClp = adjusted - netInTraditional;
        return { adjusted, compareAt, extraNetMarginClp };
    };

    const items: ExternalCatalogParsedItem[] = [];
    const errors: string[] = [];

    if (isShopify) {
        const grouped = new Map<string, Array<Record<string, string>>>();
        rows.forEach((row, idx) => {
            const handle = (row.handle || `row-${idx}`).trim();
            const list = grouped.get(handle) ?? [];
            list.push(row);
            grouped.set(handle, list);
        });

        for (const [handle, groupRows] of grouped.entries()) {
            const first = groupRows[0]!;
            const title = (first.title || handle).trim();
            const baseOrig = parseClpNumber(first['variant price'] || first.price);
            if (!title || baseOrig <= 0) {
                errors.push(`Producto "${handle}": falta título o Variant Price válido.`);
                continue;
            }
            const baseCompare = parseClpNumber(first['variant compare at price']);
            const { adjusted, compareAt, extraNetMarginClp } = applyPriceRule(baseOrig, baseCompare);
            const images = Array.from(
                new Set(
                    groupRows
                        .flatMap((r) => [r['image src'], r['variant image']])
                        .map((u) => (u ?? '').trim())
                        .filter((u) => u.startsWith('http')),
                ),
            );

            const variants: ExternalCatalogParsedItem['variants'] = [];
            if (groupRows.length > 1 || (first['option1 value'] && first['option1 value'] !== 'Default Title')) {
                for (const vr of groupRows) {
                    const opt1Name = (vr['option1 name'] || 'Opción').trim();
                    const opt1Val = (vr['option1 value'] || '').trim();
                    const opt2Name = (vr['option2 name'] || '').trim();
                    const opt2Val = (vr['option2 value'] || '').trim();
                    if (!opt1Val || opt1Val === 'Default Title') continue;
                    const options: Record<string, string> = { [opt1Name]: opt1Val };
                    if (opt2Name && opt2Val) options[opt2Name] = opt2Val;
                    const vOrig = parseClpNumber(vr['variant price']) || baseOrig;
                    const vAdj = Math.max(100, Math.round(vOrig * (1 + clampedPct / 100)));
                    const vStock = Math.max(0, Number((vr['variant inventory qty'] || '5').replace(/[^\d-]/g, '')) || 0);
                    variants.push({
                        title: opt2Val ? `${opt1Val} / ${opt2Val}` : opt1Val,
                        options,
                        priceClp: vAdj,
                        stock: vStock,
                        imageUrl: vr['variant image']?.trim() || null,
                    });
                }
            }

            const totalStock = variants.length
                ? variants.reduce((s, v) => s + v.stock, 0)
                : Math.max(1, Number((first['variant inventory qty'] || '5').replace(/[^\d]/g, '')) || 5);

            items.push({
                sourceFormat: 'shopify',
                title,
                description: stripHtmlTags(first['body (html)'] || first.description),
                originalPriceClp: baseOrig,
                adjustedPriceClp: adjusted,
                compareAtPriceClp: compareAt,
                extraNetMarginClp,
                stock: totalStock,
                sku: (first['variant sku'] || '').trim() || null,
                condition: 'new',
                images,
                variants,
            });
        }

        return { detectedFormat, items, errors };
    }

    // Mercado Libre o CSV Simple
    rows.forEach((row, idx) => {
        const title = (
            row['título']
            || row.titulo
            || row.title
            || row.nombre
            || row['nombre del producto']
            || ''
        ).trim();
        const origPrice = parseClpNumber(row.precio || row.price || row['precio clp']);
        if (!title || origPrice <= 0) {
            errors.push(`Fila ${idx + 2}: falta título o precio válido.`);
            return;
        }
        const rawStock =
            row.stock
            || row.cantidad
            || row['cantidad disponible']
            || row.unidades
            || '5';
        const stock = Math.max(0, Number(rawStock.replace(/[^\d]/g, '')) || 1);
        const condRaw = (row['condición'] || row.condicion || row.condition || 'new').toLowerCase();
        const condition: 'new' | 'used' | 'refurbished' =
            condRaw.includes('usad') || condRaw === 'used'
                ? 'used'
                : condRaw.includes('reacond') || condRaw === 'refurbished'
                    ? 'refurbished'
                    : 'new';

        const rawImages = (row.fotos || row.imagenes || row.imagen || row['imagen 1'] || '')
            .split(/[|,\s]+/)
            .map((u) => u.trim())
            .filter((u) => u.startsWith('http'));

        const { adjusted, compareAt, extraNetMarginClp } = applyPriceRule(origPrice);
        items.push({
            sourceFormat: detectedFormat,
            title,
            description: stripHtmlTags(row['descripción'] || row.descripcion || row.description || ''),
            originalPriceClp: origPrice,
            adjustedPriceClp: adjusted,
            compareAtPriceClp: compareAt,
            extraNetMarginClp,
            stock,
            sku: (row.sku || row['código'] || row.codigo || '').trim() || null,
            condition,
            images: rawImages,
            variants: [],
        });
    });

    return { detectedFormat, items, errors };
}

// ─────────────────────────────────────────────────────────────────────────────
// Plazos de pago y conexión con Mercado Pago
// ─────────────────────────────────────────────────────────────────────────────

const HOUR_MS = 60 * 60 * 1000;

export const TIENDA_PAYMENT_WINDOWS_MS = {
    /** Vigencia del enlace de Mercado Pago. */
    mercadopagoLink: HOUR_MS,
    /** Margen adicional para que llegue el aviso de un pago hecho a última hora. */
    mercadopagoRelease: HOUR_MS + 15 * 60 * 1000,
    /** Espera máxima si no se pudo consultar a Mercado Pago. */
    mercadopagoUnknown: 24 * HOUR_MS,
    /** Espera máxima de un pago en proceso (por ejemplo, en efectivo). */
    mercadopagoInProcess: 72 * HOUR_MS,
    /** Plazo para informar una transferencia. */
    bankTransfer: 48 * HOUR_MS,
    /** Anticipación con la que se renueva la conexión. */
    tokenRenewal: 30 * 24 * HOUR_MS,
} as const;

/** `paymentStatuses` es null cuando no se pudo consultar a Mercado Pago. */
export function decideTiendaUnpaidOrder(input: { ageMs: number; paymentStatuses: string[] | null }): 'expire' | 'wait' {
    if (input.ageMs < TIENDA_PAYMENT_WINDOWS_MS.mercadopagoRelease) return 'wait';
    if (input.paymentStatuses === null) {
        return input.ageMs < TIENDA_PAYMENT_WINDOWS_MS.mercadopagoUnknown ? 'wait' : 'expire';
    }
    const inProcess = input.paymentStatuses.some((s) => ['pending', 'in_process', 'in_mediation'].includes(s));
    return inProcess && input.ageMs < TIENDA_PAYMENT_WINDOWS_MS.mercadopagoInProcess ? 'wait' : 'expire';
}

type TiendaMpConnection = { mpAccessToken: string | null; mpRefreshToken?: string | null; mpTokenExpiresAt: Date | null };

export function isTiendaMpTokenExpired(store: TiendaMpConnection, now = new Date()): boolean {
    return Boolean(store.mpTokenExpiresAt && store.mpTokenExpiresAt.getTime() <= now.getTime());
}

export function isTiendaMpConnected(store: TiendaMpConnection, now = new Date()): boolean {
    return Boolean(store.mpAccessToken) && !isTiendaMpTokenExpired(store, now);
}

export function shouldRefreshTiendaMpToken(store: TiendaMpConnection, now = new Date()): boolean {
    return Boolean(
        store.mpAccessToken
        && store.mpRefreshToken
        && store.mpTokenExpiresAt
        && store.mpTokenExpiresAt.getTime() - now.getTime() <= TIENDA_PAYMENT_WINDOWS_MS.tokenRenewal,
    );
}
