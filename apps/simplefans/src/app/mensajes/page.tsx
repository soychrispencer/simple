'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
    IconArrowUp,
    IconChevronLeft,
    IconCoin,
    IconLock,
    IconMicrophone,
    IconPlayerStop,
    IconPlus,
    IconSparkles,
    IconTrash,
    IconUpload,
    IconUser,
    IconX,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import {
    confirmMercadoPagoRedirectFromUrl,
    fansFetch,
    convertFansAmount,
    formatFansMoney,
    useFansDisplayCurrency,
    type FansContentLane,
    type FansCurrencyCode,
    type FansPaymentOption,
    type FansQuickReply,
} from '@/lib/fans-api';
import { PanelTitleActions, PanelCard, PanelEmptyState, PanelField } from '@simple/ui/panel';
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
    const openedCreatorRef = useRef<string | null>(null);
    const threadRef = useRef<HTMLDivElement | null>(null);
    const [toolsOpen, setToolsOpen] = useState(false);
    const [fanInfoOpen, setFanInfoOpen] = useState(false);

    useEffect(() => {
        threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight });
    }, [messages.length, selectedConvId]);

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
            // En el celular primero se ve la lista; en pantallas anchas caben las dos.
            if (!selectedConvId && list[0] && window.matchMedia('(min-width: 768px)').matches) setSelectedConvId(list[0].id);
        }
        if (studioRes.ok) {
            if (studioRes.vaultItems) setVaultItems(studioRes.vaultItems);
            setStudioProfile(studioRes.activeProfile ?? null);
            setStudioRole(studioRes.studioRole ?? 'owner');
            setCrmFans(studioRes.crmFans ?? []);
        }
    }, [user, selectedConvId]);

    useEffect(() => {
        // La conversación del enlace se abre una sola vez: si no, volver a la lista la abriría de nuevo.
        if (user && creatorParam && openedCreatorRef.current !== creatorParam) {
            openedCreatorRef.current = creatorParam;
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
            setStatusNote('Archivo listo para enviar.');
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

    const price = (amount: number, from: FansCurrencyCode = 'USD') => formatFansMoney(convertFansAmount(amount, from, currency), currency);
    const chatCreator = (conv: ConversationSummary) => ({
        ...conv.creator!,
        category: 'chat',
        countryCode: 'CL',
        creatorKindBadge: conv.creator!.isAiProfile ? 'Perfil IA' : 'Creador',
        verificationStatus: 'verified',
        followersCount: 0,
        subscribersCount: 0,
    });
    const nameOf = (conv: ConversationSummary) => (conv.isCreatorView ? conv.fan.name : conv.creator?.displayName ?? 'Creador');
    const notice = statusNote ? (
        <div className="simple-notice" role="status"><span>{statusNote}</span><button type="button" className="simple-link" onClick={() => setStatusNote(null)}>Cerrar</button></div>
    ) : null;

    if (!authLoading && !user) {
        return (
            <FansShell currency={currency} onCurrencyChange={setCurrency}>
                <div className="container-app py-4 lg:pt-0 lg:pb-8"><GuestAccessCard title="Mensajes" description="Entra para conversar con tus creadores." onCtaClick={() => openAuth('login')} /></div>
            </FansShell>
        );
    }

    return (
        <FansShell currency={currency} onCurrencyChange={setCurrency}>
            <div className="container-app grid grid-cols-[minmax(0,1fr)] gap-5 py-4 lg:pt-0 lg:pb-8">
                <div className={`panel-title-row flex flex-wrap items-center justify-between gap-3 ${activeConv ? 'max-md:hidden' : ''}`}>
                    <h1 className="type-page-title">Mensajes</h1>
                    {canManageBroadcast && studioProfile ? (
                        <PanelTitleActions className="flex flex-wrap gap-2">
                            <button type="button" className="simple-chip" aria-pressed={creatorToolsOpen === 'broadcast'} onClick={() => setCreatorToolsOpen((current) => (current === 'broadcast' ? 'none' : 'broadcast'))}>Escribir a todos</button>
                            {crmFans.length > 0 ? <button type="button" className="simple-chip" aria-pressed={creatorToolsOpen === 'top_fans'} onClick={() => setCreatorToolsOpen((current) => (current === 'top_fans' ? 'none' : 'top_fans'))}>Mejores fans</button> : null}
                        </PanelTitleActions>
                    ) : null}
                </div>

                {!activeConv ? notice : null}

                {canManageBroadcast && studioProfile && creatorToolsOpen === 'broadcast' ? (
                    <form onSubmit={handleSendBroadcast} className={`simple-card animate-slide-down grid gap-4 p-5 ${activeConv ? 'max-md:hidden' : ''}`}>
                        <div className="grid gap-4 md:grid-cols-3">
                            <PanelField label="Para quién">
                                <select value={broadcastSegment} onChange={(e) => setBroadcastSegment(e.target.value as typeof broadcastSegment)} className="form-select">
                                    <option value="all_followers">Todos</option>
                                    <option value="active_subs">Suscriptores</option>
                                    <option value="vip_ltv">Los que más compran</option>
                                    <option value="free_followers">Seguidores sin suscripción</option>
                                    <option value="expiring_subs">Suscripciones por vencer</option>
                                </select>
                            </PanelField>
                            <PanelField label="Foto, video o audio">
                                <select value={broadcastVaultId} onChange={(e) => setBroadcastVaultId(e.target.value)} className="form-select">
                                    <option value="">Ninguno</option>
                                    {vaultItems.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
                                </select>
                            </PanelField>
                            {broadcastVaultId ? (
                                <PanelField label="Precio en dólares, 0 es gratis"><input type="number" min={0} inputMode="numeric" value={broadcastPpvPrice} onChange={(e) => setBroadcastPpvPrice(e.target.value)} className="form-input" /></PanelField>
                            ) : (
                                <label className="simple-chip simple-chip--soft cursor-pointer self-end justify-self-start"><IconUpload size={18} aria-hidden /> {uploadingBroadcastMedia ? 'Subiendo…' : 'Subir uno nuevo'}<input type="file" accept="image/*,video/*,audio/*" className="sr-only" disabled={uploadingBroadcastMedia} onChange={(e) => void handleUploadBroadcastMedia(e)} /></label>
                            )}
                        </div>
                        <textarea rows={3} value={broadcastText} onChange={(e) => setBroadcastText(e.target.value)} aria-label="Mensaje para todos" placeholder="Escribe tu mensaje" className="form-textarea" />
                        <button type="submit" disabled={sendingBroadcast || !broadcastText.trim()} className="simple-chip simple-chip--ink justify-self-start">{sendingBroadcast ? 'Enviando…' : 'Enviar'}</button>
                    </form>
                ) : null}

                {canManageBroadcast && studioProfile && creatorToolsOpen === 'top_fans' ? (
                    <ul className={`simple-card animate-slide-down max-h-96 overflow-y-auto px-5 py-2 ${activeConv ? 'max-md:hidden' : ''}`}>
                        {crmFans.slice(0, 12).map((fan) => (
                            <li key={fan.userId} className="simple-row">
                                <CreatorAvatar name={fan.name} />
                                <span className="min-w-0 flex-1"><span className="simple-row__title">{fan.name}</span><span className="simple-row__detail">{fan.isActiveSub ? `${fan.tierName ?? 'Suscriptor'}${fan.isExpiringSoon ? ', por vencer' : ''}` : 'Seguidor'}, {fan.unlocksCount} {fan.unlocksCount === 1 ? 'compra' : 'compras'}</span></span>
                                <span className="simple-row__end font-semibold">{price(fan.ltvAmount, studioProfile.currency)}</span>
                            </li>
                        ))}
                    </ul>
                ) : null}

                {conversations.length === 0 && !activeConv ? (

                    <PanelCard><PanelEmptyState title="Sin conversaciones" description="Abre la página de un creador y toca Mensaje para empezar." action={<Link href="/explorar" className="simple-chip simple-chip--ink">Explorar creadores</Link>} /></PanelCard>

                ) : (

                <div className={`grid grid-cols-[minmax(0,1fr)] gap-5 md:h-[calc(100dvh-13rem)] md:min-h-[32rem] md:grid-cols-[17rem_minmax(0,1fr)] lg:grid-cols-[20rem_minmax(0,1fr)] ${activeConv?.isCreatorView ? 'xl:grid-cols-[20rem_minmax(0,1fr)_18rem]' : ''}`}>
                    <div className={`md:overflow-y-auto ${activeConv ? 'max-md:hidden' : ''}`}>
                        {conversations.length > 0 ? (
                            <ul className="simple-card px-5 py-2">
                                {conversations.map((conv) => (
                                    <li key={conv.id} className="simple-row">
                                        <button type="button" onClick={() => setSelectedConvId(conv.id)} className="simple-row__main" aria-current={conv.id === selectedConvId ? 'true' : undefined}>
                                            <CreatorAvatar src={conv.isCreatorView ? null : conv.creator?.avatarUrl} name={nameOf(conv)} className={conv.id === selectedConvId ? 'md:outline-2 md:outline-offset-2 md:outline-(--fg)' : ''} />
                                            <span className="min-w-0 flex-1">
                                                <span className="simple-row__title">{nameOf(conv)}</span>
                                                <span className={`simple-row__detail ${conv.unreadCount > 0 ? 'font-semibold text-(--fg)!' : ''}`}>{conv.lastMessagePreview || 'Sin mensajes'}</span>
                                            </span>
                                            {conv.unreadCount > 0 ? <span className="simple-count" aria-label={`${conv.unreadCount} sin leer`}>{conv.unreadCount}</span> : null}
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        ) : null}
                    </div>

                    {activeConv ? (
                        <section className="simple-card flex h-[calc(100dvh-12.5rem)] min-h-96 flex-col overflow-hidden md:h-auto md:min-h-0" aria-label={`Conversación con ${nameOf(activeConv)}`}>
                            <header className="flex items-center gap-3 border-b border-(--border) p-4">
                                <button type="button" onClick={() => setSelectedConvId(null)} className="simple-round simple-round--muted md:hidden" aria-label="Volver a los mensajes"><IconChevronLeft size={20} /></button>
                                <CreatorAvatar src={activeConv.isCreatorView ? null : activeConv.creator?.avatarUrl} name={nameOf(activeConv)} />
                                <div className="min-w-0 flex-1">
                                    <p className="truncate font-semibold">{activeConv.isCreatorView ? nameOf(activeConv) : <Link href={`/creador/${activeConv.creator?.handle ?? ''}`}>{nameOf(activeConv)}</Link>}</p>
                                    <p className="truncate text-sm text-(--fg-muted)">{typingLabel ?? (activeConv.isCreatorView ? `Ha gastado ${price(activeConv.fanLtvAmount, activeConv.creator?.currency)}` : activeConv.creator?.isAiProfile ? 'Personaje hecho con IA' : `@${activeConv.creator?.handle}`)}</p>
                                </div>
                                {activeConv.isCreatorView ? <button type="button" className="simple-round simple-round--muted xl:hidden" aria-pressed={fanInfoOpen} onClick={() => setFanInfoOpen((open) => !open)} aria-label="Datos del fan"><IconUser size={20} /></button> : null}
                            </header>

                            {activeConv.isCreatorView && fanInfoOpen ? <div className="overflow-y-auto border-b border-(--border) p-4 xl:hidden">{fanInfo(activeConv)}</div> : null}

                            <div ref={threadRef} className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
                                {messages.map((message) => {
                                    const mine = activeConv.isCreatorView ? message.senderKind !== 'fan' : message.senderKind === 'fan';
                                    const sentBy = activeConv.isCreatorView && mine ? (message as { sentByName?: string }).sentByName : undefined;
                                    return (
                                        <div key={message.id} className={`grid max-w-[85%] gap-1 ${mine ? 'justify-items-end self-end' : 'justify-items-start self-start'}`}>
                                            {message.media ? (
                                                <div className="w-60 max-w-full overflow-hidden rounded-[1.25rem] bg-(--bg-subtle)">
                                                    {message.media.mediaType === 'audio' && message.isUnlocked && message.media.url ? <audio src={message.media.url} controls className="w-full p-2" />
                                                        : message.media.mediaType === 'video' && message.isUnlocked && message.media.url ? <video src={message.media.url} controls playsInline className="max-h-80 w-full object-cover" />
                                                        : <div className="overflow-hidden"><img src={message.isUnlocked ? (message.media.url || message.media.previewUrl) : message.media.previewUrl} alt={message.media.title} className={`max-h-80 w-full object-cover ${message.isUnlocked ? '' : 'scale-110 blur-lg'}`} /></div>}
                                                    {!message.isUnlocked && message.ppvPriceAmount > 0 && activeConv.creator ? (
                                                        <div className="relative p-3">
                                                            <button type="button" onClick={() => setCheckoutTarget({ kind: 'ppv_dm', creator: chatCreator(activeConv), conversationId: activeConv.id, messageId: message.id, amount: message.ppvPriceAmount, currency: message.currency })} className="simple-chip simple-chip--ink w-full"><IconLock size={18} aria-hidden /> Ver por {price(message.ppvPriceAmount, message.currency)}</button>
                                                        </div>
                                                    ) : null}
                                                </div>
                                            ) : null}
                                            {message.body ? <p className={`rounded-[1.25rem] px-4 py-2.5 break-words whitespace-pre-line ${mine ? 'bg-(--fg) text-(--bg)' : 'bg-(--bg-subtle)'}`}>{message.body}</p> : null}
                                            <p className="px-2 text-xs text-(--fg-muted)">{[message.isAiGenerated ? 'Escrito con IA' : sentBy ? `Enviado por ${sentBy}` : null, new Date(message.createdAt).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })].filter(Boolean).join(', ')}</p>
                                        </div>
                                    );
                                })}
                            </div>

                            <div className="grid gap-3 border-t border-(--border) p-4">
                                {statusNote ? <p className="flex items-center justify-between gap-3 text-sm" role="status">{statusNote}<button type="button" className="simple-link" onClick={() => setStatusNote(null)}>Cerrar</button></p> : null}

                                {activeConv.isCreatorView && toolsOpen ? (
                                    <div className="animate-slide-down grid max-h-72 grid-cols-[minmax(0,1fr)] gap-3 overflow-y-auto">
                                        <div className="flex flex-wrap gap-2">
                                            {quickReplies.map((reply) => (
                                                <span key={reply.id} className="simple-chip simple-chip--soft gap-1! pr-1.5!">
                                                    <button type="button" className="min-h-11" onClick={() => {
                                                        const filled = reply.body.replace(/\{nombre\}/gi, activeConv.fan.name.split(' ')[0] || 'hola');
                                                        setDraft((previous) => (previous ? `${previous} ${filled}` : filled));
                                                    }}>{reply.title}</button>
                                                    <button type="button" className="grid size-9 place-items-center" aria-label={`Eliminar ${reply.title}`} onClick={async () => {
                                                        const res = await fansFetch(`/api/fans/studio/profiles/${activeConv.creatorProfileId}/quick-replies/${reply.id}`, { method: 'DELETE' });
                                                        if (res.ok) setQuickReplies((previous) => previous.filter((item) => item.id !== reply.id));
                                                        else setStatusNote(res.error || 'No pudimos eliminarla.');
                                                    }}><IconX size={16} /></button>
                                                </span>
                                            ))}
                                            <button type="button" onClick={() => setShowReplyBuilder((open) => !open)} className="simple-chip simple-chip--soft"><IconPlus size={18} aria-hidden /> Respuesta lista</button>
                                            <button type="button" onClick={() => void handleCopilotSuggest()} className="simple-chip simple-chip--soft"><IconSparkles size={18} aria-hidden /> Sugerir con IA</button>
                                        </div>
                                        {showReplyBuilder ? (
                                            <div className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
                                                <input type="text" value={newReplyTitle} onChange={(e) => setNewReplyTitle(e.target.value)} aria-label="Nombre de la respuesta" placeholder="Bienvenida" className="form-input" />
                                                <input type="text" value={newReplyBody} onChange={(e) => setNewReplyBody(e.target.value)} aria-label="Texto de la respuesta" placeholder="Hola {nombre}, gracias por suscribirte" className="form-input" />
                                                <button type="button" onClick={(event) => void handleCreateQuickReply(event)} className="simple-chip simple-chip--ink">Guardar</button>
                                            </div>
                                        ) : null}
                                        <div className="flex flex-wrap items-center gap-2">
                                            <select aria-label="Foto, video o audio" value={selectedVaultId} onChange={(e) => setSelectedVaultId(e.target.value)} className="form-select min-w-44 flex-1">
                                                <option value="">Sin archivo</option>
                                                {vaultItems.map((item) => <option key={item.id} value={item.id}>{item.title}{activeConv.unlockedVaultIds.includes(item.id) ? ', ya lo compró' : ''}</option>)}
                                            </select>
                                            {selectedVaultId ? <input type="number" min={0} inputMode="numeric" value={ppvPriceDraft} onChange={(e) => setPpvPriceDraft(e.target.value)} aria-label="Precio en dólares, 0 es gratis" className="form-input w-28" /> : null}
                                            <label className="simple-chip simple-chip--soft cursor-pointer"><IconUpload size={18} aria-hidden /> {uploadingDmMedia ? 'Subiendo…' : 'Subir'}<input type="file" accept="image/*,video/*,audio/*" disabled={uploadingDmMedia} onChange={(e) => void handleUploadDmMedia(e)} className="sr-only" /></label>
                                            <button type="button" onClick={() => void handleToggleVoiceRecording()} aria-pressed={isRecordingAudio} className="simple-chip simple-chip--soft">
                                                {isRecordingAudio ? <><IconPlayerStop size={18} aria-hidden /> Parar {Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, '0')}</> : <><IconMicrophone size={18} aria-hidden /> Audio</>}
                                            </button>
                                        </div>
                                    </div>
                                ) : null}

                                {activeConv.isCreatorView && recordedAudioUrl ? (
                                    <div className="flex flex-wrap items-center gap-2">
                                        <audio src={recordedAudioUrl} controls className="h-11 min-w-48 flex-1" />
                                        <button type="button" onClick={discardRecordedAudio} className="simple-round simple-round--muted" aria-label="Descartar audio"><IconTrash size={20} /></button>
                                        <button type="button" disabled={sendingAudio} onClick={() => void handleSendRecordedAudio()} className="simple-chip simple-chip--ink">{sendingAudio ? 'Enviando…' : 'Enviar audio'}</button>
                                    </div>
                                ) : null}

                                {!activeConv.isCreatorView && toolsOpen && activeConv.creator ? (
                                    <div className="animate-slide-down flex gap-2">
                                        <input type="number" min={1} inputMode="numeric" value={tipDraft} onChange={(e) => setTipDraft(e.target.value)} aria-label={`Propina en ${activeConv.creator.currency}`} placeholder={`Propina en ${activeConv.creator.currency}`} className="form-input min-w-0 flex-1" />
                                        <button
                                            type="button"
                                            disabled={!(Number(tipDraft) > 0)}
                                            onClick={() => setCheckoutTarget({
                                                kind: 'tip',
                                                creator: chatCreator(activeConv),
                                                amount: Number(tipDraft),
                                                currency: activeConv.creator!.currency,
                                                conversationId: activeConv.id,
                                                title: `Propina para @${activeConv.creator!.handle}`,
                                                returnPath: `/mensajes?conv=${activeConv.id}`,
                                            })}
                                            className="simple-chip simple-chip--ink"
                                        >
                                            Pagar
                                        </button>
                                    </div>
                                ) : null}

                                <form onSubmit={handleSend} className="flex gap-2">
                                    <button type="button" className="simple-round simple-round--muted" aria-expanded={toolsOpen} onClick={() => { setToolsOpen((open) => !open); setTipDraft(''); }} aria-label={activeConv.isCreatorView ? 'Adjuntar y respuestas' : 'Dar una propina'}>
                                        {activeConv.isCreatorView ? <IconPlus size={20} /> : <IconCoin size={20} />}
                                    </button>
                                    <input
                                        type="text"
                                        value={draft}
                                        onChange={(e) => {
                                            setDraft(e.target.value);
                                            const now = Date.now();
                                            if (now - lastTypingPingRef.current > 2200) {
                                                lastTypingPingRef.current = now;
                                                void fansFetch(`/api/fans/messages/conversations/${activeConv.id}/typing`, { method: 'POST' });
                                            }
                                        }}
                                        aria-label="Tu mensaje"
                                        placeholder="Mensaje"
                                        className="form-input min-w-0 flex-1"
                                    />
                                    <button type="submit" className="simple-round bg-(--accent)! text-(--accent-contrast)!" aria-label="Enviar mensaje"><IconArrowUp size={20} /></button>
                                </form>
                            </div>
                        </section>
                    ) : conversations.length > 0 ? (
                        <div className="simple-card hidden place-items-center p-8 text-(--fg-muted) md:grid">Elige una conversación.</div>
                    ) : null}

                    {activeConv?.isCreatorView ? <aside className="simple-card hidden content-start overflow-y-auto p-5 xl:grid">{fanInfo(activeConv)}</aside> : null}
                </div>)}
            </div>

            <CheckoutBottomSheet
                target={checkoutTarget}
                onClose={() => setCheckoutTarget(null)}
                onSuccess={(msg) => {
                    setCheckoutTarget(null);
                    setTipDraft('');
                    setToolsOpen(false);
                    setStatusNote(msg);
                    void loadInbox();
                }}
            />
        </FansShell>
    );

    function fanInfo(conv: ConversationSummary) {
        const rows = [
            ['Suscripción', fanCrm?.isActiveSub ? `${fanCrm.tierName || 'Activa'}${fanCrm.daysLeft != null ? `, quedan ${fanCrm.daysLeft} días` : ''}` : 'No tiene'],
            ['Ha gastado', price(fanCrm?.ltvAmount ?? conv.fanLtvAmount, conv.creator?.currency)],
            ['Compras', String(fanCrm?.unlocksCount ?? conv.unlockedVaultIds.length)],
        ];
        return (
            <div className="grid gap-4">
                <h2 className="text-xl font-semibold tracking-tight">{conv.fan.name}</h2>
                <dl>{rows.map(([label, value]) => <div key={label} className="simple-row justify-between"><dt className="text-(--fg-muted)">{label}</dt><dd className="text-right font-semibold">{value}</dd></div>)}</dl>
                <PanelField label="Nota, solo la ves tú"><textarea rows={4} value={fanNoteDraft} onChange={(e) => setFanNoteDraft(e.target.value)} placeholder="Su cumpleaños es en mayo" className="form-textarea" /></PanelField>
                <button type="button" disabled={savingNote} onClick={() => void handleSaveFanNote()} className="simple-chip simple-chip--ink">{savingNote ? 'Guardando…' : 'Guardar nota'}</button>
            </div>
        );
    }
}

export default function MessagesPage() {
    return (
        <Suspense fallback={null}>
            <MessagesContent />
        </Suspense>
    );
}
