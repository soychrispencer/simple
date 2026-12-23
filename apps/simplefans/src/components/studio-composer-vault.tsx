'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
    IconArrowLeft,
    IconArrowRight,
    IconCalendar,
    IconChartBar,
    IconCoin,
    IconEye,
    IconFlame,
    IconHeart,
    IconLock,
    IconLockOpen,
    IconMessageCircle,
    IconPencil,
    IconPhoto,
    IconPin,
    IconPlus,
    IconSparkles,
    IconTrash,
    IconUpload,
    IconUsers,
    IconVideo,
    IconX,
} from '@tabler/icons-react';
import {
    FANS_STORY_GRADIENTS,
    captureVideoPosterBase64,
    fansFetch,
    formatApproximateCurrency,
    formatBytes,
    formatFansMoney,
    resolveStoryGradientCss,
    type FansCurrencyCode,
} from '@/lib/fans-api';

type PostVisibility = 'public_sfw' | 'followers_free' | 'subscribers_only' | 'ppv';
type ComposerDrawer = 'reuse' | 'poll' | 'schedule' | 'collab' | 'goal' | null;

type LocalAttachment = {
    kind: 'local';
    key: string;
    file: File;
    previewUrl: string;
    mediaType: 'image' | 'video' | 'audio';
    title: string;
};

type ExistingAttachment = {
    kind: 'existing';
    key: string;
    vaultItemId: string;
    previewUrl: string;
    mediaType: 'image' | 'video' | 'audio';
    title: string;
};

type ComposerAttachment = LocalAttachment | ExistingAttachment;

const QUICK_PPV_AMOUNTS_BY_CURRENCY: Record<string, number[]> = {
    USD: [5, 10, 20, 35],
    CLP: [2990, 4990, 9990, 14990],
    MXN: [99, 199, 349, 599],
    COP: [19900, 34900, 59900, 99900],
    ARS: [4900, 9900, 19900, 34900],
    BRL: [19, 39, 69, 119],
};

export function PublishComposerForm({
    profile,
    profiles = [],
    onSelectProfileId,
    tiers,
    vaultItems,
    storageUsedBytes,
    storageQuotaBytes,
    onSuccess,
    onNotice,
    borderless = false,
}: {
    profile: any;
    profiles?: any[];
    onSelectProfileId?: (profileId: string) => void;
    tiers: any[];
    vaultItems: any[];
    storageUsedBytes?: number;
    storageQuotaBytes?: number;
    onSuccess: (message: string, post?: any) => void;
    onNotice: (msg: string) => void;
    borderless?: boolean;
}) {
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const attachmentsRef = useRef<ComposerAttachment[]>([]);

    const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
    const [uploading, setUploading] = useState(false);
    const [uploadingLabel, setUploadingLabel] = useState('');
    const [uploadProgress, setUploadProgress] = useState<number | null>(null);
    const [isDraggingFiles, setIsDraggingFiles] = useState(false);

    const [postType, setPostType] = useState<'feed' | 'video' | 'story'>('feed');
    const [caption, setCaption] = useState('');
    const [visibility, setVisibility] = useState<PostVisibility>('public_sfw');
    const [minTierId, setMinTierId] = useState('');
    const [ppvPrice, setPpvPrice] = useState('5');
    const [freePreviewCount, setFreePreviewCount] = useState(0);
    const [activeDrawer, setActiveDrawer] = useState<ComposerDrawer>(null);
    const [reuseMediaFilter, setReuseMediaFilter] = useState<'all' | 'image' | 'video'>('all');
    const [storyBg, setStoryBg] = useState<string>('ocean');
    const [storyQuestion, setStoryQuestion] = useState('');
    const [storyOpt1, setStoryOpt1] = useState('');
    const [storyOpt2, setStoryOpt2] = useState('');
    const [collabs, setCollabs] = useState<Array<{ handle: string; roleLabel: string; revenueSharePct: number }>>([]);
    const [newCollabHandle, setNewCollabHandle] = useState('');
    const [newCollabShare, setNewCollabShare] = useState(30);
    const [scheduledFor, setScheduledFor] = useState('');
    const [goalTitle, setGoalTitle] = useState('');
    const [goalTarget, setGoalTarget] = useState('');
    const [publishing, setPublishing] = useState(false);

    attachmentsRef.current = attachments;
    useEffect(() => {
        return () => {
            for (const att of attachmentsRef.current) {
                if (att.kind === 'local') {
                    URL.revokeObjectURL(att.previewUrl);
                }
            }
        };
    }, []);

    // Load & persist text draft per creator profile
    const draftKey = profile?.id ? `sf_composer_draft_${profile.id}` : '';
    useEffect(() => {
        if (!draftKey || typeof window === 'undefined') return;
        try {
            const raw = window.localStorage.getItem(draftKey);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (typeof parsed.caption === 'string') setCaption(parsed.caption);
            if (parsed.postType === 'feed' || parsed.postType === 'video' || parsed.postType === 'story') setPostType(parsed.postType);
            if (parsed.visibility) setVisibility(parsed.visibility);
            if (typeof parsed.ppvPrice === 'string') setPpvPrice(parsed.ppvPrice);
        } catch {
            // Ignore malformed local draft
        }
    }, [draftKey]);

    useEffect(() => {
        if (!draftKey || typeof window === 'undefined') return;
        try {
            if (!caption.trim()) {
                window.localStorage.removeItem(draftKey);
                return;
            }
            window.localStorage.setItem(draftKey, JSON.stringify({ caption, postType, visibility, ppvPrice }));
        } catch {
            // Ignore storage quota errors
        }
    }, [draftKey, caption, postType, visibility, ppvPrice]);

    const quickPpvAmounts = QUICK_PPV_AMOUNTS_BY_CURRENCY[profile?.currency || 'CLP'] ?? QUICK_PPV_AMOUNTS_BY_CURRENCY.CLP;
    const usedBytes = Number(storageUsedBytes ?? profile?.vaultUsedBytes ?? 0);
    const quotaBytes = Number(storageQuotaBytes ?? profile?.storageQuotaBytes ?? 1);
    const usedPct = quotaBytes > 0 ? Math.min(100, Math.round((usedBytes / quotaBytes) * 100)) : 0;

    function uploadFormDataWithProgress(url: string, fd: FormData): Promise<{ ok: boolean; error?: string; item?: { id: string } }> {
        return new Promise((resolve) => {
            const xhr = new XMLHttpRequest();
            xhr.open('POST', url);
            xhr.withCredentials = true;
            xhr.upload.onprogress = (ev) => {
                if (ev.lengthComputable && ev.total > 0) {
                    setUploadProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
                }
            };
            xhr.onload = () => {
                setUploadProgress(100);
                try {
                    const json = JSON.parse(xhr.responseText || '{}');
                    resolve({
                        ok: xhr.status >= 200 && xhr.status < 300 && Boolean(json.ok),
                        error: json.error,
                        item: json.item,
                    });
                } catch {
                    resolve({ ok: false, error: 'Respuesta inválida del servidor.' });
                }
            };
            xhr.onerror = () => resolve({ ok: false, error: 'Error de red durante la subida.' });
            xhr.send(fd);
        });
    }

    function stageLocalFiles(files: File[]) {
        if (files.length === 0) return;
        const availableSlots = Math.max(0, 10 - attachments.length);
        if (availableSlots <= 0) {
            onNotice('Puedes adjuntar hasta 10 archivos por publicación.');
            return;
        }
        const picked = files.slice(0, availableSlots);
        let addedVideo = false;
        const nextLocal: LocalAttachment[] = picked.map((file, idx) => {
            const mediaType: 'image' | 'video' | 'audio' = file.type.startsWith('video/')
                ? 'video'
                : file.type.startsWith('audio/')
                    ? 'audio'
                    : 'image';
            if (mediaType === 'video') addedVideo = true;
            return {
                kind: 'local',
                key: `local-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
                file,
                previewUrl: URL.createObjectURL(file),
                mediaType,
                title: file.name.replace(/\.[^.]+$/, '') || 'Media',
            };
        });
        setAttachments((prev) => [...prev, ...nextLocal]);
        if (addedVideo && postType === 'feed') {
            setPostType('video');
        }
        if (files.length > availableSlots) {
            onNotice(`Se agregaron ${availableSlots} archivo(s) (máximo 10 por publicación).`);
        }
    }

    function toggleExistingMedia(item: any) {
        const exists = attachments.some((att) => att.kind === 'existing' && att.vaultItemId === item.id);
        if (exists) {
            setAttachments((prev) => prev.filter((att) => !(att.kind === 'existing' && att.vaultItemId === item.id)));
            return;
        }
        if (attachments.length >= 10) {
            onNotice('Puedes adjuntar hasta 10 archivos por publicación.');
            return;
        }
        setAttachments((prev) => [
            ...prev,
            {
                kind: 'existing',
                key: `existing-${item.id}`,
                vaultItemId: item.id,
                previewUrl: item.url,
                mediaType: item.mediaType,
                title: item.title,
            },
        ]);
    }

    function removeAttachment(key: string) {
        setAttachments((prev) => {
            const target = prev.find((a) => a.key === key);
            if (target?.kind === 'local') {
                URL.revokeObjectURL(target.previewUrl);
            }
            return prev.filter((a) => a.key !== key);
        });
    }

    function moveAttachment(index: number, delta: -1 | 1) {
        const target = index + delta;
        if (target < 0 || target >= attachments.length) return;
        setAttachments((prev) => {
            const copy = [...prev];
            const [moved] = copy.splice(index, 1);
            copy.splice(target, 0, moved);
            return copy;
        });
    }

    function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
        const files = Array.from(e.target.files ?? []);
        e.target.value = '';
        stageLocalFiles(files);
    }

    function handleComposerDrop(e: React.DragEvent<HTMLDivElement>) {
        e.preventDefault();
        setIsDraggingFiles(false);
        const files = Array.from(e.dataTransfer.files ?? []).filter(
            (f) => f.type.startsWith('image/') || f.type.startsWith('video/') || f.type.startsWith('audio/'),
        );
        stageLocalFiles(files);
    }

    function handleTextareaPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
        const pastedFiles = Array.from(e.clipboardData?.files ?? []).filter(
            (f) => f.type.startsWith('image/') || f.type.startsWith('video/'),
        );
        if (pastedFiles.length > 0) {
            e.preventDefault();
            stageLocalFiles(pastedFiles);
        }
    }

    async function handleCopilotCaption() {
        const res = await fansFetch<{ text: string; transparencyNote: string }>('/api/fans/studio/ai-copilot', {
            method: 'POST',
            body: JSON.stringify({
                profileId: profile.id,
                mode: visibility === 'ppv' ? 'ppv_pitch' : 'post_caption',
                topic: caption.trim() || 'nuevo lanzamiento exclusivo sin comisiones',
            }),
        });
        if (res.ok && res.text) {
            setCaption(res.text);
            onNotice(res.transparencyNote);
        }
    }

    function addCollaborator() {
        const clean = newCollabHandle.replace(/^@/, '').trim();
        if (!clean) return;
        setCollabs((prev) => [...prev, { handle: clean, roleLabel: 'Co-creador', revenueSharePct: newCollabShare }]);
        setNewCollabHandle('');
    }

    const hasValidPoll = Boolean(storyQuestion.trim() && storyOpt1.trim() && storyOpt2.trim());
    const hasPartialPoll = Boolean(storyQuestion.trim() || storyOpt1.trim() || storyOpt2.trim()) && !hasValidPoll;

    async function submitPost() {
        if (publishing || uploading) return;
        if (hasPartialPoll) {
            onNotice('Completa la pregunta y las 2 opciones de la encuesta (o límpiala).');
            setActiveDrawer('poll');
            return;
        }
        if (!caption.trim() && attachments.length === 0 && !hasValidPoll) {
            onNotice('Escribe un texto, agrega una foto/video o crea una encuesta para publicar.');
            return;
        }

        const localQueue = attachments.filter((a): a is LocalAttachment => a.kind === 'local');
        const uploadedByKey = new Map<string, string>();
        const snapshotAttachments = [...attachments];

        if (localQueue.length > 0) {
            setUploading(true);
            for (let i = 0; i < localQueue.length; i += 1) {
                const item = localQueue[i];
                setUploadingLabel(
                    localQueue.length > 1
                        ? `Subiendo ${i + 1}/${localQueue.length}: ${item.title}`
                        : `Subiendo ${item.title}`,
                );
                setUploadProgress(0);
                const fd = new FormData();
                fd.append('file', item.file);
                fd.append('folderName', 'Publicaciones');
                fd.append('title', item.title);
                if (item.file.type.startsWith('video/')) {
                    const posterDataUrl = await captureVideoPosterBase64(item.file);
                    if (posterDataUrl) {
                        const posterBlob = await fetch(posterDataUrl).then((r) => r.blob());
                        fd.append('poster', new File([posterBlob], 'poster.png', { type: 'image/png' }));
                    }
                }
                const upRes = await uploadFormDataWithProgress(`/api/fans/studio/profiles/${profile.id}/vault/upload`, fd);
                if (!upRes.ok || !upRes.item?.id) {
                    setUploading(false);
                    setUploadingLabel('');
                    setUploadProgress(null);
                    if (uploadedByKey.size > 0) {
                        setAttachments(snapshotAttachments.map((att) => {
                            if (att.kind === 'local' && uploadedByKey.has(att.key)) {
                                return {
                                    kind: 'existing',
                                    key: `existing-${uploadedByKey.get(att.key)!}`,
                                    vaultItemId: uploadedByKey.get(att.key)!,
                                    previewUrl: att.previewUrl,
                                    mediaType: att.mediaType,
                                    title: att.title,
                                };
                            }
                            return att;
                        }));
                    }
                    onNotice(upRes.error || `No se pudo subir ${item.title}.`);
                    return;
                }
                uploadedByKey.set(item.key, upRes.item.id);
            }
            setUploading(false);
            setUploadingLabel('');
            setUploadProgress(null);
        }

        const vaultItemIds = snapshotAttachments
            .map((att) => (att.kind === 'existing' ? att.vaultItemId : uploadedByKey.get(att.key)))
            .filter(Boolean) as string[];

        setPublishing(true);
        const res = await fansFetch<{ post?: any }>(`/api/fans/studio/profiles/${profile.id}/posts`, {
            method: 'POST',
            body: JSON.stringify({
                postType,
                caption,
                visibility,
                minTierId: visibility === 'subscribers_only' && minTierId ? minTierId : null,
                ppvPriceAmount: visibility === 'ppv' ? Number(ppvPrice) || 0 : 0,
                freePreviewCount: (visibility === 'ppv' || visibility === 'subscribers_only') ? freePreviewCount : 0,
                contentLane: profile.contentLane,
                vaultItemIds,
                scheduledFor: scheduledFor ? new Date(scheduledFor).toISOString() : null,
                goalTitle: goalTitle.trim() || null,
                goalTargetAmount: goalTitle.trim() ? Number(goalTarget) || 0 : 0,
                storyQuestion: hasValidPoll ? storyQuestion.trim() : undefined,
                storyOptions: hasValidPoll ? [storyOpt1.trim(), storyOpt2.trim()] : undefined,
                storyBg: postType === 'story' && vaultItemIds.length === 0 ? storyBg : undefined,
                collaborators: collabs,
            }),
        });
        setPublishing(false);

        if (!res.ok) {
            if (uploadedByKey.size > 0) {
                setAttachments(snapshotAttachments.map((att) => {
                    if (att.kind === 'local' && uploadedByKey.has(att.key)) {
                        return {
                            kind: 'existing',
                            key: `existing-${uploadedByKey.get(att.key)!}`,
                            vaultItemId: uploadedByKey.get(att.key)!,
                            previewUrl: att.previewUrl,
                            mediaType: att.mediaType,
                            title: att.title,
                        };
                    }
                    return att;
                }));
            }
            onNotice(res.error || 'No se pudo publicar.');
            return;
        }

        for (const att of snapshotAttachments) {
            if (att.kind === 'local') {
                URL.revokeObjectURL(att.previewUrl);
            }
        }
        setCaption('');
        setAttachments([]);
        setCollabs([]);
        setScheduledFor('');
        setGoalTitle('');
        setGoalTarget('');
        setStoryQuestion('');
        setStoryOpt1('');
        setStoryOpt2('');
        setFreePreviewCount(0);
        setActiveDrawer(null);
        if (draftKey && typeof window !== 'undefined') {
            try {
                window.localStorage.removeItem(draftKey);
            } catch {
                // ignore
            }
        }
        const okMsg = res.post?.moderationStatus === 'pending_consent'
            ? 'Publicación creada. Tus colaboradores deben aceptarla en su Estudio.'
            : res.post?.moderationStatus === 'in_review'
                ? 'Publicación +18 enviada a revisión.'
                : scheduledFor
                    ? 'Publicación programada.'
                    : '¡Publicación lista en tu perfil!';
        onSuccess(okMsg, res.post);
    }

    async function handlePublishPost(e: React.FormEvent) {
        e.preventDefault();
        await submitPost();
    }

    const visibleReuseItems = vaultItems.filter((v) => reuseMediaFilter === 'all' || v.mediaType === reuseMediaFilter);
    const isPaywalled = visibility === 'ppv' || visibility === 'subscribers_only';

    return (
        <form
            onSubmit={handlePublishPost}
            className={`${borderless ? '' : 'rounded-3xl border'} overflow-hidden transition`}
            style={{
                borderColor: borderless ? 'transparent' : (isDraggingFiles ? 'var(--accent)' : 'var(--border)'),
                background: 'var(--surface)',
                boxShadow: !borderless && isDraggingFiles ? '0 0 0 2px var(--accent)' : 'none',
            }}
        >
            <div
                onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingFiles(true);
                }}
                onDragLeave={() => setIsDraggingFiles(false)}
                onDrop={handleComposerDrop}
                className="p-4 sm:p-5 space-y-3.5"
            >
                {/* Top Row: Avatar (+ agency selector if >1 profile) + Type Pills + Quota Pill + IA */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 flex-wrap">
                        <div className="h-9 w-9 rounded-full overflow-hidden bg-slate-900 shrink-0 flex items-center justify-center text-white text-xs font-bold">
                            {profile?.avatarUrl ? (
                                <img src={profile.avatarUrl} alt={profile.displayName} className="h-full w-full object-cover" />
                            ) : (
                                (profile?.displayName ?? 'SF').slice(0, 2).toUpperCase()
                            )}
                        </div>
                        {profiles.length > 1 && onSelectProfileId ? (
                            <select
                                value={profile.id}
                                onChange={(e) => onSelectProfileId(e.target.value)}
                                className="h-8 rounded-(--radius-button) border px-2 text-xs font-semibold"
                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                            >
                                {profiles.map((p: any) => (
                                    <option key={p.id} value={p.id}>
                                        @{p.handle}
                                    </option>
                                ))}
                            </select>
                        ) : null}
                        <div className="inline-flex rounded-xl p-0.5 border" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                            {([
                                { id: 'feed', label: 'Post' },
                                { id: 'video', label: 'Video' },
                                { id: 'story', label: 'Historia 24h' },
                            ] as const).map((t) => (
                                <button
                                    key={t.id}
                                    type="button"
                                    onClick={() => setPostType(t.id)}
                                    className="h-7 rounded-lg px-2.5 text-[11px] font-bold transition"
                                    style={{
                                        background: postType === t.id ? 'var(--surface)' : 'transparent',
                                        color: postType === t.id ? 'var(--accent-ink)' : 'var(--fg-muted)',
                                    }}
                                >
                                    {t.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <Link
                            href="/cuenta?tab=plan"
                            title="Espacio incluido en tu plan SimpleFans"
                            className="hidden sm:inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition hover:opacity-85"
                            style={{
                                borderColor: usedPct >= 85 ? 'rgba(245,158,11,0.5)' : 'var(--border)',
                                background: 'var(--bg)',
                                color: usedPct >= 85 ? '#d97706' : 'var(--fg-muted)',
                            }}
                        >
                            {formatBytes(usedBytes)} / {formatBytes(quotaBytes)}
                        </Link>
                        <button
                            type="button"
                            onClick={() => void handleCopilotCaption()}
                            className="h-8 rounded-(--radius-button) px-3 text-[11px] font-semibold inline-flex items-center gap-1.5 transition hover:opacity-90"
                            style={{ background: 'var(--fans-ai-subtle)', color: 'var(--fans-ai)' }}
                        >
                            <IconSparkles size={13} /> Sugerir texto
                        </button>
                    </div>
                </div>

                {/* Textarea with Ctrl+V & Ctrl+Enter */}
                <textarea
                    rows={3}
                    autoFocus
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    onPaste={handleTextareaPaste}
                    onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                            e.preventDefault();
                            void submitPost();
                        }
                    }}
                    placeholder="¿Qué quieres compartir hoy? Arrastra o pega tus fotos y videos aquí..."
                    className="w-full resize-y min-h-[88px] rounded-2xl border p-3.5 text-sm outline-none transition"
                    style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                />

                {/* Instant Thumbnail Strip */}
                {attachments.length > 0 ? (
                    <div className="space-y-2">
                        <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                            <span>
                                <strong>{attachments.length}</strong> adjunto(s) · se suben directo al publicar
                            </span>
                            {isPaywalled ? (
                                <button
                                    type="button"
                                    onClick={() => setFreePreviewCount((c) => (c > 0 ? 0 : 1))}
                                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold border transition"
                                    style={{
                                        borderColor: freePreviewCount > 0 ? 'var(--accent)' : 'var(--border)',
                                        background: freePreviewCount > 0 ? 'var(--accent-soft)' : 'var(--bg)',
                                        color: freePreviewCount > 0 ? 'var(--accent-ink)' : 'var(--fg-muted)',
                                    }}
                                >
                                    {freePreviewCount > 0 ? <IconLockOpen size={11} /> : <IconLock size={11} />}
                                    {freePreviewCount > 0 ? '1ra foto gratis ✓' : 'Todo bloqueado'}
                                </button>
                            ) : null}
                        </div>
                        <div className="flex gap-2.5 overflow-x-auto pb-1">
                            {attachments.map((att, idx) => (
                                <div
                                    key={att.key}
                                    className="group relative h-28 w-24 shrink-0 rounded-2xl overflow-hidden border bg-slate-900"
                                    style={{ borderColor: idx === 0 && freePreviewCount > 0 && isPaywalled ? 'var(--accent)' : 'var(--border)' }}
                                >
                                    {att.mediaType === 'image' ? (
                                        <img src={att.previewUrl} alt={att.title} className="h-full w-full object-cover" />
                                    ) : att.mediaType === 'video' ? (
                                        att.kind === 'local' ? (
                                            <video src={att.previewUrl} muted playsInline className="h-full w-full object-cover" />
                                        ) : (
                                            <div className="h-full w-full flex flex-col items-center justify-center gap-1 text-white text-[10px] font-bold p-1 text-center">
                                                <IconVideo size={18} />
                                                <span className="truncate w-full">{att.title}</span>
                                            </div>
                                        )
                                    ) : (
                                        <div className="h-full w-full flex flex-col items-center justify-center gap-1 text-white text-[10px] font-bold p-1 text-center">
                                            <span className="truncate w-full">{att.title}</span>
                                        </div>
                                    )}

                                    {isPaywalled ? (
                                        <span
                                            className="absolute bottom-1.5 left-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold backdrop-blur-sm"
                                            style={{
                                                background: idx === 0 && freePreviewCount > 0 ? 'rgba(16,185,129,0.9)' : 'rgba(15,23,42,0.8)',
                                                color: '#fff',
                                            }}
                                        >
                                            {idx === 0 && freePreviewCount > 0 ? 'Gratis' : 'Exclusivo 🔒'}
                                        </span>
                                    ) : null}

                                    <button
                                        type="button"
                                        onClick={() => removeAttachment(att.key)}
                                        title="Quitar"
                                        className="absolute top-1.5 right-1.5 h-5 w-5 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-rose-600"
                                    >
                                        <IconX size={11} />
                                    </button>

                                    {attachments.length > 1 ? (
                                        <div className="absolute bottom-1.5 right-1.5 flex gap-0.5">
                                            {idx > 0 ? (
                                                <button
                                                    type="button"
                                                    onClick={() => moveAttachment(idx, -1)}
                                                    className="h-5 w-5 rounded-full bg-black/70 text-white flex items-center justify-center"
                                                    title="Mover a la izquierda"
                                                >
                                                    <IconArrowLeft size={10} />
                                                </button>
                                            ) : null}
                                            {idx < attachments.length - 1 ? (
                                                <button
                                                    type="button"
                                                    onClick={() => moveAttachment(idx, 1)}
                                                    className="h-5 w-5 rounded-full bg-black/70 text-white flex items-center justify-center"
                                                    title="Mover a la derecha"
                                                >
                                                    <IconArrowRight size={10} />
                                                </button>
                                            ) : null}
                                        </div>
                                    ) : null}
                                </div>
                            ))}
                        </div>
                    </div>
                ) : null}

                {/* Inline Multi-File Picker */}
                <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/*,video/*,audio/*"
                    onChange={handleFileSelect}
                    className="hidden"
                />
                <div
                    onClick={() => !uploading && !publishing && fileInputRef.current?.click()}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                        if ((e.key === 'Enter' || e.key === ' ') && !uploading && !publishing) {
                            e.preventDefault();
                            fileInputRef.current?.click();
                        }
                    }}
                    className="rounded-2xl border border-dashed px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 cursor-pointer transition hover:opacity-90"
                    style={{
                        borderColor: isDraggingFiles ? 'var(--accent)' : 'var(--border)',
                        background: isDraggingFiles ? 'var(--accent-soft)' : 'var(--bg)',
                    }}
                >
                    <div className="flex items-center gap-2 text-xs">
                        <IconUpload size={15} style={{ color: 'var(--accent-ink)' }} />
                        {uploading ? (
                            <span className="font-semibold" style={{ color: 'var(--accent-ink)' }}>
                                {uploadingLabel || 'Subiendo…'} {uploadProgress !== null ? `${uploadProgress}%` : ''}
                            </span>
                        ) : (
                            <span>
                                <strong>Agrega fotos o videos</strong> directo al post · suma automático a tu espacio
                            </span>
                        )}
                    </div>
                    <span className="rounded-lg px-2 py-0.5 text-[11px] font-bold" style={{ background: 'var(--surface)', color: 'var(--accent-ink)' }}>
                        + Elegir archivos
                    </span>
                </div>

                {uploading && uploadProgress !== null ? (
                    <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ background: 'var(--bg)' }}>
                        <div
                            className="h-full rounded-full transition-all duration-150"
                            style={{ width: `${uploadProgress}%`, background: 'var(--accent)' }}
                        />
                    </div>
                ) : null}

                {/* 1-Click Audience Pills */}
                <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                        {([
                            { id: 'public_sfw', label: 'Público' },
                            { id: 'followers_free', label: 'Seguidores' },
                            { id: 'subscribers_only', label: 'Suscriptores' },
                            { id: 'ppv', label: 'Pago único' },
                        ] as const).map((opt) => {
                            const active = visibility === opt.id;
                            return (
                                <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => setVisibility(opt.id)}
                                    className="h-8 rounded-(--radius-button) px-3 text-xs font-semibold border transition"
                                    style={{
                                        borderColor: active ? 'var(--accent)' : 'var(--border)',
                                        background: active ? 'var(--accent-subtle)' : 'var(--bg)',
                                        color: active ? 'var(--accent-ink)' : 'var(--fg-muted)',
                                    }}
                                >
                                    {opt.label}
                                </button>
                            );
                        })}
                    </div>

                    {visibility === 'ppv' ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                            {quickPpvAmounts.map((amt) => {
                                const active = Number(ppvPrice) === amt;
                                return (
                                    <button
                                        key={amt}
                                        type="button"
                                        onClick={() => setPpvPrice(String(amt))}
                                        className="h-8 rounded-(--radius-button) px-2.5 text-[11px] font-semibold border transition"
                                        style={{
                                            borderColor: active ? 'var(--accent)' : 'var(--border)',
                                            background: active ? 'var(--accent-soft)' : 'var(--bg)',
                                            color: active ? 'var(--accent-ink)' : 'var(--fg-muted)',
                                        }}
                                    >
                                        {formatFansMoney(amt, profile?.currency)}
                                    </button>
                                );
                            })}
                            <input
                                type="number"
                                min={1}
                                value={ppvPrice}
                                onChange={(e) => setPpvPrice(e.target.value)}
                                placeholder="Otro monto"
                                className="w-28 h-8 rounded-(--radius-button) border px-2.5 text-xs font-semibold"
                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                            />
                        </div>
                    ) : null}

                    {visibility === 'subscribers_only' && tiers.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => setMinTierId('')}
                                className="h-7 rounded-lg px-2.5 text-[11px] font-semibold border"
                                style={{
                                    borderColor: minTierId === '' ? 'var(--accent)' : 'var(--border)',
                                    background: minTierId === '' ? 'var(--accent-soft)' : 'var(--bg)',
                                    color: minTierId === '' ? 'var(--accent-ink)' : 'var(--fg-muted)',
                                }}
                            >
                                Cualquier plan
                            </button>
                            {tiers.map((t) => (
                                <button
                                    key={t.id}
                                    type="button"
                                    onClick={() => setMinTierId(t.id)}
                                    className="h-7 rounded-lg px-2.5 text-[11px] font-semibold border"
                                    style={{
                                        borderColor: minTierId === t.id ? 'var(--accent)' : 'var(--border)',
                                        background: minTierId === t.id ? 'var(--accent-soft)' : 'var(--bg)',
                                        color: minTierId === t.id ? 'var(--accent-ink)' : 'var(--fg-muted)',
                                    }}
                                >
                                    {t.name}
                                </button>
                            ))}
                        </div>
                    ) : null}
                </div>

                    {/* Visual Create-Mode Story Background (when Historia 24h has no image/video) */}
                    {postType === 'story' && attachments.length === 0 ? (
                        <div
                            className="rounded-2xl p-4 text-white space-y-3 transition"
                            style={{ background: resolveStoryGradientCss(storyBg) }}
                        >
                            <div className="min-h-[76px] flex flex-col items-center justify-center text-center px-3">
                                <p className="text-sm font-bold leading-snug line-clamp-3">
                                    {caption.trim() || 'Historia de texto (Modo Crear) · o sube una foto/video abajo'}
                                </p>
                                {hasValidPoll ? (
                                    <span className="mt-1.5 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-bold">
                                        📊 {storyQuestion.trim()}
                                    </span>
                                ) : null}
                            </div>
                            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/15">
                                <span className="text-[11px] font-semibold text-white/85">Fondo visual</span>
                                <div className="flex items-center gap-1.5">
                                    {FANS_STORY_GRADIENTS.map((g) => (
                                        <button
                                            key={g.id}
                                            type="button"
                                            onClick={() => setStoryBg(g.id)}
                                            title={g.label}
                                            aria-label={`Fondo ${g.label}`}
                                            className={`h-5 w-5 rounded-full border-2 transition ${storyBg === g.id ? 'border-white scale-115' : 'border-white/40 opacity-80'}`}
                                            style={{ background: g.css }}
                                        />
                                    ))}
                                </div>
                            </div>
                        </div>
                    ) : null}

                    {/* Optional Poll Drawer (Works on Post, Video, or Historia 24h) */}
                    {activeDrawer === 'poll' || hasValidPoll || hasPartialPoll ? (
                        <div className="rounded-2xl border p-3 space-y-2" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold flex items-center gap-1.5">
                                    <IconChartBar size={14} style={{ color: 'var(--accent-ink)' }} /> Encuesta interactiva
                                </span>
                                {(storyQuestion || storyOpt1 || storyOpt2) ? (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setStoryQuestion('');
                                            setStoryOpt1('');
                                            setStoryOpt2('');
                                            if (activeDrawer === 'poll') setActiveDrawer(null);
                                        }}
                                        className="text-xs font-semibold text-rose-500"
                                    >
                                        Quitar
                                    </button>
                                ) : null}
                            </div>
                            <input
                                type="text"
                                value={storyQuestion}
                                onChange={(e) => setStoryQuestion(e.target.value)}
                                placeholder="Pregunta (ej: ¿Qué contenido prefieres mañana?)"
                                className="w-full h-8 rounded-(--radius-button) border px-2.5 text-xs"
                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                            />
                            <div className="grid grid-cols-2 gap-2">
                                <input
                                    type="text"
                                    value={storyOpt1}
                                    onChange={(e) => setStoryOpt1(e.target.value)}
                                    placeholder="Opción 1 (ej: Detrás de cámara)"
                                    className="min-w-0 h-8 rounded-(--radius-button) border px-2.5 text-xs"
                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                />
                                <input
                                    type="text"
                                    value={storyOpt2}
                                    onChange={(e) => setStoryOpt2(e.target.value)}
                                    placeholder="Opción 2 (ej: Acceso exclusivo)"
                                    className="min-w-0 h-8 rounded-(--radius-button) border px-2.5 text-xs"
                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                />
                            </div>
                        </div>
                    ) : null}

                {/* Silent Reuse Picker */}
                {activeDrawer === 'reuse' && vaultItems.length > 0 ? (
                    <div className="rounded-2xl border p-3 space-y-2.5" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1">
                                {([
                                    { id: 'all', label: 'Todos' },
                                    { id: 'image', label: 'Fotos' },
                                    { id: 'video', label: 'Videos' },
                                ] as const).map((mf) => (
                                    <button
                                        key={mf.id}
                                        type="button"
                                        onClick={() => setReuseMediaFilter(mf.id)}
                                        className="h-7 rounded-lg px-2.5 text-[11px] font-bold border"
                                        style={{
                                            borderColor: reuseMediaFilter === mf.id ? 'var(--accent)' : 'var(--border)',
                                            background: reuseMediaFilter === mf.id ? 'var(--surface)' : 'transparent',
                                            color: reuseMediaFilter === mf.id ? 'var(--accent-ink)' : 'var(--fg-muted)',
                                        }}
                                    >
                                        {mf.label}
                                    </button>
                                ))}
                                <span className="text-[11px] pl-1.5" style={{ color: 'var(--fg-muted)' }}>
                                    Reutilizar no consume espacio extra
                                </span>
                            </div>
                            <button
                                type="button"
                                onClick={() => setActiveDrawer(null)}
                                className="h-7 rounded-lg px-2 text-[11px] font-semibold"
                                style={{ color: 'var(--fg-muted)' }}
                            >
                                Listo
                            </button>
                        </div>
                        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 max-h-48 overflow-y-auto pr-0.5">
                            {visibleReuseItems.map((item) => {
                                const selected = attachments.some((att) => att.kind === 'existing' && att.vaultItemId === item.id);
                                return (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => toggleExistingMedia(item)}
                                        className="rounded-xl border overflow-hidden text-left transition"
                                        style={{
                                            borderColor: selected ? 'var(--accent)' : 'var(--border)',
                                            boxShadow: selected ? '0 0 0 2px var(--accent)' : 'none',
                                        }}
                                    >
                                        <div className="aspect-square bg-slate-900 relative">
                                            {item.mediaType === 'image' ? (
                                                <img src={item.url} alt={item.title} className="h-full w-full object-cover" />
                                            ) : (
                                                <div className="h-full w-full flex items-center justify-center text-white text-[10px] font-bold">
                                                    {item.mediaType.toUpperCase()}
                                                </div>
                                            )}
                                            {selected ? (
                                                <span
                                                    className="absolute top-1 right-1 h-4 w-4 rounded-full text-[9px] font-extrabold flex items-center justify-center"
                                                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                                >
                                                    ✓
                                                </span>
                                            ) : null}
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                ) : null}

                {activeDrawer === 'schedule' || scheduledFor ? (
                    <div className="rounded-2xl border p-3 flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                        <span className="text-xs font-bold flex items-center gap-1.5">
                            <IconCalendar size={14} style={{ color: 'var(--accent-ink)' }} /> Fecha programada
                        </span>
                        <div className="flex items-center gap-2">
                            <input
                                type="datetime-local"
                                value={scheduledFor}
                                onChange={(e) => setScheduledFor(e.target.value)}
                                className="h-8 rounded-(--radius-button) border px-2 text-xs"
                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                            />
                            {scheduledFor ? (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setScheduledFor('');
                                        if (activeDrawer === 'schedule') setActiveDrawer(null);
                                    }}
                                    className="text-xs font-semibold text-rose-500"
                                >
                                    Quitar
                                </button>
                            ) : null}
                        </div>
                    </div>
                ) : null}

                {activeDrawer === 'collab' || collabs.length > 0 ? (
                    <div className="rounded-2xl border p-3 space-y-2" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                        <div className="text-xs font-bold flex items-center gap-1.5">
                            <IconUsers size={14} style={{ color: 'var(--accent-ink)' }} /> Colaboradores y reparto (%)
                        </div>
                        <div className="flex gap-1.5 items-center min-w-0">
                            <input
                                type="text"
                                value={newCollabHandle}
                                onChange={(e) => setNewCollabHandle(e.target.value)}
                                placeholder="@camila_twin"
                                className="flex-1 min-w-0 h-8 rounded-(--radius-button) border px-2.5 text-xs"
                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                            />
                            <input
                                type="number"
                                min={1}
                                max={80}
                                value={newCollabShare}
                                onChange={(e) => setNewCollabShare(Number(e.target.value))}
                                className="w-14 shrink-0 h-8 rounded-(--radius-button) border px-2 text-xs text-center font-semibold"
                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                            />
                            <button
                                type="button"
                                onClick={addCollaborator}
                                className="h-8 shrink-0 rounded-(--radius-button) px-2.5 text-xs font-semibold"
                                style={{ background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}
                            >
                                <IconPlus size={14} />
                            </button>
                        </div>
                        {collabs.map((c, idx) => (
                            <div key={`${c.handle}-${idx}`} className="flex items-center justify-between text-xs px-2 py-1 rounded-lg" style={{ background: 'var(--surface)' }}>
                                <span>@{c.handle} · {c.revenueSharePct}%</span>
                                <button type="button" onClick={() => setCollabs((p) => p.filter((_, i) => i !== idx))} className="text-rose-500">
                                    <IconTrash size={13} />
                                </button>
                            </div>
                        ))}
                    </div>
                ) : null}

                {activeDrawer === 'goal' || goalTitle.trim() ? (
                    <div className="rounded-2xl border p-3 space-y-2" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                        <div className="text-xs font-bold flex items-center gap-1.5">
                            <IconFlame size={14} className="text-rose-500" /> Meta de aportes
                        </div>
                        <div className="flex min-w-0 gap-1.5">
                            <input
                                type="text"
                                value={goalTitle}
                                onChange={(e) => setGoalTitle(e.target.value)}
                                placeholder="Ej: Nueva sesión exclusiva"
                                className="flex-1 min-w-0 h-8 rounded-(--radius-button) border px-2.5 text-xs"
                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                            />
                            <input
                                type="number"
                                value={goalTarget}
                                onChange={(e) => setGoalTarget(e.target.value)}
                                placeholder="$"
                                className="w-24 shrink-0 h-8 rounded-(--radius-button) border px-2.5 text-xs"
                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                            />
                        </div>
                    </div>
                ) : null}
            </div>

            {/* Bottom Action Toolbar */}
            <div
                className="px-4 sm:px-5 py-3 border-t flex flex-wrap items-center justify-between gap-2.5"
                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
            >
                <div className="flex flex-wrap items-center gap-1">
                    {vaultItems.length > 0 ? (
                        <button
                            type="button"
                            onClick={() => setActiveDrawer((d) => (d === 'reuse' ? null : 'reuse'))}
                            className="h-8 rounded-(--radius-button) px-2.5 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                            style={{
                                background: activeDrawer === 'reuse' ? 'var(--accent-subtle)' : 'transparent',
                                color: activeDrawer === 'reuse' ? 'var(--accent-ink)' : 'var(--fg-muted)',
                            }}
                        >
                            <IconPhoto size={15} /> Reutilizar media ({vaultItems.length})
                        </button>
                    ) : null}
                    <button
                        type="button"
                        onClick={() => setActiveDrawer((d) => (d === 'poll' ? null : 'poll'))}
                        className="h-8 rounded-(--radius-button) px-2.5 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                        style={{
                            background: activeDrawer === 'poll' || hasValidPoll ? 'var(--accent-subtle)' : 'transparent',
                            color: activeDrawer === 'poll' || hasValidPoll ? 'var(--accent-ink)' : 'var(--fg-muted)',
                        }}
                    >
                        <IconChartBar size={15} /> Encuesta
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveDrawer((d) => (d === 'schedule' ? null : 'schedule'))}
                        className="h-8 rounded-(--radius-button) px-2.5 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                        style={{
                            background: activeDrawer === 'schedule' || scheduledFor ? 'var(--accent-subtle)' : 'transparent',
                            color: activeDrawer === 'schedule' || scheduledFor ? 'var(--accent-ink)' : 'var(--fg-muted)',
                        }}
                    >
                        <IconCalendar size={15} /> Programar
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveDrawer((d) => (d === 'collab' ? null : 'collab'))}
                        className="h-8 rounded-(--radius-button) px-2.5 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                        style={{
                            background: activeDrawer === 'collab' || collabs.length > 0 ? 'var(--accent-subtle)' : 'transparent',
                            color: activeDrawer === 'collab' || collabs.length > 0 ? 'var(--accent-ink)' : 'var(--fg-muted)',
                        }}
                    >
                        <IconUsers size={15} /> Colaborar {collabs.length > 0 ? `(${collabs.length})` : ''}
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveDrawer((d) => (d === 'goal' ? null : 'goal'))}
                        className="h-8 rounded-(--radius-button) px-2.5 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                        style={{
                            background: activeDrawer === 'goal' || goalTitle.trim() ? 'var(--accent-subtle)' : 'transparent',
                            color: activeDrawer === 'goal' || goalTitle.trim() ? 'var(--accent-ink)' : 'var(--fg-muted)',
                        }}
                    >
                        <IconFlame size={15} /> Meta
                    </button>
                </div>

                <div className="flex items-center gap-2.5 ml-auto">
                    <span className="hidden sm:inline text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                        Ctrl+Enter
                    </span>
                    <button
                        type="submit"
                        disabled={publishing || uploading}
                        className="h-9 rounded-(--radius-button) px-5 text-xs font-semibold disabled:opacity-50 transition"
                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    >
                        {uploading
                            ? 'Subiendo…'
                            : publishing
                                ? 'Publicando…'
                                : scheduledFor
                                    ? 'Programar publicación'
                                    : 'Publicar ahora'}
                    </button>
                </div>
            </div>
        </form>
    );
}

export function StudioPostsManager({
    profile,
    posts = [],
    displayCurrency = 'USD',
    onNewPost,
    onGoToMetrics,
    onRefresh,
    onNotice,
}: {
    profile: any;
    posts?: any[];
    displayCurrency?: FansCurrencyCode;
    onNewPost?: () => void;
    onGoToMetrics?: () => void;
    onRefresh: () => void;
    onNotice: (msg: string) => void;
}) {
    const [editingPostId, setEditingPostId] = useState<string | null>(null);
    const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
    const [editCaption, setEditCaption] = useState('');
    const [editVisibility, setEditVisibility] = useState<PostVisibility>('public_sfw');
    const [editPpvPrice, setEditPpvPrice] = useState('5');
    const [filterKind, setFilterKind] = useState<'all' | 'ppv' | 'subscribers_only' | 'public' | 'story' | 'scheduled'>('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [sortBy, setSortBy] = useState<'recent' | 'revenue' | 'unlocks' | 'views' | 'likes'>('recent');

    const baseCurrency = ((profile?.currency as FansCurrencyCode) || 'USD');
    const visibilityLabel = (vis: string) =>
        vis === 'public_sfw' ? 'Público' : vis === 'followers_free' ? 'Seguidores' : vis === 'subscribers_only' ? 'Suscriptores' : 'Pago único';

    const scheduledCount = useMemo(
        () => posts.filter((p) => Boolean(p.scheduledFor && new Date(p.scheduledFor).getTime() > Date.now())).length,
        [posts],
    );

    const visiblePosts = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        const filtered = posts.filter((p) => {
            const isSched = Boolean(p.scheduledFor && new Date(p.scheduledFor).getTime() > Date.now());
            if (filterKind === 'ppv' && p.visibility !== 'ppv') return false;
            if (filterKind === 'subscribers_only' && p.visibility !== 'subscribers_only') return false;
            if (filterKind === 'public' && p.visibility !== 'public_sfw' && p.visibility !== 'followers_free') return false;
            if (filterKind === 'story' && p.postType !== 'story') return false;
            if (filterKind === 'scheduled' && !isSched) return false;
            if (q && !(p.caption ?? '').toLowerCase().includes(q)) return false;
            return true;
        });

        const getRev = (p: any) => (
            typeof p.revenueAmount === 'number'
                ? p.revenueAmount
                : (p.visibility === 'ppv' ? Number(p.unlocksCount ?? 0) * Number(p.ppvPriceAmount ?? 0) : 0) + Number(p.goalRaisedAmount ?? 0)
        );

        return [...filtered].sort((a, b) => {
            if (sortBy === 'revenue') return getRev(b) - getRev(a);
            if (sortBy === 'unlocks') return Number(b.unlocksCount ?? 0) - Number(a.unlocksCount ?? 0);
            if (sortBy === 'views') return Number(b.viewsCount ?? 0) - Number(a.viewsCount ?? 0);
            if (sortBy === 'likes') return Number(b.likesCount ?? 0) - Number(a.likesCount ?? 0);
            if (Boolean(a.isPinned) !== Boolean(b.isPinned)) return a.isPinned ? -1 : 1;
            return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        });
    }, [posts, filterKind, searchQuery, sortBy]);

    return (
        <div className="space-y-4">
            <div className="rounded-(--radius-card) border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b" style={{ borderColor: 'var(--border)' }}>
                    <div>
                        <h3 className="text-sm font-bold">Publicaciones ({posts.length})</h3>
                        <span className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                            Administra tus posts, PPVs, encuestas, metas e historias.
                        </span>
                    </div>
                    <div className="flex items-center gap-2">
                        {onGoToMetrics ? (
                            <button
                                type="button"
                                onClick={onGoToMetrics}
                                className="h-9 rounded-(--radius-button) border px-3 text-xs font-semibold inline-flex items-center gap-1"
                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                            >
                                Ver métricas →
                            </button>
                        ) : null}
                        {onNewPost ? (
                            <button
                                type="button"
                                onClick={onNewPost}
                                className="h-9 rounded-(--radius-button) px-4 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                            >
                                <IconPlus size={14} /> Nueva publicación
                            </button>
                        ) : null}
                    </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                        {([
                            { id: 'all', label: `Todas (${posts.length})` },
                            { id: 'ppv', label: 'Pago único' },
                            { id: 'subscribers_only', label: 'Suscriptores' },
                            { id: 'public', label: 'Públicas' },
                            { id: 'story', label: 'Historias' },
                            { id: 'scheduled', label: scheduledCount > 0 ? `Programadas (${scheduledCount})` : 'Programadas' },
                        ] as const).map((f) => (
                            <button
                                key={f.id}
                                type="button"
                                onClick={() => setFilterKind(f.id)}
                                className="h-7 rounded-full border px-2.5 text-[11px] font-bold transition"
                                style={{
                                    borderColor: filterKind === f.id ? 'var(--accent)' : 'var(--border)',
                                    background: filterKind === f.id ? 'var(--accent-subtle)' : 'var(--bg)',
                                    color: filterKind === f.id ? 'var(--accent-ink)' : 'var(--fg-muted)',
                                }}
                            >
                                {f.label}
                            </button>
                        ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <input
                            type="search"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Buscar publicación..."
                            className="h-8 w-44 rounded-(--radius-button) border px-2.5 text-[11px] outline-none"
                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                        />
                        <select
                            aria-label="Ordenar publicaciones"
                            value={sortBy}
                            onChange={(e) => setSortBy(e.target.value as any)}
                            className="h-8 rounded-(--radius-button) border px-2.5 text-[11px] font-semibold outline-none"
                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                        >
                            <option value="recent">Orden: Más recientes</option>
                            <option value="revenue">Orden: Más ingresos</option>
                            <option value="unlocks">Orden: Más desbloqueos</option>
                            <option value="views">Orden: Más vistas</option>
                            <option value="likes">Orden: Más likes</option>
                        </select>
                    </div>
                </div>

                {visiblePosts.length === 0 ? (
                    <p className="text-xs py-3" style={{ color: 'var(--fg-muted)' }}>
                        {posts.length === 0
                            ? 'Aún no tienes publicaciones en este perfil. Crea la primera desde "+ Nueva publicación".'
                            : 'No hay publicaciones que coincidan con este filtro.'}
                    </p>
                ) : (
                    <div className="space-y-2.5">
                        {visiblePosts.map((post) => {
                            const isEditing = editingPostId === post.id;
                            const firstMedia = post.media?.[0];
                            const thumb = firstMedia?.url || firstMedia?.previewUrl;
                            const views = Number(post.viewsCount ?? 0);
                            const likes = Number(post.likesCount ?? 0);
                            const comments = Number(post.commentsCount ?? 0);
                            const unlocks = Number(post.unlocksCount ?? 0);
                            const postRevenue = typeof post.revenueAmount === 'number'
                                ? post.revenueAmount
                                : (post.visibility === 'ppv' ? unlocks * Number(post.ppvPriceAmount ?? 0) : 0) + Number(post.goalRaisedAmount ?? 0);
                            const convPct = post.visibility === 'ppv' && views > 0
                                ? Math.min(100, Math.round((unlocks / views) * 1000) / 10)
                                : null;
                            const pollVotes = typeof post.pollVotesTotal === 'number'
                                ? post.pollVotesTotal
                                : Object.values((post.pollVoteCounts ?? {}) as Record<string, number>).reduce((sum, n) => sum + Number(n || 0), 0);
                            const isScheduledFuture = Boolean(post.scheduledFor && new Date(post.scheduledFor).getTime() > Date.now());
                            const goalTarget = Number(post.goalTargetAmount ?? 0);
                            const goalRaised = Number(post.goalRaisedAmount ?? 0);
                            const goalPct = goalTarget > 0 ? Math.min(100, Math.round((goalRaised / goalTarget) * 100)) : 0;

                            return (
                                <div key={post.id} className="rounded-2xl border p-3 space-y-2 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                    <div className="flex items-start justify-between gap-2.5">
                                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                            <div
                                                className="h-14 w-14 shrink-0 rounded-xl overflow-hidden border flex items-center justify-center"
                                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                            >
                                                {thumb && firstMedia?.mediaType !== 'video' ? (
                                                    <img src={thumb} alt="" className="h-full w-full object-cover" />
                                                ) : firstMedia?.previewUrl && firstMedia?.mediaType === 'video' ? (
                                                    <img src={firstMedia.previewUrl} alt="" className="h-full w-full object-cover" />
                                                ) : post.postType === 'story' ? (
                                                    <IconSparkles size={18} style={{ color: 'var(--accent-ink)' }} />
                                                ) : (
                                                    <IconPhoto size={18} style={{ color: 'var(--fg-muted)' }} />
                                                )}
                                            </div>
                                            <div className="min-w-0 flex-1 space-y-1">
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    <span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: 'var(--surface)' }}>
                                                        {visibilityLabel(post.visibility)}
                                                    </span>
                                                    {post.postType === 'video' || post.postType === 'reel' ? (
                                                        <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold" style={{ background: 'var(--surface)', color: 'var(--fg-muted)' }}>
                                                            Video
                                                        </span>
                                                    ) : post.postType === 'story' ? (
                                                        <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold" style={{ background: 'var(--surface)', color: 'var(--fg-muted)' }}>
                                                            Historia 24h
                                                        </span>
                                                    ) : null}
                                                    {post.isPinned ? (
                                                        <span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}>
                                                            Fijado
                                                        </span>
                                                    ) : null}
                                                    {isScheduledFuture ? (
                                                        <span className="rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 px-2 py-0.5 text-[10px] font-bold">
                                                            Programado · {new Date(post.scheduledFor).toLocaleString('es-CL', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                                                        </span>
                                                    ) : null}
                                                    {post.visibility === 'ppv' ? (
                                                        <span className="text-[10px] font-bold" style={{ color: 'var(--accent-ink)' }}>
                                                            Precio {formatApproximateCurrency(post.ppvPriceAmount, post.currency || baseCurrency, displayCurrency)}
                                                        </span>
                                                    ) : null}
                                                </div>
                                                <p className="line-clamp-2 font-medium">{post.caption || 'Sin descripción'}</p>

                                                {/* Creator Metrics Row */}
                                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                    <span className="inline-flex items-center gap-1 rounded-lg border px-2 py-0.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                                        <IconEye size={12} /> {views.toLocaleString('es-CL')} vistas
                                                    </span>
                                                    <span className="inline-flex items-center gap-1 rounded-lg border px-2 py-0.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                                        <IconHeart size={12} className="text-rose-500" /> {likes}
                                                    </span>
                                                    <span className="inline-flex items-center gap-1 rounded-lg border px-2 py-0.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                                        <IconMessageCircle size={12} /> {comments}
                                                    </span>
                                                    {post.visibility === 'ppv' ? (
                                                        <span className="inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-semibold" style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--fg)' }}>
                                                            <IconLockOpen size={12} style={{ color: 'var(--accent-ink)' }} />
                                                            {unlocks} desbloqueos{convPct !== null ? ` (${convPct}%)` : ''}
                                                        </span>
                                                    ) : null}
                                                    {postRevenue > 0 ? (
                                                        <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 font-bold">
                                                            <IconCoin size={12} /> {formatApproximateCurrency(postRevenue, post.currency || baseCurrency, displayCurrency)}
                                                        </span>
                                                    ) : null}
                                                    {goalTarget > 0 ? (
                                                        <span className="inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-semibold" style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--accent-ink)' }}>
                                                            <IconFlame size={12} /> Meta {goalPct}% ({formatApproximateCurrency(goalRaised, post.currency || baseCurrency, displayCurrency)})
                                                        </span>
                                                    ) : null}
                                                    {pollVotes > 0 ? (
                                                        <span className="inline-flex items-center gap-1 rounded-lg border px-2 py-0.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                                            <IconChartBar size={12} /> {pollVotes} votos
                                                        </span>
                                                    ) : null}
                                                </div>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                void fansFetch(`/api/fans/studio/profiles/${profile.id}/posts/${post.id}`, {
                                                    method: 'PATCH',
                                                    body: JSON.stringify({ isPinned: !post.isPinned }),
                                                }).then((res) => {
                                                    if (res.ok) {
                                                        onNotice(post.isPinned ? 'Publicación desfijada.' : 'Publicación fijada al inicio.');
                                                        onRefresh();
                                                    }
                                                });
                                            }}
                                            title={post.isPinned ? 'Desfijar' : 'Fijar arriba'}
                                            className="h-7 w-7 rounded-lg border flex items-center justify-center"
                                            style={{
                                                borderColor: post.isPinned ? 'var(--accent)' : 'var(--border)',
                                                color: post.isPinned ? 'var(--accent-ink)' : 'var(--fg-muted)',
                                            }}
                                        >
                                            <IconPin size={13} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (isEditing) {
                                                    setEditingPostId(null);
                                                } else {
                                                    setEditingPostId(post.id);
                                                    setEditCaption(post.caption ?? '');
                                                    setEditVisibility(post.visibility ?? 'public_sfw');
                                                    setEditPpvPrice(String(post.ppvPriceAmount || 5));
                                                }
                                            }}
                                            title="Editar"
                                            className="h-7 w-7 rounded-lg border flex items-center justify-center"
                                            style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}
                                        >
                                            <IconPencil size={13} />
                                        </button>
                                        {deletingPostId === post.id ? (
                                            <div className="flex items-center gap-1">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        void fansFetch<{ freedBytes?: number }>(`/api/fans/studio/profiles/${profile.id}/posts/${post.id}`, {
                                                            method: 'DELETE',
                                                        }).then((res) => {
                                                            setDeletingPostId(null);
                                                            if (res.ok) {
                                                                const freed = Number(res.freedBytes ?? 0);
                                                                onNotice(
                                                                    freed > 0
                                                                        ? `Publicación eliminada (${formatBytes(freed)} liberados).`
                                                                        : 'Publicación eliminada.',
                                                                );
                                                                onRefresh();
                                                            } else {
                                                                onNotice(res.error || 'No se pudo eliminar la publicación.');
                                                            }
                                                        });
                                                    }}
                                                    className="h-7 rounded-lg bg-rose-600 px-2 text-[10px] font-bold text-white"
                                                    title={unlocks > 0 ? 'Tiene ventas confirmadas' : 'Confirmar borrado'}
                                                >
                                                    {unlocks > 0 ? 'Confirmar (PPV)' : 'Confirmar'}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setDeletingPostId(null)}
                                                    className="h-7 rounded-lg border px-2 text-[10px] font-semibold"
                                                    style={{ borderColor: 'var(--border)' }}
                                                >
                                                    Cancelar
                                                </button>
                                            </div>
                                        ) : (
                                            <button
                                                type="button"
                                                onClick={() => setDeletingPostId(post.id)}
                                                title="Eliminar"
                                                className="h-7 w-7 rounded-lg border flex items-center justify-center text-rose-500"
                                                style={{ borderColor: 'var(--border)' }}
                                            >
                                                <IconTrash size={13} />
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {isEditing ? (
                                    <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--border)' }}>
                                        <textarea
                                            rows={2}
                                            value={editCaption}
                                            onChange={(e) => setEditCaption(e.target.value)}
                                            className="w-full rounded-xl border p-2 text-xs outline-none"
                                            style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                        />
                                        <div className="flex flex-wrap items-center gap-2">
                                            <select
                                                value={editVisibility}
                                                onChange={(e) => setEditVisibility(e.target.value as any)}
                                                className="h-8 rounded-(--radius-button) border px-2 text-xs"
                                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                            >
                                                <option value="public_sfw">Público</option>
                                                <option value="followers_free">Seguidores gratis</option>
                                                <option value="subscribers_only">Solo suscriptores</option>
                                                <option value="ppv">De pago único</option>
                                            </select>
                                            {editVisibility === 'ppv' ? (
                                                <div className="relative w-24">
                                                    <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-bold" style={{ color: 'var(--fg-muted)' }}>US$</span>
                                                    <input
                                                        type="number"
                                                        min={1}
                                                        value={editPpvPrice}
                                                        onChange={(e) => setEditPpvPrice(e.target.value)}
                                                        aria-label="Precio PPV en USD"
                                                        className="w-full h-8 rounded-xl border pl-8 pr-2 text-xs font-semibold"
                                                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                    />
                                                </div>
                                            ) : null}
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    void fansFetch(`/api/fans/studio/profiles/${profile.id}/posts/${post.id}`, {
                                                        method: 'PATCH',
                                                        body: JSON.stringify({
                                                            caption: editCaption,
                                                            visibility: editVisibility,
                                                            ppvPriceAmount: editVisibility === 'ppv' ? Number(editPpvPrice) || 0 : 0,
                                                        }),
                                                    }).then((res) => {
                                                        if (res.ok) {
                                                            setEditingPostId(null);
                                                            onNotice('Publicación actualizada.');
                                                            onRefresh();
                                                        } else {
                                                            onNotice(res.error || 'No se pudo actualizar.');
                                                        }
                                                    });
                                                }}
                                                className="h-8 rounded-(--radius-button) px-3 text-xs font-semibold"
                                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                            >
                                                Guardar
                                            </button>
                                        </div>
                                    </div>
                                ) : null}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
