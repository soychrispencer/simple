#!/usr/bin/env tsx
/**
 * Seeder idempotente retail de SimpleTiendas:
 * - 4 Tiendas Oficiales Verificadas en Chile con logos nítidos y reputación real
 * - 12 productos con fotografía de estudio real (más vista detalle zoom 2x para galería PDP),
 *   ficha técnica (`attributes`), variantes, descuentos reales, ventas (`salesCount`), preguntas respondidas y reseñas verificadas.
 * - Cuentas demo (clave `DemoSimpleTiendas123!`):
 *   - `demo.tienda@simpletiendas.cl` (Andes Café & Hogar)
 *   - `demo.tech@simpletiendas.cl` (Norte Tech Chile)
 *   - `demo.outdoor@simpletiendas.cl` (Cumbre Outdoor Chile)
 *   - `demo.belleza@simpletiendas.cl` (Aura Dermocosmética)
 *   - `demo.comprador@simpletiendas.cl` (Comprador verificado)
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { and, eq } from 'drizzle-orm';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import sharp from 'sharp';
import {
    accounts,
    accountUsers,
    tiendaCategories,
    tiendaCoupons,
    tiendaOrders,
    tiendaProductQuestions,
    tiendaProducts,
    tiendaProductVariants,
    tiendaReviews,
    tiendaStores,
    userPlatformAccess,
    users,
} from '../src/db/schema.js';
import { getStorageProvider } from '../src/storage-providers/index.js';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(scriptDir, '..');
const repoRoot = path.resolve(apiRoot, '..', '..');
const demoPhotosDir = path.join(repoRoot, 'apps', 'simpletiendas', 'public', 'demo');

for (const candidate of [path.join(apiRoot, '.env'), path.join(apiRoot, '.env.local')]) {
    if (!existsSync(candidate)) continue;
    for (const line of readFileSync(candidate, 'utf8').split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const idx = trimmed.indexOf('=');
        if (idx <= 0) continue;
        const key = trimmed.slice(0, idx).trim();
        if (key && !process.env[key]) process.env[key] = trimmed.slice(idx + 1).trim();
    }
}

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
    console.error('DATABASE_URL no está configurada.');
    process.exit(1);
}

function escapeXml(str: string): string {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function generateStoreLogoPng(monogram: string, bgStart: string, bgEnd: string): Promise<Buffer> {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
        <defs>
            <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="${bgStart}"/>
                <stop offset="100%" stop-color="${bgEnd}"/>
            </linearGradient>
        </defs>
        <rect width="256" height="256" rx="56" fill="url(#lg)"/>
        <circle cx="204" cy="48" r="56" fill="rgba(255,255,255,0.12)"/>
        <text x="128" y="152" text-anchor="middle" fill="#FFFFFF" font-family="Arial, sans-serif" font-size="88" font-weight="800" letter-spacing="-2">${escapeXml(monogram)}</text>
    </svg>`;
    return sharp(Buffer.from(svg)).png().toBuffer();
}

async function prepareProductGalleryImages(photoFileName: string): Promise<{ main: Buffer; detail: Buffer }> {
    const fullPath = path.join(demoPhotosDir, photoFileName);
    const raw = readFileSync(fullPath);
    const meta = await sharp(raw).metadata();
    const w = meta.width ?? 800;
    const h = meta.height ?? 800;

    const main = await sharp(raw).resize(900, 900, { fit: 'cover' }).jpeg({ quality: 90 }).toBuffer();

    const cropW = Math.round(w * 0.68);
    const cropH = Math.round(h * 0.68);
    const left = Math.max(0, Math.round((w - cropW) / 2));
    const top = Math.max(0, Math.round((h - cropH) / 2));
    const detail = await sharp(raw)
        .extract({ left, top, width: cropW, height: cropH })
        .resize(900, 900, { fit: 'cover' })
        .jpeg({ quality: 90 })
        .toBuffer();

    return { main, detail };
}

async function main() {
    const client = postgres(DATABASE_URL!, { max: 1 });
    const db = drizzle(client);
    const storage = getStorageProvider();
    const passwordHash = await bcrypt.hash('DemoSimpleTiendas123!', 10);

    async function ensureDemoUser(email: string, name: string, phone: string) {
        let [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
        if (!user) {
            [user] = await db
                .insert(users)
                .values({
                    email,
                    name,
                    phone,
                    passwordHash,
                    role: 'user',
                    status: 'verified',
                    signupApp: 'simpletiendas',
                })
                .returning();
        }

        let [account] = await db
            .select()
            .from(accounts)
            .where(and(eq(accounts.ownerUserId, user!.id), eq(accounts.isPersonal, true)))
            .limit(1);
        if (!account) {
            [account] = await db
                .insert(accounts)
                .values({
                    name,
                    ownerUserId: user!.id,
                    isPersonal: true,
                })
                .returning();
        }

        await db
            .insert(accountUsers)
            .values({
                accountId: account!.id,
                userId: user!.id,
                role: 'owner',
                isDefault: true,
            })
            .onConflictDoNothing();

        await db
            .insert(userPlatformAccess)
            .values({
                userId: user!.id,
                app: 'simpletiendas',
                role: 'user',
                status: 'active',
                activatedAt: new Date(),
            })
            .onConflictDoNothing();

        return { user: user!, account: account! };
    }

    const seller1 = await ensureDemoUser('demo.tienda@simpletiendas.cl', 'Andes Café & Hogar', '+56981112233');
    const seller2 = await ensureDemoUser('demo.tech@simpletiendas.cl', 'Norte Tech Chile', '+56984445566');
    const seller3 = await ensureDemoUser('demo.outdoor@simpletiendas.cl', 'Cumbre Outdoor Chile', '+56982223344');
    const seller4 = await ensureDemoUser('demo.belleza@simpletiendas.cl', 'Aura Dermocosmética', '+56985556677');
    const buyer = await ensureDemoUser('demo.comprador@simpletiendas.cl', 'Camila Rojas', '+56987778899');
    const buyer2 = await ensureDemoUser('matias.fuentes@simpletiendas.cl', 'Matías Fuentes', '+56989990011');

    const categories = await db.select().from(tiendaCategories);
    const catBySlug = new Map(categories.map((c) => [c.slug, c.id]));

    async function upsertStore(input: {
        accountId: string;
        ownerId: string;
        slug: string;
        displayName: string;
        monogram: string;
        logoBgStart: string;
        logoBgEnd: string;
        bio: string;
        communeId: string;
        communeName: string;
        taxId: string;
        legalName: string;
        ratingAvg: string;
        ratingCount: number;
        completedOrdersCount: number;
        freeShippingOverClp: number;
    }) {
        const logoBuffer = await generateStoreLogoPng(input.monogram, input.logoBgStart, input.logoBgEnd);
        const uploadedLogo = await storage.upload({
            file: logoBuffer,
            fileName: `logo-${input.slug}.png`,
            mimeType: 'image/png',
            fileType: 'image',
            userId: input.ownerId,
        });

        const values = {
            accountId: input.accountId,
            slug: input.slug,
            displayName: input.displayName,
            bio: input.bio,
            logoUrl: uploadedLogo.publicUrl,
            communeId: input.communeId,
            communeName: input.communeName,
            regionId: 'metropolitana',
            regionName: 'Metropolitana de Santiago',
            legalName: input.legalName,
            taxId: input.taxId,
            isDefault: true,
            isPublished: true,
            isVerified: true,
            verificationStatus: 'verified',
            acceptsBankTransfer: true,
            bankTransferDetails: {
                bankName: 'Banco de Chile',
                accountType: 'Cuenta Corriente',
                accountNumber: '00-198-45210-09',
                holderName: input.legalName,
                holderTaxId: input.taxId,
                notificationEmail: 'pagos@simpletiendas.app',
            },
            acceptsCashOnPickup: true,
            shippingConfig: {
                pickupEnabled: true,
                pickupAddressLabel: `${input.communeName}, Santiago`,
                pickupCommuneName: input.communeName,
                pickupRegionName: 'Metropolitana de Santiago',
                pickupInstructions: 'Retiro lunes a sábado de 10:00 a 19:30 hrs.',
                shippingEnabled: true,
                localRateClp: 3290,
                nationalRateClp: 5490,
                freeShippingOverClp: input.freeShippingOverClp,
                estimatedDaysLabel: '24 a 48 hrs hábiles',
            },
            ratingAvg: input.ratingAvg,
            ratingCount: input.ratingCount,
            completedOrdersCount: input.completedOrdersCount,
            updatedAt: new Date(),
        };

        const existing = await db.select().from(tiendaStores).where(eq(tiendaStores.slug, input.slug)).limit(1);
        if (existing[0]) {
            const [updated] = await db
                .update(tiendaStores)
                .set(values)
                .where(eq(tiendaStores.id, existing[0].id))
                .returning();
            return updated!;
        }

        const [created] = await db.insert(tiendaStores).values(values).returning();
        return created!;
    }

    const storeAndes = await upsertStore({
        accountId: seller1.account.id,
        ownerId: seller1.user.id,
        slug: 'andes-cafe-hogar',
        displayName: 'Andes Café & Hogar',
        monogram: 'AC',
        logoBgStart: '#5B21B6',
        logoBgEnd: '#7C3AED',
        bio: 'Tienda Oficial de equipamiento barista, cafeteras italianas, electrodomésticos y café tostado semanalmente en Santiago.',
        communeId: 'providencia',
        communeName: 'Providencia',
        taxId: '77412980-5',
        legalName: 'Andes Café & Hogar SpA',
        ratingAvg: '4.92',
        ratingCount: 38,
        completedOrdersCount: 214,
        freeShippingOverClp: 34990,
    });

    const storeTech = await upsertStore({
        accountId: seller2.account.id,
        ownerId: seller2.user.id,
        slug: 'norte-tech-chile',
        displayName: 'Norte Tech Oficial',
        monogram: 'NT',
        logoBgStart: '#1E1B4B',
        logoBgEnd: '#6D28D9',
        bio: 'Audio ANC, monitores QHD 180Hz y periféricos mecánicos ISO Español con garantía oficial de 12 meses en Chile.',
        communeId: 'las-condes',
        communeName: 'Las Condes',
        taxId: '76920314-K',
        legalName: 'Comercial Norte Tech Ltda.',
        ratingAvg: '4.95',
        ratingCount: 64,
        completedOrdersCount: 389,
        freeShippingOverClp: 39990,
    });

    const storeOutdoor = await upsertStore({
        accountId: seller3.account.id,
        ownerId: seller3.user.id,
        slug: 'cumbre-outdoor-chile',
        displayName: 'Cumbre Outdoor',
        monogram: 'CO',
        logoBgStart: '#065F46',
        logoBgEnd: '#4C1D95',
        bio: 'Calzado trail running, mochilas impermeables urbanas y equipamiento técnico para montaña y ciudad.',
        communeId: 'nunoa',
        communeName: 'Ñuñoa',
        taxId: '77804112-3',
        legalName: 'Cumbre Outdoor Chile SpA',
        ratingAvg: '4.88',
        ratingCount: 29,
        completedOrdersCount: 162,
        freeShippingOverClp: 29990,
    });

    const storeAura = await upsertStore({
        accountId: seller4.account.id,
        ownerId: seller4.user.id,
        slug: 'aura-belleza-chile',
        displayName: 'Aura Dermocosmética',
        monogram: 'AD',
        logoBgStart: '#86198F',
        logoBgEnd: '#7C3AED',
        bio: 'Cuidado facial dermatológico, antioxidantes puros y bienestar con despacho express en todo Chile.',
        communeId: 'vitacura',
        communeName: 'Vitacura',
        taxId: '77591230-8',
        legalName: 'Aura Skin Lab SpA',
        ratingAvg: '4.96',
        ratingCount: 47,
        completedOrdersCount: 275,
        freeShippingOverClp: 24990,
    });

    await db
        .insert(tiendaCoupons)
        .values([
            {
                storeId: storeAndes.id,
                code: 'SIMPLE10',
                discountType: 'percent',
                discountValue: 10,
                minOrderClp: 15000,
                isActive: true,
            },
            {
                storeId: storeTech.id,
                code: 'TECH5000',
                discountType: 'fixed',
                discountValue: 5000,
                minOrderClp: 40000,
                isActive: true,
            },
            {
                storeId: storeOutdoor.id,
                code: 'CUMBRE10',
                discountType: 'percent',
                discountValue: 10,
                minOrderClp: 20000,
                isActive: true,
            },
        ])
        .onConflictDoNothing();

    const demoProducts = [
        // NORTE TECH OFICIAL
        {
            store: storeTech,
            ownerId: seller2.user.id,
            slug: 'audifonos-anc-inalambricos-studio',
            title: 'Audífonos Inalámbricos Bluetooth 5.3 Cancelación Activa ANC 45h',
            description:
                'Cancelación activa híbrida de hasta -42dB para viajes y oficina, modo transparencia, conexión multipunto simultánea (notebook + teléfono) y carga rápida USB-C.',
            categorySlug: 'tecnologia',
            priceClp: 52990,
            compareAtPriceClp: 74990,
            stock: 14,
            salesCount: 148,
            viewsCount: 920,
            sku: 'NT-ANC-530',
            photoFile: 'audifonos-anc.jpg',
            attributes: {
                Marca: 'Norte Studio',
                Conectividad: 'Bluetooth 5.3 Multipunto + Cable 3.5mm',
                Autonomía: 'Hasta 45 horas (ANC activo)',
                Garantía: '12 meses oficial en Chile',
            },
            variants: [
                {
                    title: 'Gris Grafito Mate · Estándar',
                    options: { Color: 'Gris Grafito Mate', Edición: 'Estándar' },
                    imageSlot: 'main',
                    stock: 8,
                    priceClp: 52990,
                },
                {
                    title: 'Gris Grafito Mate · Con Estuche Rígido',
                    options: { Color: 'Gris Grafito Mate', Edición: 'Con Estuche Rígido' },
                    imageSlot: 'main',
                    stock: 4,
                    priceClp: 57990,
                },
                {
                    title: 'Negro Onix · Estándar',
                    options: { Color: 'Negro Onix', Edición: 'Estándar' },
                    imageSlot: 'detail',
                    stock: 5,
                    priceClp: 52990,
                },
                {
                    title: 'Negro Onix · Con Estuche Rígido',
                    options: { Color: 'Negro Onix', Edición: 'Con Estuche Rígido' },
                    imageSlot: 'detail',
                    stock: 3,
                    priceClp: 57990,
                },
            ],
            qa: {
                question: '¿Sirven para conectar al Mac y al iPhone al mismo tiempo?',
                answer: '¡Hola! Sí, cuentan con Bluetooth 5.3 multipunto real para alternar llamadas y música automáticamente. Despachamos hoy mismo.',
            },
        },
        {
            store: storeTech,
            ownerId: seller2.user.id,
            slug: 'monitor-gamer-27-qhd-180hz-ips',
            title: 'Monitor 27" QHD 2K IPS 180Hz 1ms HDR Sin Bordes Freesync/G-Sync',
            description:
                'Panel Fast IPS 2560x1440 con 99% sRGB calibrado de fábrica, 180Hz reales por DisplayPort 1.4, soporte VESA 100x100 y filtro de luz azul por hardware.',
            categorySlug: 'tecnologia',
            priceClp: 189990,
            compareAtPriceClp: 249990,
            stock: 7,
            salesCount: 79,
            viewsCount: 640,
            sku: 'NT-MON-27QHD',
            photoFile: 'monitor-gamer.jpg',
            attributes: {
                Resolución: 'QHD 2560 x 1440 (2K)',
                'Tasa de refresco': '180 Hz (1ms GtG)',
                Panel: 'Fast IPS 99% sRGB',
                Entradas: '2x HDMI 2.0 + 1x DisplayPort 1.4',
            },
            variants: [],
            qa: {
                question: '¿Incluye el cable DisplayPort en la caja?',
                answer: 'Sí, viene con cable DisplayPort 1.4 certificado para los 180Hz en 2K y fuente con enchufe chileno.',
            },
        },
        {
            store: storeTech,
            ownerId: seller2.user.id,
            slug: 'teclado-mecanico-compacto-75-espanol',
            title: 'Teclado Mecánico Inalámbrico 75% Hot-Swap Español ISO con Perilla',
            description:
                'Distribución en español con tecla Ñ, keycaps PBT doble inyección, switches táctiles pre-lubricados silenciosos, montaje Gasket y conexión triple modo (2.4GHz, BT, USB-C).',
            categorySlug: 'tecnologia',
            priceClp: 48990,
            compareAtPriceClp: 62990,
            stock: 11,
            salesCount: 112,
            viewsCount: 735,
            sku: 'NT-KB75-ISO',
            photoFile: 'teclado-mecanico.jpg',
            attributes: {
                Distribución: 'Español ISO (incluye Ñ)',
                Formato: '75% Compacto con perilla metálica',
                Switches: 'Táctiles lubricados Hot-Swap 5 pines',
                Conexión: '2.4GHz Dongle + Bluetooth + USB-C',
            },
            variants: [
                {
                    title: 'Switch Táctil Silencioso · 75% ISO',
                    options: { Switch: 'Táctil Silencioso', Formato: '75% ISO Español' },
                    imageSlot: 'main',
                    stock: 7,
                    priceClp: 48990,
                },
                {
                    title: 'Switch Lineal Red · 75% ISO',
                    options: { Switch: 'Lineal Red', Formato: '75% ISO Español' },
                    imageSlot: 'detail',
                    stock: 4,
                    priceClp: 48990,
                },
            ],
        },
        {
            store: storeTech,
            ownerId: seller2.user.id,
            slug: 'mouse-inalambrico-ultraligero-pro-26k',
            title: 'Mouse Inalámbrico Ultraligero 54g Sensor Óptico 26.000 DPI',
            description:
                'Diseño ergonómico de solo 54 gramos sin perforaciones, switches ópticos de 90M de clics, receptor 2.4GHz de baja latencia 1000Hz y batería de 80 horas.',
            categorySlug: 'tecnologia',
            priceClp: 27990,
            compareAtPriceClp: 36990,
            stock: 19,
            salesCount: 64,
            viewsCount: 410,
            sku: 'NT-MS-54G',
            photoFile: 'mouse-pro.jpg',
            attributes: {
                Peso: '54 gramos ultraligero',
                Sensor: 'PAW3395 hasta 26.000 DPI',
                Batería: '80 horas · Carga USB-C',
                Compatibilidad: 'Windows, macOS y Linux',
            },
            variants: [],
        },

        // ANDES CAFÉ & HOGAR
        {
            store: storeAndes,
            ownerId: seller1.user.id,
            slug: 'freidora-aire-digital-65l-acero-inox',
            title: 'Freidora de Aire Digital 6.5 Litros Acero Inoxidable 1800W Sin Aceite',
            description:
                'Canasto familiar XXL antiadherente libre de PFOA, panel táctil LED con 8 programas automáticos, circulación 360° de alta velocidad y piezas aptas para lavavajillas.',
            categorySlug: 'hogar-y-deco',
            priceClp: 54990,
            compareAtPriceClp: 79990,
            stock: 8,
            salesCount: 136,
            viewsCount: 880,
            sku: 'AC-AF65-INOX',
            photoFile: 'freidora-aire.jpg',
            attributes: {
                Capacidad: '6.5 Litros (4 a 6 porciones)',
                Potencia: '1800W circulación 360°',
                Material: 'Acero inoxidable cepillado + PTFE libre BPA',
                Garantía: '12 meses directa Andes Hogar',
            },
            variants: [],
            qa: {
                question: '¿Cabe un pollo entero adentro del canasto de 6.5L?',
                answer: 'Sí, el canasto cuadrado de 6.5L aprovecha mucho mejor el espacio y cabe un pollo entero de hasta 1.8 kg sin problema.',
            },
        },
        {
            store: storeAndes,
            ownerId: seller1.user.id,
            slug: 'cafetera-italiana-acero-inoxidable-6t',
            title: 'Cafetera Italiana Acero Inoxidable 6 Tazas Apta Inducción y Gas',
            description:
                'Acero inoxidable 304 quirúrgico de pared gruesa compatible con cocinas a inducción, gas y vitrocerámica. Incluye válvula de seguridad italiana certificada.',
            categorySlug: 'hogar-y-deco',
            priceClp: 24990,
            compareAtPriceClp: 34990,
            stock: 18,
            salesCount: 95,
            viewsCount: 590,
            sku: 'AC-MOKA-6T',
            photoFile: 'cafetera-moka.jpg',
            attributes: {
                Capacidad: '6 Tazas espresso (300 ml)',
                Material: 'Acero inoxidable 18/10 grado alimenticio',
                Cocinas: 'Inducción, Gas, Eléctrica y Vitrocerámica',
            },
            variants: [
                { title: '6 Tazas (300ml) · Acero Cepillado', stock: 12, priceClp: 24990 },
                { title: '9 Tazas (450ml) · Acero Cepillado', stock: 6, priceClp: 29990 },
            ],
        },
        {
            store: storeAndes,
            ownerId: seller1.user.id,
            slug: 'hervidor-cuello-cisne-barista-negro',
            title: 'Hervidor Eléctrico Barista Cuello de Cisne Control Digital 40°-100°C',
            description:
                'Vertido de precisión para V60, Chemex y Aeropress. Control grado a grado con pantalla OLED en la base y función mantener temperatura por 60 minutos.',
            categorySlug: 'hogar-y-deco',
            priceClp: 42990,
            compareAtPriceClp: 56990,
            stock: 9,
            salesCount: 58,
            viewsCount: 375,
            sku: 'AC-KETTLE-PRO',
            photoFile: 'hervidor-barista.jpg',
            attributes: {
                Capacidad: '0.9 Litros',
                Control: 'Digital grado a grado (40°C a 100°C)',
                Acabado: 'Negro mate térmico acero 304',
            },
            variants: [],
        },
        {
            store: storeAndes,
            ownerId: seller1.user.id,
            slug: 'set-cuchillos-chef-acero-aleman-5pzs',
            title: 'Set 5 Cuchillos Chef Acero Inoxidable Alemán con Taco de Madera',
            description:
                'Forjados en una sola pieza de acero alemán X50CrMoV15 con mango ergonómico remachado y taco minimalista de madera natural.',
            categorySlug: 'hogar-y-deco',
            priceClp: 38990,
            compareAtPriceClp: 49990,
            stock: 12,
            salesCount: 44,
            viewsCount: 290,
            sku: 'AC-KNIFE-5P',
            photoFile: 'cuchillos-chef.jpg',
            attributes: {
                Piezas: 'Chef 20cm, Pan 20cm, Santoku 17cm, Multiuso y Puntilla + Taco',
                Acero: 'Alemán X50CrMoV15 alto carbono',
                Dureza: '56 ± 2 HRC',
            },
            variants: [],
        },
        {
            store: storeAndes,
            ownerId: seller1.user.id,
            slug: 'cafe-grano-tostado-origen-500g',
            title: 'Café de Especialidad Origen Huila Tostado Fresco 500g',
            description:
                '100% Arábica de altura (1.750 msnm) tostado semanalmente en Providencia. Puntaje SCA 85.5 con notas a cacao dulce, panela y avellana tostada.',
            categorySlug: 'gourmet-y-despensa',
            priceClp: 14990,
            compareAtPriceClp: 17990,
            stock: 40,
            salesCount: 184,
            viewsCount: 780,
            sku: 'AC-CAFE-500',
            photoFile: 'cafe-especialidad.jpg',
            attributes: {
                Origen: 'Huila, Colombia · Tostado en Santiago',
                Formato: '500 gramos con válvula desgasificadora',
                'Nivel de tueste': 'Medio omnirroast',
            },
            variants: [
                {
                    title: 'Grano Entero · 500g',
                    options: { Molienda: 'Grano Entero', Formato: '500g' },
                    imageSlot: 'main',
                    stock: 22,
                    priceClp: 14990,
                },
                {
                    title: 'Molido Cafetera Italiana · 500g',
                    options: { Molienda: 'Cafetera Italiana', Formato: '500g' },
                    imageSlot: 'detail',
                    stock: 10,
                    priceClp: 14990,
                },
                {
                    title: 'Molido Prensa Francesa · 500g',
                    options: { Molienda: 'Prensa Francesa', Formato: '500g' },
                    imageSlot: 'detail',
                    stock: 8,
                    priceClp: 14990,
                },
            ],
        },

        // CUMBRE OUTDOOR
        {
            store: storeOutdoor,
            ownerId: seller3.user.id,
            slug: 'zapatillas-trail-running-grip-impermeables',
            title: 'Zapatillas Trail Running Impermeables Suela Vibram Grip Montaña',
            description:
                'Membrana respirable repelente al agua, puntera reforzada contra rocas, entresuela EVA de doble densidad y tracción multidireccional para senderismo y trail.',
            categorySlug: 'deportes-y-outdoor',
            priceClp: 59990,
            compareAtPriceClp: 84990,
            stock: 16,
            salesCount: 87,
            viewsCount: 615,
            sku: 'CO-TRAIL-PRO',
            photoFile: 'zapatillas-trail.jpg',
            attributes: {
                Disciplina: 'Trail Running / Trekking ligero',
                Suela: 'Caucho alta adherencia tacos 4.5mm',
                Impermeabilidad: 'Membrana HydroShield respirable',
            },
            variants: [
                {
                    title: 'Gris Pizarra · Talla 40 CL',
                    options: { Color: 'Gris Pizarra', Talla: '40 CL' },
                    imageSlot: 'main',
                    stock: 4,
                    priceClp: 59990,
                },
                {
                    title: 'Gris Pizarra · Talla 41 CL',
                    options: { Color: 'Gris Pizarra', Talla: '41 CL' },
                    imageSlot: 'main',
                    stock: 5,
                    priceClp: 59990,
                },
                {
                    title: 'Gris Pizarra · Talla 42 CL',
                    options: { Color: 'Gris Pizarra', Talla: '42 CL' },
                    imageSlot: 'main',
                    stock: 4,
                    priceClp: 59990,
                },
                {
                    title: 'Gris Pizarra · Talla 43 CL',
                    options: { Color: 'Gris Pizarra', Talla: '43 CL' },
                    imageSlot: 'main',
                    stock: 3,
                    priceClp: 59990,
                },
                {
                    title: 'Negro Cumbre · Talla 41 CL',
                    options: { Color: 'Negro Cumbre', Talla: '41 CL' },
                    imageSlot: 'detail',
                    stock: 4,
                    priceClp: 59990,
                },
                {
                    title: 'Negro Cumbre · Talla 42 CL',
                    options: { Color: 'Negro Cumbre', Talla: '42 CL' },
                    imageSlot: 'detail',
                    stock: 3,
                    priceClp: 59990,
                },
                {
                    title: 'Negro Cumbre · Talla 43 CL',
                    options: { Color: 'Negro Cumbre', Talla: '43 CL' },
                    imageSlot: 'detail',
                    stock: 0,
                    priceClp: 59990,
                },
            ],
        },
        {
            store: storeOutdoor,
            ownerId: seller3.user.id,
            slug: 'mochila-urbana-impermeable-laptop-16',
            title: 'Mochila Urbana Impermeable Antirrobo Notebook 16" Cierres Sellados',
            description:
                'Tela Oxford 900D repelente al agua, compartimento acolchado suspendido para MacBook/Notebook hasta 16", bolsillo trasero antirrobo y banda para maleta.',
            categorySlug: 'moda-y-calzado',
            priceClp: 28990,
            compareAtPriceClp: 38990,
            stock: 24,
            salesCount: 109,
            viewsCount: 530,
            sku: 'CO-BAG-16',
            photoFile: 'mochila-urbana.jpg',
            attributes: {
                Capacidad: '24 Litros · Laptop hasta 16 pulgadas',
                Material: 'Oxford 900D TPU Impermeable',
                Cierres: 'Termosellados YKK',
            },
            variants: [],
        },

        // AURA DERMOCOSMÉTICA
        {
            store: storeAura,
            ownerId: seller4.user.id,
            slug: 'serum-vitamina-c-15-acido-ferulico-30ml',
            title: 'Sérum Facial Vitamina C Pura 15% + Ácido Ferúlico y Vitamina E 30ml',
            description:
                'Fórmula antioxidante estabilizada de rápida absorción que ilumina, unifica el tono y protege contra el fotoenvejecimiento. Vegano, sin parabenos ni fragancia.',
            categorySlug: 'belleza-y-cuidado',
            priceClp: 21990,
            compareAtPriceClp: 29990,
            stock: 32,
            salesCount: 163,
            viewsCount: 840,
            sku: 'AD-VITC-30',
            photoFile: 'serum-vitamina-c.jpg',
            attributes: {
                Contenido: '30 ml envase vidrio ámbar UV',
                Activos: '15% L-Ácido Ascórbico + 0.5% Ácido Ferúlico + Vitamina E',
                'Tipo de piel': 'Todo tipo de piel · Testeado dermatológicamente',
            },
            variants: [],
        },
    ];

    for (const item of demoProducts) {
        const gallery = await prepareProductGalleryImages(item.photoFile);
        const [upMain, upDetail] = await Promise.all([
            storage.upload({
                file: gallery.main,
                fileName: `${item.slug}-1.jpg`,
                mimeType: 'image/jpeg',
                fileType: 'image',
                userId: item.ownerId,
            }),
            storage.upload({
                file: gallery.detail,
                fileName: `${item.slug}-2.jpg`,
                mimeType: 'image/jpeg',
                fileType: 'image',
                userId: item.ownerId,
            }),
        ]);

        const values = {
            storeId: item.store.id,
            accountId: item.store.accountId,
            categoryId: catBySlug.get(item.categorySlug) ?? null,
            createdByUserId: item.ownerId,
            slug: item.slug,
            title: item.title,
            description: item.description,
            condition: 'new',
            status: 'active',
            priceClp: item.priceClp,
            compareAtPriceClp: item.compareAtPriceClp,
            stock: item.stock,
            sku: item.sku,
            attributes: item.attributes,
            hasVariants: item.variants.length > 0,
            images: [upMain.publicUrl, upDetail.publicUrl],
            viewsCount: item.viewsCount,
            salesCount: item.salesCount,
            updatedAt: new Date(),
        };

        const existing = await db.select().from(tiendaProducts).where(eq(tiendaProducts.slug, item.slug)).limit(1);
        let productId: string;
        if (existing[0]) {
            const [updated] = await db
                .update(tiendaProducts)
                .set(values)
                .where(eq(tiendaProducts.id, existing[0].id))
                .returning();
            productId = updated!.id;
            await db.delete(tiendaProductVariants).where(eq(tiendaProductVariants.productId, productId));
        } else {
            const [created] = await db.insert(tiendaProducts).values(values).returning();
            productId = created!.id;
        }

        if (item.variants.length > 0) {
            await db.insert(tiendaProductVariants).values(
                item.variants.map((v: any, idx) => ({
                    productId,
                    title: v.title,
                    options: v.options ?? {},
                    imageUrl:
                        v.imageSlot === 'detail'
                            ? upDetail.publicUrl
                            : v.imageSlot === 'main'
                                ? upMain.publicUrl
                                : null,
                    stock: v.stock,
                    priceClp: v.priceClp,
                    sortOrder: idx,
                })),
            );
        }

        if (item.qa) {
            const existingQa = await db
                .select()
                .from(tiendaProductQuestions)
                .where(eq(tiendaProductQuestions.productId, productId))
                .limit(1);
            if (!existingQa[0]) {
                await db.insert(tiendaProductQuestions).values({
                    productId,
                    storeId: item.store.id,
                    authorUserId: buyer2.user.id,
                    question: item.qa.question,
                    answer: item.qa.answer,
                    answeredAt: new Date(),
                });
            }
        }
    }

    // Órdenes entregadas + reseñas verificadas
    const sampleReviews = [
        {
            orderNumber: 'ST-2026-100001',
            store: storeAndes,
            buyerUser: buyer.user,
            totalClp: 24990,
            comment: 'Excelente cafetera, acero pesado de verdad y retiro rapidísimo en Providencia. Mucho más barata que en otros portales.',
        },
        {
            orderNumber: 'ST-2026-100002',
            store: storeTech,
            buyerUser: buyer2.user,
            totalClp: 52990,
            comment: 'Los audífonos ANC llegaron en menos de 24 horas a Ñuñoa. Cancelación de ruido impecable y boleta inmediata.',
        },
    ];

    for (const sr of sampleReviews) {
        const existingOrder = await db
            .select()
            .from(tiendaOrders)
            .where(eq(tiendaOrders.orderNumber, sr.orderNumber))
            .limit(1);
        if (!existingOrder[0]) {
            const [demoOrder] = await db
                .insert(tiendaOrders)
                .values({
                    orderNumber: sr.orderNumber,
                    storeId: sr.store.id,
                    buyerUserId: sr.buyerUser.id,
                    buyerName: sr.buyerUser.name,
                    buyerEmail: sr.buyerUser.email,
                    buyerPhone: sr.buyerUser.phone,
                    status: 'delivered',
                    paymentMethod: 'bank_transfer',
                    paymentStatus: 'approved',
                    deliveryMethod: 'shipping',
                    subtotalClp: sr.totalClp,
                    discountClp: 0,
                    shippingCostClp: 0,
                    platformFeeClp: 0,
                    totalClp: sr.totalClp,
                    paidAt: new Date(),
                    deliveredAt: new Date(),
                })
                .returning();

            await db
                .insert(tiendaReviews)
                .values({
                    orderId: demoOrder!.id,
                    storeId: sr.store.id,
                    buyerUserId: sr.buyerUser.id,
                    rating: 5,
                    comment: sr.comment,
                })
                .onConflictDoNothing();
        }
    }

    console.log('[seed-simpletiendas-demo] Catálogo retail con 4 Tiendas Oficiales y 12 productos fotográficos listo.');
    await client.end();
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
