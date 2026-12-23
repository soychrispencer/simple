'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
    IconCoin,
    IconLivePhoto,
    IconMicrophone,
    IconMicrophoneOff,
    IconPlayerStop,
    IconScreenShare,
    IconSend,
    IconUsers,
    IconVideo,
    IconVideoOff,
    IconVolume,
    IconVolumeOff,
    IconX,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import {
    confirmMercadoPagoRedirectFromUrl,
    fansFetch,
    formatApproximateCurrency,
    useFansDisplayCurrency,
    type FansLiveBroadcaster,
    type FansLiveRoom,
} from '@/lib/fans-api';
import { CheckoutBottomSheet, type CheckoutTarget } from '@/components/checkout-sheet';
import { FansShell } from '@/components/fans-shell';
import { CreatorAvatar } from '@/components/fans-ui';

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
];

function createEphemeralPeerId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `peer-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function StreamVideo({
    stream,
    muted,
    mirror = false,
    className = '',
}: {
    stream: MediaStream;
    muted: boolean;
    mirror?: boolean;
    className?: string;
}) {
    const videoRef = useRef<HTMLVideoElement | null>(null);

    useEffect(() => {
        const el = videoRef.current;
        if (!el) return;
        el.srcObject = stream;
        el.muted = muted;
        void el.play().catch(() => {
            // Autoplay with sound may wait until user unmutes
        });
    }, [stream, muted]);

    return (
        <video
            ref={videoRef}
            autoPlay
            playsInline
            muted={muted}
            className={`${mirror ? '-scale-x-100 ' : ''}${className}`}
        />
    );
}

type HostPeerEntry = {
    pc: RTCPeerConnection;
    pendingIce: RTCIceCandidateInit[];
};

type ViewerPeerEntry = {
    pc: RTCPeerConnection;
    role: 'host' | 'cohost';
    pendingIce: RTCIceCandidateInit[];
};

function LiveCoStreamContent() {
    const searchParams = useSearchParams();
    const { user, openAuth } = useAuth();
    const [currency, setCurrency] = useFansDisplayCurrency();
    const [rooms, setRooms] = useState<FansLiveRoom[]>([]);
    const [iceServers, setIceServers] = useState<RTCIceServer[]>(DEFAULT_ICE_SERVERS);
    const [selectedRoomId, setSelectedRoomId] = useState<string>('');
    const [chatDraft, setChatDraft] = useState('');
    const [tipAmount, setTipAmount] = useState('5');
    const [notice, setNotice] = useState<string | null>(null);
    const [checkoutTarget, setCheckoutTarget] = useState<CheckoutTarget | null>(null);

    // Host start form
    const [studioProfiles, setStudioProfiles] = useState<any[]>([]);
    const [showHostForm, setShowHostForm] = useState(false);
    const [hostProfileId, setHostProfileId] = useState('');
    const [liveTitle, setLiveTitle] = useState('');
    const [enableGoal, setEnableGoal] = useState(true);
    const [liveGoalTitle, setLiveGoalTitle] = useState('');
    const [liveGoalAmount, setLiveGoalAmount] = useState('40');
    const [enableCoHost, setEnableCoHost] = useState(false);
    const [coHostHandle, setCoHostHandle] = useState('');
    const [coHostPct, setCoHostPct] = useState('30');
    const [startingRoom, setStartingRoom] = useState(false);
    const [hostFormError, setHostFormError] = useState<string | null>(null);
    const [endingRoom, setEndingRoom] = useState(false);

    // Real-time WebRTC broadcast & viewer state
    const peerIdRef = useRef<string>(createEphemeralPeerId());
    const [localStream, setLocalStream] = useState<MediaStream | null>(null);
    const localStreamRef = useRef<MediaStream | null>(null);
    const [broadcastSource, setBroadcastSource] = useState<'camera' | 'screen'>('camera');
    const [micEnabled, setMicEnabled] = useState(true);
    const [camEnabled, setCamEnabled] = useState(true);
    const [startingMedia, setStartingMedia] = useState(false);
    const [mediaError, setMediaError] = useState<string | null>(null);
    const [viewerMuted, setViewerMuted] = useState(true);
    const [remoteStreams, setRemoteStreams] = useState<{ host?: MediaStream; cohost?: MediaStream }>({});
    const [liveViewersCount, setLiveViewersCount] = useState<number | null>(null);
    const [liveBroadcasters, setLiveBroadcasters] = useState<FansLiveBroadcaster[]>([]);

    const hostPeersRef = useRef<Map<string, HostPeerEntry>>(new Map());
    const viewerPeersRef = useRef<Map<string, ViewerPeerEntry>>(new Map());
    const iceServersRef = useRef<RTCIceServer[]>(DEFAULT_ICE_SERVERS);
    iceServersRef.current = iceServers;

    const loadRooms = useCallback(async () => {
        const res = await fansFetch<{ rooms: FansLiveRoom[]; iceServers?: RTCIceServer[] }>('/api/fans/live');
        if (res.ok) {
            const list = res.rooms ?? [];
            setRooms(list);
            if (Array.isArray(res.iceServers) && res.iceServers.length > 0) {
                setIceServers(res.iceServers);
            }
            if (!selectedRoomId && list[0]) setSelectedRoomId(list[0].id);
        }
    }, [selectedRoomId]);

    useEffect(() => {
        void loadRooms();
        if (user) {
            void fansFetch<{ profiles: any[] }>('/api/fans/studio/overview').then((res) => {
                if (res.ok && res.profiles?.length) {
                    setStudioProfiles(res.profiles);
                    setHostProfileId(res.profiles[0].id);
                }
            });
        }
    }, [user, loadRooms]);

    const activeRoom = rooms.find((r) => r.id === selectedRoomId) ?? rooms[0] ?? null;
    const isHost = Boolean(user && activeRoom && activeRoom.hostUserId === user.id);
    const isCoHost = Boolean(user && activeRoom && activeRoom.coHostUserId && activeRoom.coHostUserId === user.id);
    const canBroadcast = isHost || isCoHost;
    const myBroadcastRole: 'host' | 'cohost' = isHost ? 'host' : 'cohost';

    const canBroadcastRef = useRef(canBroadcast);
    canBroadcastRef.current = canBroadcast;
    const myBroadcastRoleRef = useRef(myBroadcastRole);
    myBroadcastRoleRef.current = myBroadcastRole;
    const activeRoomIdRef = useRef<string | null>(activeRoom?.id ?? null);
    activeRoomIdRef.current = activeRoom?.id ?? null;
    const loadRoomsRef = useRef(loadRooms);
    loadRoomsRef.current = loadRooms;

    const sendSignal = useCallback(async (
        roomId: string,
        body: {
            kind: 'viewer_join' | 'broadcaster_ready' | 'broadcaster_stopped' | 'offer' | 'answer' | 'ice';
            targetId?: string;
            role?: 'host' | 'cohost' | 'viewer';
            payload?: Record<string, unknown>;
        },
    ) => {
        await fansFetch(`/api/fans/live/${encodeURIComponent(roomId)}/signal`, {
            method: 'POST',
            body: JSON.stringify({
                peerId: peerIdRef.current,
                ...body,
            }),
        });
    }, []);

    const cleanupAllPeerConnections = useCallback(() => {
        for (const entry of hostPeersRef.current.values()) {
            entry.pc.close();
        }
        hostPeersRef.current.clear();

        for (const entry of viewerPeersRef.current.values()) {
            entry.pc.close();
        }
        viewerPeersRef.current.clear();
        setRemoteStreams({});
    }, []);

    const stopBroadcast = useCallback(async (notifyRoom = true) => {
        const stream = localStreamRef.current;
        if (stream) {
            for (const track of stream.getTracks()) {
                track.stop();
            }
        }
        localStreamRef.current = null;
        setLocalStream(null);
        setMicEnabled(true);
        setCamEnabled(true);

        for (const entry of hostPeersRef.current.values()) {
            entry.pc.close();
        }
        hostPeersRef.current.clear();

        if (notifyRoom && activeRoomIdRef.current && canBroadcastRef.current) {
            void sendSignal(activeRoomIdRef.current, {
                kind: 'broadcaster_stopped',
                role: myBroadcastRoleRef.current,
            });
        }
    }, [sendSignal]);

    const createOfferForViewer = useCallback(async (roomId: string, viewerPeerId: string) => {
        const stream = localStreamRef.current;
        if (!stream || viewerPeerId === peerIdRef.current) return;

        const existing = hostPeersRef.current.get(viewerPeerId);
        if (existing) existing.pc.close();

        const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
        const entry: HostPeerEntry = { pc, pendingIce: [] };
        hostPeersRef.current.set(viewerPeerId, entry);

        for (const track of stream.getTracks()) {
            pc.addTrack(track, stream);
        }

        pc.onicecandidate = (ev) => {
            if (!ev.candidate) return;
            void sendSignal(roomId, {
                kind: 'ice',
                targetId: viewerPeerId,
                role: myBroadcastRoleRef.current,
                payload: { candidate: ev.candidate.toJSON() },
            });
        };

        pc.onconnectionstatechange = () => {
            if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
                if (hostPeersRef.current.get(viewerPeerId)?.pc === pc) {
                    hostPeersRef.current.delete(viewerPeerId);
                }
            }
        };

        try {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            await sendSignal(roomId, {
                kind: 'offer',
                targetId: viewerPeerId,
                role: myBroadcastRoleRef.current,
                payload: { sdp: offer },
            });
        } catch {
            pc.close();
            hostPeersRef.current.delete(viewerPeerId);
        }
    }, [sendSignal]);

    const handleIncomingOffer = useCallback(async (
        roomId: string,
        broadcasterId: string,
        broadcasterRole: 'host' | 'cohost',
        sdp: RTCSessionDescriptionInit,
    ) => {
        const existing = viewerPeersRef.current.get(broadcasterId);
        if (existing) existing.pc.close();

        const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
        const entry: ViewerPeerEntry = { pc, role: broadcasterRole, pendingIce: [] };
        viewerPeersRef.current.set(broadcasterId, entry);

        pc.ontrack = (ev) => {
            const incomingStream = ev.streams[0] ?? new MediaStream([ev.track]);
            setRemoteStreams((prev) => ({
                ...prev,
                [broadcasterRole]: incomingStream,
            }));
        };

        pc.onicecandidate = (ev) => {
            if (!ev.candidate) return;
            void sendSignal(roomId, {
                kind: 'ice',
                targetId: broadcasterId,
                role: 'viewer',
                payload: { candidate: ev.candidate.toJSON() },
            });
        };

        pc.onconnectionstatechange = () => {
            if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed' || pc.connectionState === 'closed') {
                setRemoteStreams((prev) => {
                    if (!prev[broadcasterRole]) return prev;
                    const next = { ...prev };
                    delete next[broadcasterRole];
                    return next;
                });
            }
        };

        try {
            await pc.setRemoteDescription(new RTCSessionDescription(sdp));
            for (const candidate of entry.pendingIce) {
                await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
            }
            entry.pendingIce = [];
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await sendSignal(roomId, {
                kind: 'answer',
                targetId: broadcasterId,
                role: 'viewer',
                payload: { sdp: answer },
            });
        } catch {
            pc.close();
            viewerPeersRef.current.delete(broadcasterId);
        }
    }, [sendSignal]);

    // Subscribe to room SSE (chat + goals + real-time presence + WebRTC signaling)
    useEffect(() => {
        if (!activeRoom?.id) return;
        const roomId = activeRoom.id;
        setLiveViewersCount(activeRoom.viewersCount);
        setLiveBroadcasters(activeRoom.broadcasters ?? []);

        const es = new EventSource(
            `/api/fans/stream/live/${encodeURIComponent(roomId)}?peerId=${encodeURIComponent(peerIdRef.current)}`,
        );

        es.onmessage = (ev) => {
            try {
                const payload = JSON.parse(ev.data);
                if (payload?.type === 'connected') {
                    if (typeof payload.viewersCount === 'number') setLiveViewersCount(payload.viewersCount);
                    if (Array.isArray(payload.broadcasters)) {
                        setLiveBroadcasters(payload.broadcasters);
                        for (const b of payload.broadcasters as FansLiveBroadcaster[]) {
                            if (b.peerId !== peerIdRef.current) {
                                void sendSignal(roomId, { kind: 'viewer_join', targetId: b.peerId, role: 'viewer' });
                            }
                        }
                    }
                    return;
                }
                if (payload?.type === 'live_presence') {
                    if (typeof payload.viewersCount === 'number') setLiveViewersCount(payload.viewersCount);
                    if (Array.isArray(payload.broadcasters)) setLiveBroadcasters(payload.broadcasters);
                    return;
                }
                if (payload?.type === 'live_update') {
                    if (payload.event === 'ended') {
                        setSelectedRoomId('');
                        setLiveBroadcasters([]);
                        setLiveViewersCount(null);
                        setNotice('La transmisión ha finalizado.');
                        void stopBroadcast(false);
                    }
                    void loadRoomsRef.current();
                    return;
                }
                if (payload?.type === 'live_signal') {
                    const senderId = String(payload.senderId ?? '');
                    if (!senderId || senderId === peerIdRef.current) return;

                    if (payload.kind === 'viewer_join' && localStreamRef.current && canBroadcastRef.current) {
                        void createOfferForViewer(roomId, senderId);
                    } else if (payload.kind === 'broadcaster_ready') {
                        void sendSignal(roomId, { kind: 'viewer_join', targetId: senderId, role: 'viewer' });
                    } else if (payload.kind === 'broadcaster_stopped') {
                        const existing = viewerPeersRef.current.get(senderId);
                        if (existing) {
                            existing.pc.close();
                            viewerPeersRef.current.delete(senderId);
                        }
                        const role = payload.senderRole === 'cohost' ? 'cohost' : 'host';
                        setRemoteStreams((prev) => {
                            if (!prev[role]) return prev;
                            const next = { ...prev };
                            delete next[role];
                            return next;
                        });
                    } else if (payload.kind === 'offer' && payload.payload?.sdp) {
                        const role = payload.senderRole === 'cohost' ? 'cohost' : 'host';
                        void handleIncomingOffer(roomId, senderId, role, payload.payload.sdp as RTCSessionDescriptionInit);
                    } else if (payload.kind === 'answer' && payload.payload?.sdp) {
                        const hostEntry = hostPeersRef.current.get(senderId);
                        if (hostEntry) {
                            void hostEntry.pc.setRemoteDescription(new RTCSessionDescription(payload.payload.sdp)).then(async () => {
                                for (const c of hostEntry.pendingIce) {
                                    await hostEntry.pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
                                }
                                hostEntry.pendingIce = [];
                            }).catch(() => {});
                        }
                    } else if (payload.kind === 'ice' && payload.payload?.candidate) {
                        const cand = payload.payload.candidate as RTCIceCandidateInit;
                        const hostEntry = hostPeersRef.current.get(senderId);
                        if (hostEntry) {
                            if (hostEntry.pc.remoteDescription) {
                                void hostEntry.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
                            } else {
                                hostEntry.pendingIce.push(cand);
                            }
                        }
                        const viewerEntry = viewerPeersRef.current.get(senderId);
                        if (viewerEntry) {
                            if (viewerEntry.pc.remoteDescription) {
                                void viewerEntry.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
                            } else {
                                viewerEntry.pendingIce.push(cand);
                            }
                        }
                    }
                }
            } catch {
                // Ignore parse error
            }
        };

        return () => {
            es.close();
            cleanupAllPeerConnections();
            void stopBroadcast(true);
        };
    }, [
        activeRoom?.id,
        cleanupAllPeerConnections,
        createOfferForViewer,
        handleIncomingOffer,
        sendSignal,
        stopBroadcast,
    ]);

    async function startBroadcast(source: 'camera' | 'screen') {
        if (!activeRoom || !canBroadcast || startingMedia) return;
        setMediaError(null);
        setStartingMedia(true);

        try {
            if (typeof navigator === 'undefined' || !navigator.mediaDevices) {
                setMediaError('Tu navegador o contexto actual no permite capturar cámara o pantalla (requiere HTTPS o localhost).');
                setStartingMedia(false);
                return;
            }

            let stream: MediaStream;
            if (source === 'screen') {
                if (typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
                    setMediaError('Tu navegador no admite compartir pantalla aquí.');
                    setStartingMedia(false);
                    return;
                }
                stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
            } else {
                try {
                    stream = await navigator.mediaDevices.getUserMedia({
                        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
                        audio: true,
                    });
                } catch {
                    try {
                        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
                    } catch {
                        stream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true });
                    }
                }
            }

            // Stop previous local stream if switching sources
            if (localStreamRef.current) {
                for (const track of localStreamRef.current.getTracks()) {
                    track.stop();
                }
            }

            localStreamRef.current = stream;
            setLocalStream(stream);
            setBroadcastSource(source);
            const hasVideo = stream.getVideoTracks().length > 0;
            const hasAudio = stream.getAudioTracks().length > 0;
            setCamEnabled(hasVideo);
            setMicEnabled(hasAudio);

            const videoTrack = stream.getVideoTracks()[0];
            if (videoTrack) {
                videoTrack.onended = () => {
                    void stopBroadcast(true);
                };
            }

            await sendSignal(activeRoom.id, {
                kind: 'broadcaster_ready',
                role: myBroadcastRole,
                payload: { hasVideo, hasAudio, screenShare: source === 'screen' },
            });
        } catch (err) {
            const msg = err instanceof Error ? err.message : '';
            if (msg.toLowerCase().includes('denied') || msg.toLowerCase().includes('permission')) {
                setMediaError('Permiso denegado. Habilita cámara/micrófono en tu navegador para transmitir en vivo.');
            } else {
                setMediaError('No encontramos cámara o micrófono disponibles en este dispositivo.');
            }
        } finally {
            setStartingMedia(false);
        }
    }

    function toggleMic() {
        const stream = localStreamRef.current;
        if (!stream || !activeRoom) return;
        const next = !micEnabled;
        for (const t of stream.getAudioTracks()) t.enabled = next;
        setMicEnabled(next);
        void sendSignal(activeRoom.id, {
            kind: 'broadcaster_ready',
            role: myBroadcastRole,
            payload: { hasVideo: camEnabled, hasAudio: next, screenShare: broadcastSource === 'screen' },
        });
    }

    function toggleCam() {
        const stream = localStreamRef.current;
        if (!stream || !activeRoom) return;
        const next = !camEnabled;
        for (const t of stream.getVideoTracks()) t.enabled = next;
        setCamEnabled(next);
        void sendSignal(activeRoom.id, {
            kind: 'broadcaster_ready',
            role: myBroadcastRole,
            payload: { hasVideo: next, hasAudio: micEnabled, screenShare: broadcastSource === 'screen' },
        });
    }

    async function handleSendChat(e: React.FormEvent) {
        e.preventDefault();
        if (!user) return openAuth('login');
        if (!activeRoom || !chatDraft.trim()) return;
        const res = await fansFetch(`/api/fans/live/${activeRoom.id}/chat`, {
            method: 'POST',
            body: JSON.stringify({ body: chatDraft.trim() }),
        });
        if (res.ok) {
            setChatDraft('');
            void loadRooms();
        }
    }

    useEffect(() => {
        if (!user || !searchParams.get('fans_order')) return;
        let active = true;
        void confirmMercadoPagoRedirectFromUrl(window.location.search).then((res) => {
            if (!active || !res.handled) return;
            setNotice(res.message ?? (res.ok ? 'Aporte confirmado.' : 'Pago no completado.'));
            window.history.replaceState(null, '', '/live');
            if (res.ok) void loadRooms();
        });
        return () => {
            active = false;
        };
    }, [user, searchParams, loadRooms]);

    function handleLiveTip() {
        if (!user) return openAuth('login');
        if (!activeRoom) return;
        setCheckoutTarget({
            kind: 'tip',
            creator: {
                id: activeRoom.hostProfileId,
                handle: activeRoom.hostHandle,
                displayName: activeRoom.hostDisplayName,
                avatarUrl: activeRoom.hostAvatarUrl,
                category: 'live',
                countryCode: 'CL',
                currency: activeRoom.currency,
                creatorKind: activeRoom.isAiProfile ? 'ai_virtual' : 'human_verified',
                creatorKindBadge: activeRoom.isAiProfile ? 'Perfil IA' : 'Creador',
                isAiProfile: activeRoom.isAiProfile,
                verificationStatus: 'verified',
                contentLane: activeRoom.contentLane,
                followersCount: 0,
                subscribersCount: 0,
                paymentOptions: activeRoom.hostPaymentOptions,
            },
            amount: Math.max(1, Number(tipAmount) || 5),
            currency: activeRoom.currency,
            liveRoomId: activeRoom.id,
            title: `Aporte en vivo · ${activeRoom.title}`,
            returnPath: '/live',
        });
    }

    async function handleStartLive(e: React.FormEvent) {
        e.preventDefault();
        if (!hostProfileId || !liveTitle.trim() || startingRoom) return;
        setHostFormError(null);
        setStartingRoom(true);
        const res = await fansFetch<{ room?: FansLiveRoom }>('/api/fans/live/start', {
            method: 'POST',
            body: JSON.stringify({
                profileId: hostProfileId,
                title: liveTitle.trim(),
                goalTitle: enableGoal ? (liveGoalTitle.trim() || undefined) : undefined,
                goalAmount: enableGoal && Number(liveGoalAmount) > 0 ? Number(liveGoalAmount) : undefined,
                coHostHandle: enableCoHost && coHostHandle.trim() ? coHostHandle.trim().replace(/^@+/, '') : undefined,
                coHostSharePct: enableCoHost ? (Number(coHostPct) || 30) : undefined,
            }),
        });
        setStartingRoom(false);
        if (res.ok && res.room) {
            setShowHostForm(false);
            setLiveTitle('');
            setLiveGoalTitle('');
            setEnableCoHost(false);
            setCoHostHandle('');
            setHostFormError(null);
            setSelectedRoomId(res.room.id);
            void loadRooms();
        } else {
            setHostFormError(res.error || 'No se pudo iniciar la sala.');
        }
    }

    useEffect(() => {
        if (!showHostForm) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setShowHostForm(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [showHostForm]);

    async function handleEndLive(roomId: string) {
        setEndingRoom(true);
        await stopBroadcast(true);
        const res = await fansFetch(`/api/fans/live/${roomId}/end`, { method: 'POST' });
        setEndingRoom(false);
        if (res.ok) {
            setRooms((prev) => prev.filter((r) => r.id !== roomId));
            setSelectedRoomId('');
            setLiveBroadcasters([]);
            setLiveViewersCount(null);
            setNotice('Transmisión finalizada.');
            void loadRooms();
        } else {
            setNotice(res.error || 'No se pudo finalizar la transmisión.');
        }
    }

    const goalPct = activeRoom ? Math.min(100, Math.round((activeRoom.raisedAmount / Math.max(1, activeRoom.goalAmount)) * 100)) : 0;
    const displayViewers = liveViewersCount ?? activeRoom?.viewersCount ?? 0;

    // Combine own local stream with incoming remote streams so Co-Stream renders split screen naturally
    const hostStageStream = isHost && localStream ? localStream : remoteStreams.host;
    const coHostStageStream = isCoHost && localStream ? localStream : remoteStreams.cohost;
    const hasActiveVideoOnStage = Boolean(hostStageStream || coHostStageStream);
    const hasCoHostVideo = Boolean(coHostStageStream);

    return (
        <FansShell currency={currency} onCurrencyChange={setCurrency}>
            <div className="mx-auto max-w-4xl px-3 sm:px-0 py-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h1 className="text-xl font-extrabold flex items-center gap-2">
                            <IconLivePhoto size={22} className="text-rose-500" /> Transmisiones en vivo
                        </h1>
                        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                            Transmite en directo con tus fans, define metas y comparte pantalla o co-stream.
                        </p>
                    </div>
                    {studioProfiles.length > 0 ? (
                        <button
                            type="button"
                            onClick={() => {
                                setHostFormError(null);
                                setShowHostForm(true);
                            }}
                            className="h-9 rounded-full px-4 text-xs font-bold cursor-pointer transition hover:opacity-90"
                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                        >
                            + Iniciar transmisión
                        </button>
                    ) : null}
                </div>

                {notice ? (
                    <div className="rounded-2xl border px-4 py-2 text-xs font-semibold" style={{ borderColor: 'var(--accent)', background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}>
                        {notice}
                    </div>
                ) : null}

                {mediaError ? (
                    <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {mediaError}
                    </div>
                ) : null}

                {rooms.length > 1 ? (
                    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                        {rooms.map((r) => (
                            <button
                                key={r.id}
                                type="button"
                                onClick={() => setSelectedRoomId(r.id)}
                                className="shrink-0 h-8 rounded-full border px-3 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                                style={{
                                    borderColor: r.id === activeRoom?.id ? 'var(--accent)' : 'var(--border)',
                                    background: r.id === activeRoom?.id ? 'var(--accent-subtle)' : 'var(--surface)',
                                    color: r.id === activeRoom?.id ? 'var(--accent-ink)' : 'var(--fg)',
                                }}
                            >
                                <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse" />
                                @{r.hostHandle} · {r.viewersCount}
                            </button>
                        ))}
                    </div>
                ) : null}

                {activeRoom ? (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        {/* Live Stage Video & Split Goal Bar */}
                        <div className="md:col-span-2 relative rounded-3xl border border-(--border) bg-slate-950 text-white overflow-hidden flex flex-col justify-between min-h-[440px]">
                            {/* Real WebRTC Video Layer */}
                            {hasActiveVideoOnStage ? (
                                <div className={`absolute inset-0 grid ${hostStageStream && hasCoHostVideo ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
                                    {hostStageStream ? (
                                        <div className="relative h-full w-full overflow-hidden bg-black">
                                            <StreamVideo
                                                stream={hostStageStream}
                                                muted={isHost ? true : viewerMuted}
                                                mirror={isHost && broadcastSource === 'camera'}
                                                className="h-full w-full object-cover"
                                            />
                                            <span className="absolute top-14 left-3 rounded-full bg-black/55 px-2.5 py-0.5 text-[10px] font-bold backdrop-blur-xs">
                                                @{activeRoom.hostHandle}
                                            </span>
                                        </div>
                                    ) : null}
                                    {coHostStageStream ? (
                                        <div className="relative h-full w-full overflow-hidden bg-black border-t sm:border-t-0 sm:border-l border-white/10">
                                            <StreamVideo
                                                stream={coHostStageStream}
                                                muted={isCoHost ? true : viewerMuted}
                                                mirror={isCoHost && broadcastSource === 'camera'}
                                                className="h-full w-full object-cover"
                                            />
                                            {activeRoom.coHostHandle ? (
                                                <span className="absolute top-14 left-3 rounded-full bg-black/55 px-2.5 py-0.5 text-[10px] font-bold backdrop-blur-xs">
                                                    @{activeRoom.coHostHandle}
                                                </span>
                                            ) : null}
                                        </div>
                                    ) : null}
                                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/65 via-transparent to-black/75" />
                                </div>
                            ) : null}

                            {/* Top Stage Bar */}
                            <div className="relative z-10 p-4 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-b from-black/70 to-transparent">
                                <div className="flex items-center gap-2">
                                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${liveBroadcasters.length > 0 || localStream ? 'bg-rose-600 animate-pulse' : 'bg-white/20'}`}>
                                        {liveBroadcasters.length > 0 || localStream ? 'EN VIVO' : 'SALA ABIERTA'}
                                    </span>
                                    <span className="text-xs font-semibold">
                                        {displayViewers} {displayViewers === 1 ? 'espectador' : 'espectadores'}
                                    </span>
                                </div>
                                <div className="flex items-center gap-2 flex-wrap">
                                    {hasActiveVideoOnStage && !(isHost && !coHostStageStream) && !(isCoHost && !hostStageStream) ? (
                                        <button
                                            type="button"
                                            onClick={() => setViewerMuted((m) => !m)}
                                            className="rounded-full bg-black/60 hover:bg-black/80 border border-white/20 px-3 py-1 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                        >
                                            {viewerMuted ? <IconVolumeOff size={13} /> : <IconVolume size={13} />}
                                            {viewerMuted ? 'Activar sonido' : 'Sonido activo'}
                                        </button>
                                    ) : null}
                                    {activeRoom.coHostHandle ? (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold">
                                            <IconUsers size={12} /> Co-Stream con @{activeRoom.coHostHandle}
                                        </span>
                                    ) : null}
                                    {isHost ? (
                                        <button
                                            type="button"
                                            disabled={endingRoom}
                                            onClick={() => void handleEndLive(activeRoom.id)}
                                            className="rounded-full bg-white/15 hover:bg-rose-600 px-3 py-1 text-[11px] font-bold transition disabled:opacity-50 cursor-pointer"
                                        >
                                            {endingRoom ? 'Cerrando...' : 'Finalizar sala'}
                                        </button>
                                    ) : null}
                                </div>
                            </div>

                            {/* Center Stage Placeholder / Broadcaster Studio Controls */}
                            {!hasActiveVideoOnStage ? (
                                <div className="relative z-10 p-6 text-center space-y-3 my-auto">
                                    <div className="flex justify-center -space-x-3 mb-2">
                                        <div className="rounded-full border-2 border-white shadow-lg">
                                            <CreatorAvatar
                                                src={activeRoom.hostAvatarUrl}
                                                name={activeRoom.hostDisplayName || activeRoom.hostHandle}
                                                size="lg"
                                                isLive={liveBroadcasters.length > 0}
                                                isAi={activeRoom.isAiProfile}
                                            />
                                        </div>
                                        {activeRoom.coHostHandle ? (
                                            <div className="rounded-full border-2 border-white shadow-lg">
                                                <CreatorAvatar
                                                    name={activeRoom.coHostHandle}
                                                    size="lg"
                                                />
                                            </div>
                                        ) : null}
                                    </div>
                                    <h2 className="text-lg font-extrabold">{activeRoom.title}</h2>
                                    {canBroadcast ? (
                                        <>
                                            <p className="text-xs text-white/75 max-w-sm mx-auto">
                                                Tu sala y el chat ya están activos. Enciende tu cámara o comparte tu pantalla para emitir video y audio en tiempo real.
                                            </p>
                                            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                                                <button
                                                    type="button"
                                                    disabled={startingMedia}
                                                    onClick={() => void startBroadcast('camera')}
                                                    className="h-9 rounded-full px-4 text-xs font-bold inline-flex items-center gap-1.5 transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
                                                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                                >
                                                    <IconVideo size={15} /> {startingMedia ? 'Conectando...' : 'Encender cámara y audio'}
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={startingMedia}
                                                    onClick={() => void startBroadcast('screen')}
                                                    className="h-9 rounded-full border border-white/25 bg-white/10 hover:bg-white/15 px-4 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                                                >
                                                    <IconScreenShare size={15} /> Compartir pantalla
                                                </button>
                                            </div>
                                        </>
                                    ) : (
                                        <p className="text-xs text-white/75 max-w-sm mx-auto">
                                            Esperando señal de video de @{activeRoom.hostHandle}
                                            {activeRoom.coHostHandle ? ` y @${activeRoom.coHostHandle}` : ''} · El chat y los aportes en vivo ya están activos.
                                        </p>
                                    )}
                                </div>
                            ) : canBroadcast && localStream ? (
                                <div className="relative z-10 mt-auto px-4 pb-2 flex flex-wrap items-center justify-center gap-2">
                                    <button
                                        type="button"
                                        onClick={toggleMic}
                                        className={`h-8 rounded-full px-3 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                                            micEnabled ? 'bg-black/65 text-white border border-white/20' : 'bg-rose-600 text-white'
                                        }`}
                                    >
                                        {micEnabled ? <IconMicrophone size={13} /> : <IconMicrophoneOff size={13} />}
                                        {micEnabled ? 'Mic activo' : 'Mic silenciado'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={toggleCam}
                                        className={`h-8 rounded-full px-3 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                                            camEnabled ? 'bg-black/65 text-white border border-white/20' : 'bg-rose-600 text-white'
                                        }`}
                                    >
                                        {camEnabled ? <IconVideo size={13} /> : <IconVideoOff size={13} />}
                                        {camEnabled ? 'Cámara on' : 'Cámara off'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => void startBroadcast(broadcastSource === 'camera' ? 'screen' : 'camera')}
                                        className="h-8 rounded-full bg-black/65 border border-white/20 px-3 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                    >
                                        <IconScreenShare size={13} />
                                        {broadcastSource === 'camera' ? 'Cambiar a pantalla' : 'Volver a cámara'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => void stopBroadcast(true)}
                                        className="h-8 rounded-full bg-rose-600/90 hover:bg-rose-600 px-3 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                    >
                                        <IconPlayerStop size={13} /> Detener cámara
                                    </button>
                                </div>
                            ) : <div className="my-auto" />}

                            {/* Interactive Goal Progress */}
                            <div className="relative z-10 p-4 bg-black/55 backdrop-blur-xs space-y-2">
                                <div className="flex justify-between text-xs font-semibold gap-2">
                                    <span className="truncate">{activeRoom.goalTitle}</span>
                                    <span className="shrink-0">
                                        {formatApproximateCurrency(activeRoom.raisedAmount, activeRoom.currency, currency)} / {formatApproximateCurrency(activeRoom.goalAmount, activeRoom.currency, currency)} ({goalPct}%)
                                    </span>
                                </div>
                                <div className="h-2 rounded-full bg-white/15 overflow-hidden">
                                    <div className="h-full rounded-full transition-all" style={{ width: `${goalPct}%`, background: 'var(--accent)' }} />
                                </div>
                                <div className="flex items-center gap-2 pt-1">
                                    <input
                                        type="number"
                                        value={tipAmount}
                                        onChange={(e) => setTipAmount(e.target.value)}
                                        className="w-28 h-9 rounded-full border border-white/20 bg-white/10 px-3.5 text-xs font-bold text-white outline-none"
                                    />
                                    <button
                                        type="button"
                                        onClick={handleLiveTip}
                                        className="flex-1 h-9 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1 transition hover:opacity-90 cursor-pointer"
                                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                    >
                                        <IconCoin size={15} /> Aportar a la meta
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Live Chat Column */}
                        <div className="min-w-0 rounded-3xl border border-(--border) bg-(--surface) flex flex-col justify-between p-3.5 min-h-[440px]">
                            <div className="text-xs font-bold pb-2 border-b border-(--border)">Chat en vivo</div>
                            <div className="flex-1 overflow-y-auto space-y-2 py-2 max-h-80">
                                {activeRoom.messages.map((m) => (
                                    <div key={m.id} className={`rounded-2xl px-3 py-2 text-xs break-words ${m.tipAmount ? 'bg-amber-500/15 border border-amber-500/30' : 'bg-(--bg-subtle)'}`}>
                                        <span className="font-bold mr-1.5">{m.senderName}:</span>
                                        <span>{m.body}</span>
                                    </div>
                                ))}
                            </div>
                            <form onSubmit={handleSendChat} className="flex min-w-0 gap-1.5 pt-2 border-t border-(--border)">
                                <input
                                    value={chatDraft}
                                    onChange={(e) => setChatDraft(e.target.value)}
                                    placeholder="Comentar en vivo..."
                                    className="min-w-0 flex-1 h-9 rounded-full border border-(--border) bg-(--bg) px-3.5 text-xs outline-none"
                                />
                                <button type="submit" className="h-9 w-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer" style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}>
                                    <IconSend size={15} />
                                </button>
                            </form>
                        </div>
                    </div>
                ) : (
                    <div className="rounded-3xl border border-(--border) bg-(--surface) p-8 text-center space-y-3">
                        <div className="mx-auto h-12 w-12 rounded-full bg-rose-500/12 text-rose-500 flex items-center justify-center">
                            <IconLivePhoto size={24} />
                        </div>
                        <h2 className="text-base font-extrabold">Sin transmisiones en vivo ahora</h2>
                        <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--fg-muted)' }}>
                            Cuando un creador inicie una sala en vivo o co-streaming aparecerá aquí para ver video/audio en tiempo real, chatear y aportar a metas.
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                            <Link
                                href="/explorar"
                                className="h-9 rounded-full px-5 text-xs font-bold inline-flex items-center"
                                style={{ background: 'var(--fans-ink)', color: 'var(--fans-ink-contrast)' }}
                            >
                                Explorar creadores
                            </Link>
                            {studioProfiles.length > 0 ? (
                                <button
                                    type="button"
                                    onClick={() => setShowHostForm(true)}
                                    className="h-9 rounded-full px-5 text-xs font-bold cursor-pointer"
                                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                >
                                    + Iniciar transmisión
                                </button>
                            ) : null}
                        </div>
                    </div>
                )}
            </div>

            {showHostForm ? (
                <div
                    className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-md"
                    onClick={() => setShowHostForm(false)}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="start-live-modal-title"
                >
                    <form
                        onSubmit={handleStartLive}
                        onClick={(e) => e.stopPropagation()}
                        className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl border border-(--border) bg-(--surface) p-4 sm:p-5 shadow-2xl space-y-3 max-h-[92vh] overflow-y-auto"
                        style={{ color: 'var(--fg)' }}
                    >
                        <div className="flex items-start justify-between gap-3">
                            <div className="space-y-0.5">
                                <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/12 text-rose-500 px-2.5 py-0.5 text-[11px] font-bold">
                                    <IconLivePhoto size={13} /> Nueva sala en vivo
                                </div>
                                <h2 id="start-live-modal-title" className="text-base font-extrabold tracking-tight">
                                    Iniciar transmisión en vivo
                                </h2>
                                <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                    Tu cámara permanecerá apagada al crear la sala para que puedas probar antes de salir al aire.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowHostForm(false)}
                                className="h-8 w-8 rounded-full border border-(--border) inline-flex items-center justify-center shrink-0 hover:bg-(--bg-subtle) cursor-pointer"
                                aria-label="Cerrar"
                            >
                                <IconX size={16} />
                            </button>
                        </div>

                        {studioProfiles.length > 1 ? (
                            <label className="block space-y-1">
                                <span className="text-xs font-semibold">Perfil anfitrión</span>
                                <select
                                    value={hostProfileId}
                                    onChange={(e) => setHostProfileId(e.target.value)}
                                    className="w-full h-10 rounded-xl border border-(--border) bg-(--bg) px-3 text-xs font-medium outline-none"
                                >
                                    {studioProfiles.map((p) => (
                                        <option key={p.id} value={p.id}>
                                            @{p.handle} · {p.displayName}
                                        </option>
                                    ))}
                                </select>
                            </label>
                        ) : studioProfiles[0] ? (
                            <div className="flex items-center gap-2.5 rounded-2xl bg-(--bg-subtle) px-3 py-2 text-xs">
                                <CreatorAvatar
                                    src={studioProfiles[0].avatarUrl}
                                    name={studioProfiles[0].displayName || studioProfiles[0].handle}
                                    size="sm"
                                />
                                <div>
                                    <span style={{ color: 'var(--fg-muted)' }}>Transmitiendo como </span>
                                    <span className="font-bold">@{studioProfiles[0].handle}</span>
                                </div>
                            </div>
                        ) : null}

                        <label className="block space-y-1">
                            <span className="text-xs font-semibold">¿De qué trata tu transmisión? *</span>
                            <input
                                required
                                maxLength={120}
                                value={liveTitle}
                                onChange={(e) => setLiveTitle(e.target.value)}
                                placeholder="Ej: Q&A en vivo, entrenamiento y detrás de escena"
                                className="w-full h-10 rounded-xl border border-(--border) bg-(--bg) px-3 text-xs outline-none focus:border-(--accent)"
                            />
                        </label>

                        {/* Optional Goal Section */}
                        <div className="rounded-2xl bg-(--bg-subtle) p-3 space-y-2">
                            <label className="flex items-center justify-between gap-2 cursor-pointer">
                                <div>
                                    <div className="text-xs font-bold">Meta de aportes (propinas)</div>
                                    <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                        Muestra una barra de progreso para que tus fans apoyen un objetivo.
                                    </div>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={enableGoal}
                                    onChange={(e) => setEnableGoal(e.target.checked)}
                                    className="h-4 w-4 rounded accent-sky-600 shrink-0"
                                />
                            </label>
                            {enableGoal ? (
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                                    <label className="sm:col-span-2 block space-y-1">
                                        <span className="text-[11px] font-semibold" style={{ color: 'var(--fg-muted)' }}>
                                            Objetivo de la meta
                                        </span>
                                        <input
                                            value={liveGoalTitle}
                                            onChange={(e) => setLiveGoalTitle(e.target.value)}
                                            placeholder="Ej: Set especial al llegar"
                                            className="w-full h-9 rounded-xl border border-(--border) bg-(--surface) px-3 text-xs outline-none"
                                        />
                                    </label>
                                    <label className="block space-y-1">
                                        <span className="text-[11px] font-semibold" style={{ color: 'var(--fg-muted)' }}>
                                            Monto meta (USD)
                                        </span>
                                        <div className="relative">
                                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[11px] font-bold" style={{ color: 'var(--fg-muted)' }}>
                                                US$
                                            </span>
                                            <input
                                                type="number"
                                                min={5}
                                                step={1}
                                                value={liveGoalAmount}
                                                onChange={(e) => setLiveGoalAmount(e.target.value)}
                                                className="w-full h-9 rounded-xl border border-(--border) bg-(--surface) pl-10 pr-3 text-xs font-semibold outline-none"
                                            />
                                        </div>
                                    </label>
                                </div>
                            ) : null}
                        </div>

                        {/* Optional Co-Stream Section */}
                        <div className="rounded-2xl bg-(--bg-subtle) p-3 space-y-2">
                            <label className="flex items-center justify-between gap-2 cursor-pointer">
                                <div>
                                    <div className="text-xs font-bold">Invitar a otro creador (Co-Stream)</div>
                                    <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                        Transmite en pantalla dividida y reparte las propinas automáticamente.
                                    </div>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={enableCoHost}
                                    onChange={(e) => setEnableCoHost(e.target.checked)}
                                    className="h-4 w-4 rounded accent-sky-600 shrink-0"
                                />
                            </label>
                            {enableCoHost ? (() => {
                                const guestShare = Math.max(5, Math.min(70, Math.round(Number(coHostPct) || 30)));
                                return (
                                    <div className="space-y-2 pt-1">
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                            <label className="sm:col-span-2 block space-y-1">
                                                <span className="text-[11px] font-semibold" style={{ color: 'var(--fg-muted)' }}>
                                                    Usuario del invitado
                                                </span>
                                                <div className="relative">
                                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold" style={{ color: 'var(--fg-muted)' }}>
                                                        @
                                                    </span>
                                                    <input
                                                        value={coHostHandle}
                                                        onChange={(e) => setCoHostHandle(e.target.value)}
                                                        placeholder="camila_twin"
                                                        className="w-full h-9 rounded-xl border border-(--border) bg-(--surface) pl-7 pr-3 text-xs outline-none"
                                                    />
                                                </div>
                                            </label>
                                            <label className="block space-y-1">
                                                <span className="text-[11px] font-semibold" style={{ color: 'var(--fg-muted)' }}>
                                                    % para invitado
                                                </span>
                                                <div className="relative">
                                                    <input
                                                        type="number"
                                                        min={5}
                                                        max={70}
                                                        value={coHostPct}
                                                        onChange={(e) => setCoHostPct(e.target.value)}
                                                        className="w-full h-9 rounded-xl border border-(--border) bg-(--surface) pl-3 pr-7 text-xs font-semibold outline-none"
                                                    />
                                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold" style={{ color: 'var(--fg-muted)' }}>
                                                        %
                                                    </span>
                                                </div>
                                            </label>
                                        </div>
                                        <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                            Reparto de propinas en esta sala: tú <strong>{100 - guestShare}%</strong> · invitado <strong>{guestShare}%</strong>.
                                        </p>
                                    </div>
                                );
                            })() : null}
                        </div>

                        {hostFormError ? (
                            <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-600 dark:text-rose-400">
                                {hostFormError}
                            </div>
                        ) : null}

                        <div className="flex items-center justify-end gap-2 pt-1">
                            <button
                                type="button"
                                onClick={() => setShowHostForm(false)}
                                className="h-10 rounded-full border border-(--border) px-5 text-xs font-semibold transition hover:bg-(--bg-subtle) cursor-pointer"
                            >
                                Cancelar
                            </button>
                            <button
                                type="submit"
                                disabled={startingRoom || !liveTitle.trim()}
                                className="h-10 rounded-full px-6 text-xs font-bold transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                            >
                                {startingRoom ? 'Creando sala...' : 'Crear sala y entrar'}
                            </button>
                        </div>
                    </form>
                </div>
            ) : null}

            <CheckoutBottomSheet
                target={checkoutTarget}
                onClose={() => setCheckoutTarget(null)}
                onSuccess={(msg) => {
                    setCheckoutTarget(null);
                    setNotice(msg);
                    void loadRooms();
                }}
            />
        </FansShell>
    );
}

export default function LivePage() {
    return (
        <Suspense fallback={<div className="p-8 text-center text-sm">Cargando salas en vivo…</div>}>
            <LiveCoStreamContent />
        </Suspense>
    );
}
