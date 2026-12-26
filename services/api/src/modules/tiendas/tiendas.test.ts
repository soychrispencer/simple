import { describe, expect, it } from 'vitest';
import { getSimpleBrandArtwork } from '@simple/config';
import { getEmailBrandProfile } from '../../lib/email-brand.js';
import {
    buildChileanCourierTrackingUrl,
    buildDeterministicProductAiDraft,
    calculateTiendaCouponDiscount,
    calculateTiendaShippingCost,
    evaluateTiendaPlanEntitlement,
    evaluateTiendaSubscriptionPayment,
    maskTaxId,
    parseExternalCatalogProducts,
    parseSimpleCsvRows,
    resolveTiendasBillingWebhookUrl,
    slugifyTiendaText,
    TIENDA_PLAN_CATALOG,
} from './utils.js';

describe('SimpleTiendas core domain invariants (0% commission & plan rules)', () => {
    it('calculates shipping accurately with free-shipping threshold and regional rates', () => {
        const config = {
            pickupEnabled: true,
            shippingEnabled: true,
            localRateClp: 3500,
            nationalRateClp: 6500,
            freeShippingOverClp: 40000,
        };

        expect(
            calculateTiendaShippingCost({
                shippingConfig: config,
                storeRegionId: 'rm',
                buyerRegionId: 'rm',
                subtotalAfterDiscountClp: 20000,
                deliveryMethod: 'pickup',
            }),
        ).toBe(0);

        expect(
            calculateTiendaShippingCost({
                shippingConfig: config,
                storeRegionId: 'rm',
                buyerRegionId: 'rm',
                subtotalAfterDiscountClp: 20000,
                deliveryMethod: 'shipping',
            }),
        ).toBe(3500);

        expect(
            calculateTiendaShippingCost({
                shippingConfig: config,
                storeRegionId: 'rm',
                buyerRegionId: 'valparaiso',
                subtotalAfterDiscountClp: 20000,
                deliveryMethod: 'shipping',
            }),
        ).toBe(6500);

        expect(
            calculateTiendaShippingCost({
                shippingConfig: config,
                storeRegionId: 'rm',
                buyerRegionId: 'valparaiso',
                subtotalAfterDiscountClp: 45000,
                deliveryMethod: 'shipping',
            }),
        ).toBe(0);
    });

    it('validates coupons and caps discounts at subtotal', () => {
        expect(
            calculateTiendaCouponDiscount({
                coupon: {
                    isActive: true,
                    discountType: 'percent',
                    discountValue: 15,
                    minOrderClp: 10000,
                    maxUses: 50,
                    usedCount: 2,
                },
                subtotalClp: 20000,
            }),
        ).toBe(3000);

        expect(() =>
            calculateTiendaCouponDiscount({
                coupon: {
                    isActive: true,
                    discountType: 'fixed',
                    discountValue: 5000,
                    minOrderClp: 30000,
                    maxUses: null,
                    usedCount: 0,
                },
                subtotalClp: 15000,
            }),
        ).toThrow(/compra mínima/i);
    });

    it('enforces subscription plan limits for Free vs Pro vs Negocios', () => {
        const freeRes = evaluateTiendaPlanEntitlement({
            plan: TIENDA_PLAN_CATALOG.free,
            currentActiveProducts: 10,
            isActivatingNewProduct: true,
            imagesCount: 3,
            hasVariants: false,
        });
        expect(freeRes.ok).toBe(false);

        const variantsOnFree = evaluateTiendaPlanEntitlement({
            plan: TIENDA_PLAN_CATALOG.free,
            currentActiveProducts: 1,
            isActivatingNewProduct: true,
            imagesCount: 2,
            hasVariants: true,
        });
        expect(variantsOnFree.ok).toBe(false);

        const proRes = evaluateTiendaPlanEntitlement({
            plan: TIENDA_PLAN_CATALOG.pro,
            currentActiveProducts: 40,
            isActivatingNewProduct: true,
            imagesCount: 10,
            hasVariants: true,
        });
        expect(proRes.ok).toBe(true);

        const enterpriseUnlimited = evaluateTiendaPlanEntitlement({
            plan: TIENDA_PLAN_CATALOG.enterprise,
            currentActiveProducts: 5000,
            isActivatingNewProduct: true,
            imagesCount: 20,
            hasVariants: true,
        });
        expect(enterpriseUnlimited.ok).toBe(true);
    });

    it('masks seller RUT for public verified badge display and parses CSV catalogs', () => {
        expect(maskTaxId('76543210-K')).toBe('76.***.***-K');
        const rows = parseSimpleCsvRows('titulo,precio,stock\n"Cafetera Italiana",24990,8\nMolinillo,19990,4');
        expect(rows).toHaveLength(2);
        expect(rows[0]?.titulo).toBe('Cafetera Italiana');
        expect(rows[1]?.precio).toBe('19990');
    });

    it('configures monthly boosts per plan and SimpleTiendas email branding', () => {
        expect(TIENDA_PLAN_CATALOG.free.freeBoostsPerMonth).toBe(0);
        expect(TIENDA_PLAN_CATALOG.pro.freeBoostsPerMonth).toBe(2);
        expect(TIENDA_PLAN_CATALOG.enterprise.freeBoostsPerMonth).toBe(10);

        expect(slugifyTiendaText('Nuevos Ingresos Café & Té!')).toBe('nuevos-ingresos-cafe-te');

        const brand = getEmailBrandProfile('https://simpletiendas.app');
        expect(brand.appId).toBe('simpletiendas');
        expect(brand.color).toBe(getSimpleBrandArtwork('simpletiendas').color);
        expect(brand.appName).toBe('SimpleTiendas');
    });

    it('resolves Chilean courier tracking URLs and structures AI product drafts', () => {
        expect(buildChileanCourierTrackingUrl('Starken', '98123456')).toBe(
            'https://www.starken.cl/seguimiento?codigo=98123456',
        );
        expect(buildChileanCourierTrackingUrl('Bluexpress', 'BX-9911')).toBe(
            'https://www.blue.cl/seguimiento/?n_seguimiento=BX-9911',
        );
        expect(buildChileanCourierTrackingUrl('Chilexpress', '77440011')).toContain('77440011');
        expect(buildChileanCourierTrackingUrl('Despacho propio', '123')).toBeNull();

        const draft = buildDeterministicProductAiDraft({
            title: 'audífonos bluetooth cancelación ruido',
            condition: 'new',
            categories: [
                { id: 'cat-hogar', slug: 'hogar-y-deco', name: 'Hogar y Deco' },
                { id: 'cat-tech', slug: 'tecnologia', name: 'Tecnología' },
            ],
        });
        expect(draft.suggestedCategoryId).toBe('cat-tech');
        expect(draft.suggestedTitle).toBe('Audífonos bluetooth cancelación ruido');
        expect(draft.suggestedAttributes.Modalidad).toContain('0% comisión');
    });

    it('migrates Shopify multi-variant CSVs and Mercado Libre exports with -8% direct-price rule', () => {
        const shopifyCsv = [
            'Handle,Title,Body (HTML),Option1 Name,Option1 Value,Option2 Name,Option2 Value,Variant Price,Variant Inventory Qty,Image Src,Variant Image',
            'poleron-cumbre,Polerón Cumbre Pro,"<p>Algodón <strong>380g</strong></p>",Color,Negro,Talla,M,40000,5,https://cdn.example.com/main.jpg,https://cdn.example.com/negro.jpg',
            'poleron-cumbre,,,Color,Gris,Talla,L,40000,3,,https://cdn.example.com/gris.jpg',
        ].join('\n');

        const parsedShopify = parseExternalCatalogProducts(shopifyCsv, -8);
        expect(parsedShopify.detectedFormat).toBe('shopify');
        expect(parsedShopify.items).toHaveLength(1);
        const p = parsedShopify.items[0]!;
        expect(p.description).toBe('Algodón 380g');
        expect(p.originalPriceClp).toBe(40000);
        expect(p.adjustedPriceClp).toBe(36800); // -8% más barato para el comprador
        expect(p.compareAtPriceClp).toBe(40000);
        expect(p.extraNetMarginClp).toBe(3200); // 36800 vs 33600 (84% tras 16% comisión) => +$3.200 extra por unidad
        expect(p.stock).toBe(8);
        expect(p.variants).toHaveLength(2);
        expect(p.variants[0]?.options).toEqual({ Color: 'Negro', Talla: 'M' });
        expect(p.variants[1]?.imageUrl).toBe('https://cdn.example.com/gris.jpg');

        const mlCsv = [
            'ID de publicación,Título,Precio,Cantidad disponible,Condición,Descripción',
            'MLC123456,Cafetera Italiana 6 Tazas,25000,10,Nuevo,Acero inoxidable grado alimenticio',
        ].join('\n');
        const parsedMl = parseExternalCatalogProducts(mlCsv, -8);
        expect(parsedMl.detectedFormat).toBe('mercadolibre');
        expect(parsedMl.items).toHaveLength(1);
        expect(parsedMl.items[0]?.adjustedPriceClp).toBe(23000);
        expect(parsedMl.items[0]?.extraNetMarginClp).toBe(2000);
    });

    it('validates Mercado Pago subscription payments strictly before activating plans', () => {
        expect(
            evaluateTiendaSubscriptionPayment({
                expectedOrderId: 'ord-1',
                expectedAmountClp: 19990,
                paymentStatus: 'approved',
                paymentExternalRef: 'ord-1',
                paymentTransactionAmount: 19990,
                paymentCurrency: 'CLP',
            }),
        ).toEqual({ ok: true });

        expect(
            evaluateTiendaSubscriptionPayment({
                expectedOrderId: 'ord-1',
                expectedAmountClp: 19990,
                paymentStatus: 'pending',
                paymentExternalRef: 'ord-1',
                paymentTransactionAmount: 19990,
                paymentCurrency: 'CLP',
            }),
        ).toEqual({ ok: false, reason: 'NOT_APPROVED' });

        expect(
            evaluateTiendaSubscriptionPayment({
                expectedOrderId: 'ord-1',
                expectedAmountClp: 19990,
                paymentStatus: 'approved',
                paymentExternalRef: 'ord-other',
                paymentTransactionAmount: 19990,
                paymentCurrency: 'CLP',
            }),
        ).toEqual({ ok: false, reason: 'REFERENCE_MISMATCH' });

        expect(
            evaluateTiendaSubscriptionPayment({
                expectedOrderId: 'ord-1',
                expectedAmountClp: 19990,
                paymentStatus: 'approved',
                paymentExternalRef: 'ord-1',
                paymentTransactionAmount: 1000,
                paymentCurrency: 'CLP',
            }),
        ).toEqual({ ok: false, reason: 'AMOUNT_MISMATCH' });

        expect(
            evaluateTiendaSubscriptionPayment({
                expectedOrderId: 'ord-1',
                expectedAmountClp: 19990,
                paymentStatus: 'approved',
                paymentExternalRef: 'ord-1',
                paymentTransactionAmount: 19990,
                paymentCurrency: 'USD',
            }),
        ).toEqual({ ok: false, reason: 'CURRENCY_MISMATCH' });

        const prevApiBase = process.env.API_BASE_URL;
        process.env.API_BASE_URL = 'https://api.simpleplataforma.app';
        expect(resolveTiendasBillingWebhookUrl()).toBe(
            'https://api.simpleplataforma.app/api/public/tiendas/webhooks/mercadopago-billing',
        );
        if (prevApiBase === undefined) delete process.env.API_BASE_URL;
        else process.env.API_BASE_URL = prevApiBase;
    });
});
