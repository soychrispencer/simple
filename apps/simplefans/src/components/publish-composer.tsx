'use client';

import Link from 'next/link';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { IconArrowLeft, IconArrowRight, IconCheck, IconPhoto, IconX } from '@tabler/icons-react';
import { SimpleAction } from '@simple/ui/layout';
import { PanelSwitch } from '@simple/ui/panel';
import {
    FANS_STORY_BACKGROUNDS,
    captureVideoPosterBase64,
    fansFetch,
    formatBytes,
    formatFansMoney,
    resolveStoryBackground,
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
            onNotice('Puedes agregar hasta 10 archivos.');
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
                title: file.name.replace(/\.[^.]+$/, '') || 'Archivo',
            };
        });
        setAttachments((prev) => [...prev, ...nextLocal]);
        if (addedVideo && postType === 'feed') {
            setPostType('video');
        }
        if (files.length > availableSlots) {
            onNotice('Agregamos los primeros 10 archivos.');
        }
    }

    function toggleExistingMedia(item: any) {
        const exists = attachments.some((att) => att.kind === 'existing' && att.vaultItemId === item.id);
        if (exists) {
            setAttachments((prev) => prev.filter((att) => !(att.kind === 'existing' && att.vaultItemId === item.id)));
            return;
        }
        if (attachments.length >= 10) {
            onNotice('Puedes agregar hasta 10 archivos.');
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

    function handleComposerDrop(e: React.DragEvent<HTMLFormElement>) {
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
                topic: caption.trim() || 'algo nuevo que quiero contar',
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
            onNotice('Completa la pregunta y las dos respuestas de la encuesta, o quítala.');
            setActiveDrawer('poll');
            return;
        }
        if (!caption.trim() && attachments.length === 0 && !hasValidPoll) {
            onNotice('Escribe algo o agrega una foto o un video.');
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
            ? 'Creada. Se publica cuando la otra persona la acepte.'
            : res.post?.moderationStatus === 'in_review'
                ? 'La enviamos a revisión. Te avisaremos cuando esté lista.'
                : scheduledFor
                    ? 'Programada.'
                    : 'Publicada. Ya está en tu página.';
        onSuccess(okMsg, res.post);
    }

    async function handlePublishPost(e: React.FormEvent) {
        e.preventDefault();
        await submitPost();
    }

    const visibleReuseItems = vaultItems.filter((v) => reuseMediaFilter === 'all' || v.mediaType === reuseMediaFilter);
    const isPaywalled = visibility === 'ppv' || visibility === 'subscribers_only';
    const busy = publishing || uploading;
    const toggle = (drawer: ComposerDrawer) => setActiveDrawer((current) => (current === drawer ? null : drawer));
    const extras = [
        { id: 'poll', label: 'Encuesta', on: hasValidPoll || hasPartialPoll },
        { id: 'schedule', label: 'Programar', on: Boolean(scheduledFor) },
        { id: 'collab', label: 'Con alguien más', on: collabs.length > 0 },
        { id: 'goal', label: 'Meta', on: Boolean(goalTitle.trim()) },
    ] as const;

    return (
        <form
            onSubmit={handlePublishPost}
            onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFiles(true);
            }}
            onDragLeave={() => setIsDraggingFiles(false)}
            onDrop={handleComposerDrop}
            className={`grid grid-cols-[minmax(0,1fr)] gap-5 ${borderless ? '' : 'simple-card p-5 lg:p-6'}`}
        >
            {profiles.length > 1 && onSelectProfileId ? (
                <select aria-label="Página que publica" value={profile.id} onChange={(e) => onSelectProfileId(e.target.value)} className="form-select">
                    {profiles.map((p: any) => <option key={p.id} value={p.id}>{p.displayName || `@${p.handle}`}</option>)}
                </select>
            ) : null}
            <div className="flex flex-wrap gap-2" role="group" aria-label="Qué publicas">
                {([['feed', 'Publicación'], ['video', 'Video'], ['story', 'Historia']] as const).map(([id, label]) => <button key={id} type="button" onClick={() => setPostType(id)} aria-pressed={postType === id} className="simple-chip simple-chip--soft">{label}</button>)}
            </div>

            {postType === 'story' && attachments.length === 0 ? (
                <div className="grid gap-4 rounded-[1.25rem] bg-(--story) p-5 text-white" style={{ '--story': resolveStoryBackground(storyBg) } as CSSProperties}>
                    <div className="flex min-h-40 flex-col items-center justify-center gap-3 text-center">
                        <p className="line-clamp-4 text-xl leading-snug font-semibold">{caption.trim() || 'Escribe tu historia'}</p>
                        {hasValidPoll ? <p className="font-semibold">{storyQuestion.trim()}</p> : null}
                    </div>
                    <div className="flex justify-center gap-2">
                        {FANS_STORY_BACKGROUNDS.map((g) => <button key={g.id} type="button" onClick={() => setStoryBg(g.id)} aria-label={`Fondo ${g.label}`} aria-pressed={storyBg === g.id} className="size-11 rounded-button border-2 border-white/60 bg-(--story) aria-pressed:border-4 aria-pressed:border-white" style={{ '--story': g.color } as CSSProperties} />)}
                    </div>
                </div>
            ) : null}

            <div className="grid gap-2">
                <textarea
                    rows={3}
                    autoFocus
                    aria-label="Texto"
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    onPaste={handleTextareaPaste}
                    onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                            e.preventDefault();
                            void submitPost();
                        }
                    }}
                    placeholder="¿Qué quieres contar?"
                    className="form-textarea"
                />
                <button type="button" onClick={() => void handleCopilotCaption()} className="simple-link justify-self-start">Ayúdame a escribirlo</button>
            </div>

            {attachments.length > 0 ? (
                <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
                    <ul className="flex gap-3 overflow-x-auto pb-1">
                        {attachments.map((att, idx) => (
                            <li key={att.key} className="grid w-32 shrink-0 gap-2">
                                <span className="relative grid aspect-square place-items-center overflow-hidden rounded-[1.25rem] bg-(--bg-subtle)">
                                    {att.mediaType === 'image' ? <img src={att.previewUrl} alt={att.title} className="size-full object-cover" />
                                        : att.mediaType === 'video' && att.kind === 'local' ? <video src={att.previewUrl} muted playsInline className="size-full object-cover" />
                                        : <span className="line-clamp-3 p-3 text-center text-sm break-words">{att.title}</span>}
                                    <button type="button" onClick={() => removeAttachment(att.key)} aria-label={`Quitar ${att.title}`} className="simple-round absolute top-1.5 right-1.5"><IconX size={18} /></button>
                                </span>
                                {attachments.length > 1 ? (
                                    <span className="flex justify-between">
                                        <button type="button" disabled={idx === 0} onClick={() => moveAttachment(idx, -1)} aria-label={`Mover ${att.title} antes`} className="simple-round simple-round--muted disabled:opacity-40"><IconArrowLeft size={18} /></button>
                                        <button type="button" disabled={idx === attachments.length - 1} onClick={() => moveAttachment(idx, 1)} aria-label={`Mover ${att.title} después`} className="simple-round simple-round--muted disabled:opacity-40"><IconArrowRight size={18} /></button>
                                    </span>
                                ) : null}
                            </li>
                        ))}
                    </ul>
                </div>
            ) : null}

            <input ref={fileInputRef} type="file" multiple accept="image/*,video/*,audio/*" onChange={handleFileSelect} className="hidden" />
            <div className={`flex flex-wrap gap-2 rounded-[1.25rem] ${isDraggingFiles ? 'bg-(--bg-subtle) p-4' : ''}`}>
                <button type="button" disabled={busy} onClick={() => fileInputRef.current?.click()} className="simple-chip simple-chip--soft"><IconPhoto size={18} aria-hidden /> Fotos o videos</button>
                {vaultItems.length > 0 ? <button type="button" onClick={() => toggle('reuse')} aria-expanded={activeDrawer === 'reuse'} aria-pressed={activeDrawer === 'reuse'} className="simple-chip simple-chip--soft">Ya subidos</button> : null}
                {extras.map((extra) => <button key={extra.id} type="button" onClick={() => toggle(extra.id)} aria-expanded={activeDrawer === extra.id} aria-pressed={activeDrawer === extra.id || extra.on} className="simple-chip simple-chip--soft">{extra.label}</button>)}
            </div>

            {activeDrawer === 'reuse' && vaultItems.length > 0 ? (
                <div className="animate-slide-down grid gap-3">
                    <div className="flex flex-wrap gap-2">
                        {([['all', 'Todos'], ['image', 'Fotos'], ['video', 'Videos']] as const).map(([id, label]) => <button key={id} type="button" onClick={() => setReuseMediaFilter(id)} aria-pressed={reuseMediaFilter === id} className="simple-chip simple-chip--soft">{label}</button>)}
                    </div>
                    <div className="grid max-h-72 grid-cols-3 gap-2 overflow-y-auto p-1 sm:grid-cols-5">
                        {visibleReuseItems.map((item) => {
                            const selected = attachments.some((att) => att.kind === 'existing' && att.vaultItemId === item.id);
                            return (
                                <button key={item.id} type="button" onClick={() => toggleExistingMedia(item)} aria-pressed={selected} aria-label={item.title} className="relative grid aspect-square place-items-center overflow-hidden rounded-[1.25rem] bg-(--bg-subtle) aria-pressed:ring-3 aria-pressed:ring-(--fg)">
                                    {item.mediaType === 'image' ? <img src={item.url} alt="" className="size-full object-cover" /> : <span className="line-clamp-3 p-2 text-sm break-words">{item.title}</span>}
                                    {selected ? <span className="absolute right-1.5 bottom-1.5 grid size-7 place-items-center rounded-full bg-(--fg) text-(--bg)"><IconCheck size={16} /></span> : null}
                                </button>
                            );
                        })}
                    </div>
                </div>
            ) : null}

            {activeDrawer === 'poll' || hasValidPoll || hasPartialPoll ? (
                <fieldset className="animate-slide-down grid gap-3">
                    <legend className="mb-3 flex w-full items-center justify-between font-semibold">Encuesta
                        <button type="button" onClick={() => { setStoryQuestion(''); setStoryOpt1(''); setStoryOpt2(''); setActiveDrawer((d) => (d === 'poll' ? null : d)); }} className="simple-link">Quitar</button>
                    </legend>
                    <input value={storyQuestion} onChange={(e) => setStoryQuestion(e.target.value)} aria-label="Pregunta" placeholder="¿Qué quieres preguntar?" className="form-input" />
                    <div className="grid gap-3 sm:grid-cols-2">
                        <input value={storyOpt1} onChange={(e) => setStoryOpt1(e.target.value)} aria-label="Primera respuesta" placeholder="Primera respuesta" className="form-input" />
                        <input value={storyOpt2} onChange={(e) => setStoryOpt2(e.target.value)} aria-label="Segunda respuesta" placeholder="Segunda respuesta" className="form-input" />
                    </div>
                </fieldset>
            ) : null}

            {activeDrawer === 'schedule' || scheduledFor ? (
                <div className="animate-slide-down grid gap-3">
                    <div className="flex items-center justify-between"><label htmlFor="fans-schedule" className="font-semibold">Cuándo se publica</label><button type="button" onClick={() => { setScheduledFor(''); setActiveDrawer((d) => (d === 'schedule' ? null : d)); }} className="simple-link">Quitar</button></div>
                    <input id="fans-schedule" type="datetime-local" value={scheduledFor} onChange={(e) => setScheduledFor(e.target.value)} className="form-input" />
                </div>
            ) : null}

            {activeDrawer === 'collab' || collabs.length > 0 ? (
                <div className="animate-slide-down grid gap-3">
                    <p><span className="font-semibold">Con quién la hiciste.</span> Recibe su parte de cada venta cuando acepte.</p>
                    <div className="flex flex-wrap items-center gap-2">
                        <input value={newCollabHandle} onChange={(e) => setNewCollabHandle(e.target.value)} aria-label="Usuario" placeholder="@usuario" className="form-input min-w-40 flex-1" />
                        <label className="flex items-center gap-2"><input type="number" min={1} max={80} inputMode="numeric" aria-label="Porcentaje que recibe" value={newCollabShare} onChange={(e) => setNewCollabShare(Number(e.target.value))} className="form-input w-20!" /> %</label>
                        <button type="button" disabled={!newCollabHandle.trim()} onClick={addCollaborator} className="simple-chip simple-chip--ink">Agregar</button>
                    </div>
                    {collabs.map((c, idx) => <div key={`${c.handle}-${idx}`} className="flex items-center justify-between gap-3"><span>@{c.handle}, {c.revenueSharePct}%</span><button aria-label={`Quitar a ${c.handle}`} type="button" onClick={() => setCollabs((p) => p.filter((_, i) => i !== idx))} className="simple-round simple-round--muted"><IconX size={18} /></button></div>)}
                </div>
            ) : null}

            {activeDrawer === 'goal' || goalTitle.trim() ? (
                <div className="animate-slide-down grid gap-3">
                    <p><span className="font-semibold">Para qué juntas dinero.</span> Tus fans verán cuánto falta.</p>
                    <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
                        <input value={goalTitle} onChange={(e) => setGoalTitle(e.target.value)} aria-label="Para qué es" placeholder="Una cámara nueva" className="form-input" />
                        <input type="number" min={1} inputMode="numeric" value={goalTarget} onChange={(e) => setGoalTarget(e.target.value)} aria-label="Cuánto necesitas" placeholder="Monto" className="form-input" />
                    </div>
                </div>
            ) : null}

            <fieldset className="grid gap-3">
                <legend className="mb-3 font-semibold">Quién puede verla</legend>
                <div className="flex flex-wrap gap-2">
                    {([['public_sfw', 'Todos'], ['followers_free', 'Seguidores'], ['subscribers_only', 'Suscriptores'], ['ppv', 'Quien pague']] as const).map(([id, label]) => <button key={id} type="button" onClick={() => setVisibility(id)} aria-pressed={visibility === id} className="simple-chip simple-chip--soft">{label}</button>)}
                </div>
                {visibility === 'ppv' ? (
                    <div className="animate-slide-down flex flex-wrap items-center gap-2">
                        {quickPpvAmounts.map((amount) => <button key={amount} type="button" onClick={() => setPpvPrice(String(amount))} aria-pressed={Number(ppvPrice) === amount} className="simple-chip simple-chip--soft">{formatFansMoney(amount, profile?.currency)}</button>)}
                        <input type="number" min={1} inputMode="numeric" value={ppvPrice} onChange={(e) => setPpvPrice(e.target.value)} aria-label="Otro precio" className="form-input w-28!" />
                    </div>
                ) : null}
                {visibility === 'subscribers_only' && tiers.length > 0 ? (
                    <select aria-label="Qué suscripción" value={minTierId} onChange={(e) => setMinTierId(e.target.value)} className="form-select animate-slide-down">
                        <option value="">Con cualquier suscripción</option>
                        {tiers.map((tier) => <option key={tier.id} value={tier.id}>Desde {tier.name}</option>)}
                    </select>
                ) : null}
                {isPaywalled && attachments.length > 0 ? <div className="flex items-center justify-between gap-4"><span>Mostrar gratis la primera foto</span><PanelSwitch checked={freePreviewCount > 0} onChange={(checked) => setFreePreviewCount(checked ? 1 : 0)} ariaLabel="Mostrar gratis la primera foto" /></div> : null}
            </fieldset>

            {usedPct >= 85 ? <p className="text-(--fg-muted)">Te queda poco espacio, usas {formatBytes(usedBytes)} de {formatBytes(quotaBytes)}. <Link href="/cuenta?tab=plan" className="simple-link">Ampliar</Link></p> : null}
            {uploading ? <div className="grid gap-2" role="status"><p className="truncate">{uploadingLabel || 'Subiendo'}</p><progress className="simple-progress" max={100} value={uploadProgress ?? 0} aria-label="Avance de la subida" /></div> : null}
            <SimpleAction type="submit" disabled={busy}>{uploading ? 'Subiendo…' : publishing ? 'Publicando…' : scheduledFor ? 'Programar' : 'Publicar'}</SimpleAction>
        </form>
    );
}
