#!/usr/bin/env tsx
/**
 * Seeder idempotente de demostración para SimpleTickets:
 * - Crea usuario y cuenta productora piloto (`demo.productora@simpletickets.cl` / `DemoSimpleTickets123!`)
 * - Genera portadas PNG reales vía sharp y StorageProvider local
 * - Publica 3 eventos de ejemplo:
 *   1) Tocata gratuita con Mapa de Asientos Numerados (para probar checkout + QR + transferencia sin pasarela)
 *   2) Concierto pagado con cupones (`AMIGOS20`, `BACKSTAGE100`), entrada `code_only` y promotor `?ref=DIEGO`
 *   3) Evento agotado (`sold_out`) con Lista de Espera activa
 * - Registra una orden pagada de muestra para métricas en Reportes y SimpleAdmin
 *
 * Ejecutar:
 *   pnpm.cmd --filter @simple/api run db:seed:tickets-demo
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { and, eq } from 'drizzle-orm';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import sharp from 'sharp';
import { accounts, accountUsers, users, userPlatformAccess } from '../src/db/schema.js';
import {
    ticketAccessPoints,
    ticketAddons,
    ticketAttendees,
    ticketCoupons,
    ticketEventLicenses,
    ticketEvents,
    ticketOrderItems,
    ticketOrders,
    ticketOrganizers,
    ticketPayments,
    ticketPromoters,
    ticketSeatMaps,
    ticketSeats,
    tickets,
    ticketTokens,
    ticketTypes,
} from '../src/db/schema/tickets.js';
import { getStorageProvider } from '../src/storage-providers/index.js';
import {
    computeOrderAccessToken,
    encryptTicketQrSecret,
    generateOpaqueToken,
    hashOpaqueToken,
} from '../src/modules/tickets/utils.js';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(scriptDir, '..');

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
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

/** Un evento de demostración que ya pasó vuelve a quedar en el futuro. */
function upcoming(event: { endsAt: Date }, days: number, hours: number) {
    if (event.endsAt > new Date()) return {};
    const startsAt = new Date(Date.now() + days * 86_400_000);
    startsAt.setHours(21, 0, 0, 0);
    return { startsAt, endsAt: new Date(startsAt.getTime() + hours * 3600_000) };
}

async function generateEventPosterPng(input: {
    bgStart: string;
    bgEnd: string;
    badge: string;
    title: string;
    subtitle: string;
}): Promise<Buffer> {
    const svg = `
    <svg width="1200" height="675" viewBox="0 0 1200 675" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${input.bgStart}" />
          <stop offset="100%" stop-color="${input.bgEnd}" />
        </linearGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#g)" />
      <circle cx="980" cy="140" r="240" fill="rgba(255,255,255,0.09)" />
      <circle cx="190" cy="540" r="200" fill="rgba(34,211,238,0.14)" />
      <rect x="64" y="388" rx="18" ry="18" width="430" height="42" fill="rgba(15,23,42,0.72)" />
      <text x="86" y="416" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="#22D3EE">${escapeXml(input.badge)}</text>
      <text x="64" y="502" font-family="Arial, sans-serif" font-size="52" font-weight="800" fill="#FFFFFF">${escapeXml(input.title)}</text>
      <text x="64" y="558" font-family="Arial, sans-serif" font-size="26" font-weight="500" fill="rgba(255,255,255,0.88)">${escapeXml(input.subtitle)}</text>
    </svg>`;
    return sharp(Buffer.from(svg)).png().toBuffer();
}

async function uploadDemoPoster(userId: string, fileName: string, poster: Parameters<typeof generateEventPosterPng>[0]): Promise<string> {
    const buffer = await generateEventPosterPng(poster);
    const uploaded = await getStorageProvider().upload({
        file: buffer,
        fileName,
        mimeType: 'image/png',
        fileType: 'image',
        userId,
    });
    return uploaded.publicUrl;
}

async function main() {
    const sqlClient = postgres(DATABASE_URL!, { max: 2 });
    const db = drizzle(sqlClient);

    try {
        const email = 'demo.productora@simpletickets.cl';
        let [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);

        if (!user) {
            const passwordHash = await bcrypt.hash('DemoSimpleTickets123!', 10);
            [user] = await db.insert(users).values({
                email,
                name: 'Sesiones Sur Productora',
                passwordHash,
                role: 'user',
                status: 'verified',
                signupApp: 'simpletickets',
                residenceCountryCode: 'CL',
                timezone: 'America/Santiago',
            }).returning();
        }

        const [membership] = await db.select().from(accountUsers).where(eq(accountUsers.userId, user!.id)).limit(1);
        let accountId = membership?.accountId;
        if (!accountId) {
            const [account] = await db.insert(accounts).values({
                name: 'Sesiones Sur',
                type: 'business',
                ownerUserId: user!.id,
                isPersonal: false,
            }).returning();
            accountId = account!.id;
            await db.insert(accountUsers).values({
                accountId,
                userId: user!.id,
                role: 'owner',
                isDefault: true,
            });
        }

        await db.insert(userPlatformAccess).values({
            userId: user!.id,
            app: 'simpletickets',
            vertical: 'tickets',
            role: 'owner',
            status: 'active',
        }).onConflictDoNothing();

        let [organizer] = await db.select()
            .from(ticketOrganizers)
            .where(eq(ticketOrganizers.slug, 'sesiones-sur'))
            .limit(1);

        if (!organizer) {
            [organizer] = await db.insert(ticketOrganizers).values({
                accountId,
                slug: 'sesiones-sur',
                displayName: 'Sesiones Sur',
                bio: 'Ciclos independientes de música en vivo en Santiago y Valparaíso. Entradas sin comisión de ticketera.',
                contactEmail: email,
                supportEmail: email,
                timezone: 'America/Santiago',
                isDefault: true,
                isPublished: true,
            }).returning();
        }

        // Licencia Productora demo activa 30 días
        const existingLic = await db.select()
            .from(ticketEventLicenses)
            .where(and(eq(ticketEventLicenses.accountId, accountId), eq(ticketEventLicenses.planId, 'producer')))
            .limit(1);
        if (existingLic.length === 0) {
            await db.insert(ticketEventLicenses).values({
                accountId,
                planId: 'producer',
                status: 'active',
                expiresAt: new Date(Date.now() + 30 * 86_400_000),
            });
        }

        // Evento 1: Acústico gratuito con Mapa de Asientos Numerados (ideal para probar checkout -> QR -> PDF -> Transferencia)
        let [event1] = await db.select()
            .from(ticketEvents)
            .where(eq(ticketEvents.slug, 'los-rios-acustico-bellavista'))
            .limit(1);

        const cover1 = await uploadDemoPoster(user!.id, 'demo-los-rios.png', {
            bgStart: '#0B3B49',
            bgEnd: '#0E7490',
            badge: 'SANTIAGO · ASIENTOS NUMERADOS',
            title: 'Los Ríos — Sesión Acústica',
            subtitle: 'Sala SCD Bellavista · Entrada liberada con reserva QR',
        });

        if (!event1) {
            const starts1 = new Date(Date.now() + 7 * 86_400_000);
            const ends1 = new Date(starts1.getTime() + 3 * 3600_000);

            [event1] = await db.insert(ticketEvents).values({
                accountId,
                organizerId: organizer!.id,
                createdByUserId: user!.id,
                slug: 'los-rios-acustico-bellavista',
                title: 'Los Ríos — Sesión Acústica en Bellavista',
                description: 'Show íntimo de lanzamiento del nuevo EP de Los Ríos. Reserva tu butaca numerada sin costo y presenta tu código QR único en el ingreso.',
                attendeeInfo: 'Apertura de puertas 19:30 hrs. Presenta tu PDF o QR digital en puerta.',
                refundPolicyText: 'Si no puedes asistir, puedes transferir tu entrada a otra persona desde tu comprobante.',
                coverImageUrl: cover1,
                category: 'music',
                categories: ['music'],
                modality: 'in_person',
                startsAt: starts1,
                endsAt: ends1,
                timezone: 'America/Santiago',
                venueName: 'Sala SCD Bellavista',
                venueAddress: 'Santa Filomena 110, Recoleta',
                venueCommune: 'Recoleta',
                venueRegion: 'Región Metropolitana',
                totalCapacity: 60,
                maxTicketsPerOrder: 6,
                minAge: 14,
                visibility: 'public',
                status: 'published',
                publishedAt: new Date(),
            }).returning();

            const [ttPlatea] = await db.insert(ticketTypes).values({
                accountId,
                eventId: event1!.id,
                name: 'Platea Baja (Butaca Numerada)',
                description: 'Ubicación preferencial frente al escenario · Reserva sin costo',
                kind: 'free',
                priceAmount: 0,
                quota: 24,
                minPerOrder: 1,
                maxPerOrder: 4,
                visibility: 'public',
                sortOrder: 0,
            }).returning();

            const [ttGaleria] = await db.insert(ticketTypes).values({
                accountId,
                eventId: event1!.id,
                name: 'Galería Alta',
                description: 'Vista panorámica de la sala · Reserva sin costo',
                kind: 'free',
                priceAmount: 0,
                quota: 24,
                minPerOrder: 1,
                maxPerOrder: 4,
                visibility: 'public',
                sortOrder: 1,
            }).returning();

            await db.insert(ticketAccessPoints).values({
                accountId,
                eventId: event1!.id,
                name: 'Puerta Principal Santa Filomena',
                status: 'active',
            });

            const sections = [
                { id: 'sec-platea', name: 'Platea', color: '#0E7490', rows: 3, cols: 6, ticketTypeId: ttPlatea!.id },
                { id: 'sec-galeria', name: 'Galería', color: '#22D3EE', rows: 2, cols: 6, ticketTypeId: ttGaleria!.id },
            ];
            const [seatMap] = await db.insert(ticketSeatMaps).values({
                accountId,
                eventId: event1!.id,
                name: 'Sala SCD Bellavista',
                layout: { stageLabel: 'ESCENARIO', sections },
            }).returning();

            const seatValues: Array<typeof ticketSeats.$inferInsert> = [];
            let yOffset = 0;
            for (const sec of sections) {
                for (let r = 0; r < sec.rows; r += 1) {
                    const rowLabel = String.fromCharCode(65 + r);
                    for (let c = 1; c <= sec.cols; c += 1) {
                        seatValues.push({
                            accountId,
                            eventId: event1!.id,
                            seatMapId: seatMap!.id,
                            ticketTypeId: sec.ticketTypeId,
                            section: sec.name,
                            rowLabel,
                            seatNumber: String(c),
                            label: `${sec.name}-${rowLabel}${c}`,
                            posX: c - 1,
                            posY: yOffset + r,
                            status: 'available',
                        });
                    }
                }
                yOffset += sec.rows + 1;
            }
            await db.insert(ticketSeats).values(seatValues);
        } else {
            await db.update(ticketEvents).set({ coverImageUrl: cover1, ...upcoming(event1, 7, 3) }).where(eq(ticketEvents.id, event1.id));
        }

        // Evento 2: Concierto pagado + cupones + código exclusivo BACKSTAGE100 + promotor DIEGO
        let [event2] = await db.select()
            .from(ticketEvents)
            .where(eq(ticketEvents.slug, 'ciclo-indie-nocturno-valpo'))
            .limit(1);

        const cover2 = await uploadDemoPoster(user!.id, 'demo-ciclo-valpo.png', {
            bgStart: '#1E1B4B',
            bgEnd: '#0E7490',
            badge: 'VALPARAÍSO · MÚSICA EN VIVO',
            title: 'Ciclo Indie Nocturno',
            subtitle: 'Casa de la Música · $0 comisión de plataforma',
        });

        if (!event2) {
            const starts2 = new Date(Date.now() + 14 * 86_400_000);
            const ends2 = new Date(starts2.getTime() + 4 * 3600_000);

            [event2] = await db.insert(ticketEvents).values({
                accountId,
                organizerId: organizer!.id,
                createdByUserId: user!.id,
                slug: 'ciclo-indie-nocturno-valpo',
                title: 'Ciclo Indie Nocturno — Valparaíso',
                description: 'Tres bandas de la escena porteña en una noche continua con sonido en vivo y barra independiente. Precio transparente sin recargo extra.',
                coverImageUrl: cover2,
                category: 'festival',
                categories: ['music', 'festival'],
                modality: 'in_person',
                startsAt: starts2,
                endsAt: ends2,
                timezone: 'America/Santiago',
                venueName: 'Espacio Blanco Valparaíso',
                venueAddress: 'Blanco 1386, Valparaíso',
                venueCommune: 'Valparaíso',
                venueRegion: 'Valparaíso',
                totalCapacity: 350,
                maxTicketsPerOrder: 8,
                minAge: 18,
                visibility: 'public',
                status: 'published',
                publishedAt: new Date(),
            }).returning();

            await db.insert(ticketTypes).values([
                {
                    accountId,
                    eventId: event2!.id,
                    name: 'Preventa 1',
                    description: 'Cupos limitados de lanzamiento',
                    kind: 'paid',
                    priceAmount: 10000,
                    quota: 100,
                    soldCount: 22,
                    minPerOrder: 1,
                    maxPerOrder: 6,
                    visibility: 'public',
                    sortOrder: 0,
                },
                {
                    accountId,
                    eventId: event2!.id,
                    name: 'Entrada General',
                    description: 'Acceso general a pista y escenarios',
                    kind: 'paid',
                    priceAmount: 15000,
                    quota: 220,
                    soldCount: 14,
                    minPerOrder: 1,
                    maxPerOrder: 8,
                    visibility: 'public',
                    sortOrder: 1,
                },
                {
                    accountId,
                    eventId: event2!.id,
                    name: 'Cortesía Prensa & Amigos',
                    description: 'Desbloqueable con código de invitación BACKSTAGE100',
                    kind: 'invitation',
                    priceAmount: 0,
                    quota: 30,
                    minPerOrder: 1,
                    maxPerOrder: 2,
                    visibility: 'code_only',
                    sortOrder: 2,
                },
            ]);

            await db.insert(ticketAccessPoints).values({
                accountId,
                eventId: event2!.id,
                name: 'Acceso Calle Blanco',
                status: 'active',
            });

            await db.insert(ticketCoupons).values([
                {
                    accountId,
                    eventId: event2!.id,
                    code: 'AMIGOS20',
                    description: '20% de descuento comunidad Sesiones Sur',
                    discountType: 'percent',
                    discountValue: 20,
                    maxUses: 100,
                    isActive: true,
                },
                {
                    accountId,
                    eventId: event2!.id,
                    code: 'BACKSTAGE100',
                    description: 'Invitación prensa / invitados especiales',
                    discountType: 'percent',
                    discountValue: 100,
                    maxUses: 30,
                    isActive: true,
                },
            ]).onConflictDoNothing();

            const [promoter] = await db.insert(ticketPromoters).values({
                accountId,
                eventId: event2!.id,
                name: 'Diego RRPP',
                email: 'diego.rrpp@simpletickets.cl',
                code: 'DIEGO',
                notes: JSON.stringify({ commissionType: 'percent', commissionValue: 10 }),
                isActive: true,
            }).returning();

            // Orden pagada de muestra para que Reportes, Ventas y SimpleAdmin muestren cifras reales
            const samplePublicId = 'ORD-DEMO2026';
            const [existingOrder] = await db.select().from(ticketOrders).where(eq(ticketOrders.publicId, samplePublicId)).limit(1);
            if (!existingOrder) {
                const [ord] = await db.insert(ticketOrders).values({
                    publicId: samplePublicId,
                    accessTokenHash: generateOpaqueToken(24),
                    accountId,
                    eventId: event2!.id,
                    promoterId: promoter?.id ?? null,
                    buyerFirstName: 'Camila',
                    buyerLastName: 'Rojas',
                    buyerEmail: 'camila.rojas@ejemplo.cl',
                    subtotalAmount: 20000,
                    discountAmount: 0,
                    platformFeeAmount: 0,
                    totalAmount: 20000,
                    currency: 'CLP',
                    status: 'paid',
                    idempotencyKey: 'seed-demo-order-2026',
                    paidAt: new Date(),
                }).returning();

                const [ev2Type] = await db.select()
                    .from(ticketTypes)
                    .where(eq(ticketTypes.eventId, event2!.id))
                    .limit(1);

                const [oi] = await db.insert(ticketOrderItems).values({
                    orderId: ord!.id,
                    ticketTypeId: ev2Type!.id,
                    ticketTypeNameSnapshot: ev2Type!.name,
                    quantity: 2,
                    unitPrice: 10000,
                    subtotalAmount: 20000,
                }).returning();

                await db.insert(ticketPayments).values({
                    accountId,
                    orderId: ord!.id,
                    provider: 'mercadopago',
                    providerPaymentId: 'mp-demo-987654',
                    amount: 20000,
                    providerFeeAmount: 638,
                    netReceivedAmount: 19362,
                    currency: 'CLP',
                    status: 'approved',
                    confirmedVia: 'webhook',
                    confirmedAt: new Date(),
                });

                const [att] = await db.insert(ticketAttendees).values({
                    accountId,
                    eventId: event2!.id,
                    orderId: ord!.id,
                    firstName: 'Camila',
                    lastName: 'Rojas',
                    email: 'camila.rojas@ejemplo.cl',
                }).returning();

                for (let idx = 1; idx <= 2; idx += 1) {
                    const rawToken = generateOpaqueToken(32);
                    const [tk] = await db.insert(tickets).values({
                        publicCode: `ST-DEMO0${idx}`,
                        accountId,
                        eventId: event2!.id,
                        orderId: ord!.id,
                        orderItemId: oi!.id,
                        ticketTypeId: ev2Type!.id,
                        attendeeId: att!.id,
                        status: 'valid',
                    }).returning();
                    await db.insert(ticketTokens).values({
                        ticketId: tk!.id,
                        tokenHash: hashOpaqueToken(rawToken),
                        tokenEncrypted: encryptTicketQrSecret(rawToken),
                        status: 'active',
                    });
                }

                const demoOrderToken = computeOrderAccessToken(ord!.id, ord!.accessTokenHash);
                console.info(`Orden demo creada -> /orden/${samplePublicId}?token=${demoOrderToken}`);
            }
        } else {
            await db.update(ticketEvents).set({ coverImageUrl: cover2, ...upcoming(event2, 14, 4) }).where(eq(ticketEvents.id, event2.id));
        }

        // Sin Mercado Pago local, la compra pagada se prueba con transferencia.
        await db.update(ticketOrganizers).set({
            acceptsBankTransfer: true,
            bankTransferInstructions: 'Banco de Prueba, cuenta corriente 000-000 (demostración, no transferir).',
        }).where(eq(ticketOrganizers.id, organizer!.id));

        // Funciones modernas de los eventos 1 y 2 (se vuelven a aplicar en cada ejecución).
        await db.update(ticketEvents).set({
            settings: { allowResale: true, preventOrphanSeats: true, certificateEnabled: true, showAttendeeCount: true },
        }).where(eq(ticketEvents.slug, 'los-rios-acustico-bellavista'));
        await db.update(ticketEvents).set({
            settings: {
                allowResale: true, allowReentry: true, dynamicQr: true, cashlessEnabled: true, certificateEnabled: true, donationsEnabled: true,
                donationLabel: 'Apoya a las bandas emergentes', referralEnabled: true, referralFriendPercent: 10, referralGoal: 3, referralReward: 'Una bebida gratis en la barra',
                questions: [
                    { id: 'banda', label: '¿A qué banda vienes a ver?', type: 'text', options: [], required: false, scope: 'order' },
                    { id: 'comida', label: '¿Qué prefieres comer?', type: 'select', options: ['Vegano', 'Vegetariano', 'Como de todo'], required: true, scope: 'attendee' },
                ],
                program: [
                    { id: 'puertas', time: '20:00', title: 'Apertura de puertas', description: '' },
                    { id: 'primera', time: '21:00', title: 'Primera banda', description: 'Set de 45 minutos' },
                    { id: 'cierre', time: '22:30', title: 'Banda principal', description: '' },
                ],
                faqs: [{ id: 'salir', question: '¿Puedo salir y volver a entrar?', answer: 'Sí. Muestra tu entrada al salir y al volver.' }],
            },
        }).where(eq(ticketEvents.id, event2!.id));
        await db.update(ticketTypes).set({
            pricePhases: [{ id: 'lanzamiento', name: 'Lanzamiento', price: 9000, endsAt: null, maxSold: 40 }],
        }).where(and(eq(ticketTypes.eventId, event2!.id), eq(ticketTypes.name, 'Entrada General')));
        const [demoAddon] = await db.select({ id: ticketAddons.id }).from(ticketAddons).where(eq(ticketAddons.eventId, event2!.id)).limit(1);
        if (!demoAddon) {
            await db.insert(ticketAddons).values([
                { accountId, eventId: event2!.id, name: 'Estacionamiento', description: 'Un auto por toda la noche', priceAmount: 5000, stock: 30, sortOrder: 0 },
                { accountId, eventId: event2!.id, name: 'Polera del ciclo', description: 'Retira en la entrada', priceAmount: 12000, stock: 50, sortOrder: 1 },
            ]);
        }

        // Evento 3: Evento agotado (`sold_out`) con Lista de Espera activa
        const [event3] = await db.select()
            .from(ticketEvents)
            .where(eq(ticketEvents.slug, 'sesion-azotea-providencia'))
            .limit(1);

        const cover3 = await uploadDemoPoster(user!.id, 'demo-azotea.png', {
            bgStart: '#18181B',
            bgEnd: '#0E7490',
            badge: 'PROVIDENCIA · CUPOS AGOTADOS',
            title: 'Sesión Secreta en Azotea',
            subtitle: 'Lista de espera abierta por si se liberan entradas',
        });

        if (!event3) {
            const starts3 = new Date(Date.now() + 21 * 86_400_000);
            const ends3 = new Date(starts3.getTime() + 3 * 3600_000);

            const [created3] = await db.insert(ticketEvents).values({
                accountId,
                organizerId: organizer!.id,
                createdByUserId: user!.id,
                slug: 'sesion-azotea-providencia',
                title: 'Sesión Secreta en Azotea — Providencia',
                description: 'Formato íntimo sunset en terraza. Primera tanda completamente agotada; regístrate en la lista de espera para recibir aviso si se liberan cupos.',
                coverImageUrl: cover3,
                category: 'party',
                categories: ['party', 'music'],
                modality: 'in_person',
                startsAt: starts3,
                endsAt: ends3,
                timezone: 'America/Santiago',
                venueName: 'Azotea Providencia',
                venueAddress: 'Av. Providencia 1980, Providencia',
                venueCommune: 'Providencia',
                venueRegion: 'Región Metropolitana',
                totalCapacity: 80,
                maxTicketsPerOrder: 4,
                minAge: 21,
                visibility: 'public',
                status: 'sold_out',
                publishedAt: new Date(),
            }).returning();

            await db.insert(ticketTypes).values({
                accountId,
                eventId: created3!.id,
                name: 'Entrada Sunset',
                description: 'Incluye welcome drink',
                kind: 'paid',
                priceAmount: 18000,
                quota: 80,
                soldCount: 80,
                minPerOrder: 1,
                maxPerOrder: 4,
                visibility: 'public',
                sortOrder: 0,
            });
        } else {
            await db.update(ticketEvents).set({ coverImageUrl: cover3, ...upcoming(event3, 21, 3) }).where(eq(ticketEvents.id, event3.id));
        }

        console.info('Seed SimpleTickets listo:');
        console.info('  - Organizador demo: demo.productora@simpletickets.cl / DemoSimpleTickets123!');
        console.info('  - Evento 1 (gratis + mapa asientos): /evento/los-rios-acustico-bellavista');
        console.info('  - Evento 2 (pagado + cupón AMIGOS20 / BACKSTAGE100 + promotor ?ref=DIEGO): /evento/ciclo-indie-nocturno-valpo');
        console.info('  - Evento 3 (agotado + lista espera): /evento/sesion-azotea-providencia');
    } finally {
        await sqlClient.end();
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
