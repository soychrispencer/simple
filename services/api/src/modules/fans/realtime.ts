import { EventEmitter } from 'node:events';

export type LiveBroadcasterRole = 'host' | 'cohost';

export type LiveBroadcasterState = {
    peerId: string;
    role: LiveBroadcasterRole;
    hasVideo: boolean;
    hasAudio: boolean;
    screenShare?: boolean;
};

export type LiveSignalKind =
    | 'viewer_join'
    | 'broadcaster_ready'
    | 'broadcaster_stopped'
    | 'offer'
    | 'answer'
    | 'ice';

export type FansRealtimeEvent =
    | { type: 'dm_message'; conversationId: string; messageId?: string; senderKind?: string }
    | { type: 'dm_typing'; conversationId: string; senderName: string; senderKind: 'creator' | 'fan' }
    | { type: 'live_update'; roomId: string; event: 'chat' | 'tip' | 'ended' }
    | { type: 'live_presence'; roomId: string; viewersCount: number; broadcasters: LiveBroadcasterState[] }
    | {
        type: 'live_signal';
        roomId: string;
        senderId: string;
        senderRole: LiveBroadcasterRole | 'viewer';
        targetId?: string;
        kind: LiveSignalKind;
        payload?: unknown;
    }
    | { type: 'notification'; userId: string };

const emitter = new EventEmitter();
emitter.setMaxListeners(500);

type RoomPresenceStore = {
    peers: Set<string>;
    broadcasters: Map<string, LiveBroadcasterState>;
};

const roomPresenceMap = new Map<string, RoomPresenceStore>();

function getOrCreateRoomPresence(roomId: string): RoomPresenceStore {
    let entry = roomPresenceMap.get(roomId);
    if (!entry) {
        entry = { peers: new Set(), broadcasters: new Map() };
        roomPresenceMap.set(roomId, entry);
    }
    return entry;
}

export function getLiveRoomPresence(roomId: string): {
    viewersCount: number;
    broadcasters: LiveBroadcasterState[];
} {
    const entry = roomPresenceMap.get(roomId);
    if (!entry) return { viewersCount: 0, broadcasters: [] };
    const broadcasterIds = new Set(entry.broadcasters.keys());
    let viewers = 0;
    for (const peerId of entry.peers) {
        if (!broadcasterIds.has(peerId)) viewers += 1;
    }
    return {
        viewersCount: viewers,
        broadcasters: Array.from(entry.broadcasters.values()),
    };
}

function emitLivePresence(roomId: string): void {
    const { viewersCount, broadcasters } = getLiveRoomPresence(roomId);
    emitFansRealtime({
        type: 'live_presence',
        roomId,
        viewersCount,
        broadcasters,
    });
}

export function registerLiveRoomPeer(roomId: string, peerId: string): () => void {
    const entry = getOrCreateRoomPresence(roomId);
    entry.peers.add(peerId);
    emitLivePresence(roomId);

    let cleaned = false;
    return () => {
        if (cleaned) return;
        cleaned = true;
        const current = roomPresenceMap.get(roomId);
        if (!current) return;
        current.peers.delete(peerId);
        const stoppedBroadcaster = current.broadcasters.get(peerId);
        if (stoppedBroadcaster) {
            current.broadcasters.delete(peerId);
            emitFansRealtime({
                type: 'live_signal',
                roomId,
                senderId: peerId,
                senderRole: stoppedBroadcaster.role,
                kind: 'broadcaster_stopped',
            });
        }
        if (current.peers.size === 0 && current.broadcasters.size === 0) {
            roomPresenceMap.delete(roomId);
        }
        emitLivePresence(roomId);
    };
}

export function setLiveBroadcasterState(
    roomId: string,
    state: LiveBroadcasterState | null,
    peerId: string,
): void {
    const entry = getOrCreateRoomPresence(roomId);
    if (state) {
        entry.peers.add(peerId);
        entry.broadcasters.set(peerId, state);
    } else {
        entry.broadcasters.delete(peerId);
    }
    emitLivePresence(roomId);
}

export function clearLiveRoomPresence(roomId: string): void {
    roomPresenceMap.delete(roomId);
}

export function emitFansRealtime(ev: FansRealtimeEvent): void {
    if (ev.type === 'dm_message' || ev.type === 'dm_typing') {
        emitter.emit(`conv:${ev.conversationId}`, ev);
        return;
    }
    if (ev.type === 'live_update' || ev.type === 'live_presence' || ev.type === 'live_signal') {
        emitter.emit(`live:${ev.roomId}`, ev);
        return;
    }
    if (ev.type === 'notification') {
        emitter.emit(`notif:${ev.userId}`, ev);
    }
}

export function subscribeConversationEvents(
    conversationId: string,
    handler: (ev: FansRealtimeEvent) => void,
): () => void {
    const channel = `conv:${conversationId}`;
    emitter.on(channel, handler);
    return () => emitter.off(channel, handler);
}

export function subscribeLiveRoomEvents(
    roomId: string,
    handler: (ev: FansRealtimeEvent) => void,
): () => void {
    const channel = `live:${roomId}`;
    emitter.on(channel, handler);
    return () => emitter.off(channel, handler);
}

export function subscribeUserNotifications(
    userId: string,
    handler: (ev: FansRealtimeEvent) => void,
): () => void {
    const channel = `notif:${userId}`;
    emitter.on(channel, handler);
    return () => emitter.off(channel, handler);
}
