#!/usr/bin/env tsx
/**
 * Local demo seeder for SimpleFans:
 * Creates verified demo creators (Human SFW, AI Virtual, AI Authorized Twin, Human +18),
 * local sharp-generated visual media inside Vault, collaborative posts, 24h interactive story,
 * PPV unlockable post, Tip Menu, promo links, sample ledger entries, and demo chat thread.
 *
 * Run:
 *   cd services/api && ./node_modules/.bin/tsx.cmd scripts/seed-simplefans-demo.ts
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import sharp from 'sharp';
import { accounts, accountUsers, users, userPlatformAccess } from '../src/db/schema.js';
import { agendaProfessionalProfiles, agendaServices } from '../src/db/schema/agenda.js';
import {
    fansAbuseReports,
    fansBookmarks,
    fansCollectionItems,
    fansCollections,
    fansConversations,
    fansCreatorProfiles,
    fansCreatorQuickReplies,
    fansCreatorVerifications,
    fansCustomRequests,
    fansLedgerEntries,
    fansLiveMessages,
    fansLiveRooms,
    fansMessages,
    fansNotifications,
    fansPostCollaborators,
    fansPostComments,
    fansPostMedia,
    fansPosts,
    fansPromoLinks,
    fansSubscriptions,
    fansTiers,
    fansTipMenuItems,
    fansVaultItems,
    fansVipPasses,
} from '../src/db/schema/fans.js';
import { LocalFansMediaAdapter } from '../src/modules/fans/adapters/local-media.js';
import { FANS_SAAS_PLANS } from '../src/modules/fans/pricing.js';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(scriptDir, '..');

for (const candidate of [path.join(apiRoot, '.env'), path.join(apiRoot, '.env.local')]) {
    if (!existsSync(candidate)) continue;
    for (const line of readFileSync(candidate, 'utf8').split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx <= 0) continue;
        const k = trimmed.slice(0, eqIdx).trim();
        if (k && !process.env[k]) process.env[k] = trimmed.slice(eqIdx + 1).trim();
    }
}

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
    console.error('DATABASE_URL missing.');
    process.exit(1);
}

function escapeXml(str: string): string {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

async function generateDemoCardPng(input: {
    width: number;
    height: number;
    bgStart: string;
    bgEnd: string;
    badge: string;
    title: string;
    subtitle: string;
}): Promise<Buffer> {
    const svg = `
    <svg width="${input.width}" height="${input.height}" viewBox="0 0 ${input.width} ${input.height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${input.bgStart}" />
          <stop offset="100%" stop-color="${input.bgEnd}" />
        </linearGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#g)" />
      <circle cx="${Math.round(input.width * 0.8)}" cy="${Math.round(input.height * 0.2)}" r="${Math.round(input.width * 0.25)}" fill="rgba(255,255,255,0.12)" />
      <circle cx="${Math.round(input.width * 0.18)}" cy="${Math.round(input.height * 0.78)}" r="${Math.round(input.width * 0.2)}" fill="rgba(255,255,255,0.08)" />
      <rect x="40" y="42" rx="18" ry="18" width="${Math.min(input.width - 80, Math.max(180, input.badge.length * 14 + 44))}" height="38" fill="rgba(15,23,42,0.72)" />
      <text x="62" y="67" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="#FFFFFF">${escapeXml(input.badge)}</text>
      <text x="44" y="${input.height - 98}" font-family="Arial, sans-serif" font-size="${input.width > 500 ? 40 : 28}" font-weight="800" fill="#FFFFFF">${escapeXml(input.title)}</text>
      <text x="44" y="${input.height - 56}" font-family="Arial, sans-serif" font-size="${input.width > 500 ? 22 : 17}" font-weight="500" fill="rgba(255,255,255,0.88)">${escapeXml(input.subtitle)}</text>
    </svg>`;
    return sharp(Buffer.from(svg)).png().toBuffer();
}

async function ensureDemoUser(db: any, email: string, name: string, countryCode: string) {
    const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existing) return existing;
    const passwordHash = await bcrypt.hash('DemoSimpleFans123!', 10);
    const [created] = await db.insert(users).values({
        email,
        name,
        passwordHash,
        role: 'user',
        status: 'verified',
        signupApp: 'simplefans',
        residenceCountryCode: countryCode,
    }).returning();

    const [account] = await db.insert(accounts).values({
        name,
        type: 'general',
        ownerUserId: created.id,
        isPersonal: true,
    }).returning();

    await db.insert(accountUsers).values({
        accountId: account.id,
        userId: created.id,
        role: 'owner',
        isDefault: true,
    });

    await db.insert(userPlatformAccess).values({
        userId: created.id,
        app: 'simplefans',
        role: 'creator',
        status: 'active',
    });

    return created;
}

async function main() {
    const client = postgres(DATABASE_URL!, { max: 1 });
    const db = drizzle(client);
    const media = new LocalFansMediaAdapter();

    try {
        const resetRequested = process.argv.includes('--reset');
        const existingPosts = await db.select({ id: fansPosts.id }).from(fansPosts).limit(1);
        if (existingPosts.length > 0 && !resetRequested) {
            console.log('SimpleFans demo data already seeded. Use --reset to recreate.');
            return;
        }
        await db.delete(fansCreatorProfiles);

        const valUser = await ensureDemoUser(db, 'valentina.demo@simplefans.local', 'Valentina Ríos', 'CL');
        const novaUser = await ensureDemoUser(db, 'operador.nova@simplefans.local', 'Estudio Nova Digital', 'US');
        const camilaUser = await ensureDemoUser(db, 'camila.twin@simplefans.local', 'Camila Vega', 'MX');
        const sofiUser = await ensureDemoUser(db, 'sofi.studio@simplefans.local', 'Sofía Mendoza', 'AR');
        const fanUser = await ensureDemoUser(db, 'fan.demo@simplefans.local', 'Lucas Fan Demo', 'CL');

        async function createAvatarVault(
            profileId: string,
            bgStart: string,
            bgEnd: string,
            initials: string,
            assetFileName?: string,
        ) {
            const demoAssetPath = assetFileName ? path.join(apiRoot, 'assets', 'fans-demo', assetFileName) : null;
            let buf: Buffer;
            let mimeType = 'image/png';
            let ext = 'png';
            if (demoAssetPath && existsSync(demoAssetPath)) {
                buf = await sharp(readFileSync(demoAssetPath))
                    .resize(512, 512, { fit: 'cover' })
                    .jpeg({ quality: 88 })
                    .toBuffer();
                mimeType = 'image/jpeg';
                ext = 'jpg';
            } else {
                const svg = `
                <svg width="400" height="400" viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg">
                  <defs>
                    <linearGradient id="ag" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stop-color="${bgStart}" />
                      <stop offset="100%" stop-color="${bgEnd}" />
                    </linearGradient>
                  </defs>
                  <rect width="400" height="400" fill="url(#ag)" />
                  <circle cx="310" cy="95" r="95" fill="rgba(255,255,255,0.12)" />
                  <circle cx="95" cy="310" r="80" fill="rgba(255,255,255,0.08)" />
                  <text x="200" y="226" text-anchor="middle" font-family="Arial, sans-serif" font-size="112" font-weight="800" fill="#FFFFFF">${escapeXml(initials)}</text>
                </svg>`;
                buf = await sharp(Buffer.from(svg)).png().toBuffer();
            }
            const saved = await media.savePrivateAsset({
                creatorProfileId: profileId,
                fileName: `${initials.toLowerCase()}.${ext}`,
                mimeType,
                mediaType: 'image',
                buffer: buf,
            });
            const [item] = await db.insert(fansVaultItems).values({
                creatorProfileId: profileId,
                folderName: '__profile_public__',
                title: `Avatar ${initials}`,
                mediaType: 'image',
                storageKey: saved.storageKey,
                previewKey: saved.previewKey,
                mimeType,
                sizeBytes: saved.sizeBytes,
                width: saved.width,
                height: saved.height,
            }).returning();
            return `/api/fans/public-avatar/${item.id}`;
        }

        async function createPostVaultAsset(
            profileId: string,
            ownerUserId: string,
            opts: { bgStart: string; bgEnd: string; badge: string; title: string; subtitle: string; folder: string; assetFileName?: string },
        ) {
            const demoAssetPath = opts.assetFileName ? path.join(apiRoot, 'assets', 'fans-demo', opts.assetFileName) : null;
            let buf: Buffer;
            let mimeType = 'image/png';
            let ext = 'png';
            if (demoAssetPath && existsSync(demoAssetPath)) {
                buf = await sharp(readFileSync(demoAssetPath))
                    .resize(900, 1125, { fit: 'cover' })
                    .jpeg({ quality: 88 })
                    .toBuffer();
                mimeType = 'image/jpeg';
                ext = 'jpg';
            } else {
                buf = await generateDemoCardPng({
                    width: 900,
                    height: 1120,
                    bgStart: opts.bgStart,
                    bgEnd: opts.bgEnd,
                    badge: opts.badge,
                    title: opts.title,
                    subtitle: opts.subtitle,
                });
            }
            const saved = await media.savePrivateAsset({
                creatorProfileId: profileId,
                fileName: `${randomUUID().slice(0, 8)}.${ext}`,
                mimeType,
                mediaType: 'image',
                buffer: buf,
            });
            const [item] = await db.insert(fansVaultItems).values({
                creatorProfileId: profileId,
                uploadedByUserId: ownerUserId,
                folderName: opts.folder,
                title: opts.title,
                mediaType: 'image',
                storageKey: saved.storageKey,
                previewKey: saved.previewKey,
                mimeType,
                sizeBytes: saved.sizeBytes,
                width: saved.width,
                height: saved.height,
            }).returning();
            return item;
        }

        // Ensure Valentina has a published SimpleAgenda profile for 1-on-1 coaching sessions
        const [valAccountRow] = await db.select().from(accountUsers).where(eq(accountUsers.userId, valUser.id)).limit(1);
        let [valAgenda] = await db.select().from(agendaProfessionalProfiles).where(eq(agendaProfessionalProfiles.slug, 'valentina-fit')).limit(1);
        if (!valAgenda) {
            const [byUser] = await db.select().from(agendaProfessionalProfiles).where(eq(agendaProfessionalProfiles.userId, valUser.id)).limit(1);
            valAgenda = byUser;
        }
        if (!valAgenda) {
            const [insertedAgenda] = await db.insert(agendaProfessionalProfiles).values({
                accountId: valAccountRow?.accountId ?? null,
                userId: valUser.id,
                slug: 'valentina-fit',
                isPublished: true,
                profession: 'Entrenadora & Coach Nutricional',
                displayName: 'Valentina Ríos',
                headline: 'Sesiones online 1 a 1 de entrenamiento funcional y pauta nutricional',
                currency: 'CLP',
                servesOnline: true,
                servesPresential: false,
            }).returning();
            valAgenda = insertedAgenda;
        } else {
            await db.update(agendaProfessionalProfiles).set({
                slug: 'valentina-fit',
                isPublished: true,
            }).where(eq(agendaProfessionalProfiles.id, valAgenda.id));
        }
        const existingAgendaServices = await db.select({ id: agendaServices.id }).from(agendaServices).where(eq(agendaServices.professionalId, valAgenda.id));
        if (existingAgendaServices.length === 0) {
            await db.insert(agendaServices).values([
                {
                    professionalId: valAgenda.id,
                    name: 'Asesoría Entreno + Nutrición 1 a 1',
                    description: 'Evaluación completa por videollamada con plan mensual adaptado.',
                    durationMinutes: 50,
                    price: '29990.00',
                    currency: 'CLP',
                    isOnline: true,
                    isPresential: false,
                    isActive: true,
                    position: 0,
                },
                {
                    professionalId: valAgenda.id,
                    name: 'Corrección de técnica Express',
                    description: 'Revisión en vivo de postura y levantamiento.',
                    durationMinutes: 30,
                    price: '18990.00',
                    currency: 'CLP',
                    isOnline: true,
                    isPresential: false,
                    isActive: true,
                    position: 1,
                },
            ]);
        }

        const [valProfile] = await db.insert(fansCreatorProfiles).values({
            userId: valUser.id,
            operatorUserId: valUser.id,
            handle: 'valentina_fit',
            displayName: 'Valentina Ríos',
            headline: 'Entrenamiento funcional, nutrición real y rutinas privadas en vivo',
            bio: 'Atleta chilena. 0% de intermediarios: todo lo que aportas financia nuevas rutinas y sesiones 1 a 1.',
            category: 'fitness',
            countryCode: 'CL',
            currency: 'USD',
            creatorKind: 'human_verified',
            contentLane: 'sfw',
            verificationStatus: 'verified',
            saasPlan: 'creator',
            storageQuotaBytes: FANS_SAAS_PLANS.creator.storageQuotaBytes,
            usdcWalletAddress: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
            usdcNetwork: 'base',
            usdcConnectedAt: new Date(),
            customDomain: 'valentinafit.cl',
            customDomainVerified: true,
            featuredUntil: new Date(Date.now() + 14 * 86_400_000),
            agendaSlug: 'valentina-fit',
            linkInBioTheme: {
                accentColor: '#0284C7',
                layoutStyle: 'editorial',
                ctaLabel: 'Unirme al Club VIP',
                externalLinks: [
                    { label: 'Canal YouTube Entreno', url: 'https://youtube.com/@valentinafit' },
                    { label: 'Instagram Oficial', url: 'https://instagram.com/valentina_fit' },
                ],
            },
            followersCount: 1480,
            subscribersCount: 312,
        }).returning();

        const [novaProfile] = await db.insert(fansCreatorProfiles).values({
            userId: novaUser.id,
            operatorUserId: novaUser.id,
            handle: 'novacloud_ia',
            displayName: 'Nova Cloud IA',
            headline: 'Personaje Virtual IA 24/7 · Moda futurista, roleplay creativo y arte 3D',
            bio: 'Perfil IA transparente operado por Estudio Nova Digital. Arte generativo diario, chat 24/7 con asistente automático y colecciones exclusivas.',
            category: 'ai_virtual',
            countryCode: 'US',
            currency: 'USD',
            creatorKind: 'ai_virtual',
            contentLane: 'sfw',
            verificationStatus: 'verified',
            aiAssistantEnabled: true,
            aiDisclosureText: 'Personaje IA 100% virtual operado con transparencia en SimpleFans.',
            saasPlan: 'studio',
            storageQuotaBytes: FANS_SAAS_PLANS.studio.storageQuotaBytes,
            usdcWalletAddress: '0x8626f6940E2eb28930eFb4CeF49B2d1F2C9C1199',
            usdcNetwork: 'base',
            usdcConnectedAt: new Date(),
            linkInBioTheme: {
                accentColor: '#7C3AED',
                layoutStyle: 'cards',
                ctaLabel: 'Entrar a Galería IA',
                externalLinks: [],
            },
            followersCount: 2340,
            subscribersCount: 418,
        }).returning();

        const [camilaProfile] = await db.insert(fansCreatorProfiles).values({
            userId: camilaUser.id,
            operatorUserId: camilaUser.id,
            twinRealPersonUserId: camilaUser.id,
            handle: 'camila_twin',
            displayName: 'Camila Vega · IA Twin',
            headline: 'Gemelo Digital autorizado de Camila Vega · Responde dudas de fotografía 24h',
            bio: 'Versión IA entrenada y autorizada por Camila Vega con contrato de imagen verificado.',
            category: 'photography',
            countryCode: 'MX',
            currency: 'USD',
            creatorKind: 'ai_authorized_twin',
            contentLane: 'sfw',
            verificationStatus: 'verified',
            aiAssistantEnabled: true,
            aiDisclosureText: 'Gemelo IA autorizado por la creadora real Camila Vega (identidad verificada).',
            saasPlan: 'creator',
            storageQuotaBytes: FANS_SAAS_PLANS.creator.storageQuotaBytes,
            usdcWalletAddress: '0xdD2FD4581271e230360230F9337D5c0430Bf44C0',
            usdcNetwork: 'base',
            usdcConnectedAt: new Date(),
            followersCount: 890,
            subscribersCount: 145,
        }).returning();

        const [sofiProfile] = await db.insert(fansCreatorProfiles).values({
            userId: sofiUser.id,
            operatorUserId: sofiUser.id,
            handle: 'sofi_studio',
            displayName: 'Sofía Mendoza +18',
            headline: 'Sesiones editoriales exclusivas +18 · Cobro directo en Dólar Digital (USDC)',
            bio: 'Creadora verificada con mayoría de edad acreditada. Colaboraciones oficiales sin comisiones de plataforma.',
            category: 'glamour',
            countryCode: 'AR',
            currency: 'USD',
            creatorKind: 'human_verified',
            contentLane: 'adult_verified',
            verificationStatus: 'verified',
            featuredUntil: new Date(Date.now() + 10 * 86_400_000),
            saasPlan: 'creator',
            storageQuotaBytes: FANS_SAAS_PLANS.creator.storageQuotaBytes,
            usdcWalletAddress: '0x2546BcD3c84621e976D8185a91A922aE77ECEc30',
            usdcNetwork: 'base',
            usdcConnectedAt: new Date(),
            escrowHoldDays: 0,
            followersCount: 3190,
            subscribersCount: 520,
        }).returning();

        // Generate local photo & fallback avatars cleanly
        const [valAvatar, novaAvatar, camilaAvatar, sofiAvatar] = await Promise.all([
            createAvatarVault(valProfile.id, '#0284C7', '#0F172A', 'VR', 'valentina-avatar.jpg'),
            createAvatarVault(novaProfile.id, '#7C3AED', '#1E1B4B', 'NC', 'novacloud-avatar.jpg'),
            createAvatarVault(camilaProfile.id, '#0D9488', '#042F2E', 'CT', 'camila-avatar.jpg'),
            createAvatarVault(sofiProfile.id, '#E11D48', '#4C0519', 'SM', 'sofi-avatar.jpg'),
        ]);

        await Promise.all([
            db.update(fansCreatorProfiles).set({ avatarUrl: valAvatar }).where(eq(fansCreatorProfiles.id, valProfile.id)),
            db.update(fansCreatorProfiles).set({ avatarUrl: novaAvatar }).where(eq(fansCreatorProfiles.id, novaProfile.id)),
            db.update(fansCreatorProfiles).set({ avatarUrl: camilaAvatar }).where(eq(fansCreatorProfiles.id, camilaProfile.id)),
            db.update(fansCreatorProfiles).set({ avatarUrl: sofiAvatar }).where(eq(fansCreatorProfiles.id, sofiProfile.id)),
        ]);

        // Give Valentina a real cover photo banner from demo terrace asset
        const coverBufPath = path.join(apiRoot, 'assets', 'fans-demo', 'valentina-post-terrace.jpg');
        if (existsSync(coverBufPath)) {
            const coverBuf = await sharp(readFileSync(coverBufPath)).resize(1200, 480, { fit: 'cover' }).jpeg({ quality: 86 }).toBuffer();
            const savedCover = await media.savePrivateAsset({
                creatorProfileId: valProfile.id,
                fileName: 'valentina-cover.jpg',
                mimeType: 'image/jpeg',
                mediaType: 'image',
                buffer: coverBuf,
            });
            const [coverItem] = await db.insert(fansVaultItems).values({
                creatorProfileId: valProfile.id,
                folderName: '__profile_public__',
                title: 'Portada Valentina',
                mediaType: 'image',
                storageKey: savedCover.storageKey,
                previewKey: savedCover.previewKey,
                mimeType: 'image/jpeg',
                sizeBytes: savedCover.sizeBytes,
                width: savedCover.width,
                height: savedCover.height,
            }).returning();
            await db.update(fansCreatorProfiles).set({ coverUrl: `/api/fans/public-avatar/${coverItem.id}` }).where(eq(fansCreatorProfiles.id, valProfile.id));
        }

        // Tiers & Bundles (with trialDays & quarterly discounts)
        const [valTier] = await db.insert(fansTiers).values([
            {
                creatorProfileId: valProfile.id,
                name: 'Club Entreno VIP (Mensual)',
                description: 'Todas mis rutinas semanales en 4K, dieta editable y chat directo sin filtros.',
                priceAmount: 10,
                currency: 'USD',
                billingPeriodDays: 30,
                trialDays: 3,
                perksJson: ['3 días prueba gratis', 'Rutinas semanales full HD', 'DM prioritario 0% comisión'],
            },
            {
                creatorProfileId: valProfile.id,
                name: 'Bundle Trimestral VIP (-17%)',
                description: '3 meses completos + guía PDF de nutrición + acceso a Co-Streams.',
                priceAmount: 24,
                currency: 'USD',
                billingPeriodDays: 90,
                trialDays: 0,
                perksJson: ['Ahorra 17% vs mensual', 'Guía PDF completa', 'Co-Streams sin límites'],
            },
            {
                creatorProfileId: novaProfile.id,
                name: 'Acceso Galería IA 4K',
                description: 'Sets diarios generados con dirección artística + chat interactivo 24/7.',
                priceAmount: 14,
                currency: 'USD',
                billingPeriodDays: 30,
                trialDays: 7,
                perksJson: ['7 días de prueba', 'Sets diarios sin marca de agua', 'Respuestas IA ilimitadas'],
            },
            {
                creatorProfileId: camilaProfile.id,
                name: 'Taller & Retratos MX',
                description: 'Presupuestos de presets, backstage y Q&A con mi Gemelo IA.',
                priceAmount: 11,
                currency: 'USD',
                billingPeriodDays: 30,
                trialDays: 0,
                perksJson: ['Presets Lightroom mensuales', 'Tutoriales de iluminación', 'Gemelo IA 24h'],
            },
            {
                creatorProfileId: sofiProfile.id,
                name: 'Backstage Privado +18',
                description: 'Catálogo adulto completo con cobro directo en Dólar Digital (USDC).',
                priceAmount: 18,
                currency: 'USD',
                billingPeriodDays: 30,
                trialDays: 0,
                perksJson: ['Acceso galería +18 completa', 'Colaboraciones exclusivas', 'Prioridad en pedidos personalizados'],
            },
        ]).returning();

        await db.insert(fansTipMenuItems).values([
            {
                creatorProfileId: valProfile.id,
                title: 'Revisión de tu técnica en video',
                description: 'Te envío feedback en audio de tu postura y serie.',
                priceAmount: 7,
                currency: 'USD',
            },
            {
                creatorProfileId: valProfile.id,
                title: 'Café energético post-entreno',
                description: 'Mención en mis historias de 24h.',
                priceAmount: 3,
                currency: 'USD',
            },
            {
                creatorProfileId: novaProfile.id,
                title: 'Prompt personalizado en 4K',
                description: 'Elige escenario, paleta y estética para el set del viernes.',
                priceAmount: 9,
                currency: 'USD',
            },
        ]);

        // Vault items + Posts (Public photo, Carousel, PPV Collab, Subscribers +18, Interactive Stories)
        const vPost1 = await createPostVaultAsset(valProfile.id, valUser.id, {
            bgStart: '#0284C7',
            bgEnd: '#0F172A',
            badge: 'PUBLICACIÓN GRATUITA · REAL CL',
            title: 'Rutina Express 20 Minutos',
            subtitle: '0% comisión · Sube tu nivel con entrenamiento real',
            folder: 'Rutinas',
            assetFileName: 'valentina-post-fitness.jpg',
        });
        const vPost2Ppv = await createPostVaultAsset(valProfile.id, valUser.id, {
            bgStart: '#0369A1',
            bgEnd: '#1E293B',
            badge: 'ADELANTO GRATIS 1/2 · COLLAB 70/30',
            title: 'Pack Glúteo & Core 4K',
            subtitle: 'Foto 1 liberada como muestra · Desbloquea el set completo',
            folder: 'PPV Packs',
            assetFileName: 'camila-post-collab.jpg',
        });
        const vPost2PpvSlide2 = await createPostVaultAsset(valProfile.id, valUser.id, {
            bgStart: '#0F172A',
            bgEnd: '#0284C7',
            badge: 'EXCLUSIVO 2/2 · BLOQUEADO',
            title: 'Guía & Rutina Completa 4K',
            subtitle: 'Incluye colaboración 70/30 con @camila_twin',
            folder: 'PPV Packs',
        });
        const vStoryVal = await createPostVaultAsset(valProfile.id, valUser.id, {
            bgStart: '#0EA5E9',
            bgEnd: '#0F172A',
            badge: 'HISTORIA 24H · ENCUESTA EN VIVO',
            title: '¿Qué grabamos mañana?',
            subtitle: 'Vota ahora y participa por un acceso VIP',
            folder: 'Stories',
            assetFileName: 'valentina-post-terrace.jpg',
        });
        const vNovaPost = await createPostVaultAsset(novaProfile.id, novaUser.id, {
            bgStart: '#7C3AED',
            bgEnd: '#1E1B4B',
            badge: 'CARRUSEL 1/3 · PERFIL IA VERIFICADO',
            title: 'Colección Cyber-Andes 2026',
            subtitle: 'Operado por Estudio Nova · Etiqueta IA inmutable',
            folder: 'Cyber Andes',
            assetFileName: 'novacloud-post-cyber.jpg',
        });
        const vNovaSlide2 = await createPostVaultAsset(novaProfile.id, novaUser.id, {
            bgStart: '#4F46E5',
            bgEnd: '#0F172A',
            badge: 'CARRUSEL 2/3 · ARTE CONCEPTUAL',
            title: 'Atardecer Neón Atacama',
            subtitle: 'Render 4K exclusivo disponible para VIPs',
            folder: 'Cyber Andes',
        });
        const vNovaSlide3 = await createPostVaultAsset(novaProfile.id, novaUser.id, {
            bgStart: '#0284C7',
            bgEnd: '#312E81',
            badge: 'CARRUSEL 3/3 · PROMPT & DETRÁS',
            title: 'Proceso & Composición IA',
            subtitle: 'Cero catfishing · Transparencia certificada',
            folder: 'Cyber Andes',
        });
        const vStoryNova = await createPostVaultAsset(novaProfile.id, novaUser.id, {
            bgStart: '#8B5CF6',
            bgEnd: '#1E1B4B',
            badge: 'HISTORIA 24H · PERFIL IA',
            title: 'Nuevo Look Cyber-Andes',
            subtitle: 'Elige la paleta del próximo drop',
            folder: 'Stories',
            assetFileName: 'novacloud-post-cyber.jpg',
        });
        const vStorySofi = await createPostVaultAsset(sofiProfile.id, sofiUser.id, {
            bgStart: '#E11D48',
            bgEnd: '#1F0A14',
            badge: 'HISTORIA 24H · +18',
            title: 'Backstage Buenos Aires',
            subtitle: 'Cobro directo en Dólar Digital (USDC)',
            folder: 'Stories',
            assetFileName: 'sofi-post-glam.jpg',
        });
        const vSofiPost = await createPostVaultAsset(sofiProfile.id, sofiUser.id, {
            bgStart: '#BE123C',
            bgEnd: '#3B0764',
            badge: 'EXCLUSIVO +18 · VERIFICADO',
            title: 'Editorial Nocturna Buenos Aires',
            subtitle: 'Cobro directo en Dólar Digital (USDC)',
            folder: 'Editorial',
            assetFileName: 'sofi-post-glam.jpg',
        });

        await db.insert(fansPosts).values([
            {
                id: '11111111-1111-4111-8111-111111111101',
                creatorProfileId: valProfile.id,
                authorUserId: valUser.id,
                postType: 'reel',
                caption: 'Arrancamos la semana sin intermediarios abusivos 💪 Aquí en SimpleFans nos quedamos con el 100% tras el procesador. ¿Ya probaste mi bloque de core de 20 minutos?',
                tagsJson: ['fitness', 'chile', 'ceroComision'],
                visibility: 'public_sfw',
                contentLane: 'sfw',
                moderationStatus: 'published',
                isPinned: true,
                goalTitle: 'Meta comunitaria: Set completo 45 min para VIPs',
                goalTargetAmount: 100,
                goalRaisedAmount: 65,
                likesCount: 184,
                commentsCount: 12,
                viewsCount: 1420,
            },
            {
                id: '11111111-1111-4111-8111-111111111102',
                creatorProfileId: novaProfile.id,
                authorUserId: novaUser.id,
                postType: 'feed',
                caption: 'Desliza este carrusel 3x de Cyber-Andes 2026 🎨 Recuerda: soy un Perfil IA 100% transparente operado por Estudio Nova Digital — cero catfishing.',
                tagsJson: ['perfilIA', 'arte3d', 'cyberpunk'],
                visibility: 'public_sfw',
                contentLane: 'sfw',
                moderationStatus: 'published',
                likesCount: 249,
                commentsCount: 19,
            },
            {
                id: '11111111-1111-4111-8111-111111111103',
                creatorProfileId: valProfile.id,
                authorUserId: valUser.id,
                postType: 'feed',
                caption: '🔥 Colaboración oficial grabada junto a @camila_twin! Desbloquea este set exclusivo completo ahora.',
                tagsJson: ['collab', 'exclusivo', 'latam'],
                visibility: 'ppv',
                ppvPriceAmount: 5,
                freePreviewCount: 1,
                currency: 'USD',
                contentLane: 'sfw',
                moderationStatus: 'published',
                likesCount: 92,
                unlocksCount: 27,
                viewsCount: 640,
            },
            {
                id: '11111111-1111-4111-8111-111111111104',
                creatorProfileId: sofiProfile.id,
                authorUserId: sofiUser.id,
                postType: 'feed',
                caption: 'Nueva sesión privada en contenido +18 verificado. Protegido con acceso firmado y cobro directo en Dólar Digital (USDC).',
                tagsJson: ['adulto', 'exclusivo', 'verificado'],
                visibility: 'subscribers_only',
                ppvPriceAmount: 0,
                currency: 'USD',
                contentLane: 'adult_verified',
                moderationStatus: 'published',
                likesCount: 315,
                unlocksCount: 64,
            },
            {
                id: '11111111-1111-4111-8111-111111111105',
                creatorProfileId: valProfile.id,
                authorUserId: valUser.id,
                postType: 'story',
                caption: 'Encuesta rápida de 24h para la sesión en vivo de este jueves 👇',
                visibility: 'public_sfw',
                contentLane: 'sfw',
                moderationStatus: 'published',
                expiresAt: new Date(Date.now() + 23 * 3600 * 1000),
                interactiveJson: {
                    question: '¿Qué entrenamos en el Live del jueves?',
                    options: [
                        { key: 'opt_1', label: 'HIIT 25 min sin equipo' },
                        { key: 'opt_2', label: 'Glúteo + Movilidad' },
                    ],
                },
                likesCount: 63,
            },
            {
                id: '11111111-1111-4111-8111-111111111106',
                creatorProfileId: novaProfile.id,
                authorUserId: novaUser.id,
                postType: 'story',
                caption: 'Vota el próximo estilo para Nova Cloud IA ✨',
                visibility: 'public_sfw',
                contentLane: 'sfw',
                moderationStatus: 'published',
                expiresAt: new Date(Date.now() + 22 * 3600 * 1000),
                interactiveJson: {
                    question: '¿Qué estética prefieres?',
                    options: [
                        { key: 'opt_1', label: 'Neón Futurista' },
                        { key: 'opt_2', label: 'Patagonia Digital' },
                    ],
                },
                likesCount: 91,
            },
            {
                id: '11111111-1111-4111-8111-111111111107',
                creatorProfileId: sofiProfile.id,
                authorUserId: sofiUser.id,
                postType: 'story',
                caption: 'Adelanto backstage +18 Buenos Aires 🔥',
                visibility: 'public_sfw',
                contentLane: 'adult_verified',
                moderationStatus: 'published',
                expiresAt: new Date(Date.now() + 21 * 3600 * 1000),
                interactiveJson: {
                    question: '¿Colaboración esta semana?',
                    options: [
                        { key: 'opt_1', label: 'Sí, en vivo' },
                        { key: 'opt_2', label: 'Set fotos 4K' },
                    ],
                },
                likesCount: 118,
            },
        ]);

        await db.insert(fansPostMedia).values([
            { postId: '11111111-1111-4111-8111-111111111101', vaultItemId: vPost1.id, sortOrder: 0 },
            { postId: '11111111-1111-4111-8111-111111111102', vaultItemId: vNovaPost.id, sortOrder: 0 },
            { postId: '11111111-1111-4111-8111-111111111102', vaultItemId: vNovaSlide2.id, sortOrder: 1 },
            { postId: '11111111-1111-4111-8111-111111111102', vaultItemId: vNovaSlide3.id, sortOrder: 2 },
            { postId: '11111111-1111-4111-8111-111111111103', vaultItemId: vPost2Ppv.id, sortOrder: 0 },
            { postId: '11111111-1111-4111-8111-111111111103', vaultItemId: vPost2PpvSlide2.id, sortOrder: 1 },
            { postId: '11111111-1111-4111-8111-111111111104', vaultItemId: vSofiPost.id, sortOrder: 0 },
            { postId: '11111111-1111-4111-8111-111111111105', vaultItemId: vStoryVal.id, sortOrder: 0 },
            { postId: '11111111-1111-4111-8111-111111111106', vaultItemId: vStoryNova.id, sortOrder: 0 },
            { postId: '11111111-1111-4111-8111-111111111107', vaultItemId: vStorySofi.id, sortOrder: 0 },
        ]);

        // Collab record with consent already signed
        await db.insert(fansPostCollaborators).values({
            postId: '11111111-1111-4111-8111-111111111103',
            creatorProfileId: valProfile.id,
            collaboratorProfileId: camilaProfile.id,
            roleLabel: 'Fotografía & Co-autora',
            revenueSharePct: 30,
            consentStatus: 'accepted',
            consentedAt: new Date(),
        });

        // Promo links (regular + limited flash promo) + Collections + VIP 24h Pass + Quick Replies
        await db.insert(fansPromoLinks).values([
            {
                creatorProfileId: valProfile.id,
                code: 'IGREELS15',
                sourceLabel: 'Instagram Bio Link',
                discountPct: 15,
                clicksCount: 142,
                conversionsCount: 19,
            },
            {
                creatorProfileId: valProfile.id,
                code: 'VERANO20',
                sourceLabel: 'Promo Flash 48h',
                discountPct: 20,
                clicksCount: 38,
                conversionsCount: 3,
                maxRedemptions: 25,
                expiresAt: new Date(Date.now() + 48 * 3_600_000),
            },
        ]);

        const [valCollection] = await db.insert(fansCollections).values({
            creatorProfileId: valProfile.id,
            title: 'Pack Verano Glúteo & Core (3 archivos)',
            description: 'Rutina completa en estudio + sesión backstage + guía imprimible en un solo pago directo.',
            priceAmount: 14,
            currency: 'USD',
            coverVaultItemId: vPost2Ppv.id,
            isActive: true,
            salesCount: 6,
        }).returning();

        await db.insert(fansCollectionItems).values([
            { collectionId: valCollection.id, vaultItemId: vPost1.id, sortOrder: 0 },
            { collectionId: valCollection.id, vaultItemId: vPost2Ppv.id, sortOrder: 1 },
            { collectionId: valCollection.id, vaultItemId: vPost2PpvSlide2.id, sortOrder: 2 },
        ]);

        await db.insert(fansVipPasses).values({
            creatorProfileId: valProfile.id,
            code: 'PASE24EXCL',
            label: 'Pase exclusivo 24h de bienvenida',
            durationHours: 24,
            maxRedemptions: 30,
            redemptionsCount: 4,
            isActive: true,
        });

        await db.insert(fansCreatorQuickReplies).values([
            {
                creatorProfileId: novaProfile.id,
                title: 'Bienvenida IA',
                body: '¡Hola {nombre}! Gracias por escribirme ✨ ¿Te envío el adelanto en 4K de Cyber-Andes?',
                sortOrder: 0,
            },
            {
                creatorProfileId: valProfile.id,
                title: 'Bienvenida VIP',
                body: '¡Hola {nombre}! Qué gusto verte por acá 💪 ¿Buscas rutina de glúteo, core o sesión 1 a 1?',
                sortOrder: 0,
            },
            {
                creatorProfileId: valProfile.id,
                title: 'Cupón Flash',
                body: 'Te dejo mi promo flash de 20% por 48h: /creador/valentina_fit?promo=VERANO20 🔥',
                sortOrder: 1,
            },
        ]);

        const [conv] = await db.insert(fansConversations).values({
            creatorProfileId: novaProfile.id,
            fanUserId: fanUser.id,
            lastMessagePreview: '¡Bienvenido! Soy Nova IA — pregunta lo que quieras sobre Cyber-Andes.',
            fanUnreadCount: 1,
        }).returning();

        await db.insert(fansMessages).values({
            conversationId: conv.id,
            senderUserId: novaUser.id,
            senderKind: 'ai_assistant',
            body: '¡Bienvenido! Soy Nova Cloud IA (Asistente IA transparente). ¿Quieres que te recomiende el set Cyber-Andes en 4K?',
            isAiGenerated: true,
        });

        await db.insert(fansLedgerEntries).values({
            transactionGroupId: randomUUID(),
            creatorProfileId: valProfile.id,
            beneficiaryUserId: valUser.id,
            payerUserId: fanUser.id,
            entryType: 'subscription',
            recipientRole: 'creator',
            grossAmount: 10,
            gatewayFeeAmount: 0,
            simpleFeeAmount: 0,
            netAmount: 10,
            currency: 'USD',
            paymentLane: 'sfw',
            paymentMethod: 'mercadopago',
            referenceId: 'mp_seed_001',
            status: 'available',
            availableAt: new Date(),
            metadataJson: { tierId: valTier.id, paymentMethodLabel: 'Mercado Pago' },
        });

        // Seed 1 pending identity check + 1 open abuse report so SimpleAdmin /fans moderation works immediately
        await db.insert(fansCreatorVerifications).values({
            profileId: valProfile.id,
            applicantUserId: valUser.id,
            kind: 'human_2257',
            fullLegalName: 'Valentina Ríos Demo',
            birthDate: '1997-04-12',
            documentCountry: 'CL',
            documentLast4: '8492',
            livenessSelfieConfirmed: true,
            likenessContractAccepted: true,
            status: 'pending',
            evidenceNotes: 'Solicitud de ejemplo para revisión de identidad en SimpleAdmin.',
        });

        await db.insert(fansAbuseReports).values({
            reporterUserId: fanUser.id,
            targetProfileId: novaProfile.id,
            reason: 'undisclosed_ai',
            details: 'Reporte demo de prueba para validar consola SimpleAdmin.',
            status: 'open',
        });

        await db.insert(fansBookmarks).values({
            fanUserId: fanUser.id,
            postId: '11111111-1111-4111-8111-111111111101',
        });

        const [seedComment] = await db.insert(fansPostComments).values({
            postId: '11111111-1111-4111-8111-111111111101',
            userId: fanUser.id,
            body: '¡Brutal rutina! ¿Qué calentamiento recomiendas antes?',
            likesCount: 4,
        }).returning();

        await db.insert(fansPostComments).values({
            postId: '11111111-1111-4111-8111-111111111101',
            userId: valUser.id,
            parentCommentId: seedComment.id,
            body: '5 minutos de movilidad de cadera + plancha lateral 🙌',
            likesCount: 7,
        });

        await db.insert(fansCustomRequests).values({
            creatorProfileId: valProfile.id,
            fanUserId: fanUser.id,
            prompt: 'Saludo motivacional + tip de postura para sentadilla búlgara (1 min).',
            offeredAmount: 16,
            currency: 'USD',
            deliveryDays: 2,
            status: 'in_progress',
        });

        await db.insert(fansLedgerEntries).values({
            transactionGroupId: randomUUID(),
            creatorProfileId: valProfile.id,
            beneficiaryUserId: valUser.id,
            payerUserId: fanUser.id,
            entryType: 'custom_request',
            recipientRole: 'creator',
            grossAmount: 16,
            gatewayFeeAmount: 0,
            simpleFeeAmount: 0,
            netAmount: 16,
            currency: 'USD',
            paymentLane: 'sfw',
            paymentMethod: 'usdc_direct',
            referenceId: '0xseed_usdc_custom_01',
            status: 'available',
            availableAt: new Date(),
            metadataJson: { customRequest: true, paymentMethodLabel: 'Dólar Digital (USDC · Base)', network: 'base' },
        });

        await db.insert(fansNotifications).values([
            {
                userId: fanUser.id,
                actorHandle: 'novacloud_ia',
                kind: 'broadcast',
                title: 'Nova Cloud IA te envió un mensaje',
                body: 'Nuevo drop Cyber-Andes 2026 con 7 días de prueba gratis.',
                href: `/mensajes?conv=${conv.id}`,
            },
            {
                userId: valUser.id,
                actorHandle: 'fan_demo',
                kind: 'new_sub',
                title: 'Lucas Fan Demo renovó Club Entreno VIP',
                body: 'Ingreso acreditado con 0% comisión.',
                href: '/studio?tab=growth',
            },
        ]);

        await db.delete(fansLiveRooms);
        const [seededRoom] = await db.insert(fansLiveRooms).values({
            title: 'Co-Stream VIP: Movilidad + Q&A en vivo',
            hostProfileId: valProfile.id,
            hostHandle: valProfile.handle,
            hostDisplayName: valProfile.displayName,
            hostAvatarUrl: valAvatar,
            hostUserId: valUser.id,
            coHostProfileId: camilaProfile.id,
            coHostHandle: camilaProfile.handle,
            coHostDisplayName: camilaProfile.displayName,
            coHostUserId: camilaUser.id,
            coHostSharePct: 30,
            contentLane: 'sfw',
            isAiProfile: false,
            currency: 'USD',
            goalTitle: 'Meta: Liberar cámara detrás de escena',
            goalTargetAmount: 50,
            goalRaisedAmount: 18,
            viewersCount: 0,
            status: 'live',
        }).returning();

        await db.insert(fansLiveMessages).values({
            roomId: seededRoom.id,
            senderUserId: valUser.id,
            senderName: valProfile.displayName,
            body: '¡Bienvenidos al Co-Stream con @camila_twin! Participa en el chat en vivo.',
            tipAmount: 0,
            currency: 'USD',
        });

        console.log('SimpleFans demo seeded with real editorial imagery, live DB room, notifications & bookmarks.');
    } finally {
        await client.end();
    }
}

main().catch((err) => {
    console.error('SimpleFans seed error:', err);
    process.exit(1);
});
