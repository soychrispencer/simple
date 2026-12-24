'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
    IconArrowUp,
    IconMicrophone,
    IconMicrophoneOff,
    IconPlayerStop,
    IconScreenShare,
    IconVideo,
    IconVideoOff,
    IconVolume,
    IconVolumeOff,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import {
    confirmMercadoPagoRedirectFromUrl,
    fansFetch,
    convertFansAmount,
    formatFansMoney,
    useFansDisplayCurrency,
    type FansCurrencyCode,
    type FansLiveBroadcaster,
    type FansLiveRoom,
} from '@/lib/fans-api';
import { CheckoutBottomSheet, type CheckoutTarget } from '@/components/checkout-sheet';
import { SimpleAction, SimpleTabs } from '@simple/ui/layout';
import { PanelButton, PanelField, PanelScrollModal, PanelSwitch } from '@simple/ui/panel';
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
                setMediaError('Tu navegador no deja usar la cámara aquí. Prueba con otro.');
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
                setMediaError('Permite el uso de la cámara y el micrófono en tu navegador para transmitir.');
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
        } else {
            setNotice(res.error || 'No pudimos enviar tu mensaje.');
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
            title: `Aporte en vivo, ${activeRoom.title}`,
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

    const onAir = liveBroadcasters.length > 0 || Boolean(localStream);
    const canMuteStage = hasActiveVideoOnStage && !(isHost && !coHostStageStream) && !(isCoHost && !hostStageStream);
    const price = (amount: number, from: FansCurrencyCode) => formatFansMoney(convertFansAmount(amount, from, currency), currency);
    const openHostForm = () => {
        setHostFormError(null);
        setShowHostForm(true);
    };
    const guestShare = Math.max(5, Math.min(70, Math.round(Number(coHostPct) || 30)));

    return (
        <FansShell currency={currency} onCurrencyChange={setCurrency}>
            <div className="container-app simple-enter grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-5 py-4 lg:py-8">
                <div className="flex items-center justify-between gap-4">
                    <h1 className="type-page-title">En vivo</h1>
                    {studioProfiles.length > 0 && !isHost ? <button type="button" onClick={openHostForm} className="simple-chip simple-chip--ink"><IconVideo size={18} aria-hidden /> Transmitir</button> : null}
                </div>

                {notice ? <div className="simple-notice" role="status"><span>{notice}</span><button type="button" className="simple-link" onClick={() => setNotice(null)}>Cerrar</button></div> : null}
                {mediaError ? <p className="simple-notice simple-notice--error" role="alert">{mediaError}</p> : null}

                {rooms.length > 1 ? (
                    <SimpleTabs filter label="En vivo ahora" items={rooms.map((room) => ({ id: room.id, label: room.hostDisplayName }))} value={activeRoom?.id ?? null} onChange={setSelectedRoomId} />
                ) : null}

                {activeRoom ? (
                    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
                        <div className="grid gap-5">
                            <div className="relative aspect-[4/5] overflow-hidden rounded-[2.25rem] bg-(--bg-subtle) sm:aspect-video">
                                {hasActiveVideoOnStage ? (
                                    <div className={`grid size-full bg-black ${hostStageStream && hasCoHostVideo ? 'grid-rows-2 sm:grid-cols-2 sm:grid-rows-1' : ''}`}>
                                        {hostStageStream ? <StreamVideo stream={hostStageStream} muted={isHost ? true : viewerMuted} mirror={isHost && broadcastSource === 'camera'} className="size-full min-h-0 object-cover" /> : null}
                                        {coHostStageStream ? <StreamVideo stream={coHostStageStream} muted={isCoHost ? true : viewerMuted} mirror={isCoHost && broadcastSource === 'camera'} className="size-full min-h-0 object-cover" /> : null}
                                    </div>
                                ) : (
                                    <div className="flex size-full flex-col items-center justify-center gap-5 p-6 text-center">
                                        <div className="flex -space-x-4">
                                            <CreatorAvatar src={activeRoom.hostAvatarUrl} name={activeRoom.hostDisplayName || activeRoom.hostHandle} size="xl" className="ring-4 ring-(--bg-subtle)" />
                                            {activeRoom.coHostHandle ? <CreatorAvatar name={activeRoom.coHostDisplayName || activeRoom.coHostHandle} size="xl" className="ring-4 ring-(--bg-subtle)" /> : null}
                                        </div>
                                        {canBroadcast ? (
                                            <>
                                                <p className="max-w-sm">Tu sala ya está abierta. Enciende la cámara cuando quieras empezar.</p>
                                                <div className="grid w-full max-w-sm gap-2">
                                                    <SimpleAction disabled={startingMedia} onClick={() => void startBroadcast('camera')}>{startingMedia ? 'Conectando…' : 'Encender cámara'}</SimpleAction>
                                                    <button type="button" disabled={startingMedia} onClick={() => void startBroadcast('screen')} className="simple-chip simple-chip--soft w-full"><IconScreenShare size={18} aria-hidden /> Compartir pantalla</button>
                                                </div>
                                            </>
                                        ) : <p className="text-(--fg-muted)">El video está por empezar. Mientras, puedes conversar.</p>}
                                    </div>
                                )}
                                <div className="simple-listing__chips"><span>{onAir ? 'En vivo' : 'Por empezar'}</span><span>{displayViewers} viendo</span></div>
                                {canMuteStage ? <button type="button" onClick={() => setViewerMuted((muted) => !muted)} className="simple-round absolute top-4 right-4 bg-white! text-black!" aria-label={viewerMuted ? 'Activar sonido' : 'Silenciar'}>{viewerMuted ? <IconVolumeOff size={20} /> : <IconVolume size={20} />}</button> : null}
                                {canBroadcast && localStream ? (
                                    <div className="absolute inset-x-4 bottom-4 flex justify-center gap-2">
                                        <button type="button" onClick={toggleMic} className="simple-round bg-white! text-black!" aria-pressed={!micEnabled} aria-label={micEnabled ? 'Silenciar micrófono' : 'Activar micrófono'}>{micEnabled ? <IconMicrophone size={20} /> : <IconMicrophoneOff size={20} />}</button>
                                        <button type="button" onClick={toggleCam} className="simple-round bg-white! text-black!" aria-pressed={!camEnabled} aria-label={camEnabled ? 'Apagar cámara' : 'Encender cámara'}>{camEnabled ? <IconVideo size={20} /> : <IconVideoOff size={20} />}</button>
                                        <button type="button" onClick={() => void startBroadcast(broadcastSource === 'camera' ? 'screen' : 'camera')} className="simple-round bg-white! text-black!" aria-label={broadcastSource === 'camera' ? 'Compartir pantalla' : 'Volver a la cámara'}><IconScreenShare size={20} /></button>
                                        <button type="button" onClick={() => void stopBroadcast(true)} className="simple-chip bg-white! text-black!"><IconPlayerStop size={18} aria-hidden /> Parar</button>
                                    </div>
                                ) : null}
                            </div>

                            <div className="flex items-start justify-between gap-4">
                                <div>
                                    <h2 className="type-section-title text-pretty">{activeRoom.title}</h2>
                                    <p className="mt-1 text-(--fg-muted)"><Link href={`/creador/${activeRoom.hostHandle}`}>{activeRoom.hostDisplayName}</Link>{activeRoom.coHostHandle ? <> y <Link href={`/creador/${activeRoom.coHostHandle}`}>{activeRoom.coHostDisplayName || `@${activeRoom.coHostHandle}`}</Link></> : null}</p>
                                </div>
                                {isHost ? <button type="button" disabled={endingRoom} onClick={() => void handleEndLive(activeRoom.id)} className="simple-chip shrink-0">{endingRoom ? 'Cerrando…' : 'Terminar'}</button> : null}
                            </div>

                            {activeRoom.goalAmount > 0 ? (
                                <div className="simple-card simple-card--signal grid gap-5 p-5 lg:p-6">
                                    <div>
                                        <p>{activeRoom.goalTitle}</p>
                                        <p className="mt-1 text-[1.75rem] leading-tight font-semibold tracking-tight">{price(activeRoom.raisedAmount, activeRoom.currency)} <span className="text-base font-normal tracking-normal">de {price(activeRoom.goalAmount, activeRoom.currency)}</span></p>
                                    </div>
                                    <progress className="simple-progress bg-black/15! [&::-webkit-progress-bar]:bg-transparent! [&::-webkit-progress-value]:bg-black!" max={100} value={goalPct} aria-label="Avance de la meta" />
                                    {!isHost ? (
                                        <div className="flex gap-2">
                                            <label className="flex h-14 w-32 items-center gap-1.5 rounded-full bg-white px-5 text-black">
                                                <span className="text-sm">{activeRoom.currency}</span>
                                                <input aria-label={`Monto del aporte en ${activeRoom.currency}`} type="number" min={1} inputMode="numeric" value={tipAmount} onChange={(e) => setTipAmount(e.target.value)} className="w-full min-w-0 bg-transparent font-semibold outline-none" />
                                            </label>
                                            <button type="button" onClick={handleLiveTip} className="simple-card__button w-auto! flex-1">Aportar</button>
                                        </div>
                                    ) : null}
                                </div>
                            ) : null}
                        </div>

                        <section className="simple-card flex max-h-[32rem] min-h-72 flex-col gap-4 p-5 lg:sticky lg:top-8 lg:h-[calc(100dvh-8rem)] lg:max-h-[46rem]" aria-label="Conversación">
                            <h2 className="text-xl font-semibold tracking-tight">Conversación</h2>
                            <div className="grid flex-1 content-start gap-3 overflow-y-auto">
                                {activeRoom.messages.length === 0 ? <p className="text-(--fg-muted)">Saluda, eres de los primeros.</p> : activeRoom.messages.map((message) => (
                                    <p key={message.id} className={`break-words ${message.tipAmount ? 'rounded-[1.25rem] bg-(--bg-subtle) px-4 py-3' : ''}`}><strong className="font-semibold">{message.senderName}</strong> {message.body}</p>
                                ))}
                            </div>
                            <form onSubmit={handleSendChat} className="flex gap-2">
                                <input value={chatDraft} onChange={(e) => setChatDraft(e.target.value)} aria-label="Tu mensaje" placeholder="Escribe algo" className="form-input min-w-0 flex-1" />
                                <button type="submit" className="simple-round bg-(--accent)! text-(--accent-contrast)!" aria-label="Enviar mensaje"><IconArrowUp size={20} /></button>
                            </form>
                        </section>
                    </div>
                ) : (
                    <div className="grid justify-items-start gap-4">
                        <p className="max-w-md text-lg text-(--fg-muted)">Nadie está transmitiendo ahora. Sigue a tus creadores y te avisaremos cuando empiecen.</p>
                        <Link href="/explorar" className="simple-chip simple-chip--ink">Explorar creadores</Link>
                    </div>
                )}
            </div>

            {showHostForm ? (
                <PanelScrollModal
                    title="Transmitir en vivo"
                    description="Abres la sala con la cámara apagada. La enciendes cuando estés listo."
                    onClose={() => setShowHostForm(false)}
                    height="tall"
                    footer={(
                        <div className="modal-actions">
                            <PanelButton variant="secondary" onClick={() => setShowHostForm(false)}>Cancelar</PanelButton>
                            <PanelButton type="submit" form="fans-live-form" disabled={startingRoom || !liveTitle.trim()}>{startingRoom ? 'Abriendo…' : 'Abrir sala'}</PanelButton>
                        </div>
                    )}
                >
                    <form id="fans-live-form" onSubmit={handleStartLive} className="grid gap-5">
                        {studioProfiles.length > 1 ? (
                            <PanelField label="Quién transmite">
                                <select value={hostProfileId} onChange={(e) => setHostProfileId(e.target.value)} className="form-select">
                                    {studioProfiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.displayName}</option>)}
                                </select>
                            </PanelField>
                        ) : null}
                        <PanelField label="De qué se trata">
                            <input required maxLength={120} value={liveTitle} onChange={(e) => setLiveTitle(e.target.value)} placeholder="Entrenamos juntos 20 minutos" className="form-input" />
                        </PanelField>
                        <div className="grid gap-4 rounded-[1.25rem] bg-(--bg-subtle) p-5">
                            <SwitchRow title="Poner una meta" detail="Tus fans ven cuánto falta y pueden aportar." checked={enableGoal} onChange={setEnableGoal} />
                            {enableGoal ? (
                                <div className="grid gap-4 sm:grid-cols-2">
                                    <PanelField label="Para qué"><input value={liveGoalTitle} onChange={(e) => setLiveGoalTitle(e.target.value)} placeholder="Una clase extra" className="form-input bg-(--surface)!" /></PanelField>
                                    <PanelField label="Cuánto, en dólares"><input type="number" min={5} step={1} inputMode="numeric" value={liveGoalAmount} onChange={(e) => setLiveGoalAmount(e.target.value)} className="form-input bg-(--surface)!" /></PanelField>
                                </div>
                            ) : null}
                        </div>
                        <div className="grid gap-4 rounded-[1.25rem] bg-(--bg-subtle) p-5">
                            <SwitchRow title="Invitar a otro creador" detail="Salen los dos y se reparten los aportes." checked={enableCoHost} onChange={setEnableCoHost} />
                            {enableCoHost ? (
                                <>
                                    <div className="grid gap-4 sm:grid-cols-2">
                                        <PanelField label="Su usuario"><input value={coHostHandle} onChange={(e) => setCoHostHandle(e.target.value)} placeholder="@usuario" className="form-input bg-(--surface)!" /></PanelField>
                                        <PanelField label="Su parte, en %"><input type="number" min={5} max={70} inputMode="numeric" value={coHostPct} onChange={(e) => setCoHostPct(e.target.value)} className="form-input bg-(--surface)!" /></PanelField>
                                    </div>
                                    <p className="text-(--fg-muted)">Tú recibes el {100 - guestShare}% y tu invitado el {guestShare}%.</p>
                                </>
                            ) : null}
                        </div>
                        {hostFormError ? <p className="simple-notice simple-notice--error" role="alert">{hostFormError}</p> : null}
                    </form>
                </PanelScrollModal>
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

function SwitchRow({ title, detail, checked, onChange }: { title: string; detail: string; checked: boolean; onChange: (next: boolean) => void }) {
    return (
        <div className="flex items-center justify-between gap-4">
            <div><p className="font-semibold">{title}</p><p className="text-sm text-(--fg-muted)">{detail}</p></div>
            <PanelSwitch checked={checked} onChange={onChange} ariaLabel={title} />
        </div>
    );
}

export default function LivePage() {
    return (
        <Suspense fallback={null}>
            <LiveCoStreamContent />
        </Suspense>
    );
}
