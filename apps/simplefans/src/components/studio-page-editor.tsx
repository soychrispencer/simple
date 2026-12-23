'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
    ALL_BUSINESS_SOCIAL_PLATFORMS,
    BUSINESS_SOCIAL_PLATFORM_META,
    RAW_IMAGE_MAX_SIZE_KB,
    businessSocialUrlToUsername,
    type BusinessSocialLink,
    type BusinessSocialPlatform,
} from '@simple/utils';
import { AvatarUpload, type AvatarUploadHandle } from '@simple/ui';
import {
    IconArrowRight,
    IconCamera,
    IconCheck,
    IconChevronDown,
    IconCopy,
    IconEdit,
    IconDeviceMobile,
    IconExternalLink,
    IconLoader2,
    IconPalette,
    IconPhoto,
    IconPlus,
    IconRefresh,
    IconSparkles,
    IconTrash,
    IconWorld,
    IconX,
} from '@tabler/icons-react';
import { fansFetch, type FansCurrencyCode } from '@/lib/fans-api';
import { SocialPlatformIcon } from '@/components/social-platform-icon';

const MULTI_PART_TLDS = new Set([
    'com.ar', 'com.br', 'com.cl', 'com.co', 'com.mx', 'com.pe', 'com.uy',
    'co.uk', 'org.uk', 'org.cl', 'gob.cl', 'net.cl',
]);

function parseFansDnsSetup(domain: string, targetHost = 'simplefans.app'): {
    recordType: 'CNAME';
    hostLabel: string;
    value: string;
} {
    const parts = domain.toLowerCase().split('.').filter(Boolean);
    const lastTwo = parts.slice(-2).join('.');
    const rootPartsCount = MULTI_PART_TLDS.has(lastTwo) ? 3 : 2;
    const isRoot = parts.length <= rootPartsCount;
    return {
        recordType: 'CNAME',
        hostLabel: isRoot ? '@' : parts.slice(0, -rootPartsCount).join('.'),
        value: targetHost,
    };
}

function splitExternalLinks(links: Array<{ label: string; url: string }>): {
    socials: BusinessSocialLink[];
    otherLinks: Array<{ label: string; url: string }>;
} {
    const socials: BusinessSocialLink[] = [];
    const otherLinks: Array<{ label: string; url: string }> = [];
    const seen = new Set<BusinessSocialPlatform>();

    for (const lnk of links) {
        const lowerUrl = (lnk.url || '').trim().toLowerCase();
        const lowerLabel = (lnk.label || '').trim().toLowerCase();
        let matched: BusinessSocialPlatform | null = null;

        for (const platform of ALL_BUSINESS_SOCIAL_PLATFORMS) {
            const meta = BUSINESS_SOCIAL_PLATFORM_META[platform];
            const domainHint = meta.shortBase.split('/')[0];
            if (
                lowerUrl.includes(domainHint)
                || (platform === 'twitter' && (lowerUrl.includes('twitter.com') || lowerLabel.includes('twitter') || lowerLabel === 'x'))
                || lowerLabel === meta.label.toLowerCase()
            ) {
                matched = platform;
                break;
            }
        }

        if (matched && !seen.has(matched)) {
            seen.add(matched);
            const meta = BUSINESS_SOCIAL_PLATFORM_META[matched];
            const rawClean = businessSocialUrlToUsername(lnk.url, meta.base)
                .replace(/^https?:\/\/(www\.)?(twitter|x|instagram|tiktok|youtube|facebook|linkedin)\.com\/(@|in\/)?/i, '')
                .replace(/^@/, '')
                .replace(/\/$/, '');
            socials.push({ platform: matched, username: rawClean });
        } else if (lnk.label || lnk.url) {
            otherLinks.push(lnk);
        }
    }

    if (socials.length === 0) {
        socials.push({ platform: 'instagram', username: '' });
    }
    return { socials, otherLinks };
}

export function StudioPageEditor({
    activeProfile,
    canUseCustomDomain,
    onRefresh,
    onNotice,
}: {
    activeProfile: any;
    canUseCustomDomain: boolean;
    onRefresh: () => void;
    onNotice: (msg: string) => void;
}) {
    const avatarUploadRef = useRef<AvatarUploadHandle>(null);
    const coverUploadRef = useRef<AvatarUploadHandle>(null);
    const pickerRef = useRef<HTMLDivElement | null>(null);

    // Profile identity
    const [editDisplayName, setEditDisplayName] = useState(activeProfile.displayName ?? '');
    const [editHeadline, setEditHeadline] = useState(activeProfile.headline ?? '');
    const [editBio, setEditBio] = useState(activeProfile.bio ?? '');
    const [editCategory, setEditCategory] = useState(activeProfile.category ?? 'lifestyle');
    const [editAiAssistant, setEditAiAssistant] = useState(Boolean(activeProfile.aiAssistantEnabled));
    const [savingProfile, setSavingProfile] = useState(false);
    // Vista "como te ven tus fans": la página pública en un marco de celular, sin salir del editor.
    const [fanPreviewOpen, setFanPreviewOpen] = useState(false);
    const [fanPreviewKey, setFanPreviewKey] = useState(0);
    const [uploadingMediaKind, setUploadingMediaKind] = useState<'avatar' | 'cover' | null>(null);
    const [dragOverKind, setDragOverKind] = useState<'avatar' | 'cover' | null>(null);
    const [savingAll, setSavingAll] = useState(false);

    // Visual theme
    const [themeAccentDraft, setThemeAccentDraft] = useState(activeProfile.linkInBioTheme?.accentColor || '#111111');
    const [themeLayoutDraft, setThemeLayoutDraft] = useState<'editorial' | 'cards' | 'minimal'>(activeProfile.linkInBioTheme?.layoutStyle ?? 'editorial');
    const [themeCtaLabelDraft, setThemeCtaLabelDraft] = useState(activeProfile.linkInBioTheme?.ctaLabel || '');
    const [savingStyle, setSavingStyle] = useState(false);

    // Socials & External Links
    const [socialLinks, setSocialLinks] = useState<BusinessSocialLink[]>(() =>
        splitExternalLinks(activeProfile.linkInBioTheme?.externalLinks ?? []).socials,
    );
    const [otherLinks, setOtherLinks] = useState<Array<{ label: string; url: string }>>(() =>
        splitExternalLinks(activeProfile.linkInBioTheme?.externalLinks ?? []).otherLinks,
    );
    const [showPlatformPicker, setShowPlatformPicker] = useState(false);
    const [showOtherLinkForm, setShowOtherLinkForm] = useState(false);
    const [otherLabelDraft, setOtherLabelDraft] = useState('');
    const [otherUrlDraft, setOtherUrlDraft] = useState('');
    const [savingLinks, setSavingLinks] = useState(false);
    const [copiedProfileLink, setCopiedProfileLink] = useState(false);

    // Custom domain (AgendaCustomDomainCard style)
    const [domainInput, setDomainInput] = useState(activeProfile.customDomain || '');
    const [editingDomain, setEditingDomain] = useState(!activeProfile.customDomainVerified);
    const [savingDomain, setSavingDomain] = useState(false);
    const [verifyingDomain, setVerifyingDomain] = useState(false);
    const [removingDomain, setRemovingDomain] = useState(false);
    const [copiedDnsTarget, setCopiedDnsTarget] = useState(false);
    const [domainFeedback, setDomainFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

    useEffect(() => {
        setEditDisplayName(activeProfile.displayName ?? '');
        setEditHeadline(activeProfile.headline ?? '');
        setEditBio(activeProfile.bio ?? '');
        setEditCategory(activeProfile.category ?? 'lifestyle');
        setEditAiAssistant(Boolean(activeProfile.aiAssistantEnabled));
        setThemeAccentDraft(activeProfile.linkInBioTheme?.accentColor || '#111111');
        setThemeLayoutDraft(activeProfile.linkInBioTheme?.layoutStyle ?? 'editorial');
        setThemeCtaLabelDraft(activeProfile.linkInBioTheme?.ctaLabel || '');
        const split = splitExternalLinks(activeProfile.linkInBioTheme?.externalLinks ?? []);
        setSocialLinks(split.socials);
        setOtherLinks(split.otherLinks);
        setDomainInput(activeProfile.customDomain || '');
        setEditingDomain(!activeProfile.customDomainVerified);
    }, [activeProfile]);

    useEffect(() => {
        if (!showPlatformPicker) return;
        const onDown = (ev: MouseEvent) => {
            if (pickerRef.current && !pickerRef.current.contains(ev.target as Node)) {
                setShowPlatformPicker(false);
            }
        };
        document.addEventListener('mousedown', onDown);
        return () => document.removeEventListener('mousedown', onDown);
    }, [showPlatformPicker]);

    async function uploadCroppedProfileMedia(kind: 'avatar' | 'cover', file: File, croppedBlob: Blob): Promise<{ url: string }> {
        setUploadingMediaKind(kind);
        const fd = new FormData();
        fd.append('kind', kind);
        fd.append('file', croppedBlob, file.name || `${kind}.jpg`);
        const res = await fetch(`/api/fans/studio/profiles/${activeProfile.id}/media-profile`, {
            method: 'POST',
            credentials: 'include',
            body: fd,
        });
        const data = await res.json().catch(() => null);
        setUploadingMediaKind(null);
        if (!res.ok || !data?.ok) {
            const msg = data?.error || 'Error subiendo imagen.';
            onNotice(msg);
            throw new Error(msg);
        }
        onNotice(kind === 'avatar' ? 'Foto de perfil actualizada.' : 'Portada actualizada.');
        onRefresh();
        const uploadedUrl = kind === 'avatar' ? data?.profile?.avatarUrl : data?.profile?.coverUrl;
        return { url: uploadedUrl || '' };
    }

    async function handleDropProfileMedia(kind: 'avatar' | 'cover', file: File) {
        if (!file.type.startsWith('image/')) {
            onNotice('Solo se permiten archivos de imagen.');
            return;
        }
        try {
            await uploadCroppedProfileMedia(kind, file, file);
        } catch {
            // Notice already shown
        }
    }

    async function handleRemoveProfileMedia(kind: 'avatar' | 'cover') {
        setUploadingMediaKind(kind);
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}/media-profile?kind=${kind}`, {
            method: 'DELETE',
        });
        setUploadingMediaKind(null);
        onNotice(res.ok ? (kind === 'avatar' ? 'Foto quitada.' : 'Portada quitada.') : (res.error || 'No se pudo quitar la imagen.'));
        if (res.ok) onRefresh();
    }

    async function handleSaveProfileDetails(e: React.FormEvent) {
        e.preventDefault();
        setSavingProfile(true);
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}`, {
            method: 'PATCH',
            body: JSON.stringify({
                displayName: editDisplayName.trim(),
                headline: editHeadline.trim() || null,
                bio: editBio.trim() || null,
                category: editCategory,
                aiAssistantEnabled: editAiAssistant,
            }),
        });
        setSavingProfile(false);
        onNotice(res.ok ? 'Perfil actualizado.' : (res.error || 'No se pudo actualizar el perfil.'));
        if (res.ok) onRefresh();
    }

    async function handleSaveVisual() {
        setSavingStyle(true);
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}`, {
            method: 'PATCH',
            body: JSON.stringify({
                linkInBioTheme: {
                    ...(activeProfile.linkInBioTheme ?? {}),
                    accentColor: themeAccentDraft,
                    layoutStyle: themeLayoutDraft,
                    ctaLabel: themeCtaLabelDraft.trim() || undefined,
                },
            }),
        });
        setSavingStyle(false);
        onNotice(res.ok ? 'Estilo visual guardado.' : (res.error || 'No pudimos guardar el estilo de tu página.'));
        if (res.ok) onRefresh();
    }

    function compileExternalLinks(nextSocials: BusinessSocialLink[], nextOthers: Array<{ label: string; url: string }>) {
        const mappedSocials = nextSocials
            .filter((s) => s.username.trim().length > 0)
            .map((s) => {
                const meta = BUSINESS_SOCIAL_PLATFORM_META[s.platform];
                const cleanUser = s.username.trim().replace(/^@/, '');
                return {
                    label: meta.label,
                    url: `${meta.base}${cleanUser}`,
                };
            });
        return [...mappedSocials, ...nextOthers].slice(0, 8);
    }

    async function handleSaveSocials(overrideSocials?: BusinessSocialLink[], overrideOthers?: Array<{ label: string; url: string }>) {
        setSavingLinks(true);
        const compiled = compileExternalLinks(overrideSocials ?? socialLinks, overrideOthers ?? otherLinks);
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}`, {
            method: 'PATCH',
            body: JSON.stringify({
                linkInBioTheme: {
                    ...(activeProfile.linkInBioTheme ?? {}),
                    externalLinks: compiled,
                },
            }),
        });
        setSavingLinks(false);
        onNotice(res.ok ? 'Redes y enlaces guardados.' : (res.error || 'No se pudieron guardar las redes.'));
        if (res.ok) onRefresh();
    }

    async function handleSaveDomain(e: React.FormEvent) {
        e.preventDefault();
        const cleaned = domainInput.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
        if (!cleaned || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(cleaned)) {
            setDomainFeedback({ tone: 'error', text: 'Ingresa un dominio válido (ej: vip.tudominio.cl).' });
            return;
        }
        setSavingDomain(true);
        setDomainFeedback(null);
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}`, {
            method: 'PATCH',
            body: JSON.stringify({
                customDomain: cleaned,
                customDomainVerified: false,
            }),
        });
        setSavingDomain(false);
        if (!res.ok) {
            setDomainFeedback({ tone: 'error', text: res.error || 'No pudimos guardar el dominio.' });
            return;
        }
        setDomainInput(cleaned);
        setEditingDomain(true);
        setDomainFeedback({ tone: 'success', text: 'Dominio guardado. Agrega el registro CNAME y pulsa Verificar DNS.' });
        onRefresh();
    }

    async function handleVerifyDomainDns() {
        setVerifyingDomain(true);
        setDomainFeedback(null);
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}/custom-domain/verify`, {
            method: 'POST',
        });
        setVerifyingDomain(false);
        if (!res.ok) {
            setDomainFeedback({ tone: 'error', text: res.error || 'Aún no detectamos el registro DNS.' });
            return;
        }
        setEditingDomain(false);
        setDomainFeedback({ tone: 'success', text: 'Dominio verificado y activo.' });
        onRefresh();
    }

    async function handleRemoveDomain() {
        setRemovingDomain(true);
        setDomainFeedback(null);
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}`, {
            method: 'PATCH',
            body: JSON.stringify({
                customDomain: null,
                customDomainVerified: false,
            }),
        });
        setRemovingDomain(false);
        if (!res.ok) {
            setDomainFeedback({ tone: 'error', text: res.error || 'No pudimos desconectar el dominio.' });
            return;
        }
        setDomainInput('');
        setEditingDomain(true);
        setDomainFeedback({ tone: 'success', text: 'Dominio desconectado.' });
        onRefresh();
    }

    const usedPlatforms = new Set(socialLinks.map((s) => s.platform));
    const availablePlatforms = ALL_BUSINESS_SOCIAL_PLATFORMS.filter((p) => !usedPlatforms.has(p));
    const savedDomain = activeProfile.customDomain || '';
    const isDomainVerified = Boolean(activeProfile.customDomainVerified && savedDomain);
    const dnsSetup = savedDomain ? parseFansDnsSetup(savedDomain) : null;

    const baselineSplit = useMemo(
        () => splitExternalLinks(activeProfile.linkInBioTheme?.externalLinks ?? []),
        [activeProfile.linkInBioTheme?.externalLinks],
    );
    const compiledCurrentLinks = useMemo(
        () => compileExternalLinks(socialLinks, otherLinks),
        [socialLinks, otherLinks],
    );
    const compiledBaselineLinks = useMemo(
        () => compileExternalLinks(baselineSplit.socials, baselineSplit.otherLinks),
        [baselineSplit],
    );

    const profileDirty = (
        editDisplayName.trim() !== (activeProfile.displayName ?? '').trim()
        || (editHeadline.trim() || '') !== ((activeProfile.headline ?? '').trim())
        || (editBio.trim() || '') !== ((activeProfile.bio ?? '').trim())
        || editCategory !== (activeProfile.category ?? 'lifestyle')
        || editAiAssistant !== Boolean(activeProfile.aiAssistantEnabled)
    );
    const themeDirty = (
        themeAccentDraft !== (activeProfile.linkInBioTheme?.accentColor || '#111111')
        || themeLayoutDraft !== (activeProfile.linkInBioTheme?.layoutStyle ?? 'editorial')
        || themeCtaLabelDraft.trim() !== ((activeProfile.linkInBioTheme?.ctaLabel || '').trim())
    );
    const linksDirty = JSON.stringify(compiledCurrentLinks) !== JSON.stringify(compiledBaselineLinks);
    const hasUnsavedChanges = profileDirty || themeDirty || linksDirty;

    async function handleSaveAll() {
        setSavingAll(true);
        const payload: Record<string, unknown> = {};
        if (profileDirty) {
            payload.displayName = editDisplayName.trim();
            payload.headline = editHeadline.trim() || null;
            payload.bio = editBio.trim() || null;
            payload.category = editCategory;
            payload.aiAssistantEnabled = editAiAssistant;
        }
        if (themeDirty || linksDirty) {
            payload.linkInBioTheme = {
                ...(activeProfile.linkInBioTheme ?? {}),
                ...(themeDirty
                    ? {
                        accentColor: themeAccentDraft,
                        layoutStyle: themeLayoutDraft,
                        ctaLabel: themeCtaLabelDraft.trim() || undefined,
                    }
                    : {}),
                ...(linksDirty ? { externalLinks: compiledCurrentLinks } : {}),
            };
        }
        const res = await fansFetch(`/api/fans/studio/profiles/${activeProfile.id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
        });
        setSavingAll(false);
        onNotice(res.ok ? 'Todos los cambios de tu página fueron guardados.' : (res.error || 'No pudimos guardar los cambios.'));
        if (res.ok) onRefresh();
    }

    return (
        <div className="space-y-4">
            {/* Interactive cropper modals from @simple/ui (1:1 avatar + 16:9 cover) */}
            <AvatarUpload
                ref={avatarUploadRef}
                hideTrigger
                currentUrl={activeProfile.avatarUrl ?? null}
                config={{
                    maxSize: RAW_IMAGE_MAX_SIZE_KB,
                    maxWidth: 512,
                    maxHeight: 512,
                    aspectRatio: 1,
                    circular: true,
                    shape: 'circle',
                    onUpload: (file, cropped) => uploadCroppedProfileMedia('avatar', file, cropped),
                }}
                onError={onNotice}
            />
            <AvatarUpload
                ref={coverUploadRef}
                hideTrigger
                currentUrl={activeProfile.coverUrl ?? null}
                config={{
                    maxSize: RAW_IMAGE_MAX_SIZE_KB,
                    maxWidth: 1600,
                    maxHeight: 900,
                    aspectRatio: 16 / 9,
                    circular: false,
                    shape: 'card',
                    onUpload: (file, cropped) => uploadCroppedProfileMedia('cover', file, cropped),
                }}
                onError={onNotice}
            />

            {/* Card 1: Portada, Avatar & Identidad (SimpleAgenda Visual Composition) */}
            <form onSubmit={handleSaveProfileDetails} className="rounded-(--radius-card) border p-4 sm:p-5 space-y-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <div>
                            <div className="flex items-center gap-2">
                                <h3 className="text-sm font-bold">Portada, foto e identidad</h3>
                                {profileDirty ? (
                                    <span className="rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 px-2 py-0.5 text-[10px] font-bold">
                                        Sin guardar
                                    </span>
                                ) : null}
                            </div>
                            <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                Arrastra o ajusta el encuadre de tu portada y foto de perfil.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => {
                            setFanPreviewKey((k) => k + 1);
                            setFanPreviewOpen(true);
                        }}
                        className="text-[11px] font-bold inline-flex items-center gap-1"
                        style={{ color: 'var(--accent-ink)' }}
                    >
                        <IconDeviceMobile size={12} /> Ver como fan
                    </button>
                </div>

                {/* Realistic Cover + Overlapping Circular Avatar (SimpleAgenda Pattern + Cropper + Drag & Drop) */}
                <div className="overflow-hidden rounded-2xl border" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                    <div
                        className={`relative h-32 sm:h-40 w-full bg-slate-900 transition ${dragOverKind === 'cover' ? 'ring-2 ring-inset ring-(--accent)' : ''}`}
                        onDragOver={(e) => {
                            e.preventDefault();
                            setDragOverKind('cover');
                        }}
                        onDragLeave={() => setDragOverKind(null)}
                        onDrop={(e) => {
                            e.preventDefault();
                            setDragOverKind(null);
                            const f = e.dataTransfer.files?.[0];
                            if (f) void handleDropProfileMedia('cover', f);
                        }}
                    >
                        <button
                            type="button"
                            disabled={Boolean(uploadingMediaKind)}
                            onClick={() => coverUploadRef.current?.openPicker()}
                            aria-label={activeProfile.coverUrl ? 'Cambiar portada' : 'Subir portada'}
                            className="group relative flex h-full w-full items-center justify-center overflow-hidden transition disabled:opacity-60"
                        >
                            {activeProfile.coverUrl ? (
                                <img src={activeProfile.coverUrl} alt="Portada" className="h-full w-full object-cover" />
                            ) : (
                                <div className="flex items-center gap-2 rounded-xl border border-dashed border-white/30 bg-black/30 px-3.5 py-2 text-xs font-semibold text-white/90 transition group-hover:border-white/60">
                                    <IconPhoto size={16} stroke={1.7} />
                                    <span>{uploadingMediaKind === 'cover' ? 'Subiendo portada…' : 'Subir o arrastrar portada (16:9)'}</span>
                                </div>
                            )}
                        </button>
                        {activeProfile.coverUrl ? (
                            <div className="absolute right-3 top-3 flex items-center gap-1.5">
                                <button
                                    type="button"
                                    disabled={Boolean(uploadingMediaKind)}
                                    onClick={() => coverUploadRef.current?.openPicker()}
                                    className="inline-flex h-8 items-center gap-1.5 rounded-(--radius-button) border px-2.5 text-xs font-semibold shadow-sm backdrop-blur-sm"
                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--fg)' }}
                                >
                                    <IconPhoto size={13} /> {uploadingMediaKind === 'cover' ? 'Subiendo…' : 'Cambiar'}
                                </button>
                                <button
                                    type="button"
                                    disabled={Boolean(uploadingMediaKind)}
                                    onClick={() => void handleRemoveProfileMedia('cover')}
                                    className="inline-flex h-8 items-center rounded-(--radius-button) border px-2.5 text-xs font-medium text-rose-500 shadow-sm backdrop-blur-sm"
                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                >
                                    Quitar
                                </button>
                            </div>
                        ) : null}
                    </div>

                    <div className="flex flex-wrap items-end justify-between gap-3 px-4 pb-3.5">
                        <div className="flex items-end gap-3">
                            <button
                                type="button"
                                disabled={Boolean(uploadingMediaKind)}
                                onClick={() => avatarUploadRef.current?.openPicker()}
                                onDragOver={(e) => {
                                    e.preventDefault();
                                    setDragOverKind('avatar');
                                }}
                                onDragLeave={() => setDragOverKind(null)}
                                onDrop={(e) => {
                                    e.preventDefault();
                                    setDragOverKind(null);
                                    const f = e.dataTransfer.files?.[0];
                                    if (f) void handleDropProfileMedia('avatar', f);
                                }}
                                aria-label={activeProfile.avatarUrl ? 'Cambiar foto' : 'Subir foto'}
                                className={`group relative -mt-10 flex h-[4.75rem] w-[4.75rem] shrink-0 items-center justify-center overflow-hidden rounded-full border-4 shadow-md transition disabled:opacity-60 bg-slate-900 text-white ${dragOverKind === 'avatar' ? 'ring-2 ring-(--accent)' : ''}`}
                                style={{ borderColor: 'var(--surface)' }}
                            >
                                {activeProfile.avatarUrl ? (
                                    <img src={activeProfile.avatarUrl} alt={activeProfile.displayName} className="h-full w-full object-cover" />
                                ) : (
                                    <IconCamera size={22} stroke={1.6} />
                                )}
                            </button>
                            <div className="pt-1">
                                <div className="text-xs font-bold">{editDisplayName || activeProfile.displayName}</div>
                                <div className="flex items-center gap-2.5 mt-0.5">
                                    <button
                                        type="button"
                                        disabled={Boolean(uploadingMediaKind)}
                                        onClick={() => avatarUploadRef.current?.openPicker()}
                                        className="text-xs font-semibold hover:underline"
                                        style={{ color: 'var(--accent-ink)' }}
                                    >
                                        {uploadingMediaKind === 'avatar' ? 'Subiendo…' : activeProfile.avatarUrl ? 'Cambiar foto' : 'Subir foto'}
                                    </button>
                                    {activeProfile.avatarUrl ? (
                                        <button
                                            type="button"
                                            disabled={Boolean(uploadingMediaKind)}
                                            onClick={() => void handleRemoveProfileMedia('avatar')}
                                            className="text-xs font-medium text-rose-500 hover:underline"
                                        >
                                            Quitar
                                        </button>
                                    ) : null}
                                </div>
                            </div>
                        </div>
                        <span className="text-[11px] font-medium" style={{ color: 'var(--fg-muted)' }}>
                            @{activeProfile.handle}
                        </span>
                    </div>
                </div>

                {/* Identity Form */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                        required
                        value={editDisplayName}
                        onChange={(e) => setEditDisplayName(e.target.value)}
                        placeholder="Nombre visible"
                        className="h-9 rounded-(--radius-button) border px-3 text-xs"
                        style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                    />
                    <select
                        value={editCategory}
                        onChange={(e) => setEditCategory(e.target.value)}
                        className="h-9 rounded-(--radius-button) border px-2.5 text-xs"
                        style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                    >
                        <option value="fitness">Fitness & Salud</option>
                        <option value="ai_virtual">Modelos & Estudio IA</option>
                        <option value="photography">Fotografía & Cosplay</option>
                        <option value="glamour">Glamour +18</option>
                        <option value="beauty">Maquillaje & Belleza</option>
                        <option value="music">Música</option>
                        <option value="cooking">Cocina</option>
                        <option value="education">Educación & Cursos</option>
                        <option value="lifestyle">Lifestyle</option>
                    </select>
                </div>
                <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                    Moneda base: <strong style={{ color: 'var(--fg)' }}>USD (US$)</strong> · Cobras 1:1 en USDC o convertido automáticamente a moneda local en Mercado Pago.
                </div>
                <input
                    value={editHeadline}
                    onChange={(e) => setEditHeadline(e.target.value)}
                    placeholder="Subtítulo breve del perfil"
                    className="w-full h-9 rounded-(--radius-button) border px-3 text-xs"
                    style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                />
                <textarea
                    rows={2}
                    value={editBio}
                    onChange={(e) => setEditBio(e.target.value)}
                    placeholder="Biografía y propuesta para tus fans..."
                    className="w-full rounded-xl border p-2.5 text-xs outline-none"
                    style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                />
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                    <label className="flex items-center gap-2 text-xs font-medium cursor-pointer" title="Responde automáticamente en tus mensajes directos con transparencia IA">
                        <input
                            type="checkbox"
                            checked={editAiAssistant}
                            onChange={(e) => setEditAiAssistant(e.target.checked)}
                        />
                        <IconSparkles size={14} style={{ color: 'var(--accent-ink)' }} />
                        <span>Auto-respuesta IA en DMs</span>
                    </label>
                    <button
                        type="submit"
                        disabled={!profileDirty || savingProfile}
                        className="h-9 rounded-(--radius-button) px-4 text-xs font-semibold disabled:opacity-45 transition"
                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    >
                        {savingProfile ? 'Guardando…' : profileDirty ? 'Guardar perfil' : 'Perfil al día'}
                    </button>
                </div>
            </form>

            {/* Card 2: Estilo visual + Live Mini Preview */}
            <div className="rounded-(--radius-card) border p-4 sm:p-5 space-y-3.5 overflow-hidden" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold flex items-center gap-1.5">
                        <IconPalette size={16} style={{ color: 'var(--accent-ink)' }} /> Estilo visual de tu perfil
                    </h3>
                    {themeDirty ? (
                        <span className="rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 px-2 py-0.5 text-[10px] font-bold">
                            Sin guardar
                        </span>
                    ) : null}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="space-y-1.5">
                        <div className="font-semibold">Color de marca</div>
                        <div className="flex flex-wrap items-center gap-1.5">
                            {['#111111', '#E11D48', '#7C3AED', '#059669', '#EA580C', '#0284C7'].map((c) => (
                                <button
                                    key={c}
                                    type="button"
                                    onClick={() => setThemeAccentDraft(c)}
                                    className={`h-7 w-7 rounded-full border-2 transition ${themeAccentDraft === c ? 'scale-110 border-white ring-2 ring-slate-900 dark:ring-white' : 'border-transparent'}`}
                                    style={{ background: c }}
                                    aria-label={`Color ${c}`}
                                />
                            ))}
                            <input
                                type="color"
                                value={themeAccentDraft}
                                onChange={(e) => setThemeAccentDraft(e.target.value)}
                                className="h-7 w-8 rounded cursor-pointer border-0 bg-transparent p-0"
                                title="Elegir otro color"
                            />
                        </div>
                    </div>
                    <div className="space-y-1.5">
                        <div className="font-semibold">Diseño de portada y grilla</div>
                        <div className="grid grid-cols-3 gap-1">
                            {([
                                { id: 'editorial', label: 'Editorial' },
                                { id: 'cards', label: 'Tarjetas' },
                                { id: 'minimal', label: 'Compacto' },
                            ] as const).map((ly) => (
                                <button
                                    key={ly.id}
                                    type="button"
                                    onClick={() => setThemeLayoutDraft(ly.id)}
                                    className="h-8 rounded-xl border text-[11px] font-bold"
                                    style={{
                                        borderColor: themeLayoutDraft === ly.id ? 'var(--accent)' : 'var(--border)',
                                        background: themeLayoutDraft === ly.id ? 'var(--accent-subtle)' : 'var(--bg)',
                                        color: themeLayoutDraft === ly.id ? 'var(--accent-ink)' : 'var(--fg-muted)',
                                    }}
                                >
                                    {ly.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
                <div className="flex flex-wrap items-end justify-between gap-2.5 text-xs">
                    <div className="flex-1 min-w-[200px] space-y-1">
                        <label className="text-[11px] font-semibold">Texto botón principal</label>
                        <input
                            value={themeCtaLabelDraft}
                            onChange={(e) => setThemeCtaLabelDraft(e.target.value)}
                            placeholder="Suscribirme"
                            className="w-full h-9 rounded-(--radius-button) border px-3 text-xs"
                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                        />
                    </div>
                    <button
                        type="button"
                        disabled={!themeDirty || savingStyle}
                        onClick={() => void handleSaveVisual()}
                        className="h-9 rounded-(--radius-button) px-4 text-xs font-semibold shrink-0 disabled:opacity-45 transition"
                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    >
                        {savingStyle ? 'Guardando…' : themeDirty ? 'Guardar estilo' : 'Estilo al día'}
                    </button>
                </div>

                {/* Live Compact Theme Preview */}
                <div className="rounded-2xl border p-3 space-y-2" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                    <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                        <span className="font-semibold">Vista previa en vivo</span>
                        <span>{themeLayoutDraft === 'cards' ? 'Tarjetas + Grilla' : themeLayoutDraft === 'minimal' ? 'Link-in-Bio centrado' : 'Editorial clásico'}</span>
                    </div>
                    <div
                        className={`overflow-hidden rounded-xl border transition-all ${themeLayoutDraft === 'cards' ? 'border-2 shadow-sm' : ''}`}
                        style={{
                            borderColor: themeLayoutDraft === 'cards' ? `${themeAccentDraft}55` : 'var(--border)',
                            background: 'var(--surface)',
                        }}
                    >
                        <div
                            className={`${themeLayoutDraft === 'minimal' ? 'h-9' : 'h-14'} w-full relative overflow-hidden`}
                            style={{ background: `linear-gradient(135deg, ${themeAccentDraft}, #0F172A)` }}
                        >
                            {activeProfile.coverUrl ? (
                                <>
                                    <img src={activeProfile.coverUrl} alt="" className="h-full w-full object-cover opacity-80" />
                                    <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
                                </>
                            ) : null}
                        </div>
                        <div className={`px-3 pb-2.5 -mt-5 relative flex gap-2.5 ${themeLayoutDraft === 'minimal' ? 'flex-col items-center text-center' : 'items-end justify-between'}`}>
                            <div className={`flex ${themeLayoutDraft === 'minimal' ? 'flex-col items-center' : 'items-end gap-2'}`}>
                                <div
                                    className="h-10 w-10 rounded-full border-2 border-white dark:border-slate-900 overflow-hidden bg-slate-900 shrink-0"
                                    style={themeLayoutDraft === 'cards' ? { boxShadow: `0 0 0 2px ${themeAccentDraft}66` } : undefined}
                                >
                                    {activeProfile.avatarUrl ? (
                                        <img src={activeProfile.avatarUrl} alt="" className="h-full w-full object-cover" />
                                    ) : null}
                                </div>
                                <div className="min-w-0">
                                    <div className="text-xs font-bold truncate">{editDisplayName || activeProfile.displayName}</div>
                                    <div className="text-[10px] truncate" style={{ color: 'var(--fg-muted)' }}>@{activeProfile.handle}</div>
                                </div>
                            </div>
                            <span
                                className="h-7 rounded-full px-3 text-[11px] font-bold inline-flex items-center shrink-0 text-white"
                                style={{ background: themeAccentDraft }}
                            >
                                {themeCtaLabelDraft.trim() || 'Suscribirme'}
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Card 3: Enlace y Redes Sociales (BusinessPublicContactCard standard) */}
            <div className="rounded-(--radius-card) border p-4 sm:p-5 space-y-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                <div>
                    <h3 className="text-sm font-bold flex items-center gap-1.5">
                        <IconWorld size={16} style={{ color: 'var(--accent-ink)' }} /> Tu enlace y redes sociales
                    </h3>
                    <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                        Comparte tu perfil directo y muestra tus redes oficiales sin tener que pegar URLs largas.
                    </p>
                </div>

                {/* Direct Profile Share Link */}
                <div className="rounded-2xl border p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                    <div className="min-w-0 truncate">
                        <span className="text-[11px] font-semibold block" style={{ color: 'var(--fg-muted)' }}>Enlace público de tu perfil</span>
                        <strong className="truncate">/creador/{activeProfile.handle}</strong>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                        <button
                            type="button"
                            onClick={() => {
                                const url = `${window.location.origin}/creador/${activeProfile.handle}`;
                                void navigator.clipboard?.writeText(url);
                                setCopiedProfileLink(true);
                                setTimeout(() => setCopiedProfileLink(false), 1800);
                                onNotice('Enlace de perfil copiado.');
                            }}
                            className="h-8 rounded-(--radius-button) border px-2.5 text-[11px] font-semibold inline-flex items-center gap-1"
                            style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                        >
                            {copiedProfileLink ? <IconCheck size={12} /> : <IconCopy size={12} />}
                            {copiedProfileLink ? 'Copiado' : 'Copiar link'}
                        </button>
                        <Link
                            href={`/creador/${activeProfile.handle}`}
                            className="h-8 rounded-(--radius-button) px-2.5 text-[11px] font-semibold inline-flex items-center gap-1"
                            style={{ background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}
                        >
                            Abrir <IconExternalLink size={12} />
                        </Link>
                        <button
                            type="button"
                            onClick={() => {
                                setFanPreviewKey((k) => k + 1);
                                setFanPreviewOpen(true);
                            }}
                            className="h-8 rounded-(--radius-button) px-2.5 text-[11px] font-semibold inline-flex items-center gap-1"
                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                        >
                            <IconDeviceMobile size={12} /> Ver como fan
                        </button>
                    </div>
                </div>

                {fanPreviewOpen ? (
                    <div
                        className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
                        onClick={() => setFanPreviewOpen(false)}
                    >
                        <div className="flex flex-col items-center gap-3 fans-pop-in" onClick={(e) => e.stopPropagation()}>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-white" style={{ width: 'min(360px, 92vw)' }}>
                                <span className="min-w-0">Vista de visitante</span>
                                <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => setFanPreviewKey((k) => k + 1)}
                                    className="h-7 rounded-full bg-white/15 px-3 hover:bg-white/25"
                                >
                                    Recargar
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setFanPreviewOpen(false)}
                                    className="h-7 rounded-full bg-white px-3 text-black"
                                >
                                    Cerrar
                                </button>
                                </div>
                            </div>
                            <div className="rounded-[2.2rem] border-[6px] border-zinc-800 bg-black shadow-2xl overflow-hidden" style={{ width: 'min(360px, 92vw)', height: 'min(740px, 80vh)' }}>
                                <iframe
                                    key={fanPreviewKey}
                                    src={`/creador/${activeProfile.handle}?asFan=1`}
                                    title="Vista previa de tu página como fan"
                                    className="h-full w-full border-0"
                                />
                            </div>
                            <p className="text-[11px] text-white/70">Guarda tus cambios y pulsa Recargar para verlos aquí.</p>
                        </div>
                    </div>
                ) : null}

                {/* Social Platform Rows (SimpleAgenda Pattern with 1-Column Prefixes & Brand Icons) */}
                <div className="space-y-3 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-bold">Redes sociales y enlaces</span>
                            {linksDirty ? (
                                <span className="rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 px-2 py-0.5 text-[10px] font-bold">
                                    Sin guardar
                                </span>
                            ) : null}
                        </div>
                        <button
                            type="button"
                            disabled={!linksDirty || savingLinks}
                            onClick={() => void handleSaveSocials()}
                            className="h-8 rounded-(--radius-button) px-3.5 text-xs font-semibold disabled:opacity-45 transition"
                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                        >
                            {savingLinks ? 'Guardando…' : linksDirty ? 'Guardar enlaces' : 'Enlaces al día'}
                        </button>
                    </div>

                    <div className="space-y-2.5">
                        {socialLinks.map((link, idx) => {
                            const info = BUSINESS_SOCIAL_PLATFORM_META[link.platform];
                            return (
                                <div key={link.platform} className="flex items-center gap-2 min-w-0">
                                    <div
                                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border"
                                        style={{ borderColor: 'var(--border)', background: 'var(--bg)', color: 'var(--fg-muted)' }}
                                        title={info.label}
                                    >
                                        <SocialPlatformIcon platform={link.platform} size={16} />
                                    </div>
                                    <div
                                        className="flex flex-1 min-w-0 items-center overflow-hidden rounded-xl border"
                                        style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                    >
                                        <span
                                            className="shrink-0 whitespace-nowrap px-2.5 py-2 text-[11px] border-r"
                                            style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)', background: 'var(--surface)' }}
                                        >
                                            {info.shortBase}
                                        </span>
                                        <input
                                            type="text"
                                            value={link.username}
                                            onChange={(e) => setSocialLinks((prev) => prev.map((it, i) => (
                                                i === idx ? { ...it, username: e.target.value } : it
                                            )))}
                                            placeholder={info.placeholder}
                                            className="flex-1 min-w-0 bg-transparent px-2.5 py-2 text-xs outline-none"
                                        />
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setSocialLinks((prev) => prev.filter((_, i) => i !== idx))}
                                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl hover:bg-rose-500/10 text-rose-500"
                                        aria-label={`Quitar ${info.label}`}
                                    >
                                        <IconX size={14} />
                                    </button>
                                </div>
                            );
                        })}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {availablePlatforms.length > 0 ? (
                            <div className="relative" ref={pickerRef}>
                                <button
                                    type="button"
                                    onClick={() => setShowPlatformPicker((v) => !v)}
                                    className="h-9 rounded-(--radius-button) border px-3 text-xs font-semibold inline-flex items-center gap-1.5"
                                    style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                >
                                    Agregar red social <IconChevronDown size={14} style={{ color: 'var(--fg-muted)' }} />
                                </button>
                                {showPlatformPicker ? (
                                    <div
                                        className="absolute left-0 mt-1.5 min-w-[190px] rounded-2xl border p-1.5 shadow-xl z-40"
                                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                    >
                                        {availablePlatforms.map((platform) => {
                                            const info = BUSINESS_SOCIAL_PLATFORM_META[platform];
                                            return (
                                                <button
                                                    key={platform}
                                                    type="button"
                                                    onClick={() => {
                                                        setSocialLinks((prev) => [...prev, { platform, username: '' }]);
                                                        setShowPlatformPicker(false);
                                                    }}
                                                    className="flex h-9 w-full items-center gap-2 rounded-(--radius-button) px-2.5 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5"
                                                >
                                                    <SocialPlatformIcon platform={platform} size={15} style={{ color: 'var(--fg-muted)' }} />
                                                    <span>{info.label}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                ) : null}
                            </div>
                        ) : null}

                        <button
                            type="button"
                            onClick={() => setShowOtherLinkForm((v) => !v)}
                            className="h-9 rounded-(--radius-button) border px-3 text-xs font-semibold inline-flex items-center gap-1"
                            style={{ borderColor: 'var(--border)', background: 'var(--bg)', color: 'var(--fg-muted)' }}
                        >
                            <IconPlus size={13} /> Otro enlace web
                        </button>
                    </div>

                    {showOtherLinkForm ? (
                        <div className="flex flex-wrap gap-2">
                            <input
                                value={otherLabelDraft}
                                onChange={(e) => setOtherLabelDraft(e.target.value)}
                                placeholder="Nombre (ej: Mi tienda)"
                                className="w-36 h-8 rounded-(--radius-button) border px-2.5 text-xs"
                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                            />
                            <input
                                value={otherUrlDraft}
                                onChange={(e) => setOtherUrlDraft(e.target.value)}
                                placeholder="https://..."
                                className="flex-1 min-w-[160px] h-8 rounded-(--radius-button) border px-2.5 text-xs"
                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                            />
                            <button
                                type="button"
                                onClick={() => {
                                    if (!otherLabelDraft.trim() || !otherUrlDraft.trim()) return;
                                    const rawUrl = otherUrlDraft.trim();
                                    const normalizedUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
                                    setOtherLinks((prev) => [...prev, { label: otherLabelDraft.trim(), url: normalizedUrl }]);
                                    setOtherLabelDraft('');
                                    setOtherUrlDraft('');
                                    setShowOtherLinkForm(false);
                                }}
                                className="h-8 rounded-(--radius-button) px-3 text-xs font-semibold"
                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                            >
                                Añadir
                            </button>
                        </div>
                    ) : null}

                    {otherLinks.length > 0 ? (
                        <div className="space-y-1">
                            {otherLinks.map((lnk, idx) => (
                                <div key={`${lnk.url}-${idx}`} className="flex items-center justify-between text-xs p-2 rounded-xl" style={{ background: 'var(--bg)' }}>
                                    <span className="truncate"><strong>{lnk.label}</strong> · {lnk.url}</span>
                                    <button
                                        type="button"
                                        onClick={() => setOtherLinks((prev) => prev.filter((_, i) => i !== idx))}
                                        className="text-rose-500 p-1"
                                        aria-label="Eliminar enlace"
                                    >
                                        <IconTrash size={13} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    ) : null}
                </div>
            </div>

            {/* Card 4: Dominio propio (AgendaCustomDomainCard pattern with CNAME check) */}
            <div className="rounded-(--radius-card) border p-4 sm:p-5 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                {!canUseCustomDomain ? (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-sm font-bold">Dominio propio</h3>
                                <span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: 'var(--accent-soft)', color: 'var(--accent-ink)' }}>
                                    Creador / Estudio
                                </span>
                            </div>
                            <p className="mt-0.5 text-xs" style={{ color: 'var(--fg-muted)' }}>
                                Conecta tu propia URL (ej. <strong style={{ color: 'var(--fg)' }}>exclusivo.tudominio.cl</strong>) con certificado SSL automático.
                            </p>
                        </div>
                        <Link
                            href="/cuenta?tab=plan"
                            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-(--radius-button) px-3.5 text-xs font-semibold"
                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                        >
                            Mejorar plan <IconArrowRight size={14} />
                        </Link>
                    </div>
                ) : (
                    <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-sm font-bold">Dominio propio</h3>
                                <span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: 'var(--accent-soft)', color: 'var(--accent-ink)' }}>
                                    Creador / Estudio
                                </span>
                            </div>
                            {isDomainVerified ? (
                                <span className="rounded-full bg-emerald-500/15 text-emerald-500 px-2.5 py-0.5 text-[11px] font-bold">
                                    Activo
                                </span>
                            ) : savedDomain ? (
                                <span className="rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 px-2.5 py-0.5 text-[11px] font-bold">
                                    Pendiente DNS
                                </span>
                            ) : null}
                        </div>

                        {domainFeedback ? (
                            <div
                                className="rounded-xl border px-3 py-2 text-xs font-medium"
                                style={{
                                    borderColor: domainFeedback.tone === 'error' ? 'rgba(244,63,94,0.4)' : 'rgba(16,185,129,0.4)',
                                    background: domainFeedback.tone === 'error' ? 'rgba(244,63,94,0.08)' : 'rgba(16,185,129,0.08)',
                                    color: domainFeedback.tone === 'error' ? '#e11d48' : '#059669',
                                }}
                            >
                                {domainFeedback.text}
                            </div>
                        ) : null}

                        {isDomainVerified && !editingDomain ? (
                            <>
                                <div className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                    <span className="min-w-0 truncate text-xs sm:text-sm font-semibold">
                                        https://{savedDomain}
                                    </span>
                                    <a
                                        href={`https://${savedDomain}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-(--radius-button) px-2.5 text-xs font-semibold"
                                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                    >
                                        Abrir <IconExternalLink size={13} />
                                    </a>
                                </div>
                                <div className="flex flex-wrap items-center gap-4 text-xs">
                                    <button
                                        type="button"
                                        onClick={() => setEditingDomain(true)}
                                        className="inline-flex items-center gap-1 font-semibold hover:underline"
                                        style={{ color: 'var(--fg-muted)' }}
                                    >
                                        <IconEdit size={13} /> Cambiar dominio
                                    </button>
                                    <button
                                        type="button"
                                        disabled={removingDomain}
                                        onClick={() => void handleRemoveDomain()}
                                        className="inline-flex items-center gap-1 font-semibold text-rose-500 hover:underline"
                                    >
                                        <IconTrash size={13} /> Quitar
                                    </button>
                                </div>
                            </>
                        ) : (
                            <>
                                <div className="space-y-1.5">
                                    <form onSubmit={handleSaveDomain} className="flex flex-col gap-2 sm:flex-row sm:items-center">
                                        <input
                                            type="text"
                                            value={domainInput}
                                            onChange={(e) => setDomainInput(e.target.value)}
                                            placeholder="exclusivo.tudominio.cl"
                                            className="h-10 min-w-0 flex-1 rounded-(--radius-button) border px-3 text-xs sm:text-sm outline-none"
                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                        />
                                        <button
                                            type="submit"
                                            disabled={savingDomain || !domainInput.trim()}
                                            className="h-10 rounded-(--radius-button) px-4 text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                        >
                                            {savingDomain ? <IconLoader2 size={14} className="animate-spin" /> : null}
                                            {savedDomain ? 'Actualizar' : 'Guardar'}
                                        </button>
                                    </form>
                                    {!savedDomain ? (
                                        <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                            Recomendado: usa un subdominio como <strong style={{ color: 'var(--fg)' }}>exclusivo.tudominio.cl</strong> para no afectar tu correo ni tu web actual.
                                        </p>
                                    ) : null}
                                </div>

                                {dnsSetup ? (
                                    <div className="space-y-2 rounded-2xl border px-3 py-2.5 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                                <span className="rounded px-1.5 py-0.5 font-mono font-bold" style={{ background: 'var(--surface)' }}>
                                                    {dnsSetup.recordType}
                                                </span>
                                                <span className="font-mono font-bold">{dnsSetup.hostLabel}</span>
                                                <span aria-hidden="true" style={{ color: 'var(--fg-muted)' }}>→</span>
                                                <span className="truncate font-mono font-bold">{dnsSetup.value}</span>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        void navigator.clipboard?.writeText(dnsSetup.value);
                                                        setCopiedDnsTarget(true);
                                                        setTimeout(() => setCopiedDnsTarget(false), 1800);
                                                    }}
                                                    className="inline-flex h-6 w-6 items-center justify-center rounded border"
                                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                    aria-label="Copiar destino DNS"
                                                >
                                                    {copiedDnsTarget ? <IconCheck size={12} /> : <IconCopy size={12} />}
                                                </button>
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                <button
                                                    type="button"
                                                    disabled={verifyingDomain}
                                                    onClick={() => void handleVerifyDomainDns()}
                                                    className="h-8 rounded-(--radius-button) border px-3 text-[11px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                                >
                                                    {verifyingDomain ? <IconLoader2 size={13} className="animate-spin" /> : <IconRefresh size={13} />}
                                                    Verificar DNS
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={removingDomain}
                                                    onClick={() => void handleRemoveDomain()}
                                                    className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-rose-500 hover:bg-rose-500/10"
                                                    aria-label="Quitar dominio"
                                                    title="Quitar dominio"
                                                >
                                                    <IconTrash size={14} />
                                                </button>
                                            </div>
                                        </div>
                                        <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                            Copia este registro en tu proveedor de dominio y pulsa Verificar DNS (tarda 5–30 min).
                                        </p>
                                    </div>
                                ) : null}
                            </>
                        )}
                    </div>
                )}
            </div>

            {hasUnsavedChanges ? (
                <div
                    className="sticky bottom-3 z-30 rounded-2xl border px-4 py-2.5 shadow-lg backdrop-blur-md flex flex-wrap items-center justify-between gap-2 text-xs"
                    style={{ borderColor: 'var(--accent)', background: 'var(--surface)' }}
                >
                    <span className="font-semibold">
                        Tienes cambios sin guardar en {[
                            profileDirty ? 'identidad' : null,
                            themeDirty ? 'estilo visual' : null,
                            linksDirty ? 'redes/enlaces' : null,
                        ].filter(Boolean).join(', ')}.
                    </span>
                    <button
                        type="button"
                        disabled={savingAll}
                        onClick={() => void handleSaveAll()}
                        className="h-8 rounded-(--radius-button) px-4 text-xs font-semibold inline-flex items-center gap-1.5"
                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    >
                        {savingAll ? <IconLoader2 size={13} className="animate-spin" /> : <IconCheck size={13} />}
                        {savingAll ? 'Guardando…' : 'Guardar todo'}
                    </button>
                </div>
            ) : null}
        </div>
    );
}
