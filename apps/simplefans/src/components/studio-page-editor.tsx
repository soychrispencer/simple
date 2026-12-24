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
import { IconWorld, IconX } from '@tabler/icons-react';
import { BrandIcon } from '@simple/ui/brand';
import { SimpleMenu } from '@simple/ui/layout';
import { PanelField, PanelSwitch, useEscapeClose } from '@simple/ui/panel';
import { CATEGORIES } from '@/lib/categories';
import { fansFetch } from '@/lib/fans-api';
import { CreatorAvatar } from '@/components/fans-ui';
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

function readProfileForm(profile: any) {
    const theme = profile.linkInBioTheme;
    return {
        displayName: (profile.displayName ?? '') as string,
        headline: (profile.headline ?? '') as string,
        bio: (profile.bio ?? '') as string,
        category: profile.category ?? 'lifestyle',
        aiAssistant: Boolean(profile.aiAssistantEnabled),
        accent: (theme?.accentColor || '#111111') as string,
        layout: theme?.layoutStyle ?? 'editorial',
        ctaLabel: (theme?.ctaLabel || '') as string,
        domain: (profile.customDomain || '') as string,
        ...splitExternalLinks(theme?.externalLinks ?? []),
    };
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

    // Profile identity
    const [editDisplayName, setEditDisplayName] = useState(activeProfile.displayName ?? '');
    const [editHeadline, setEditHeadline] = useState(activeProfile.headline ?? '');
    const [editBio, setEditBio] = useState(activeProfile.bio ?? '');
    const [editCategory, setEditCategory] = useState(activeProfile.category ?? 'lifestyle');
    const [editAiAssistant, setEditAiAssistant] = useState(Boolean(activeProfile.aiAssistantEnabled));
    // Vista "como te ven tus fans": la página pública en un marco de celular, sin salir del editor.
    const [fanPreviewOpen, setFanPreviewOpen] = useState(false);
    useEscapeClose(fanPreviewOpen, () => setFanPreviewOpen(false));
    const [fanPreviewKey, setFanPreviewKey] = useState(0);
    const [uploadingMediaKind, setUploadingMediaKind] = useState<'avatar' | 'cover' | null>(null);
    const [dragOverKind, setDragOverKind] = useState<'avatar' | 'cover' | null>(null);
    const [savingAll, setSavingAll] = useState(false);

    // Visual theme
    const [themeAccentDraft, setThemeAccentDraft] = useState(activeProfile.linkInBioTheme?.accentColor || '#111111');
    const [themeLayoutDraft, setThemeLayoutDraft] = useState<'editorial' | 'cards' | 'minimal'>(activeProfile.linkInBioTheme?.layoutStyle ?? 'editorial');
    const [themeCtaLabelDraft, setThemeCtaLabelDraft] = useState(activeProfile.linkInBioTheme?.ctaLabel || '');

    // Socials & External Links
    const [socialLinks, setSocialLinks] = useState<BusinessSocialLink[]>(() =>
        splitExternalLinks(activeProfile.linkInBioTheme?.externalLinks ?? []).socials,
    );
    const [otherLinks, setOtherLinks] = useState<Array<{ label: string; url: string }>>(() =>
        splitExternalLinks(activeProfile.linkInBioTheme?.externalLinks ?? []).otherLinks,
    );
    const [showOtherLinkForm, setShowOtherLinkForm] = useState(false);
    const [otherLabelDraft, setOtherLabelDraft] = useState('');
    const [otherUrlDraft, setOtherUrlDraft] = useState('');

    // Custom domain (AgendaCustomDomainCard style)
    const [domainInput, setDomainInput] = useState(activeProfile.customDomain || '');
    const [editingDomain, setEditingDomain] = useState(!activeProfile.customDomainVerified);
    const [savingDomain, setSavingDomain] = useState(false);
    const [verifyingDomain, setVerifyingDomain] = useState(false);
    const [removingDomain, setRemovingDomain] = useState(false);
    const [copiedDnsTarget, setCopiedDnsTarget] = useState(false);
    const [domainFeedback, setDomainFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

    // Al recargar los datos, lo que se está escribiendo no se pierde: solo se actualiza lo que no se tocó.
    const loadedProfileRef = useRef<any>(null);
    useEffect(() => {
        const previous = loadedProfileRef.current?.id === activeProfile.id ? readProfileForm(loadedProfileRef.current) : null;
        const next = readProfileForm(activeProfile);
        loadedProfileRef.current = activeProfile;
        const sync = <T,>(before: T | undefined, after: T) => (current: T) => (previous && JSON.stringify(current) !== JSON.stringify(before) ? current : after);
        setEditDisplayName(sync(previous?.displayName, next.displayName));
        setEditHeadline(sync(previous?.headline, next.headline));
        setEditBio(sync(previous?.bio, next.bio));
        setEditCategory(sync(previous?.category, next.category));
        setEditAiAssistant(sync(previous?.aiAssistant, next.aiAssistant));
        setThemeAccentDraft(sync(previous?.accent, next.accent));
        setThemeLayoutDraft(sync(previous?.layout, next.layout));
        setThemeCtaLabelDraft(sync(previous?.ctaLabel, next.ctaLabel));
        setSocialLinks(sync(previous?.socials, next.socials));
        setOtherLinks(sync(previous?.otherLinks, next.otherLinks));
        setDomainInput(sync(previous?.domain, next.domain));
        setEditingDomain(!activeProfile.customDomainVerified);
    }, [activeProfile]);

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
            const msg = data?.error || 'No pudimos subir la imagen.';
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
            onNotice('Elige una imagen.');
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

    async function handleSaveDomain(e: React.FormEvent) {
        e.preventDefault();
        const cleaned = domainInput.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
        if (!cleaned || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(cleaned)) {
            setDomainFeedback({ tone: 'error', text: 'Escribe un dominio completo, como fans.tunombre.com.' });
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
        setDomainFeedback({ tone: 'success', text: 'Guardado. Falta agregar el registro donde compraste el dominio.' });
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
            setDomainFeedback({ tone: 'error', text: res.error || 'Todavía no lo vemos. Prueba de nuevo en unos minutos.' });
            return;
        }
        setEditingDomain(false);
        setDomainFeedback({ tone: 'success', text: 'Listo, tu dominio ya funciona.' });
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
        setDomainFeedback({ tone: 'success', text: 'Quitamos el dominio.' });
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
        onNotice(res.ok ? 'Guardado. Tu página ya está al día.' : (res.error || 'No pudimos guardar los cambios.'));
        if (res.ok) {
            // Lo guardado manda: se toma tal como quedó en el servidor.
            loadedProfileRef.current = null;
            onRefresh();
        }
    }

    const dropProps = (kind: 'avatar' | 'cover') => ({
        onDragOver: (e: React.DragEvent) => {
            e.preventDefault();
            setDragOverKind(kind);
        },
        onDragLeave: () => setDragOverKind(null),
        onDrop: (e: React.DragEvent) => {
            e.preventDefault();
            setDragOverKind(null);
            const file = e.dataTransfer.files?.[0];
            if (file) void handleDropProfileMedia(kind, file);
        },
    });

    return (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
            <AvatarUpload
                ref={avatarUploadRef}
                hideTrigger
                currentUrl={activeProfile.avatarUrl ?? null}
                config={{ maxSize: RAW_IMAGE_MAX_SIZE_KB, maxWidth: 512, maxHeight: 512, aspectRatio: 1, circular: true, shape: 'circle', onUpload: (file, cropped) => uploadCroppedProfileMedia('avatar', file, cropped) }}
                onError={onNotice}
            />
            <AvatarUpload
                ref={coverUploadRef}
                hideTrigger
                currentUrl={activeProfile.coverUrl ?? null}
                config={{ maxSize: RAW_IMAGE_MAX_SIZE_KB, maxWidth: 1600, maxHeight: 900, aspectRatio: 16 / 9, circular: false, shape: 'card', onUpload: (file, cropped) => uploadCroppedProfileMedia('cover', file, cropped) }}
                onError={onNotice}
            />

            <section className="simple-card overflow-hidden">
                <button type="button" disabled={Boolean(uploadingMediaKind)} onClick={() => coverUploadRef.current?.openPicker()} aria-label={activeProfile.coverUrl ? 'Cambiar la portada' : 'Subir una portada'} {...dropProps('cover')} className={`grid h-40 w-full place-items-center overflow-hidden bg-(--bg-subtle) lg:h-64 ${dragOverKind === 'cover' ? 'opacity-60' : ''}`}>
                    {activeProfile.coverUrl ? <img src={activeProfile.coverUrl} alt="" className="size-full object-cover" /> : <BrandIcon appId="simplefans" size="xl" variant="ghost" />}
                </button>
                <div className="grid gap-5 p-5 lg:p-6">
                    <div className="flex flex-wrap items-center gap-4">
                        <button type="button" disabled={Boolean(uploadingMediaKind)} onClick={() => avatarUploadRef.current?.openPicker()} aria-label={activeProfile.avatarUrl ? 'Cambiar tu foto' : 'Subir tu foto'} {...dropProps('avatar')} className={`rounded-full ${dragOverKind === 'avatar' ? 'opacity-60' : ''}`}>
                            <CreatorAvatar src={activeProfile.avatarUrl} name={activeProfile.displayName} size="xl" />
                        </button>
                        <div className="flex min-w-0 flex-1 flex-wrap gap-2">
                            <button type="button" disabled={Boolean(uploadingMediaKind)} onClick={() => avatarUploadRef.current?.openPicker()} className="simple-chip simple-chip--soft">{uploadingMediaKind === 'avatar' ? 'Subiendo…' : activeProfile.avatarUrl ? 'Cambiar foto' : 'Subir foto'}</button>
                            <button type="button" disabled={Boolean(uploadingMediaKind)} onClick={() => coverUploadRef.current?.openPicker()} className="simple-chip simple-chip--soft">{uploadingMediaKind === 'cover' ? 'Subiendo…' : activeProfile.coverUrl ? 'Cambiar portada' : 'Subir portada'}</button>
                            {activeProfile.avatarUrl || activeProfile.coverUrl ? (
                                <SimpleMenu
                                    label="Más opciones de tus fotos"
                                    disabled={Boolean(uploadingMediaKind)}
                                    items={[
                                        Boolean(activeProfile.avatarUrl) && { label: 'Quitar foto', onSelect: () => void handleRemoveProfileMedia('avatar') },
                                        Boolean(activeProfile.coverUrl) && { label: 'Quitar portada', onSelect: () => void handleRemoveProfileMedia('cover') },
                                    ]}
                                />
                            ) : null}
                        </div>
                    </div>
                    <div className="grid gap-5 lg:grid-cols-2">
                        <PanelField label="Nombre"><input value={editDisplayName} onChange={(e) => setEditDisplayName(e.target.value)} className="form-input" /></PanelField>
                        <PanelField label="Tema">
                            <select value={editCategory} onChange={(e) => setEditCategory(e.target.value)} className="form-select">
                                {CATEGORIES.filter((item) => item.id !== 'all').map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                                <option value="lifestyle">Día a día</option>
                            </select>
                        </PanelField>
                    </div>
                    <PanelField label="De qué se trata"><input value={editHeadline} onChange={(e) => setEditHeadline(e.target.value)} placeholder="Una frase corta" className="form-input" /></PanelField>
                    <PanelField label="Sobre ti"><textarea rows={4} value={editBio} onChange={(e) => setEditBio(e.target.value)} placeholder="Qué van a encontrar tus fans" className="form-textarea" /></PanelField>
                    <div className="flex items-center justify-between gap-4">
                        <span><span className="block font-semibold">Responder mensajes con IA</span><span className="block text-sm text-(--fg-muted)">Contesta por ti y avisa que es una IA.</span></span>
                        <PanelSwitch checked={editAiAssistant} onChange={setEditAiAssistant} ariaLabel="Responder mensajes con IA" />
                    </div>
                </div>
            </section>

            <section className="simple-card grid gap-5 p-5 lg:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="type-section-title">Cómo se ve</h2>
                    <button type="button" onClick={() => { setFanPreviewKey((key) => key + 1); setFanPreviewOpen(true); }} className="simple-chip simple-chip--soft">Verla como un fan</button>
                </div>
                <div className="grid gap-3">
                    <p className="font-semibold">Tus publicaciones</p>
                    <div className="flex flex-wrap gap-2">
                        {([['editorial', 'Una bajo otra'], ['cards', 'En cuadrícula'], ['minimal', 'Con tus enlaces primero']] as const).map(([id, label]) => <button key={id} type="button" aria-pressed={themeLayoutDraft === id} onClick={() => setThemeLayoutDraft(id)} className="simple-chip simple-chip--soft">{label}</button>)}
                    </div>
                </div>
                <div className="grid gap-5 lg:grid-cols-2">
                    <PanelField label="Texto del botón principal"><input value={themeCtaLabelDraft} onChange={(e) => setThemeCtaLabelDraft(e.target.value)} placeholder="Suscribirme" className="form-input" /></PanelField>
                    <PanelField label="Color de tus destacados"><input type="color" value={themeAccentDraft} onChange={(e) => setThemeAccentDraft(e.target.value)} className="form-input cursor-pointer" /></PanelField>
                </div>
            </section>

            <section className="simple-card grid grid-cols-[minmax(0,1fr)] gap-5 p-5 lg:p-6">
                <h2 className="type-section-title">Tus redes y enlaces</h2>
                {socialLinks.map((link, idx) => {
                    const info = BUSINESS_SOCIAL_PLATFORM_META[link.platform];
                    return (
                        <div key={link.platform} className="flex items-center gap-3">
                            <SocialPlatformIcon platform={link.platform} size={24} className="shrink-0" />
                            <input value={link.username} onChange={(e) => setSocialLinks((prev) => prev.map((it, i) => (i === idx ? { ...it, username: e.target.value } : it)))} aria-label={`Tu usuario de ${info.label}`} placeholder={`Tu usuario de ${info.label}`} className="form-input min-w-0 flex-1" />
                            <button type="button" onClick={() => setSocialLinks((prev) => prev.filter((_, i) => i !== idx))} className="simple-round simple-round--muted shrink-0" aria-label={`Quitar ${info.label}`}><IconX size={20} /></button>
                        </div>
                    );
                })}
                {otherLinks.map((link, idx) => (
                    <div key={`${link.url}-${idx}`} className="flex items-center gap-3">
                        <IconWorld size={24} className="shrink-0" aria-hidden />
                        <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{link.label}</span><span className="block truncate text-sm text-(--fg-muted)">{link.url}</span></span>
                        <button type="button" onClick={() => setOtherLinks((prev) => prev.filter((_, i) => i !== idx))} className="simple-round simple-round--muted shrink-0" aria-label={`Quitar ${link.label}`}><IconX size={20} /></button>
                    </div>
                ))}
                {showOtherLinkForm ? (
                    <form
                        className="animate-slide-down grid gap-3 sm:grid-cols-[1fr_2fr_auto]"
                        onSubmit={(e) => {
                            e.preventDefault();
                            const rawUrl = otherUrlDraft.trim();
                            if (!otherLabelDraft.trim() || !rawUrl) return;
                            setOtherLinks((prev) => [...prev, { label: otherLabelDraft.trim(), url: /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}` }]);
                            setOtherLabelDraft('');
                            setOtherUrlDraft('');
                            setShowOtherLinkForm(false);
                        }}
                    >
                        <input required value={otherLabelDraft} onChange={(e) => setOtherLabelDraft(e.target.value)} aria-label="Nombre del enlace" placeholder="Mi tienda" className="form-input" />
                        <input required value={otherUrlDraft} onChange={(e) => setOtherUrlDraft(e.target.value)} aria-label="Dirección del enlace" placeholder="mitienda.com" className="form-input" />
                        <button type="submit" className="simple-chip simple-chip--ink">Agregar</button>
                    </form>
                ) : null}
                <div className="flex flex-wrap gap-2">
                    {availablePlatforms.length > 0 ? (
                        <select
                            aria-label="Agregar una red"
                            value=""
                            onChange={(e) => {
                                const platform = e.target.value as BusinessSocialPlatform;
                                if (platform) setSocialLinks((prev) => [...prev, { platform, username: '' }]);
                            }}
                            className="form-select w-auto!"
                        >
                            <option value="">Agregar una red</option>
                            {availablePlatforms.map((platform) => <option key={platform} value={platform}>{BUSINESS_SOCIAL_PLATFORM_META[platform].label}</option>)}
                        </select>
                    ) : null}
                    {showOtherLinkForm ? null : <button type="button" onClick={() => setShowOtherLinkForm(true)} className="simple-chip simple-chip--soft">Otro enlace</button>}
                </div>
            </section>

            <section className="simple-card grid grid-cols-[minmax(0,1fr)] gap-4 p-5 lg:p-6">
                <div>
                    <h2 className="type-section-title">Tu propia dirección</h2>
                    <p className="mt-1 text-(--fg-muted)">{isDomainVerified ? 'Tus fans ya te encuentran aquí.' : 'Usa un dominio tuyo, como fans.tunombre.com.'}</p>
                </div>
                {domainFeedback ? <p className={`simple-notice ${domainFeedback.tone === 'error' ? 'simple-notice--error' : 'bg-(--bg-subtle)!'}`} role="status">{domainFeedback.text}</p> : null}
                {!canUseCustomDomain ? <Link href="/cuenta?tab=plan" className="simple-chip simple-chip--soft justify-self-start">Ver planes que lo incluyen</Link> : isDomainVerified && !editingDomain ? (
                    <div className="flex flex-wrap items-center gap-2">
                        <a href={`https://${savedDomain}`} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 basis-48 truncate text-lg font-semibold">{savedDomain}</a>
                        <button type="button" onClick={() => setEditingDomain(true)} className="simple-chip simple-chip--soft">Cambiar</button>
                        <button type="button" disabled={removingDomain} onClick={() => void handleRemoveDomain()} className="simple-chip simple-chip--soft">Quitar</button>
                    </div>
                ) : (
                    <>
                        <form onSubmit={handleSaveDomain} className="flex flex-wrap gap-2">
                            <input value={domainInput} onChange={(e) => setDomainInput(e.target.value)} aria-label="Tu dominio" placeholder="fans.tunombre.com" className="form-input min-w-0 flex-1 basis-56" />
                            <button type="submit" disabled={savingDomain || !domainInput.trim()} className="simple-chip simple-chip--ink">{savingDomain ? 'Guardando…' : 'Guardar'}</button>
                        </form>
                        {dnsSetup ? (
                            <div className="grid gap-4 rounded-[1.25rem] bg-(--bg-subtle) p-5">
                                <p>Donde compraste tu dominio, agrega un registro con estos datos. Puede tardar unos minutos en funcionar.</p>
                                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2">
                                    <dt className="text-(--fg-muted)">Tipo</dt><dd className="font-semibold">{dnsSetup.recordType}</dd>
                                    <dt className="text-(--fg-muted)">Nombre</dt><dd className="truncate font-semibold">{dnsSetup.hostLabel}</dd>
                                    <dt className="text-(--fg-muted)">Valor</dt><dd className="truncate font-semibold">{dnsSetup.value}</dd>
                                </dl>
                                <div className="flex flex-wrap gap-2">
                                    <button type="button" disabled={verifyingDomain} onClick={() => void handleVerifyDomainDns()} className="simple-chip simple-chip--ink">{verifyingDomain ? 'Revisando…' : 'Ya lo agregué'}</button>
                                    <button type="button" onClick={() => { void navigator.clipboard?.writeText(dnsSetup.value); setCopiedDnsTarget(true); setTimeout(() => setCopiedDnsTarget(false), 1800); }} className="simple-chip bg-(--surface)!">{copiedDnsTarget ? 'Copiado' : 'Copiar valor'}</button>
                                    <button type="button" disabled={removingDomain} onClick={() => void handleRemoveDomain()} className="simple-chip bg-(--surface)!">Quitar</button>
                                </div>
                            </div>
                        ) : null}
                    </>
                )}
            </section>

            {hasUnsavedChanges ? (
                <div className="simple-card simple-card--ink animate-slide-down sticky bottom-28 z-30 flex items-center justify-between gap-4 py-2 pr-2 pl-5 lg:bottom-6">
                    <span>Tienes cambios sin guardar</span>
                    <button type="button" disabled={savingAll || !editDisplayName.trim()} onClick={() => void handleSaveAll()} className="simple-card__button">{savingAll ? 'Guardando…' : 'Guardar'}</button>
                </div>
            ) : null}

            {fanPreviewOpen ? (
                <div role="dialog" aria-modal="true" aria-label="Tu página como la ve un fan" className="modal-overlay modal-overlay--media fixed inset-0 z-[80] grid place-items-center p-4" onClick={() => setFanPreviewOpen(false)}>
                    <div className="animate-scale-in grid w-full max-w-90 gap-3" onClick={(e) => e.stopPropagation()}>
                        <button type="button" onClick={() => setFanPreviewOpen(false)} className="simple-chip simple-chip--ink justify-self-end">Cerrar</button>
                        <iframe key={fanPreviewKey} src={`/creador/${activeProfile.handle}?asFan=1`} title="Tu página como la ve un fan" className="h-[min(46rem,78dvh)] w-full rounded-[2.25rem] border-0 bg-(--bg)" />
                        {hasUnsavedChanges ? <p className="text-center text-white">Guarda para ver tus últimos cambios.</p> : null}
                    </div>
                </div>
            ) : null}
        </div>
    );
}
