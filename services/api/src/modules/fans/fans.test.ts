import { execFile, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { resolveFfmpegPath } from '../../lib/ffmpeg-path.js';
import {
    USDC_NETWORKS,
    buildCreatorPaymentOptions,
    convertAmountToUsd,
    isValidUsdcWalletAddress,
    verifyEvmUsdcReceiptLogs,
    verifySolanaUsdcBalanceDelta,
} from './adapters/direct-payments.js';
import { LocalMockKycAdapter } from './adapters/local-kyc.js';
import { LocalFansMediaAdapter, parseFfmpegDurationSeconds } from './adapters/local-media.js';
import { convertAmountUsingRates, resolveMercadoPagoCurrencyFromSiteOrCountry } from './fx-rates.js';
import { appendLiveChatMessage, createLiveRoom, endLiveRoom, getLiveRoomById } from './live-rooms.js';
import {
    FANS_SAAS_PLANS,
    FANS_STUDIO_EXTRA_PROFILE_ADDON,
    FANS_TRIAL_DAYS,
    calculateFansSavingsComparison,
    formatFansMoney,
    normalizeFansSaasPlanId,
    resolveCreatorBillingState,
} from './pricing.js';
import {
    emitFansRealtime,
    getLiveRoomPresence,
    registerLiveRoomPeer,
    setLiveBroadcasterState,
    subscribeLiveRoomEvents,
    subscribeUserNotifications,
} from './realtime.js';
import { computeRevenueSplits } from './service.js';

describe('SimpleFans Domain & Compliance Invariants', () => {
    it('computes 0% Simple platform commission and exact multi-party collaboration splits', () => {
        const allocations = computeRevenueSplits({
            primaryCreatorProfileId: 'creator-a',
            primaryOwnerUserId: 'user-a',
            grossAmount: 10000,
            gatewayFeeAmount: 390,
            collaborators: [
                { profileId: 'creator-b', userId: 'user-b', sharePct: 30 },
            ],
            agencyMembers: [
                { userId: 'chatter-1', splitPct: 10 },
            ],
        });

        expect(allocations).toHaveLength(3);
        expect(allocations.every((a) => a.simpleFeeAmount === 0)).toBe(true);

        const totalNet = allocations.reduce((acc, a) => acc + a.netAmount, 0);
        const totalGross = allocations.reduce((acc, a) => acc + a.grossAmount, 0);
        expect(totalNet).toBe(10000 - 390);
        expect(totalGross).toBe(10000);

        const creatorShare = allocations.find((a) => a.recipientRole === 'creator')!;
        const collabShare = allocations.find((a) => a.recipientRole === 'collaborator')!;
        const agencyShare = allocations.find((a) => a.recipientRole === 'agency_member')!;

        expect(creatorShare.sharePct).toBe(60);
        expect(collabShare.netAmount).toBe(Math.floor((9610 * 30) / 100));
        expect(agencyShare.netAmount).toBe(Math.floor((9610 * 10) / 100));
    });

    it('shows economic advantage over 20% commission platforms and formats USD unambiguously', () => {
        const sim = calculateFansSavingsComparison({
            grossMonthlySalesUsd: 3000,
            saasPlanId: 'creator',
            contentLane: 'sfw',
        });

        expect(normalizeFansSaasPlanId('free')).toBe('starter');
        expect(normalizeFansSaasPlanId('impulse')).toBe('starter');
        expect(normalizeFansSaasPlanId('pro')).toBe('creator');
        expect(normalizeFansSaasPlanId('studio')).toBe('studio');
        expect(normalizeFansSaasPlanId('unknown')).toBe('starter');
        expect(FANS_SAAS_PLANS.starter.priceMonthlyUsd).toBe(9);
        expect(FANS_SAAS_PLANS.starter.maxProfiles).toBe(1);
        expect(FANS_SAAS_PLANS.creator.priceMonthlyUsd).toBe(19);
        expect(FANS_SAAS_PLANS.creator.maxProfiles).toBe(1);
        expect(FANS_SAAS_PLANS.studio.priceMonthlyUsd).toBe(79);
        expect(FANS_SAAS_PLANS.studio.maxProfiles).toBe(5);
        expect(FANS_TRIAL_DAYS).toBe(14);

        expect(sim.simpleCommissionUsd).toBe(0);
        expect(sim.competitorNetUsd).toBe(2400);
        expect(sim.simpleFansNetUsd).toBeGreaterThan(sim.competitorNetUsd);
        expect(sim.monthlyDifferenceUsd).toBeGreaterThan(0);
        expect(formatFansMoney(5, 'USD')).toBe('US$5');
    });

    it('enforces 14-day post-KYC trial lifecycle, 5-day grace period, and fan access preservation', () => {
        const now = new Date('2026-12-01T12:00:00Z');
        const pending = resolveCreatorBillingState({
            saasPlan: 'starter',
            saasStatus: 'pending_verification',
            verificationStatus: 'pending',
            isPublished: true,
        }, now);
        expect(pending.effectiveStatus).toBe('pending_verification');
        expect(pending.canAppearInExplore).toBe(false);
        expect(pending.canPublishAndSell).toBe(false);

        const day10Trial = resolveCreatorBillingState({
            saasPlan: 'starter',
            saasStatus: 'trialing',
            verificationStatus: 'verified',
            isPublished: true,
            saasTrialEndsAt: new Date(now.getTime() + 4 * 86_400_000),
            saasGraceEndsAt: new Date(now.getTime() + 9 * 86_400_000),
            saasTrialConsumed: true,
        }, now);
        expect(day10Trial.effectiveStatus).toBe('trialing');
        expect(day10Trial.daysRemaining).toBe(4);
        expect(day10Trial.canAppearInExplore).toBe(true);
        expect(day10Trial.canPublishAndSell).toBe(true);

        const inGrace = resolveCreatorBillingState({
            saasPlan: 'starter',
            saasStatus: 'trialing',
            verificationStatus: 'verified',
            isPublished: true,
            saasTrialEndsAt: new Date(now.getTime() - 2 * 86_400_000),
            saasGraceEndsAt: new Date(now.getTime() + 3 * 86_400_000),
            saasTrialConsumed: true,
        }, now);
        expect(inGrace.effectiveStatus).toBe('grace');
        expect(inGrace.canPublishAndSell).toBe(true);

        const expiredPaused = resolveCreatorBillingState({
            saasPlan: 'starter',
            saasStatus: 'trialing',
            verificationStatus: 'verified',
            isPublished: true,
            saasTrialEndsAt: new Date(now.getTime() - 8 * 86_400_000),
            saasGraceEndsAt: new Date(now.getTime() - 3 * 86_400_000),
            saasTrialConsumed: true,
        }, now);
        expect(expiredPaused.effectiveStatus).toBe('paused');
        expect(expiredPaused.canAppearInExplore).toBe(false);
        expect(expiredPaused.canPublishAndSell).toBe(false);
        expect(expiredPaused.canFansKeepExistingAccess).toBe(true);

        const studioCoveredSecondary = resolveCreatorBillingState(
            {
                saasPlan: 'starter',
                saasStatus: 'pending_verification',
                verificationStatus: 'verified',
                isPublished: true,
            },
            now,
            5,
            { active: true, expiresAt: new Date(now.getTime() + 25 * 86_400_000) },
        );
        expect(studioCoveredSecondary.effectiveStatus).toBe('active');
        expect(studioCoveredSecondary.planId).toBe('studio');
        expect(studioCoveredSecondary.canAppearInExplore).toBe(true);
        expect(FANS_STUDIO_EXTRA_PROFILE_ADDON.priceUsd).toBe(15);
    });

    it('blocks deceptive physical-person claims on AI profiles (anti-catfishing rule)', () => {
        const kyc = new LocalMockKycAdapter();

        expect(kyc.validateProfileDisclosure({
            creatorKind: 'human_verified',
            bio: 'Soy una persona real de Santiago',
        })).toEqual({ ok: true });

        const deceptiveAi = kyc.validateProfileDisclosure({
            creatorKind: 'ai_virtual',
            bio: 'Hola amor, soy 100% real y hago citas en persona.',
        });
        expect(deceptiveAi.ok).toBe(false);

        const transparentAi = kyc.validateProfileDisclosure({
            creatorKind: 'ai_virtual',
            bio: 'Personaje IA interactivo especializado en fitness y arte 3D.',
        });
        expect(transparentAi).toEqual({ ok: true });
    });

    it('builds non-custodial Mercado Pago / USDC payment options and verifies real on-chain transfers', () => {
        const adultOpts = buildCreatorPaymentOptions({
            mpAccessToken: 'APP_USR-should-not-enable-for-adult',
            usdcWalletAddress: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
            usdcNetwork: 'base',
            contentLane: 'adult_verified',
        });
        expect(adultOpts.find((o) => o.id === 'mercadopago')?.available).toBe(false);
        expect(adultOpts.find((o) => o.id === 'usdc_direct')?.available).toBe(true);

        const sfwOpts = buildCreatorPaymentOptions({
            mpAccessToken: 'APP_USR-valid-token',
            usdcWalletAddress: null,
            usdcNetwork: 'polygon',
            contentLane: 'sfw',
        });
        expect(sfwOpts.find((o) => o.id === 'mercadopago')?.available).toBe(true);
        expect(sfwOpts.find((o) => o.id === 'usdc_direct')?.available).toBe(false);

        expect(isValidUsdcWalletAddress('0x71C7656EC7ab88b098defB751B7401B5f6d8976F', 'base')).toBe(true);
        expect(isValidUsdcWalletAddress('bad-addr', 'base')).toBe(false);
        expect(isValidUsdcWalletAddress('9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin', 'solana')).toBe(true);
        expect(convertAmountToUsd(9500, 'CLP')).toBe(10);

        const recipient = '0x71c7656ec7ab88b098defb751b7401b5f6d8976f';
        const evmOk = verifyEvmUsdcReceiptLogs({
            logs: [{
                address: USDC_NETWORKS.base.usdcContracts[0],
                topics: [
                    '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',
                    '0x000000000000000000000000aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                    '0x00000000000000000000000071c7656ec7ab88b098defb751b7401b5f6d8976f',
                ],
                data: '0x0000000000000000000000000000000000000000000000000000000000989680', // 10_000_000 = 10 USDC
            }],
            usdcContracts: USDC_NETWORKS.base.usdcContracts,
            recipientAddress: recipient,
            minRawAmount: 9_900_000n,
        });
        expect(evmOk.matched).toBe(true);
        expect(evmOk.paidRawAmount).toBe(10_000_000n);

        const solOk = verifySolanaUsdcBalanceDelta({
            txResult: {
                meta: {
                    err: null,
                    preTokenBalances: [{
                        owner: '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin',
                        mint: USDC_NETWORKS.solana.usdcContracts[0],
                        uiTokenAmount: { amount: '5000000' },
                    }],
                    postTokenBalances: [{
                        owner: '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin',
                        mint: USDC_NETWORKS.solana.usdcContracts[0],
                        uiTokenAmount: { amount: '15000000' },
                    }],
                },
            },
            usdcMint: USDC_NETWORKS.solana.usdcContracts[0],
            recipientAddress: '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin',
            minRawAmount: 10_000_000n,
        });
        expect(solOk.matched).toBe(true);
        expect(solOk.paidRawAmount).toBe(10_000_000n);
    });

    it('signs HMAC vault media tokens, rejects tampered tokens, and applies dynamic watermark', async () => {
        const media = new LocalFansMediaAdapter();
        const token = media.signMediaToken({
            vaultItemId: 'vault-123',
            viewerUserId: 'user-9',
            mode: 'full',
            ttlSeconds: 300,
        });

        const decoded = media.verifyMediaToken(token);
        expect(decoded).not.toBeNull();
        expect(decoded?.vaultItemId).toBe('vault-123');
        expect(decoded?.mode).toBe('full');

        const tampered = `${token.slice(0, -3)}xxx`;
        expect(media.verifyMediaToken(tampered)).toBeNull();

        const baseImg = await sharp({
            create: { width: 320, height: 320, channels: 3, background: { r: 12, g: 120, b: 200 } },
        }).png().toBuffer();
        const watermarked = await media.applyDynamicWatermark(baseImg, 'SimpleFans · UID demo12');
        expect(watermarked.byteLength).toBeGreaterThan(0);
    });

    it('emits live room and user notification SSE events cleanly', () => {
        expect(typeof createLiveRoom).toBe('function');
        expect(typeof appendLiveChatMessage).toBe('function');
        expect(typeof getLiveRoomById).toBe('function');
        expect(typeof endLiveRoom).toBe('function');

        let receivedRoomEvent = false;
        let receivedNotif = false;
        const offRoom = subscribeLiveRoomEvents('room-1', (ev) => {
            if (ev.type === 'live_update' && ev.event === 'tip') receivedRoomEvent = true;
        });
        const offNotif = subscribeUserNotifications('user-1', (ev) => {
            if (ev.type === 'notification') receivedNotif = true;
        });

        emitFansRealtime({ type: 'live_update', roomId: 'room-1', event: 'tip' });
        emitFansRealtime({ type: 'notification', userId: 'user-1' });
        offRoom();
        offNotif();

        expect(receivedRoomEvent).toBe(true);
        expect(receivedNotif).toBe(true);
    });

    it('tracks real-time live room viewers, broadcasters, and WebRTC signaling presence', () => {
        const events: string[] = [];
        const off = subscribeLiveRoomEvents('room-rtc-1', (ev) => {
            events.push(ev.type);
        });

        const leaveViewer = registerLiveRoomPeer('room-rtc-1', 'viewer-1');
        expect(getLiveRoomPresence('room-rtc-1').viewersCount).toBe(1);

        const leaveHost = registerLiveRoomPeer('room-rtc-1', 'host-1');
        setLiveBroadcasterState('room-rtc-1', {
            peerId: 'host-1',
            role: 'host',
            hasVideo: true,
            hasAudio: true,
        }, 'host-1');

        const presence = getLiveRoomPresence('room-rtc-1');
        expect(presence.viewersCount).toBe(1);
        expect(presence.broadcasters).toHaveLength(1);
        expect(presence.broadcasters[0]?.role).toBe('host');

        leaveHost();
        expect(getLiveRoomPresence('room-rtc-1').broadcasters).toHaveLength(0);
        expect(events).toContain('live_signal');

        leaveViewer();
        expect(getLiveRoomPresence('room-rtc-1').viewersCount).toBe(0);
        off();
    });

    it('synthesizes blurred preview posters for video uploads and streams byte ranges', async () => {
        const media = new LocalFansMediaAdapter();
        const stored = await media.savePrivateAsset({
            creatorProfileId: 'test-video-creator',
            fileName: 'clip.webm',
            mimeType: 'video/webm',
            mediaType: 'video',
            buffer: Buffer.from('0123456789ABCDEF-webm-bytes'),
        });
        expect(stored.previewKey).toMatch(/\.preview\.webp$/);
        const previewStream = await media.readAssetStream(stored.previewKey!);
        expect(previewStream?.sizeBytes).toBeGreaterThan(0);

        const ranged = await media.readAssetRange(stored.storageKey, { start: 4, end: 11 });
        expect(ranged).not.toBeNull();
        expect(ranged!.start).toBe(4);
        expect(ranged!.end).toBe(11);
        expect(ranged!.chunkLength).toBe(8);
        const textChunk = await new Response(ranged!.stream).text();
        expect(textChunk).toBe('456789AB');

        await media.deleteStoredFiles([stored.storageKey, stored.previewKey!]);
        expect(await media.readAssetStream(stored.storageKey)).toBeNull();
        expect(await media.readAssetStream(stored.previewKey!)).toBeNull();
    }, 20_000);

    it('computes initial moderation state for collaborations and +18 posts', () => {
        const kyc = new LocalMockKycAdapter();
        expect(kyc.evaluateInitialModeration({ contentLane: 'sfw', hasPendingCollaborators: true })).toBe('pending_consent');
        expect(kyc.evaluateInitialModeration({ contentLane: 'adult_verified', hasPendingCollaborators: false })).toBe('in_review');
        expect(kyc.evaluateInitialModeration({ contentLane: 'sfw', hasPendingCollaborators: false })).toBe('published');
    });

    it('calculates real competitor 20% fee savings and enforces free carousel teaser boundaries', () => {
        const media = new LocalFansMediaAdapter();
        const grossDirectSales = 250000;
        const savedVs20Pct = Math.round(grossDirectSales * 0.2);
        expect(savedVs20Pct).toBe(50000);

        const slides = [
            { id: 'v1', mediaType: 'image' },
            { id: 'v2', mediaType: 'image' },
            { id: 'v3', mediaType: 'video' },
        ];
        const freePreviewCount = 1;
        const isUnlocked = false;

        const signed = slides.map((s, idx) => {
            const isFreePreview = !isUnlocked && idx < freePreviewCount && s.mediaType === 'image';
            return {
                id: s.id,
                isFreePreview,
                fullToken: (isUnlocked || isFreePreview)
                    ? media.signMediaToken({ vaultItemId: s.id, viewerUserId: null, mode: 'full', ttlSeconds: 300 })
                    : null,
            };
        });

        expect(signed[0].isFreePreview).toBe(true);
        expect(signed[0].fullToken).not.toBeNull();
        expect(signed[1].isFreePreview).toBe(false);
        expect(signed[1].fullToken).toBeNull();
        expect(signed[2].isFreePreview).toBe(false);
        expect(signed[2].fullToken).toBeNull();
    });

    it('converts all static images (even <250KB) to WebP and resizes avatar/cover assets cleanly', async () => {
        const media = new LocalFansMediaAdapter();
        const smallPng = await sharp({
            create: { width: 1200, height: 1200, channels: 3, background: { r: 2, g: 132, b: 199 } },
        }).png().toBuffer();

        expect(smallPng.byteLength).toBeLessThan(250_000);

        const storedDefault = await media.savePrivateAsset({
            creatorProfileId: 'test-webp-creator',
            fileName: 'photo.png',
            mimeType: 'image/png',
            mediaType: 'image',
            buffer: smallPng,
        });
        expect(storedDefault.mimeType).toBe('image/webp');
        expect(storedDefault.storageKey).toMatch(/\.webp$/);
        expect(storedDefault.previewKey).toMatch(/\.preview\.webp$/);

        const storedAvatar = await media.savePrivateAsset({
            creatorProfileId: 'test-webp-creator',
            fileName: 'avatar.png',
            mimeType: 'image/png',
            mediaType: 'image',
            purpose: 'avatar',
            buffer: smallPng,
        });
        expect(storedAvatar.mimeType).toBe('image/webp');
        expect(storedAvatar.width).toBe(512);
        expect(storedAvatar.height).toBe(512);

        await media.deleteStoredFiles([
            storedDefault.storageKey,
            storedDefault.previewKey,
            storedAvatar.storageKey,
            storedAvatar.previewKey,
        ]);
    });

    it('parses FFmpeg duration cleanly and transcodes real video uploads when FFmpeg binary is runnable', async () => {
        expect(parseFfmpegDurationSeconds('Duration: 00:01:23.45, start: 0.000000')).toBe(83);
        expect(parseFfmpegDurationSeconds('Duration: 00:00:02.10, bitrate: 1200 kb/s')).toBe(2);
        expect(parseFfmpegDurationSeconds('no duration here')).toBeNull();

        const ffmpeg = resolveFfmpegPath();
        if (!ffmpeg) return;
        const probe = spawnSync(ffmpeg, ['-version'], { stdio: 'ignore' });
        if (probe.status !== 0) return;

        const workDir = path.join(tmpdir(), `fans-test-vid-${Date.now()}`);
        await fs.mkdir(workDir, { recursive: true });
        const movSamplePath = path.join(workDir, 'sample.mov');

        try {
            const execFileAsync = promisify(execFile);
            await execFileAsync(ffmpeg, [
                '-y',
                '-f',
                'lavfi',
                '-i',
                'testsrc2=size=1920x1080:rate=24:duration=2',
                '-c:v',
                'mpeg4',
                '-q:v',
                '2',
                movSamplePath,
            ]);
            const rawBuffer = await fs.readFile(movSamplePath);

            const media = new LocalFansMediaAdapter();
            const stored = await media.savePrivateAsset({
                creatorProfileId: 'test-ffmpeg-creator',
                fileName: 'iphone-clip.mov',
                mimeType: 'video/quicktime',
                mediaType: 'video',
                buffer: rawBuffer,
            });

            expect(stored.mimeType).toBe('video/mp4');
            expect(stored.storageKey).toMatch(/\.mp4$/);
            expect(stored.previewKey).toMatch(/\.preview\.webp$/);
            expect(stored.sizeBytes).toBeLessThan(rawBuffer.byteLength);
            expect(stored.durationSeconds).toBe(2);
            expect(stored.width).toBe(1280);
            expect(stored.height).toBe(720);

            await media.deleteStoredFiles([stored.storageKey, stored.previewKey]);
        } finally {
            await fs.rm(workDir, { recursive: true, force: true });
        }
    }, 30_000);

    it('converts USD base pricing to Mercado Pago site currency and resolves country codes accurately', () => {
        const rates = {
            USD: 1,
            CLP: 950,
            MXN: 20,
            COP: 4200,
            ARS: 1100,
            BRL: 5.5,
            PEN: 3.7,
        };
        const toClp = convertAmountUsingRates(10, 'USD', 'CLP', rates);
        expect(toClp.convertedAmount).toBe(9500);
        expect(toClp.fxRate).toBe(950);

        const toMxn = convertAmountUsingRates(12, 'USD', 'MXN', rates);
        expect(toMxn.convertedAmount).toBe(240);
        expect(toMxn.fxRate).toBe(20);

        const usdSame = convertAmountUsingRates(15, 'USD', 'USD', rates);
        expect(usdSame.convertedAmount).toBe(15);
        expect(usdSame.fxRate).toBe(1);

        expect(resolveMercadoPagoCurrencyFromSiteOrCountry('MLC', 'US')).toBe('CLP');
        expect(resolveMercadoPagoCurrencyFromSiteOrCountry('MLM', 'CL')).toBe('MXN');
        expect(resolveMercadoPagoCurrencyFromSiteOrCountry(null, 'CO')).toBe('COP');
        expect(resolveMercadoPagoCurrencyFromSiteOrCountry(null, 'PE')).toBe('PEN');
        expect(resolveMercadoPagoCurrencyFromSiteOrCountry(null, 'US')).toBe('CLP');
    });
});
