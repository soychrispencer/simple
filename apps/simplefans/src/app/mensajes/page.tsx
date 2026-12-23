'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
    IconAlertTriangle,
    IconCheck,
    IconLock,
    IconMicrophone,
    IconPlayerStop,
    IconPlus,
    IconRobot,
    IconSend,
    IconSparkles,
    IconTrash,
    IconUpload,
    IconUserCheck,
    IconUsers,
    IconX,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import {
    confirmMercadoPagoRedirectFromUrl,
    fansFetch,
    formatApproximateCurrency,
    formatFansMoney,
    useFansDisplayCurrency,
    type FansContentLane,
    type FansCurrencyCode,
    type FansPaymentOption,
    type FansQuickReply,
} from '@/lib/fans-api';
import { CheckoutBottomSheet, type CheckoutTarget } from '@/components/checkout-sheet';
import { FansShell } from '@/components/fans-shell';
import { CreatorAvatar, GuestAccessCard } from '@/components/fans-ui';

type ConversationSummary = {
    id: string;
    creatorProfileId: string;
    fanUserId: string;
    isCreatorView: boolean;
    lastMessagePreview?: string | null;
    lastMessageAt: string;
    unreadCount: number;
    fanLtvAmount: number;
    unlockedVaultIds: string[];
    creator: {
        id: string;
        handle: string;
        displayName: string;
        avatarUrl?: string | null;
        currency: FansCurrencyCode;
        creatorKind: 'human_verified' | 'ai_virtual' | 'ai_authorized_twin';
        isAiProfile: boolean;
        aiAssistantEnabled: boolean;
        contentLane: FansContentLane;
        mpConnected?: boolean;
        mpUserId?: string | null;
        usdcConnected?: boolean;
        usdcWalletAddress?: string | null;
        usdcNetwork?: 'base' | 'polygon' | 'arbitrum' | 'optimism' | 'solana' | null;
        paymentOptions?: FansPaymentOption[];
    } | null;
    fan: { id: string; name: string; email: string };
};

type ChatMessage = {
    id: string;
    senderKind: string;
    body: string;
    ppvPriceAmount: number;
    currency: FansCurrencyCode;
    tipAmount: number;
    isAiGenerated: boolean;
    isUnlocked: boolean;
    createdAt: string;
    media?: {
        id: string;
        title: string;
        mediaType: 'image' | 'video' | 'audio';
        previewUrl: string;
        url: string | null;
    } | null;
};

function MessagesContent() {
    const searchParams = useSearchParams();
    const { user, authLoading, openAuth } = useAuth();
    const initialConvParam = searchParams.get('conv');
    const creatorParam = searchParams.get('creatorId');
    const broadcastParam = searchParams.get('broadcast') === '1';

    const [currency, setCurrency] = useFansDisplayCurrency();
    const [conversations, setConversations] = useState<ConversationSummary[]>([]);
    const [selectedConvId, setSelectedConvId] = useState<string | null>(initialConvParam);
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [draft, setDraft] = useState('');
    const [tipDraft, setTipDraft] = useState('');
    const [isAiDraft, setIsAiDraft] = useState(false);
    const [vaultItems, setVaultItems] = useState<Array<{ id: string; title: string; mediaType: string }>>([]);
    const [selectedVaultId, setSelectedVaultId] = useState('');
    const [uploadingDmMedia, setUploadingDmMedia] = useState(false);
    const [ppvPriceDraft, setPpvPriceDraft] = useState('5');
    const [checkoutTarget, setCheckoutTarget] = useState<CheckoutTarget | null>(null);
    const [statusNote, setStatusNote] = useState<string | null>(null);
    const [typingLabel, setTypingLabel] = useState<string | null>(null);
    const lastTypingPingRef = useRef(0);

    // Creator Broadcast & Top Fans panel state
    const [studioProfile, setStudioProfile] = useState<{
        id: string;
        handle: string;
        displayName: string;
        currency: FansCurrencyCode;
    } | null>(null);
    const [studioRole, setStudioRole] = useState<string>('owner');
    const [crmFans, setCrmFans] = useState<Array<{
        userId: string;
        name: string;
        isActiveSub: boolean;
        isExpiringSoon?: boolean;
        tierName?: string | null;
        unlocksCount: number;
        ltvAmount: number;
    }>>([]);
    const [creatorToolsOpen, setCreatorToolsOpen] = useState<'none' | 'broadcast' | 'top_fans'>(
        broadcastParam ? 'broadcast' : 'none',
    );
    const [broadcastText, setBroadcastText] = useState('');
    const [broadcastSegment, setBroadcastSegment] = useState<'all_followers' | 'active_subs' | 'vip_ltv' | 'free_followers' | 'expiring_subs'>('all_followers');
    const [broadcastVaultId, setBroadcastVaultId] = useState('');
    const [broadcastPpvPrice, setBroadcastPpvPrice] = useState('5');
    const [sendingBroadcast, setSendingBroadcast] = useState(false);
    const [uploadingBroadcastMedia, setUploadingBroadcastMedia] = useState(false);

    // Creator Chat CRM & Quick Replies & Real Mic Voice Note
    const [quickReplies, setQuickReplies] = useState<FansQuickReply[]>([]);
    const [fanNoteDraft, setFanNoteDraft] = useState('');
    const [savingNote, setSavingNote] = useState(false);
    const [fanCrm, setFanCrm] = useState<{
        ltvAmount: number;
        isActiveSub: boolean;
        daysLeft: number | null;
        expiresAt: string | null;
        unlocksCount: number;
        tierName: string | null;
    } | null>(null);
    const [showReplyBuilder, setShowReplyBuilder] = useState(false);
    const [newReplyTitle, setNewReplyTitle] = useState('');
    const [newReplyBody, setNewReplyBody] = useState('');
    const [isRecordingAudio, setIsRecordingAudio] = useState(false);
    const [recordingSeconds, setRecordingSeconds] = useState(0);
    const [recordedAudioBlob, setRecordedAudioBlob] = useState<Blob | null>(null);
    const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
    const [sendingAudio, setSendingAudio] = useState(false);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const mediaStreamRef = useRef<MediaStream | null>(null);
    const audioChunksRef = useRef<Blob[]>([]);
    const recTimerRef = useRef<number | null>(null);

    const loadInbox = useCallback(async () => {
        if (!user) return;
        const [convRes, studioRes] = await Promise.all([
            fansFetch<{ conversations: ConversationSummary[] }>('/api/fans/messages/conversations'),
            fansFetch<{
                studioRole?: string;
                activeProfile?: {
                    id: string;
                    handle: string;
                    displayName: string;
                    currency: FansCurrencyCode;
                } | null;
                vaultItems?: Array<{ id: string; title: string; mediaType: string }>;
                crmFans?: Array<{
                    userId: string;
                    name: string;
                    isActiveSub: boolean;
                    isExpiringSoon?: boolean;
                    tierName?: string | null;
                    unlocksCount: number;
                    ltvAmount: number;
                }>;
            }>('/api/fans/studio/overview'),
        ]);
        if (convRes.ok) {
            const list = convRes.conversations ?? [];
            setConversations(list);
            if (!selectedConvId && list[0]) setSelectedConvId(list[0].id);
        }
        if (studioRes.ok) {
            if (studioRes.vaultItems) setVaultItems(studioRes.vaultItems);
            setStudioProfile(studioRes.activeProfile ?? null);
            setStudioRole(studioRes.studioRole ?? 'owner');
            setCrmFans(studioRes.crmFans ?? []);
        }
    }, [user, selectedConvId]);

    useEffect(() => {
        if (user && creatorParam) {
            void fansFetch<{ conversation: { id: string } }>('/api/fans/messages/conversations', {
                method: 'POST',
                body: JSON.stringify({ creatorProfileId: creatorParam }),
            }).then((res) => {
                if (res.ok && res.conversation) setSelectedConvId(res.conversation.id);
                void loadInbox();
            });
        } else if (user) {
            void loadInbox();
        }
    }, [user, creatorParam, loadInbox]);

    const activeConv = conversations.find((c) => c.id === selectedConvId) ?? null;
    const canManageBroadcast = Boolean(studioProfile && ['owner', 'manager', 'chatter'].includes(studioRole));

    async function handleUploadBroadcastMedia(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file || !studioProfile) return;
        setUploadingBroadcastMedia(true);
        const fd = new FormData();
        fd.append('file', file);
        fd.append('folderName', 'Difusión');
        fd.append('title', file.name.replace(/\.[^.]+$/, '') || 'Difusión');
        const up = await fetch(`/api/fans/studio/profiles/${studioProfile.id}/vault/upload`, {
            method: 'POST',
            credentials: 'include',
            body: fd,
        });
        const upJson = await up.json().catch(() => ({ ok: false }));
        setUploadingBroadcastMedia(false);
        if (up.ok && upJson.item?.id) {
            setVaultItems((prev) => [{ id: upJson.item.id, title: upJson.item.title, mediaType: upJson.item.mediaType }, ...prev]);
            setBroadcastVaultId(upJson.item.id);
            setStatusNote('Archivo subido y listo para tu difusión masiva.');
        } else {
            setStatusNote(upJson.error || 'No se pudo subir el archivo.');
        }
    }

    async function handleSendBroadcast(e: React.FormEvent) {
        e.preventDefault();
        if (!studioProfile || !broadcastText.trim()) return;
        setSendingBroadcast(true);
        const res = await fansFetch<{ sentCount?: number }>(`/api/fans/studio/profiles/${studioProfile.id}/broadcast`, {
            method: 'POST',
            body: JSON.stringify({
                segment: broadcastSegment,
                body: broadcastText.trim(),
                vaultItemId: broadcastVaultId || null,
                ppvPriceAmount: broadcastVaultId ? Number(broadcastPpvPrice) || 0 : 0,
            }),
        });
        setSendingBroadcast(false);
        if (res.ok) {
            setBroadcastText('');
            setBroadcastVaultId('');
            setCreatorToolsOpen('none');
            setStatusNote(`Difusión enviada a ${res.sentCount ?? 0} fan(s).`);
            void loadInbox();
            if (selectedConvId) void loadThread();
        } else {
            setStatusNote(res.error || 'No se pudo enviar la difusión.');
        }
    }

    const loadThread = useCallback(async () => {
        if (!user || !selectedConvId) return;
        const res = await fansFetch<{
            messages: ChatMessage[];
            quickReplies?: FansQuickReply[];
            fanNote?: string;
            fanCrm?: {
                ltvAmount: number;
                isActiveSub: boolean;
                daysLeft: number | null;
                expiresAt: string | null;
                unlocksCount: number;
                tierName: string | null;
            } | null;
        }>(`/api/fans/messages/conversations/${selectedConvId}`);
        if (res.ok) {
            setMessages(res.messages ?? []);
            setQuickReplies(res.quickReplies ?? []);
            setFanNoteDraft(res.fanNote ?? '');
            setFanCrm(res.fanCrm ?? null);
        }
    }, [user, selectedConvId]);

    useEffect(() => {
        return () => {
            if (recTimerRef.current) window.clearInterval(recTimerRef.current);
            mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
            if (recordedAudioUrl) URL.revokeObjectURL(recordedAudioUrl);
        };
    }, [recordedAudioUrl]);

    function discardRecordedAudio() {
        if (recordedAudioUrl) URL.revokeObjectURL(recordedAudioUrl);
        setRecordedAudioUrl(null);
        setRecordedAudioBlob(null);
    }

    async function handleToggleVoiceRecording() {
        if (isRecordingAudio) {
            mediaRecorderRef.current?.stop();
            setIsRecordingAudio(false);
            if (recTimerRef.current) {
                window.clearInterval(recTimerRef.current);
                recTimerRef.current = null;
            }
            return;
        }
        if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
            setStatusNote('Activa el micrófono en un navegador compatible para grabar notas de voz reales.');
            return;
        }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            mediaStreamRef.current = stream;
            audioChunksRef.current = [];
            const preferredMime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
            const recorder = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);
            recorder.ondataavailable = (ev) => {
                if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
            };
            recorder.onstop = () => {
                stream.getTracks().forEach((t) => t.stop());
                mediaStreamRef.current = null;
                const mime = recorder.mimeType || 'audio/webm';
                const blob = new Blob(audioChunksRef.current, { type: mime });
                if (blob.size > 0) {
                    if (recordedAudioUrl) URL.revokeObjectURL(recordedAudioUrl);
                    setRecordedAudioBlob(blob);
                    setRecordedAudioUrl(URL.createObjectURL(blob));
                }
            };
            mediaRecorderRef.current = recorder;
            recorder.start();
            setRecordingSeconds(0);
            setIsRecordingAudio(true);
            setStatusNote(null);
            recTimerRef.current = window.setInterval(() => {
                setRecordingSeconds((s) => s + 1);
            }, 1000);
        } catch {
            setStatusNote('No se pudo acceder al micrófono. Revisa los permisos de audio del navegador.');
        }
    }

    async function handleSendRecordedAudio() {
        if (!activeConv || !recordedAudioBlob) return;
        setSendingAudio(true);
        const ext = recordedAudioBlob.type.includes('mp4') ? 'm4a' : 'webm';
        const fd = new FormData();
        fd.append('file', new File([recordedAudioBlob], `nota-voz.${ext}`, { type: recordedAudioBlob.type || 'audio/webm' }));
        fd.append('folderName', 'Notas de Voz');
        fd.append('title', `Nota de voz (${Math.max(1, recordingSeconds)}s)`);
        const up = await fetch(`/api/fans/studio/profiles/${activeConv.creatorProfileId}/vault/upload`, {
            method: 'POST',
            credentials: 'include',
            body: fd,
        });
        const upJson = await up.json().catch(() => ({ ok: false }));
        if (up.ok && upJson.item?.id) {
            await fansFetch(`/api/fans/messages/conversations/${activeConv.id}/send`, {
                method: 'POST',
                body: JSON.stringify({ body: `Nota de voz (${Math.max(1, recordingSeconds)}s)`, vaultItemId: upJson.item.id }),
            });
            discardRecordedAudio();
            void loadThread();
            void loadInbox();
        } else {
            setStatusNote(upJson.error || 'No se pudo subir la nota de voz.');
        }
        setSendingAudio(false);
    }

    async function handleUploadDmMedia(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file || !activeConv) return;
        setUploadingDmMedia(true);
        const fd = new FormData();
        fd.append('file', file);
        fd.append('folderName', 'Mensajes');
        fd.append('title', file.name.replace(/\.[^.]+$/, '') || 'Media DM');
        const up = await fetch(`/api/fans/studio/profiles/${activeConv.creatorProfileId}/vault/upload`, {
            method: 'POST',
            credentials: 'include',
            body: fd,
        });
        const upJson = await up.json().catch(() => ({ ok: false }));
        setUploadingDmMedia(false);
        if (up.ok && upJson.item?.id) {
            setVaultItems((prev) => [{ id: upJson.item.id, title: upJson.item.title, mediaType: upJson.item.mediaType }, ...prev]);
            setSelectedVaultId(upJson.item.id);
            setStatusNote('Archivo subido y listo para enviar en este mensaje.');
        } else {
            setStatusNote(upJson.error || 'No se pudo subir el archivo.');
        }
    }

    async function handleSaveFanNote() {
        if (!activeConv || !activeConv.isCreatorView) return;
        setSavingNote(true);
        const res = await fansFetch(`/api/fans/studio/profiles/${activeConv.creatorProfileId}/fans/${activeConv.fanUserId}/note`, {
            method: 'PUT',
            body: JSON.stringify({ note: fanNoteDraft }),
        });
        setSavingNote(false);
        setStatusNote(res.ok ? 'Nota privada guardada.' : (res.error || 'No pudimos guardar la nota.'));
    }

    async function handleCreateQuickReply(e: React.FormEvent) {
        e.preventDefault();
        if (!activeConv || !newReplyTitle.trim() || !newReplyBody.trim()) return;
        const res = await fansFetch<{ reply?: FansQuickReply }>(`/api/fans/studio/profiles/${activeConv.creatorProfileId}/quick-replies`, {
            method: 'POST',
            body: JSON.stringify({ title: newReplyTitle.trim(), body: newReplyBody.trim() }),
        });
        if (res.ok && res.reply) {
            setQuickReplies((prev) => [...prev, res.reply!]);
            setNewReplyTitle('');
            setNewReplyBody('');
            setShowReplyBuilder(false);
        }
    }

    useEffect(() => {
        void loadThread();
    }, [loadThread]);

    useEffect(() => {
        if (!user || !searchParams.get('fans_order')) return;
        let active = true;
        void confirmMercadoPagoRedirectFromUrl(window.location.search).then((res) => {
            if (!active || !res.handled) return;
            setStatusNote(res.message ?? (res.ok ? 'Pago confirmado.' : 'Pago no completado.'));
            const nextUrl = selectedConvId ? `/mensajes?conv=${selectedConvId}` : '/mensajes';
            window.history.replaceState(null, '', nextUrl);
            if (res.ok) {
                void loadThread();
                void loadInbox();
            }
        });
        return () => {
            active = false;
        };
    }, [user, searchParams, selectedConvId, loadThread, loadInbox]);

    useEffect(() => {
        if (!user || !selectedConvId) return;
        const es = new EventSource(`/api/fans/stream/messages?conversationId=${encodeURIComponent(selectedConvId)}`, {
            withCredentials: true,
        });
        let clearTypingTimer: number | null = null;
        es.onmessage = (ev) => {
            try {
                const payload = JSON.parse(ev.data);
                if (payload?.type === 'dm_message') {
                    setTypingLabel(null);
                    void loadThread();
                    void loadInbox();
                } else if (payload?.type === 'dm_typing') {
                    const expectedPeerKind = activeConv?.isCreatorView ? 'fan' : 'creator';
                    if (payload.senderKind === expectedPeerKind) {
                        setTypingLabel(`${payload.senderName || 'Usuario'} está escribiendo…`);
                        if (clearTypingTimer) window.clearTimeout(clearTypingTimer);
                        clearTypingTimer = window.setTimeout(() => setTypingLabel(null), 3200);
                    }
                }
            } catch {
                // Ignore parse error
            }
        };
        return () => {
            if (clearTypingTimer) window.clearTimeout(clearTypingTimer);
            es.close();
        };
    }, [user, selectedConvId, activeConv?.isCreatorView, loadThread, loadInbox]);

    async function handleSend(e: React.FormEvent) {
        e.preventDefault();
        if (!activeConv) return;
        const tipNum = Number(tipDraft);
        if (!activeConv.isCreatorView && tipNum > 0 && activeConv.creator) {
            if (draft.trim()) {
                await fansFetch(`/api/fans/messages/conversations/${activeConv.id}/send`, {
                    method: 'POST',
                    body: JSON.stringify({ body: draft.trim(), isAiGenerated: false }),
                });
                setDraft('');
            }
            setCheckoutTarget({
                kind: 'tip',
                creator: {
                    ...activeConv.creator,
                    category: 'chat',
                    countryCode: 'CL',
                    creatorKindBadge: activeConv.creator.isAiProfile ? 'Perfil IA' : 'Creador',
                    verificationStatus: 'verified',
                    followersCount: 0,
                    subscribersCount: 0,
                },
                amount: tipNum,
                currency: activeConv.creator.currency,
                conversationId: activeConv.id,
                title: `Aporte directo para @${activeConv.creator.handle}`,
                returnPath: `/mensajes?conv=${activeConv.id}`,
            });
            return;
        }
        if (!draft.trim() && !(activeConv.isCreatorView && selectedVaultId)) return;

        const res = await fansFetch(`/api/fans/messages/conversations/${activeConv.id}/send`, {
            method: 'POST',
            body: JSON.stringify({
                body: draft.trim(),
                vaultItemId: activeConv.isCreatorView && selectedVaultId ? selectedVaultId : undefined,
                ppvPriceAmount: activeConv.isCreatorView && selectedVaultId ? Number(ppvPriceDraft) || 0 : undefined,
                isAiGenerated: isAiDraft,
                aiAcknowledged: true,
            }),
        });
        if (!res.ok) {
            setStatusNote(res.error || 'No se pudo enviar el mensaje.');
            return;
        }
        setDraft('');
        setTipDraft('');
        setSelectedVaultId('');
        setIsAiDraft(false);
        setStatusNote(null);
        void loadThread();
        void loadInbox();
    }

    async function handleCopilotSuggest() {
        if (!activeConv?.creator) return;
        const res = await fansFetch<{ text: string; transparencyNote: string }>('/api/fans/studio/ai-copilot', {
            method: 'POST',
            body: JSON.stringify({
                profileId: activeConv.creatorProfileId,
                mode: 'retention_dm',
                fanName: activeConv.fan.name,
                fanLtvFormatted: formatFansMoney(activeConv.fanLtvAmount, activeConv.creator.currency),
                topic: 'nueva colección privada en SimpleFans',
            }),
        });
        if (res.ok && res.text) {
            setDraft(res.text);
            setIsAiDraft(true);
            setStatusNote(res.transparencyNote);
        }
    }

        return (
        <FansShell currency={currency} onCurrencyChange={setCurrency}>
            <div className={`mx-auto px-3 sm:px-0 py-4 space-y-3 ${activeConv?.isCreatorView ? 'max-w-6xl' : 'max-w-4xl'}`}>
                {!authLoading && !user ? (
                    <GuestAccessCard
                        badge="Mensajes directos"
                        title="Inicia sesión para ver tus mensajes"
                        description="Conversa directo con creadores y perfiles IA, envía propinas o accede a contenido exclusivo."
                        onCtaClick={() => openAuth('login')}
                    />
                ) : (
                    <>
                        {statusNote && !activeConv ? (
                            <div className="rounded-2xl border px-4 py-2.5 text-xs font-semibold flex items-center justify-between" style={{ borderColor: 'var(--accent)', background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}>
                                <span>{statusNote}</span>
                                <button type="button" onClick={() => setStatusNote(null)}>Cerrar</button>
                            </div>
                        ) : null}
                        {canManageBroadcast && studioProfile ? (
                            <div className="rounded-3xl border p-3.5 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="text-xs font-bold flex items-center gap-1.5">
                                        <span>Herramientas de creador</span>
                                        <span style={{ color: 'var(--fg-muted)' }}>· @{studioProfile.handle}</span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <button
                                            type="button"
                                            onClick={() => setCreatorToolsOpen((cur) => (cur === 'broadcast' ? 'none' : 'broadcast'))}
                                            className="h-8 rounded-full border px-3 text-xs font-bold inline-flex items-center gap-1.5 transition"
                                            style={{
                                                borderColor: creatorToolsOpen === 'broadcast' ? 'var(--accent)' : 'var(--border)',
                                                background: creatorToolsOpen === 'broadcast' ? 'var(--accent-subtle)' : 'var(--bg)',
                                                color: creatorToolsOpen === 'broadcast' ? 'var(--accent-ink)' : 'var(--fg)',
                                            }}
                                        >
                                            <IconSend size={13} /> Difusión masiva
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setCreatorToolsOpen((cur) => (cur === 'top_fans' ? 'none' : 'top_fans'))}
                                            className="h-8 rounded-full border px-3 text-xs font-bold inline-flex items-center gap-1.5 transition"
                                            style={{
                                                borderColor: creatorToolsOpen === 'top_fans' ? 'var(--accent)' : 'var(--border)',
                                                background: creatorToolsOpen === 'top_fans' ? 'var(--accent-subtle)' : 'var(--bg)',
                                                color: creatorToolsOpen === 'top_fans' ? 'var(--accent-ink)' : 'var(--fg)',
                                            }}
                                        >
                                            <IconUsers size={13} /> Fans destacados ({crmFans.length})
                                        </button>
                                    </div>
                                </div>

                                {creatorToolsOpen === 'broadcast' ? (
                                    <form onSubmit={handleSendBroadcast} className="rounded-2xl bg-(--bg-subtle) p-3 space-y-2.5">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                            <select
                                                value={broadcastSegment}
                                                onChange={(e) => setBroadcastSegment(e.target.value as typeof broadcastSegment)}
                                                className="min-w-0 h-8 rounded-xl border px-2 text-[11px]"
                                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                            >
                                                <option value="all_followers">Toda tu audiencia</option>
                                                <option value="active_subs">Suscriptores activos</option>
                                                <option value="vip_ltv">Fans con mayor gasto</option>
                                                <option value="free_followers">Seguidores gratis</option>
                                                <option value="expiring_subs">Suscripciones por vencer</option>
                                            </select>
                                            <div className="flex min-w-0 gap-1.5">
                                                <select
                                                    value={broadcastVaultId}
                                                    onChange={(e) => setBroadcastVaultId(e.target.value)}
                                                    className="flex-1 min-w-0 h-8 rounded-xl border px-2 text-[11px] truncate"
                                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                >
                                                    <option value="">Sin media adjunta</option>
                                                    {vaultItems.map((vi) => (
                                                        <option key={vi.id} value={vi.id}>{vi.title}</option>
                                                    ))}
                                                </select>
                                                <label
                                                    className="h-8 shrink-0 rounded-xl border px-2.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                                    style={{ borderColor: 'var(--accent)', color: 'var(--accent-ink)', background: 'var(--surface)' }}
                                                    title="Subir archivo directo"
                                                >
                                                    <IconUpload size={12} /> {uploadingBroadcastMedia ? 'Subiendo…' : 'Subir'}
                                                    <input
                                                        type="file"
                                                        accept="image/*,video/*,audio/*"
                                                        className="hidden"
                                                        disabled={uploadingBroadcastMedia}
                                                        onChange={(e) => void handleUploadBroadcastMedia(e)}
                                                    />
                                                </label>
                                                {broadcastVaultId ? (
                                                    <div className="relative w-24 shrink-0">
                                                        <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-bold" style={{ color: 'var(--fg-muted)' }}>US$</span>
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            value={broadcastPpvPrice}
                                                            onChange={(e) => setBroadcastPpvPrice(e.target.value)}
                                                            aria-label="Precio PPV en USD"
                                                            className="w-full h-8 rounded-xl border pl-8 pr-1.5 text-[11px] font-semibold"
                                                            style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                        />
                                                    </div>
                                                ) : null}
                                            </div>
                                        </div>
                                        <div className="flex gap-2">
                                            <input
                                                value={broadcastText}
                                                onChange={(e) => setBroadcastText(e.target.value)}
                                                placeholder="Escribe el mensaje que recibirán tus fans..."
                                                className="flex-1 min-w-0 h-9 rounded-xl border px-3 text-xs"
                                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                            />
                                            <button
                                                type="submit"
                                                disabled={sendingBroadcast || !broadcastText.trim()}
                                                className="h-9 shrink-0 rounded-xl px-4 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                            >
                                                <IconSend size={14} /> {sendingBroadcast ? 'Enviando…' : 'Enviar difusión'}
                                            </button>
                                        </div>
                                    </form>
                                ) : null}

                                {creatorToolsOpen === 'top_fans' ? (
                                    <div className="rounded-2xl bg-(--bg-subtle) p-3 space-y-2">
                                        {crmFans.length === 0 ? (
                                            <p className="text-xs py-2" style={{ color: 'var(--fg-muted)' }}>Aún no hay seguidores o compras registradas.</p>
                                        ) : (
                                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-52 overflow-y-auto">
                                                {crmFans.slice(0, 12).map((f) => (
                                                    <div key={f.userId} className="rounded-xl p-2.5 text-xs flex items-center justify-between gap-2 bg-(--surface)">
                                                        <div className="flex items-center gap-2 min-w-0">
                                                            <CreatorAvatar name={f.name} size="sm" />
                                                            <div className="min-w-0">
                                                                <div className="font-bold truncate">{f.name}</div>
                                                                <div className="text-[11px] truncate" style={{ color: 'var(--fg-muted)' }}>
                                                                    {f.isActiveSub ? `${f.tierName ?? 'Suscriptor exclusivo'}${f.isExpiringSoon ? ' · Por vencer' : ''}` : 'Seguidor'} · {f.unlocksCount} compras
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <div className="font-extrabold shrink-0" style={{ color: 'var(--accent-ink)' }}>
                                                            {formatApproximateCurrency(f.ltvAmount, studioProfile.currency || 'USD', currency)}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                ) : null}
                            </div>
                        ) : null}

                        <div
                        className="grid grid-cols-1 md:grid-cols-12 rounded-3xl border overflow-hidden min-h-[72vh]"
                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                    >
                        {/* Conversations Sidebar */}
                        <div className="md:col-span-3 border-b md:border-b-0 md:border-r p-3 space-y-2" style={{ borderColor: 'var(--border)' }}>
                            <div className="text-xs font-bold uppercase tracking-wider px-1" style={{ color: 'var(--fg-muted)' }}>
                                Mensajes ({conversations.length})
                            </div>
                            {conversations.length === 0 ? (
                                <p className="text-xs px-1 py-4" style={{ color: 'var(--fg-muted)' }}>
                                    Aún no tienes chats. Abre el perfil de cualquier creador y toca Mensaje.
                                </p>
                            ) : conversations.map((conv) => {
                                const selected = conv.id === selectedConvId;
                                const title = conv.isCreatorView ? conv.fan.name : (conv.creator?.displayName ?? 'Creador');
                                return (
                                    <button
                                        key={conv.id}
                                        type="button"
                                        onClick={() => setSelectedConvId(conv.id)}
                                        className="relative w-full text-left rounded-2xl p-2.5 transition flex items-center justify-between gap-2 hover:bg-(--bg-subtle)"
                                        style={{
                                            background: selected ? 'var(--bg-subtle)' : 'transparent',
                                        }}
                                    >
                                        {selected ? (
                                            <span
                                                className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full"
                                                style={{ background: 'var(--accent)' }}
                                                aria-hidden="true"
                                            />
                                        ) : null}
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <CreatorAvatar
                                                src={conv.isCreatorView ? null : conv.creator?.avatarUrl}
                                                name={title}
                                                size="sm"
                                                isAi={Boolean(!conv.isCreatorView && conv.creator?.isAiProfile)}
                                            />
                                            <div className="min-w-0">
                                                <div className="text-xs font-bold truncate flex items-center gap-1">
                                                    {title}
                                                    {conv.creator?.isAiProfile && !conv.isCreatorView ? (
                                                        <IconRobot size={13} style={{ color: 'var(--fans-ai)' }} />
                                                    ) : null}
                                                </div>
                                                <div className="text-[11px] truncate" style={{ color: 'var(--fg-muted)' }}>
                                                    {conv.lastMessagePreview || 'Sin mensajes'}
                                                </div>
                                                {conv.isCreatorView ? (
                                                    <div className="text-[10px] font-semibold mt-0.5" style={{ color: 'var(--accent-ink)' }}>
                                                        Total: {formatApproximateCurrency(conv.fanLtvAmount, conv.creator?.currency ?? 'USD', currency)}
                                                    </div>
                                                ) : null}
                                            </div>
                                        </div>
                                        {conv.unreadCount > 0 ? (
                                            <span className="rounded-full px-1.5 py-0.5 text-[10px] font-bold text-white shrink-0" style={{ background: 'var(--accent)' }}>
                                                {conv.unreadCount}
                                            </span>
                                        ) : null}
                                    </button>
                                );
                            })}
                        </div>

                        {/* Active Thread */}
                        <div className={`${activeConv?.isCreatorView ? 'md:col-span-6' : 'md:col-span-9'} flex flex-col justify-between`}>
                            {!activeConv ? (
                                <div className="p-8 text-center text-xs my-auto" style={{ color: 'var(--fg-muted)' }}>
                                    Selecciona una conversación para chatear.
                                </div>
                            ) : (
                                <>
                                    <div className="p-3.5 border-b flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--border)' }}>
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <CreatorAvatar
                                                src={activeConv.isCreatorView ? null : activeConv.creator?.avatarUrl}
                                                name={activeConv.isCreatorView ? activeConv.fan.name : activeConv.creator?.displayName}
                                                size="sm"
                                                isAi={Boolean(!activeConv.isCreatorView && activeConv.creator?.isAiProfile)}
                                            />
                                            <div className="min-w-0">
                                                <div className="font-bold text-sm flex items-center gap-1.5">
                                                    {activeConv.isCreatorView ? activeConv.fan.name : activeConv.creator?.displayName}
                                                    {!activeConv.isCreatorView && activeConv.creator?.isAiProfile ? (
                                                        <span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: 'var(--fans-ai-subtle)', color: 'var(--fans-ai)' }}>
                                                            Perfil IA
                                                        </span>
                                                    ) : null}
                                                    {typingLabel ? (
                                                        <span className="text-[11px] font-semibold animate-pulse" style={{ color: 'var(--accent-ink)' }}>
                                                            · {typingLabel}
                                                        </span>
                                                    ) : null}
                                                </div>
                                                <div className="text-[11px] truncate" style={{ color: 'var(--fg-muted)' }}>
                                                    {activeConv.isCreatorView
                                                        ? `Total comprado: ${formatApproximateCurrency(activeConv.fanLtvAmount, activeConv.creator?.currency ?? 'USD', currency)} · ${activeConv.unlockedVaultIds.length} archivos`
                                                        : `@${activeConv.creator?.handle} · Mensaje directo`}
                                                </div>
                                            </div>
                                        </div>
                                        {activeConv.isCreatorView ? (
                                            <div className="flex items-center gap-1.5">
                                                <span className="rounded-full px-2.5 py-1 text-[10px] font-bold" style={{ background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}>
                                                    Total: {formatApproximateCurrency(activeConv.fanLtvAmount, activeConv.creator?.currency ?? 'USD', currency)}
                                                </span>
                                                <span className="rounded-full border border-(--border) px-2.5 py-1 text-[10px] font-semibold">
                                                    {activeConv.unlockedVaultIds.length} compras
                                                </span>
                                            </div>
                                        ) : null}
                                    </div>

                                    <div className="flex-1 p-3.5 space-y-2.5 overflow-y-auto max-h-[52vh]">
                                        {messages.map((m) => {
                                            const mine = (activeConv.isCreatorView && m.senderKind !== 'fan')
                                                || (!activeConv.isCreatorView && m.senderKind === 'fan');
                                            return (
                                                <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                                                    <div
                                                        className="max-w-[85%] rounded-2xl p-3 text-xs space-y-2"
                                                        style={{
                                                            background: mine ? 'var(--accent)' : 'var(--bg-subtle)',
                                                            color: mine ? 'var(--accent-contrast)' : 'var(--fg)',
                                                        }}
                                                    >
                                                        {m.isAiGenerated ? (
                                                            <div className="text-[10px] font-semibold opacity-85 flex items-center gap-1">
                                                                <IconSparkles size={11} /> Generado por Asistente IA
                                                            </div>
                                                        ) : activeConv.isCreatorView && mine && (m as any).sentByName ? (
                                                            <div className="text-[10px] font-semibold opacity-80">
                                                                Enviado por {(m as any).sentByName}
                                                            </div>
                                                        ) : null}
                                                        {m.media ? (
                                                            <div className="rounded-xl overflow-hidden bg-black/20">
                                                                {m.media.mediaType === 'audio' && m.isUnlocked && m.media.url ? (
                                                                    <div className="p-2.5 bg-slate-900/80 text-white">
                                                                        <div className="text-[10px] font-semibold mb-1">{m.media.title}</div>
                                                                        <audio src={m.media.url} controls className="w-56 h-8" />
                                                                    </div>
                                                                ) : m.media.mediaType === 'video' && m.isUnlocked && m.media.url ? (
                                                                    <video src={m.media.url} controls playsInline className="w-56 max-h-60 object-cover" />
                                                                ) : (
                                                                    <img
                                                                        src={m.isUnlocked ? (m.media.url || m.media.previewUrl) : m.media.previewUrl}
                                                                        alt={m.media.title}
                                                                        className={`w-56 max-h-60 object-cover ${!m.isUnlocked ? 'blur-lg opacity-80' : ''}`}
                                                                    />
                                                                )}
                                                                {!m.isUnlocked && m.ppvPriceAmount > 0 && activeConv.creator ? (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setCheckoutTarget({
                                                                            kind: 'ppv_dm',
                                                                            creator: {
                                                                                ...activeConv.creator!,
                                                                                category: 'chat',
                                                                                countryCode: 'CL',
                                                                                creatorKindBadge: 'Creador',
                                                                                verificationStatus: 'verified',
                                                                                followersCount: 0,
                                                                                subscribersCount: 0,
                                                                            },
                                                                            conversationId: activeConv.id,
                                                                            messageId: m.id,
                                                                            amount: m.ppvPriceAmount,
                                                                            currency: m.currency,
                                                                        })}
                                                                        className="w-full py-2 px-3 bg-slate-900 text-white font-bold flex items-center justify-center gap-1"
                                                                    >
                                                                        <IconLock size={13} /> Desbloquear por {formatFansMoney(m.ppvPriceAmount, m.currency)}
                                                                    </button>
                                                                ) : null}
                                                            </div>
                                                        ) : null}
                                                        <p className="whitespace-pre-line">{m.body}</p>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>

                                    {statusNote ? (
                                        <div className="mx-3.5 mb-2 rounded-xl px-3 py-1.5 text-[11px] font-medium flex items-center gap-1.5" style={{ background: 'var(--accent-soft)', color: 'var(--accent-ink)' }}>
                                            <IconAlertTriangle size={13} /> {statusNote}
                                        </div>
                                    ) : null}

                                    <form onSubmit={handleSend} className="p-3 border-t space-y-2" style={{ borderColor: 'var(--border)' }}>
                                        {activeConv.isCreatorView ? (
                                            <>
                                                {/* Quick Replies Bar */}
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    {quickReplies.map((qr) => (
                                                        <span
                                                            key={qr.id}
                                                            className="inline-flex items-center gap-1 rounded-full border pl-2.5 pr-1.5 py-1 text-[11px] font-semibold"
                                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                        >
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    const firstName = activeConv.fan.name.split(' ')[0] || 'hola';
                                                                    const filled = qr.body.replace(/\{nombre\}/gi, firstName);
                                                                    setDraft((prev) => (prev ? `${prev} ${filled}` : filled));
                                                                }}
                                                                className="hover:opacity-80"
                                                            >
                                                                {qr.title}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                aria-label={`Eliminar ${qr.title}`}
                                                                onClick={async () => {
                                                                    await fansFetch(`/api/fans/studio/profiles/${activeConv.creatorProfileId}/quick-replies/${qr.id}`, {
                                                                        method: 'DELETE',
                                                                    });
                                                                    setQuickReplies((prev) => prev.filter((item) => item.id !== qr.id));
                                                                }}
                                                                className="text-[10px] opacity-60 hover:opacity-100"
                                                            >
                                                                <IconX size={11} />
                                                            </button>
                                                        </span>
                                                    ))}
                                                    <button
                                                        type="button"
                                                        onClick={() => setShowReplyBuilder((v) => !v)}
                                                        className="inline-flex items-center gap-1 rounded-full border border-dashed px-2.5 py-1 text-[11px] font-semibold"
                                                        style={{ borderColor: 'var(--accent)', color: 'var(--accent-ink)' }}
                                                    >
                                                        <IconPlus size={11} /> Respuesta rápida
                                                    </button>
                                                </div>

                                                {showReplyBuilder ? (
                                                    <div className="rounded-2xl border p-2.5 space-y-2 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                                                            <input
                                                                type="text"
                                                                value={newReplyTitle}
                                                                onChange={(e) => setNewReplyTitle(e.target.value)}
                                                                placeholder="Etiqueta (ej: Bienvenida)"
                                                                className="h-8 rounded-xl border px-2 text-xs"
                                                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                            />
                                                            <input
                                                                type="text"
                                                                value={newReplyBody}
                                                                onChange={(e) => setNewReplyBody(e.target.value)}
                                                                placeholder="Texto (usa {nombre} para personalizar)"
                                                                className="sm:col-span-2 h-8 rounded-xl border px-2 text-xs"
                                                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                            />
                                                        </div>
                                                        <div className="flex justify-end gap-1.5">
                                                            <button type="button" onClick={() => setShowReplyBuilder(false)} className="h-7 rounded-lg px-2.5 text-[11px] border" style={{ borderColor: 'var(--border)' }}>
                                                                Cancelar
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={(ev) => void handleCreateQuickReply(ev)}
                                                                className="h-7 rounded-lg px-3 text-[11px] font-bold"
                                                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                                            >
                                                                Guardar plantilla
                                                            </button>
                                                        </div>
                                                    </div>
                                                ) : null}

                                                {recordedAudioUrl ? (
                                                    <div className="rounded-2xl border p-2.5 flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--accent)', background: 'var(--accent-subtle)' }}>
                                                        <audio src={recordedAudioUrl} controls className="h-8 max-w-[220px]" />
                                                        <div className="flex items-center gap-1.5">
                                                            <button
                                                                type="button"
                                                                onClick={discardRecordedAudio}
                                                                className="h-8 rounded-xl border px-2.5 text-[11px] font-semibold inline-flex items-center gap-1 text-rose-500"
                                                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                            >
                                                                <IconTrash size={12} /> Descartar
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={sendingAudio}
                                                                onClick={() => void handleSendRecordedAudio()}
                                                                className="h-8 rounded-xl px-3 text-[11px] font-bold"
                                                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                                            >
                                                                {sendingAudio ? 'Subiendo...' : 'Enviar audio'}
                                                            </button>
                                                        </div>
                                                    </div>
                                                ) : null}

                                                <div className="flex flex-wrap gap-2 items-center">
                                                    <select
                                                        value={selectedVaultId}
                                                        onChange={(e) => setSelectedVaultId(e.target.value)}
                                                        className="h-8 rounded-xl border px-2 text-[11px] flex-1 min-w-[140px]"
                                                        style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                    >
                                                        <option value="">Reutilizar media (opcional)</option>
                                                        {vaultItems.map((vi) => {
                                                            const alreadyBought = activeConv.unlockedVaultIds.includes(vi.id);
                                                            return (
                                                                <option key={vi.id} value={vi.id}>
                                                                    {vi.title} {alreadyBought ? '⚠️ Ya comprado por este fan' : ''}
                                                                </option>
                                                            );
                                                        })}
                                                    </select>
                                                    <label
                                                        className="h-8 rounded-xl border px-2.5 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                                        style={{ borderColor: 'var(--accent)', color: 'var(--accent-ink)', background: 'var(--bg)' }}
                                                        title="Subir foto o video directo"
                                                    >
                                                        <IconUpload size={13} /> {uploadingDmMedia ? 'Subiendo…' : 'Subir'}
                                                        <input
                                                            type="file"
                                                            accept="image/*,video/*,audio/*"
                                                            disabled={uploadingDmMedia}
                                                            onChange={(e) => void handleUploadDmMedia(e)}
                                                            className="hidden"
                                                        />
                                                    </label>
                                                    {selectedVaultId ? (
                                                        <div className="relative w-24 shrink-0">
                                                            <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-bold" style={{ color: 'var(--fg-muted)' }}>US$</span>
                                                            <input
                                                                type="number"
                                                                min={0}
                                                                value={ppvPriceDraft}
                                                                onChange={(e) => setPpvPriceDraft(e.target.value)}
                                                                aria-label="Precio PPV en USD"
                                                                className="w-full h-8 rounded-xl border pl-8 pr-1.5 text-[11px] font-semibold"
                                                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                            />
                                                        </div>
                                                    ) : null}
                                                    <button
                                                        type="button"
                                                        onClick={handleCopilotSuggest}
                                                        className="h-8 rounded-xl px-2.5 text-[11px] font-semibold inline-flex items-center gap-1"
                                                        style={{ background: 'var(--fans-ai-subtle)', color: 'var(--fans-ai)' }}
                                                    >
                                                        <IconSparkles size={13} /> Sugerir respuesta
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => void handleToggleVoiceRecording()}
                                                        className={`h-8 rounded-xl px-2.5 text-[11px] font-semibold inline-flex items-center gap-1 border ${isRecordingAudio ? 'bg-rose-600 text-white border-rose-600 animate-pulse' : 'border-(--border)'}`}
                                                    >
                                                        {isRecordingAudio ? (
                                                            <>
                                                                <IconPlayerStop size={13} /> Detener ({Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, '0')})
                                                            </>
                                                        ) : (
                                                            <>
                                                                <IconMicrophone size={13} /> Grabar audio
                                                            </>
                                                        )}
                                                    </button>
                                                </div>
                                            </>
                                        ) : (
                                            <div className="flex items-center gap-2">
                                                <input
                                                    type="number"
                                                    value={tipDraft}
                                                    onChange={(e) => setTipDraft(e.target.value)}
                                                    placeholder={`Aporte opcional (${activeConv.creator?.currency ?? 'CLP'})`}
                                                    className="w-48 h-8 rounded-xl border px-2.5 text-[11px]"
                                                    style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                />
                                                {Number(tipDraft) > 0 && activeConv.creator ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => setCheckoutTarget({
                                                            kind: 'tip',
                                                            creator: {
                                                                ...activeConv.creator!,
                                                                category: 'chat',
                                                                countryCode: 'CL',
                                                                creatorKindBadge: activeConv.creator!.isAiProfile ? 'Perfil IA' : 'Creador',
                                                                verificationStatus: 'verified',
                                                                followersCount: 0,
                                                                subscribersCount: 0,
                                                            },
                                                            amount: Number(tipDraft),
                                                            currency: activeConv.creator!.currency,
                                                            conversationId: activeConv.id,
                                                            title: `Aporte directo para @${activeConv.creator!.handle}`,
                                                            returnPath: `/mensajes?conv=${activeConv.id}`,
                                                        })}
                                                        className="h-8 rounded-xl px-3 text-[11px] font-bold"
                                                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                                    >
                                                        Pagar aporte
                                                    </button>
                                                ) : null}
                                            </div>
                                        )}

                                        <div className="flex gap-2">
                                            <input
                                                type="text"
                                                value={draft}
                                                onChange={(e) => {
                                                    setDraft(e.target.value);
                                                    const now = Date.now();
                                                    if (activeConv && now - lastTypingPingRef.current > 2200) {
                                                        lastTypingPingRef.current = now;
                                                        void fansFetch(`/api/fans/messages/conversations/${activeConv.id}/typing`, { method: 'POST' });
                                                    }
                                                }}
                                                placeholder="Escribe un mensaje directo..."
                                                className="flex-1 h-10 rounded-2xl border px-3.5 text-xs outline-none"
                                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                            />
                                            <button
                                                type="submit"
                                                className="h-10 w-11 rounded-2xl flex items-center justify-center"
                                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                                aria-label="Enviar mensaje"
                                            >
                                                <IconSend size={17} />
                                            </button>
                                        </div>
                                    </form>
                                </>
                            )}
                        </div>

                        {/* Creator Side-Panel CRM */}
                        {activeConv?.isCreatorView ? (
                            <aside className="md:col-span-3 border-t md:border-t-0 md:border-l p-3.5 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                <div className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--fg-muted)' }}>
                                    <IconUserCheck size={14} style={{ color: 'var(--accent-ink)' }} /> Ficha del fan
                                </div>
                                <div className="rounded-2xl border p-3 space-y-2 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                    <div className="font-bold text-sm truncate">{activeConv.fan.name}</div>
                                    <div className="flex items-center justify-between">
                                        <span style={{ color: 'var(--fg-muted)' }}>Estado</span>
                                        <span
                                            className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                                            style={{
                                                background: fanCrm?.isActiveSub ? 'rgba(16,185,129,0.15)' : 'var(--bg)',
                                                color: fanCrm?.isActiveSub ? '#10B981' : 'var(--fg-muted)',
                                            }}
                                        >
                                            {fanCrm?.isActiveSub
                                                ? `${fanCrm.tierName || 'Suscriptor exclusivo'}${fanCrm.daysLeft != null ? ` · ${fanCrm.daysLeft}d` : ''}`
                                                : 'Seguidor'}
                                        </span>
                                    </div>
                                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                                        <span style={{ color: 'var(--fg-muted)' }}>Total gastado</span>
                                        <span className="font-extrabold" style={{ color: 'var(--accent-ink)' }}>
                                            {formatApproximateCurrency(fanCrm?.ltvAmount ?? activeConv.fanLtvAmount, activeConv.creator?.currency ?? 'USD', currency)}
                                        </span>
                                    </div>
                                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                                        <span style={{ color: 'var(--fg-muted)' }}>Compras</span>
                                        <span className="font-bold">{fanCrm?.unlocksCount ?? activeConv.unlockedVaultIds.length} archivo(s)</span>
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-[11px] font-bold block">Notas privadas del creador</label>
                                    <textarea
                                        rows={5}
                                        value={fanNoteDraft}
                                        onChange={(e) => setFanNoteDraft(e.target.value)}
                                        placeholder="Gustos, pedidos frecuentes, fecha especial, recordatorios…"
                                        className="w-full rounded-2xl border p-2.5 text-xs outline-none"
                                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                    />
                                    <button
                                        type="button"
                                        disabled={savingNote}
                                        onClick={() => void handleSaveFanNote()}
                                        className="w-full h-8 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1"
                                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                    >
                                        <IconCheck size={13} /> {savingNote ? 'Guardando...' : 'Guardar nota'}
                                    </button>
                                </div>
                            </aside>
                        ) : null}
                    </div>
                    </>
                )}
            </div>

            <CheckoutBottomSheet
                target={checkoutTarget}
                onClose={() => setCheckoutTarget(null)}
                onSuccess={(msg) => {
                    setCheckoutTarget(null);
                    setTipDraft('');
                    setStatusNote(msg);
                    void loadInbox();
                }}
            />
        </FansShell>
    );
}

export default function MessagesPage() {
    return (
        <Suspense fallback={<div className="p-8 text-center text-sm">Cargando mensajes…</div>}>
            <MessagesContent />
        </Suspense>
    );
}
