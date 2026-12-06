'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import {
    IconCamera,
    IconChevronDown,
    IconPhoto,
    IconPlus,
    IconSparkles,
    IconStarFilled,
    IconTrash,
} from '@tabler/icons-react';
import { AvatarUpload, type AvatarUploadHandle } from '@simple/ui';
import { BusinessPublicContactCard, PanelNotice, PanelSortableList, PanelSwitch } from '@simple/ui/panel';
import {
    normalizeOperatorSiteSectionOrder,
    OPERATOR_SITE_LANDING_MAX_FAQS,
    OPERATOR_SITE_LANDING_SECTIONS,
    RAW_IMAGE_MAX_SIZE_KB,
    resolveAppMediaUrl,
    type OperatorSiteLandingAppearance,
    type OperatorSiteLandingBrief,
    type OperatorSiteLandingContent,
    type OperatorSiteLandingGenerationTarget,
    type OperatorSiteLandingSection,
    type OperatorSiteLandingTone,
} from '@simple/utils';
import { AgendaCredentialsCard, AgendaGalleryCard } from '@/components/panel/agenda-site-extras-editor';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { buildSocialPayload, loadSocialLinksFromProfile, type SocialLink } from '@/lib/agenda-mi-negocio-social';
import { uploadAvatar, type AgendaProfile, type NpsResponseRow } from '@/lib/agenda-api';
import { reviewStars, type AgendaPageProfileDraft } from '@/lib/agenda-page-draft';
import {
    actionClassName,
    AiButton,
    EditorBlock,
    fieldClassName,
    ProBadge,
    ProLockedBlock,
    TextField,
} from './page-editor-ui';

const TONES: Array<{ value: OperatorSiteLandingTone; label: string }> = [
    { value: 'profesional', label: 'Profesional' },
    { value: 'cercano', label: 'Cercano' },
    { value: 'sereno', label: 'Sereno' },
    { value: 'premium', label: 'Premium' },
    { value: 'dinamico', label: 'Dinámico' },
];

const SECTION_LABELS: Record<OperatorSiteLandingSection, string> = {
    gallery: 'Fotos',
    about: 'Sobre mí y trayectoria',
    highlights: 'Puntos destacados',
    reviews: 'Reseñas',
    location: 'Ubicación y horarios',
    faq: 'Preguntas frecuentes',
    contact: 'Contacto y redes',
};

export type AgendaPageAi = {
    run: (target: OperatorSiteLandingGenerationTarget) => void;
    busy: OperatorSiteLandingGenerationTarget | null;
    error: { target: OperatorSiteLandingGenerationTarget; message: string } | null;
    /** Motivo por el que aún no se puede usar (falta servicio, nombre…). */
    blockedReason: string | null;
};

export type AgendaPageContentTabProps = {
    profile: AgendaProfile;
    isPro: boolean;
    draft: AgendaPageProfileDraft;
    onDraftChange: (patch: Partial<AgendaPageProfileDraft>) => void;
    content: OperatorSiteLandingContent;
    onContentChange: <K extends keyof OperatorSiteLandingContent>(field: K, value: OperatorSiteLandingContent[K]) => void;
    appearance: OperatorSiteLandingAppearance;
    onAppearanceChange: <K extends keyof OperatorSiteLandingAppearance>(field: K, value: OperatorSiteLandingAppearance[K]) => void;
    brief: OperatorSiteLandingBrief;
    onBriefChange: (brief: OperatorSiteLandingBrief) => void;
    ai: AgendaPageAi;
    npsRows: NpsResponseRow[] | null;
    reviewBusy: string | null;
    onToggleReview: (id: string, isPublic: boolean) => void;
    onFocusSection: (sectionId: string) => void;
    place: { servesOnline: boolean; servesPresential: boolean; locations: number; hasSchedule: boolean };
    disabled?: boolean;
};

export function AgendaPageContentTab(props: AgendaPageContentTabProps) {
    const {
        profile, isPro, draft, onDraftChange, content, onContentChange, appearance, onAppearanceChange,
        brief, onBriefChange, ai, npsRows, reviewBusy, onToggleReview, onFocusSection, place, disabled,
    } = props;
    const vocab = useAgendaVocab();
    const avatarRef = useRef<AvatarUploadHandle>(null);
    const coverRef = useRef<AvatarUploadHandle>(null);
    const [uploading, setUploading] = useState(false);
    const [uploadError, setUploadError] = useState('');
    const [socialLinks, setSocialLinks] = useState<SocialLink[]>(() => loadSocialLinksFromProfile(draft as unknown as Record<string, unknown>));
    const [confirmAll, setConfirmAll] = useState(false);

    const avatarSrc = resolveAppMediaUrl(draft.avatarUrl);
    const coverSrc = resolveAppMediaUrl(appearance.coverUrl);
    const aboutValue = content.aboutText || draft.bio || '';
    const hasSomeCopy = Boolean(content.heroHeadline || content.heroSubheadline || content.highlights.length || aboutValue);
    const sectionOrder = normalizeOperatorSiteSectionOrder(content.sectionOrder) ?? [...OPERATOR_SITE_LANDING_SECTIONS];
    const faqs = content.faqs ?? [];
    const aiDisabled = Boolean(ai.blockedReason) || Boolean(ai.busy) || disabled;
    const aiError = (target: OperatorSiteLandingGenerationTarget) => (ai.error?.target === target ? ai.error.message : null);

    async function upload(file: File, cropped: Blob, purpose: 'logo' | 'cover') {
        setUploading(true);
        setUploadError('');
        try {
            const uploadFile = cropped === file ? file : new File([cropped], `${purpose}.webp`, { type: 'image/webp' });
            const result = await uploadAvatar(uploadFile, purpose);
            if (!result.ok || !result.url) throw new Error(result.error ?? 'No se pudo subir la imagen.');
            return { url: result.url };
        } finally {
            setUploading(false);
        }
    }

    function updateFaq(index: number, patch: Partial<{ question: string; answer: string }>) {
        onContentChange('faqs', faqs.map((item, i) => (i === index ? { ...item, ...patch } : item)));
    }

    const reviewRows = (npsRows ?? []).filter((row) => row.submittedAt).slice(0, 30);

    return (
        <div className="space-y-5">
            {/* IA: arma todo de una vez o ajusta lo que la guía */}
            {isPro ? (
                <div className="space-y-3 rounded-2xl border border-(--accent-border) bg-(--accent-subtle)/50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                            <p className="flex items-center gap-1.5 text-sm font-semibold text-fg">
                                <IconSparkles size={16} className="text-accent-ink" aria-hidden />
                                {hasSomeCopy ? 'Textos con IA' : 'Arma tu página con IA'}
                            </p>
                            <p className="mt-0.5 text-xs text-fg-muted">
                                {hasSomeCopy
                                    ? 'Usa «Proponer con IA» junto a cada texto. Revisa siempre la propuesta antes de publicar.'
                                    : 'Escribimos la portada, tu presentación y los puntos destacados a partir de tu rubro y servicios.'}
                            </p>
                        </div>
                        <button
                            type="button"
                            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-(--accent) px-4 text-xs font-semibold text-(--accent-contrast) transition hover:opacity-90 disabled:opacity-50"
                            disabled={aiDisabled}
                            onClick={() => (hasSomeCopy ? setConfirmAll(true) : ai.run('all'))}
                        >
                            <IconSparkles size={15} aria-hidden />
                            {ai.busy === 'all' ? 'Escribiendo…' : hasSomeCopy ? 'Rehacer todo' : 'Armar mi página'}
                        </button>
                    </div>
                    {ai.blockedReason ? <p className="text-xs text-fg-muted">{ai.blockedReason}</p> : null}
                    {confirmAll ? (
                        <div className="space-y-2 rounded-xl border border-(--border) bg-(--surface) p-3 text-xs text-fg-secondary">
                            <p>Reemplazaremos la portada, tu presentación y los puntos destacados. Lo publicado no cambia hasta que publiques.</p>
                            <div className="flex flex-wrap gap-2">
                                <button type="button" className={actionClassName} disabled={aiDisabled} onClick={() => { setConfirmAll(false); ai.run('all'); }}>Reemplazar</button>
                                <button type="button" className={actionClassName} onClick={() => setConfirmAll(false)}>Cancelar</button>
                            </div>
                        </div>
                    ) : null}
                    {aiError('all') ? <PanelNotice tone="error">{aiError('all')}</PanelNotice> : null}
                    <details className="group rounded-xl border border-(--border) bg-(--surface)">
                        <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-3 px-3.5 text-xs font-semibold text-fg">
                            Cuéntale más a la IA (opcional)
                            <IconChevronDown size={15} aria-hidden className="shrink-0 transition-transform group-open:rotate-180" />
                        </summary>
                        <div className="space-y-3 border-t border-(--border) p-3.5">
                            <TextField label={`A quién atiendes`} value={brief.audience} onChange={(value) => onBriefChange({ ...brief, audience: value })} maxLength={500} rows={2} placeholder="Ej. Adultos jóvenes con estrés laboral o ansiedad" />
                            <TextField label="Qué distingue tu atención" value={brief.differentiators} onChange={(value) => onBriefChange({ ...brief, differentiators: value })} maxLength={700} rows={2} placeholder="Ej. Enfoque cercano, sesiones puntuales, seguimiento claro" />
                            <label className="block text-sm font-medium text-fg">
                                Tono
                                <select className={fieldClassName} value={brief.tone} onChange={(event) => onBriefChange({ ...brief, tone: event.target.value as OperatorSiteLandingTone })}>
                                    {TONES.map((tone) => <option key={tone.value} value={tone.value}>{tone.label}</option>)}
                                </select>
                            </label>
                        </div>
                    </details>
                </div>
            ) : null}

            {/* 1. Portada */}
            <EditorBlock
                id="bloque-portada"
                title="Portada"
                description={`Lo primero que ven tus ${vocab.clients}: tu foto, tu nombre y qué haces.`}
                onFocus={() => onFocusSection('inicio')}
            >
                <div className="overflow-hidden rounded-2xl border border-(--border) bg-(--bg-subtle)/40">
                    <div className="relative h-28 w-full bg-(--bg-subtle) sm:h-32">
                        {isPro ? (
                            <>
                                <button
                                    type="button"
                                    disabled={uploading || disabled}
                                    onClick={() => coverRef.current?.openPicker()}
                                    aria-label={coverSrc ? 'Cambiar imagen de portada' : 'Subir imagen de portada'}
                                    className="group flex h-full w-full items-center justify-center overflow-hidden text-fg-muted transition hover:bg-(--bg-muted)/50 disabled:opacity-60"
                                >
                                    {coverSrc ? (
                                        <img src={coverSrc} alt="Portada de tu página" className="h-full w-full object-cover" />
                                    ) : (
                                        <span className="flex items-center gap-2 rounded-xl border border-dashed border-(--border-strong) bg-(--surface)/80 px-3.5 py-2 text-xs font-medium text-fg-secondary">
                                            <IconPhoto size={16} stroke={1.7} aria-hidden /> Subir imagen de portada
                                        </span>
                                    )}
                                </button>
                                {coverSrc ? (
                                    <button
                                        type="button"
                                        disabled={uploading || disabled}
                                        onClick={() => onAppearanceChange('coverUrl', null)}
                                        className="absolute right-3 top-3 inline-flex h-8 items-center rounded-lg border border-(--border) bg-(--surface)/90 px-2.5 text-xs font-medium text-fg-muted shadow-sm hover:text-fg"
                                    >
                                        Quitar
                                    </button>
                                ) : null}
                            </>
                        ) : (
                            <div className="flex h-full items-center justify-center gap-2 text-xs text-fg-muted">
                                Imagen de portada <ProBadge />
                            </div>
                        )}
                    </div>
                    <div className="flex items-end gap-3 px-4 pb-3.5">
                        <button
                            type="button"
                            disabled={uploading || disabled}
                            onClick={() => avatarRef.current?.openPicker()}
                            aria-label={avatarSrc ? 'Cambiar foto o logo' : 'Subir foto o logo'}
                            className="relative -mt-8 flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full border-4 border-(--surface) bg-(--surface) text-fg-muted shadow-sm hover:border-(--accent-border) disabled:opacity-60"
                        >
                            {avatarSrc ? (
                                <img src={avatarSrc} alt="" className="h-full w-full object-cover" />
                            ) : (
                                <span className="flex h-full w-full items-center justify-center rounded-full border border-dashed border-(--border-strong) bg-(--bg-subtle)">
                                    <IconCamera size={20} stroke={1.6} aria-hidden />
                                </span>
                            )}
                        </button>
                        <div className="pb-0.5">
                            <p className="text-xs font-semibold text-fg">Foto o logo</p>
                            <div className="mt-1 flex items-center gap-3">
                                <button type="button" disabled={uploading || disabled} onClick={() => avatarRef.current?.openPicker()} className="text-xs font-semibold text-accent-ink hover:underline disabled:opacity-50">
                                    {avatarSrc ? 'Cambiar' : 'Subir'}
                                </button>
                                {avatarSrc ? (
                                    <button type="button" disabled={uploading || disabled} onClick={() => onDraftChange({ avatarUrl: null })} className="text-xs font-medium text-fg-muted hover:text-fg disabled:opacity-50">
                                        Quitar
                                    </button>
                                ) : null}
                            </div>
                        </div>
                    </div>
                </div>
                <AvatarUpload
                    ref={avatarRef}
                    hideTrigger
                    currentUrl={avatarSrc}
                    config={{
                        maxSize: RAW_IMAGE_MAX_SIZE_KB,
                        maxWidth: 512,
                        maxHeight: 512,
                        aspectRatio: 1,
                        circular: true,
                        shape: 'circle',
                        onUpload: (file, cropped) => upload(file, cropped, 'logo'),
                    }}
                    onSuccess={(url) => onDraftChange({ avatarUrl: url || null })}
                    onError={setUploadError}
                />
                {isPro ? (
                    <AvatarUpload
                        ref={coverRef}
                        hideTrigger
                        currentUrl={coverSrc}
                        config={{
                            maxSize: RAW_IMAGE_MAX_SIZE_KB,
                            maxWidth: 1600,
                            maxHeight: 900,
                            aspectRatio: 16 / 9,
                            circular: false,
                            shape: 'card',
                            onUpload: (file, cropped) => upload(file, cropped, 'cover'),
                        }}
                        onSuccess={(url) => onAppearanceChange('coverUrl', url || null)}
                        onError={setUploadError}
                    />
                ) : null}
                {uploadError ? <PanelNotice tone="error">{uploadError}</PanelNotice> : null}

                <div className="grid gap-4 sm:grid-cols-2">
                    <TextField
                        label="Nombre"
                        required
                        value={draft.displayName}
                        onChange={(value) => onDraftChange({ displayName: value })}
                        maxLength={120}
                        placeholder="Ej. Daniela Morales"
                        disabled={disabled}
                    />
                    <TextField
                        label="Especialidad o título corto"
                        value={draft.headline ?? ''}
                        onChange={(value) => onDraftChange({ headline: value })}
                        maxLength={120}
                        placeholder="Ej. Psicóloga clínica · Adultos"
                        disabled={disabled}
                    />
                </div>
                {isPro ? (
                    <div className="space-y-4 border-t border-(--border) pt-4">
                        <TextField
                            label="Frase principal"
                            value={content.heroHeadline}
                            onChange={(value) => onContentChange('heroHeadline', value)}
                            maxLength={90}
                            placeholder={draft.headline || draft.displayName || 'Describe tu atención en una frase clara'}
                            hint="Si la dejas vacía, mostramos tu especialidad."
                            disabled={disabled}
                            action={<AiButton onClick={() => ai.run('hero')} busy={ai.busy === 'hero'} reason={ai.blockedReason} disabled={aiDisabled} />}
                        />
                        <TextField
                            label="Bajada"
                            value={content.heroSubheadline}
                            onChange={(value) => onContentChange('heroSubheadline', value)}
                            maxLength={180}
                            rows={2}
                            placeholder={[profile.profession, profile.city].filter(Boolean).join(' · ') || 'Sesiones online y presenciales con reserva inmediata'}
                            disabled={disabled}
                        />
                        {aiError('hero') ? <PanelNotice tone="error">{aiError('hero')}</PanelNotice> : null}
                    </div>
                ) : null}
            </EditorBlock>

            {/* 2. Sobre mí */}
            <EditorBlock
                id="bloque-sobre-mi"
                title="Sobre mí"
                description="Tu experiencia, tu enfoque y cómo trabajas."
                onFocus={() => onFocusSection('sobre-mi')}
            >
                {isPro ? (
                    <TextField
                        label="Título"
                        value={content.aboutTitle}
                        onChange={(value) => onContentChange('aboutTitle', value)}
                        maxLength={80}
                        placeholder="Sobre mí"
                        disabled={disabled}
                    />
                ) : null}
                <TextField
                    label="Presentación"
                    value={aboutValue}
                    onChange={(value) => {
                        onDraftChange({ bio: value });
                        if (content.aboutText) onContentChange('aboutText', '');
                    }}
                    maxLength={isPro ? 900 : 2000}
                    rows={6}
                    placeholder={`Cuéntale a tus ${vocab.clients} sobre ti, tu enfoque y tu experiencia…`}
                    disabled={disabled}
                    action={isPro ? <AiButton onClick={() => ai.run('about')} busy={ai.busy === 'about'} reason={ai.blockedReason} disabled={aiDisabled} /> : null}
                />
                {aiError('about') ? <PanelNotice tone="error">{aiError('about')}</PanelNotice> : null}
                {isPro && content.sections?.about === false ? (
                    <PanelNotice tone="info">Este bloque está oculto en la página. Muéstralo en «Orden de la página», al final.</PanelNotice>
                ) : null}
            </EditorBlock>

            {/* 3. Trayectoria y convenios */}
            <div id="bloque-trayectoria" className="scroll-mt-24" onFocusCapture={() => onFocusSection('trayectoria')} onPointerDownCapture={() => onFocusSection('trayectoria')}>
                <AgendaCredentialsCard value={draft.siteExtras} onChange={(next) => onDraftChange({ siteExtras: next })} disabled={disabled} />
            </div>

            {/* 4. Puntos destacados */}
            {isPro ? (
                <EditorBlock
                    id="bloque-destacados"
                    title="Puntos destacados"
                    description="Hasta 3 razones para elegirte."
                    onFocus={() => onFocusSection('destacados')}
                    badge={<AiButton onClick={() => ai.run('highlights')} busy={ai.busy === 'highlights'} reason={ai.blockedReason} disabled={aiDisabled} />}
                >
                    {content.highlights.length > 0 ? (
                        <TextField
                            label="Título del bloque"
                            value={content.highlightsTitle}
                            onChange={(value) => onContentChange('highlightsTitle', value)}
                            maxLength={80}
                            placeholder="Lo que puedes esperar"
                            disabled={disabled}
                        />
                    ) : null}
                    {content.highlights.map((highlight, index) => (
                        <div key={index} className="space-y-3 rounded-xl border border-(--border) bg-(--bg-subtle) p-3.5">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-fg-muted">Punto {index + 1}</span>
                                <button
                                    type="button"
                                    aria-label={`Quitar punto ${index + 1}`}
                                    disabled={disabled}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:underline dark:text-red-400"
                                    onClick={() => onContentChange('highlights', content.highlights.filter((_, i) => i !== index))}
                                >
                                    <IconTrash size={13} aria-hidden /> Quitar
                                </button>
                            </div>
                            <TextField
                                label="Título"
                                value={highlight.title}
                                maxLength={48}
                                disabled={disabled}
                                onChange={(value) => onContentChange('highlights', content.highlights.map((item, i) => (i === index ? { ...item, title: value } : item)))}
                            />
                            <TextField
                                label="Descripción breve"
                                value={highlight.description}
                                maxLength={150}
                                rows={2}
                                disabled={disabled}
                                onChange={(value) => onContentChange('highlights', content.highlights.map((item, i) => (i === index ? { ...item, description: value } : item)))}
                            />
                        </div>
                    ))}
                    <button
                        type="button"
                        className={actionClassName}
                        disabled={disabled || content.highlights.length >= 3}
                        onClick={() => onContentChange('highlights', [...content.highlights, { title: '', description: '' }])}
                    >
                        <IconPlus size={14} aria-hidden /> Agregar punto
                    </button>
                    {aiError('highlights') ? <PanelNotice tone="error">{aiError('highlights')}</PanelNotice> : null}
                </EditorBlock>
            ) : (
                <ProLockedBlock id="bloque-destacados" title="Puntos destacados" description="Tres razones para elegirte, escritas por ti o con IA." />
            )}

            {/* 5. Fotos */}
            {isPro ? (
                <div id="bloque-fotos" className="scroll-mt-24" onFocusCapture={() => onFocusSection('galeria')} onPointerDownCapture={() => onFocusSection('galeria')}>
                    <AgendaGalleryCard value={draft.siteExtras} onChange={(next) => onDraftChange({ siteExtras: next })} disabled={disabled} />
                </div>
            ) : (
                <ProLockedBlock id="bloque-fotos" title="Fotos" description="Muestra tu consulta, tu equipo o tu trabajo." />
            )}

            {/* 6. Reseñas */}
            {isPro ? (
                <EditorBlock
                    id="bloque-resenas"
                    title="Reseñas"
                    description={`Elige qué opiniones de tus ${vocab.clients} se muestran. Solo aparecen las que dieron permiso y tienen comentario.`}
                    onFocus={() => onFocusSection('resenas')}
                >
                    {npsRows === null ? (
                        <p className="text-sm text-fg-muted">Cargando reseñas…</p>
                    ) : reviewRows.length === 0 ? (
                        <p className="text-sm text-fg-muted">
                            Aún no tienes reseñas. Al completar una cita puedes enviar la encuesta desde la Agenda, y las respuestas aparecerán aquí.
                        </p>
                    ) : (
                        <ul className="divide-y divide-(--border) rounded-xl border border-(--border)">
                            {reviewRows.map((row) => {
                                const canShow = Boolean(row.publicConsent && row.comment);
                                return (
                                    <li key={row.id} className="flex items-start justify-between gap-3 px-3.5 py-3">
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2 text-xs text-fg-muted">
                                                <span className="inline-flex items-center gap-0.5 text-amber-500" aria-label={`${reviewStars(row)} de 5 estrellas`}>
                                                    {Array.from({ length: reviewStars(row) }, (_, i) => <IconStarFilled key={i} size={12} aria-hidden />)}
                                                </span>
                                                <span>{row.clientName || 'Sin nombre'}</span>
                                            </div>
                                            <p className="mt-1 text-sm text-fg">{row.comment || <span className="text-fg-muted">Sin comentario</span>}</p>
                                            {!row.publicConsent ? <p className="mt-0.5 text-xs text-fg-muted">No dio permiso para publicarla.</p> : null}
                                        </div>
                                        {canShow ? (
                                            <PanelSwitch
                                                checked={Boolean(row.isPublic)}
                                                size="sm"
                                                disabled={reviewBusy === row.id}
                                                onChange={(checked) => onToggleReview(row.id, checked)}
                                                ariaLabel="Mostrar en mi página"
                                            />
                                        ) : null}
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                    <p className="text-xs text-fg-muted">Mostrar u ocultar una reseña se aplica al instante, sin publicar.</p>
                </EditorBlock>
            ) : (
                <ProLockedBlock id="bloque-resenas" title="Reseñas" description={`Muestra lo que opinan tus ${vocab.clients}.`} />
            )}

            {/* 7. Contacto y redes */}
            <div id="bloque-contacto" className="scroll-mt-24" onFocusCapture={() => onFocusSection('contacto')} onPointerDownCapture={() => onFocusSection('contacto')}>
                <BusinessPublicContactCard
                    form={{
                        publicEmail: draft.publicEmail ?? '',
                        publicPhone: draft.publicPhone ?? '',
                        publicWhatsapp: draft.publicWhatsapp ?? '',
                        websiteUrl: draft.websiteUrl ?? '',
                    }}
                    onFormChange={(key, value) => onDraftChange({ [key]: value })}
                    socialLinks={socialLinks}
                    onSocialLinksChange={(links) => {
                        setSocialLinks(links);
                        onDraftChange(buildSocialPayload(links) as Partial<AgendaPageProfileDraft>);
                    }}
                    disabled={disabled}
                    contactResetKey={profile.id}
                />
            </div>

            {/* 8. Preguntas frecuentes */}
            {isPro ? (
                <EditorBlock
                    id="bloque-preguntas"
                    title="Preguntas frecuentes"
                    description="Responde lo que más te preguntan antes de reservar. Van primero; después la página agrega sola las de modalidad, pago y cambios de hora."
                    onFocus={() => onFocusSection('preguntas')}
                >
                    {faqs.map((item, index) => (
                        <div key={index} className="space-y-3 rounded-xl border border-(--border) bg-(--bg-subtle) p-3.5">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-fg-muted">Pregunta {index + 1}</span>
                                <button
                                    type="button"
                                    aria-label={`Quitar pregunta ${index + 1}`}
                                    disabled={disabled}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:underline dark:text-red-400"
                                    onClick={() => onContentChange('faqs', faqs.filter((_, i) => i !== index))}
                                >
                                    <IconTrash size={13} aria-hidden /> Quitar
                                </button>
                            </div>
                            <TextField
                                label="Pregunta"
                                value={item.question}
                                maxLength={140}
                                placeholder="¿Atiendes a niños?"
                                disabled={disabled}
                                onChange={(value) => updateFaq(index, { question: value })}
                            />
                            <TextField
                                label="Respuesta"
                                value={item.answer}
                                maxLength={600}
                                rows={3}
                                placeholder="Sí, desde los 6 años, siempre con un adulto en la primera sesión."
                                disabled={disabled}
                                onChange={(value) => updateFaq(index, { answer: value })}
                            />
                        </div>
                    ))}
                    <button
                        type="button"
                        className={actionClassName}
                        disabled={disabled || faqs.length >= OPERATOR_SITE_LANDING_MAX_FAQS}
                        onClick={() => onContentChange('faqs', [...faqs, { question: '', answer: '' }])}
                    >
                        <IconPlus size={14} aria-hidden /> Agregar pregunta
                    </button>
                </EditorBlock>
            ) : (
                <ProLockedBlock id="bloque-preguntas" title="Preguntas frecuentes" description="Responde lo que más te preguntan antes de reservar." />
            )}

            {/* 9. Ubicación y horarios */}
            <EditorBlock
                id="bloque-ubicacion"
                title="Ubicación y horarios"
                description="Se muestran tal como los tienes en Disponibilidad."
                onFocus={() => onFocusSection('horarios')}
            >
                <ul className="space-y-1 text-sm text-fg-secondary">
                    <li>
                        Modalidad: {place.servesOnline && place.servesPresential ? 'online y presencial' : place.servesOnline ? 'online' : place.servesPresential ? 'presencial' : 'sin definir'}
                    </li>
                    {place.servesPresential ? <li>{place.locations === 1 ? '1 lugar de atención' : `${place.locations} lugares de atención`}</li> : null}
                    <li>{place.hasSchedule ? 'Horario de atención configurado' : 'Aún no tienes horario de atención'}</li>
                </ul>
                <div className="flex flex-wrap gap-3 text-sm font-semibold">
                    <Link href="/panel/disponibilidad" className="text-accent-ink hover:underline">Editar horarios →</Link>
                    <Link href="/panel/disponibilidad/atencion" className="text-accent-ink hover:underline">Editar dónde atiendes →</Link>
                </div>
            </EditorBlock>

            {/* Orden de los bloques */}
            {isPro ? (
                <EditorBlock id="bloque-orden" title="Orden de la página" description="Arrastra los bloques para ordenarlos y apaga los que no quieras mostrar. Tus servicios siempre van primero.">
                    <PanelSortableList
                        disabled={disabled}
                        onReorder={(ids) => onContentChange('sectionOrder', ids as OperatorSiteLandingSection[])}
                        items={sectionOrder.map((id) => {
                            const visible = content.sections?.[id] !== false;
                            return {
                                id,
                                label: SECTION_LABELS[id],
                                content: (
                                    <div className="flex items-center justify-between gap-3 pr-1.5">
                                        <span className={`text-sm font-medium ${visible ? 'text-fg' : 'text-fg-muted line-through'}`}>{SECTION_LABELS[id]}</span>
                                        <PanelSwitch
                                            checked={visible}
                                            size="sm"
                                            disabled={disabled}
                                            onChange={(checked) => onContentChange('sections', { ...content.sections, [id]: checked })}
                                            ariaLabel={`Mostrar ${SECTION_LABELS[id]}`}
                                        />
                                    </div>
                                ),
                            };
                        })}
                    />
                    {content.sectionOrder ? (
                        <button type="button" className="text-xs font-medium text-accent-ink hover:underline" onClick={() => onContentChange('sectionOrder', undefined)}>
                            Volver al orden recomendado
                        </button>
                    ) : null}
                </EditorBlock>
            ) : null}
        </div>
    );
}
