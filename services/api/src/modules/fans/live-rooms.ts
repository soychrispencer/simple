import { desc, eq, inArray, sql } from 'drizzle-orm';
import type { DrizzleDb } from '../../db/index.js';
import { fansCreatorProfiles, fansLiveMessages, fansLiveRooms } from '../../db/schema/fans.js';
import { buildCreatorPaymentOptions, type DirectPaymentOption } from './adapters/direct-payments.js';
import type { FansContentLane, FansCurrencyCode } from './pricing.js';
import { clearLiveRoomPresence, getLiveRoomPresence, type LiveBroadcasterState } from './realtime.js';

export type FansLiveMessage = {
    id: string;
    senderName: string;
    body: string;
    tipAmount?: number;
    currency?: FansCurrencyCode;
    createdAt: string;
};

export type FansLiveRoom = {
    id: string;
    title: string;
    hostProfileId: string;
    hostHandle: string;
    hostDisplayName: string;
    hostAvatarUrl: string | null;
    hostUserId: string;
    coHostProfileId: string | null;
    coHostHandle: string | null;
    coHostDisplayName: string | null;
    coHostUserId: string | null;
    coHostSharePct: number;
    contentLane: FansContentLane;
    isAiProfile: boolean;
    currency: FansCurrencyCode;
    goalTitle: string;
    goalAmount: number;
    raisedAmount: number;
    viewersCount: number;
    broadcasters?: LiveBroadcasterState[];
    status: 'live' | 'ended';
    startedAt: string;
    hostPaymentOptions?: DirectPaymentOption[];
    messages: FansLiveMessage[];
};

function mapRoomRow(
    row: typeof fansLiveRooms.$inferSelect,
    messages: typeof fansLiveMessages.$inferSelect[],
    hostPaymentOptions?: DirectPaymentOption[],
): FansLiveRoom {
    const presence = getLiveRoomPresence(row.id);
    return {
        id: row.id,
        title: row.title,
        hostProfileId: row.hostProfileId,
        hostHandle: row.hostHandle,
        hostDisplayName: row.hostDisplayName,
        hostAvatarUrl: row.hostAvatarUrl,
        hostUserId: row.hostUserId,
        coHostProfileId: row.coHostProfileId,
        coHostHandle: row.coHostHandle,
        coHostDisplayName: row.coHostDisplayName,
        coHostUserId: row.coHostUserId,
        coHostSharePct: row.coHostSharePct,
        contentLane: (row.contentLane === 'adult_verified' ? 'adult_verified' : 'sfw') as FansContentLane,
        isAiProfile: row.isAiProfile,
        currency: (row.currency || 'CLP') as FansCurrencyCode,
        goalTitle: row.goalTitle,
        goalAmount: row.goalTargetAmount,
        raisedAmount: row.goalRaisedAmount,
        viewersCount: presence.viewersCount,
        broadcasters: presence.broadcasters,
        status: row.status === 'ended' ? 'ended' : 'live',
        startedAt: row.startedAt.toISOString(),
        ...(hostPaymentOptions ? { hostPaymentOptions } : {}),
        messages: messages.map((m) => ({
            id: m.id,
            senderName: m.senderName,
            body: m.body,
            tipAmount: m.tipAmount > 0 ? m.tipAmount : undefined,
            currency: (m.currency || 'CLP') as FansCurrencyCode,
            createdAt: m.createdAt.toISOString(),
        })),
    };
}

export async function hasAnyLiveRoomHistory(db: DrizzleDb): Promise<boolean> {
    const [existing] = await db.select({ id: fansLiveRooms.id }).from(fansLiveRooms).limit(1);
    return Boolean(existing);
}

export async function listActiveLiveRooms(db: DrizzleDb): Promise<FansLiveRoom[]> {
    const rooms = await db
        .select()
        .from(fansLiveRooms)
        .where(eq(fansLiveRooms.status, 'live'))
        .orderBy(desc(fansLiveRooms.viewersCount), desc(fansLiveRooms.startedAt))
        .limit(20);

    if (rooms.length === 0) return [];
    const roomIds = rooms.map((r) => r.id);
    const hostIds = Array.from(new Set(rooms.map((r) => r.hostProfileId)));
    const [allMsgs, hostProfiles] = await Promise.all([
        db.select().from(fansLiveMessages).where(inArray(fansLiveMessages.roomId, roomIds)).orderBy(fansLiveMessages.createdAt),
        db.select().from(fansCreatorProfiles).where(inArray(fansCreatorProfiles.id, hostIds)),
    ]);
    const hostMap = new Map(hostProfiles.map((p) => [p.id, p]));

    return rooms.map((r) => {
        const host = hostMap.get(r.hostProfileId);
        const options = host
            ? buildCreatorPaymentOptions({
                contentLane: host.contentLane,
                mpAccessToken: host.mpAccessToken,
                usdcWalletAddress: host.usdcWalletAddress,
                usdcNetwork: host.usdcNetwork,
            })
            : undefined;
        return mapRoomRow(
            r,
            allMsgs.filter((m) => m.roomId === r.id).slice(-80),
            options,
        );
    });
}

export async function getLiveRoomById(db: DrizzleDb, id: string): Promise<FansLiveRoom | null> {
    const [room] = await db.select().from(fansLiveRooms).where(eq(fansLiveRooms.id, id)).limit(1);
    if (!room) return null;
    const msgs = await db
        .select()
        .from(fansLiveMessages)
        .where(eq(fansLiveMessages.roomId, room.id))
        .orderBy(fansLiveMessages.createdAt)
        .limit(80);
    return mapRoomRow(room, msgs);
}

export async function createLiveRoom(
    db: DrizzleDb,
    input: {
        title: string;
        hostProfileId: string;
        hostHandle: string;
        hostDisplayName: string;
        hostAvatarUrl: string | null;
        hostUserId: string;
        coHostProfileId: string | null;
        coHostHandle: string | null;
        coHostDisplayName: string | null;
        coHostUserId: string | null;
        coHostSharePct: number;
        contentLane: FansContentLane;
        isAiProfile: boolean;
        currency: FansCurrencyCode;
        goalTitle: string;
        goalAmount: number;
        initialViewers?: number;
    },
): Promise<FansLiveRoom> {
    const [room] = await db.insert(fansLiveRooms).values({
        title: input.title,
        hostProfileId: input.hostProfileId,
        hostHandle: input.hostHandle,
        hostDisplayName: input.hostDisplayName,
        hostAvatarUrl: input.hostAvatarUrl,
        hostUserId: input.hostUserId,
        coHostProfileId: input.coHostProfileId,
        coHostHandle: input.coHostHandle,
        coHostDisplayName: input.coHostDisplayName,
        coHostUserId: input.coHostUserId,
        coHostSharePct: input.coHostSharePct,
        contentLane: input.contentLane,
        isAiProfile: input.isAiProfile,
        currency: input.currency,
        goalTitle: input.goalTitle,
        goalTargetAmount: input.goalAmount,
        goalRaisedAmount: 0,
        viewersCount: input.initialViewers ?? 0,
        status: 'live',
    }).returning();

    const welcomeBody = input.coHostHandle
        ? `¡Bienvenidos al Co-Stream en vivo con @${input.coHostHandle}! Participa en el chat y apoya la meta.`
        : '¡En vivo ahora! Apoya la meta del stream y participa en el chat.';

    const [welcomeMsg] = await db.insert(fansLiveMessages).values({
        roomId: room.id,
        senderUserId: input.hostUserId,
        senderName: input.hostDisplayName,
        body: welcomeBody,
        tipAmount: 0,
        currency: input.currency,
    }).returning();

    return mapRoomRow(room, [welcomeMsg]);
}

export async function appendLiveChatMessage(
    db: DrizzleDb,
    roomId: string,
    msg: { senderUserId?: string | null; senderName: string; body: string; tipAmount?: number; currency?: FansCurrencyCode },
): Promise<FansLiveMessage | null> {
    const [room] = await db.select().from(fansLiveRooms).where(eq(fansLiveRooms.id, roomId)).limit(1);
    if (!room || room.status !== 'live') return null;

    const tipAmount = Math.max(0, Math.round(msg.tipAmount ?? 0));
    const [entry] = await db.insert(fansLiveMessages).values({
        roomId: room.id,
        senderUserId: msg.senderUserId ?? null,
        senderName: msg.senderName,
        body: msg.body,
        tipAmount,
        currency: msg.currency ?? room.currency,
    }).returning();

    if (tipAmount > 0) {
        await db.update(fansLiveRooms)
            .set({ goalRaisedAmount: sql`${fansLiveRooms.goalRaisedAmount} + ${tipAmount}` })
            .where(eq(fansLiveRooms.id, room.id));
    }

    return {
        id: entry.id,
        senderName: entry.senderName,
        body: entry.body,
        tipAmount: entry.tipAmount > 0 ? entry.tipAmount : undefined,
        currency: (entry.currency || 'CLP') as FansCurrencyCode,
        createdAt: entry.createdAt.toISOString(),
    };
}

export async function endLiveRoom(db: DrizzleDb, roomId: string): Promise<boolean> {
    clearLiveRoomPresence(roomId);
    const updated = await db
        .update(fansLiveRooms)
        .set({ status: 'ended', endedAt: new Date() })
        .where(eq(fansLiveRooms.id, roomId))
        .returning({ id: fansLiveRooms.id });
    return updated.length > 0;
}
