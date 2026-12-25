'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { IconCheck, IconEye, IconLoader2, IconPencil } from '@tabler/icons-react';
import { PanelButton, PanelCard, PanelNotice } from '@simple/ui/panel';
import {
    emptyOperatorSiteLandingConfig,
    resolveAppMediaUrl,
    normalizeOperatorSiteColorMode,
    normalizeOperatorSiteLayout,
    type OperatorSiteLandingAppearance,
    type OperatorSiteLandingBrief,
    type OperatorSiteLandingConfig,
    type OperatorSiteLandingContent,
    type OperatorSiteLandingGenerationTarget,
} from '@simple/utils';
import {
    createAgendaService,
    discardAgendaPageDraft,
    fetchAgendaAvailability,
    fetchAgendaLocations,
    fetchAgendaProfile,
    fetchAgendaServices,
    fetchNpsResponses,
    generateAgendaLandingPage,
    hasAgendaFullAccess,
    publishAgendaLandingDraft,
    replaceAgendaAvailability,
    saveAgendaPageDraft,
    saveAgendaProfile,
    toggleNpsReviewVisibility,
    type AgendaProfile,
    type AvailabilityRule,
    type NpsResponseRow,
} from '@/lib/agenda-api';
import { pageContentExamplesFor, type PageSuggestedService } from '@/lib/page-content-examples';
import {
    currentProfileDraft,
    EMPTY_PAGE_CONTENT,
    PAGE_PREVIEW_READY_MESSAGE,
    PAGE_PREVIEW_SECTION_MESSAGE,
    PAGE_PREVIEW_STATE_MESSAGE,
    profileDraftPayload,
    publicReviewsFromNps,
    publishedProfileDraft,
    sameProfileDraft,
    type AgendaPagePreviewState,
    type AgendaPageProfileDraft,
} from '@/lib/agenda-page-draft';
import { agendaCanPublish, agendaSetupChecks, buildAgendaSetupSteps } from '@/lib/business-setup';
import { AgendaMiNegocioLoading, AgendaMiNegocioShell } from '@/components/panel/agenda-mi-negocio-shell';
import { myPageTabs, PanelSectionTabs } from '@/components/panel/panel-section-tabs';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { AgendaPageContentTab, blockForPreviewSection, type AgendaPageAi, type AgendaPageBlock } from './agenda-page-content-tab';
import { AgendaPageDesignTab } from './agenda-page-design-tab';
import { AgendaPagePreviewFrame } from './agenda-page-preview-frame';
import { AgendaPageShareTab } from './agenda-page-share-tab';
import { AgendaPageWizard, WIZARD_LAYOUT_LABELS, type AgendaPageWizardResult } from './agenda-page-wizard';
import { ProLockedBlock } from './page-editor-ui';

export type AgendaPageTab = 'contenido' | 'diseno' | 'compartir';

const TAB_PATHS: Record<AgendaPageTab, string> = {
    contenido: '/panel/mi-pagina',
    diseno: '/panel/mi-pagina/diseno',
    compartir: '/panel/mi-pagina/compartir',
};


const AUTOSAVE_MS = 900;

function publishedAppearance(profile: AgendaProfile): OperatorSiteLandingAppearance {
    return {
        layout: normalizeOperatorSiteLayout(profile.operatorSiteLayout),
        colorMode: normalizeOperatorSiteColorMode(profile.operatorSiteColorMode),
        accentColor: profile.operatorSiteAccentColor || 'teal',
        avatarUrl: profile.avatarUrl,
        coverUrl: profile.coverUrl,
    };
}

function sameJson(a: unknown, b: unknown) {
    return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

type SetupData = {
    services: Awaited<ReturnType<typeof fetchAgendaServices>>;
    availability: Awaited<ReturnType<typeof fetchAgendaAvailability>>;
    locations: Awaited<ReturnType<typeof fetchAgendaLocations>>;
};

/** Mi página: un solo editor con vista previa en vivo y un solo «Publicar cambios». */
export function AgendaPageEditorPage({ initialTab }: { initialTab: AgendaPageTab }) {
    const vocab = useAgendaVocab();
    const [profile, setProfile] = useState<AgendaProfile | null>(null);
    const [setup, setSetup] = useState<SetupData | null>(null);
    const [loadError, setLoadError] = useState('');
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let active = true;
        setLoadError('');
        void Promise.all([
            fetchAgendaProfile(),
            fetchAgendaServices(),
            fetchAgendaAvailability(),
            fetchAgendaLocations(),
        ]).then(([loaded, services, availability, locations]) => {
            if (!active) return;
            if (!loaded) {
                setLoadError('No encontramos el perfil de tu negocio.');
                return;
            }
            setProfile(loaded);
            setSetup({ services, availability, locations });
        }).catch(() => {
            if (active) setLoadError('No pudimos cargar tu página. Revisa tu conexión.');
        });
        return () => { active = false; };
    }, [attempt]);

    const description = `Lo que ven tus ${vocab.clients} antes de reservar. Los cambios se guardan solos y se ven al publicar.`;

    if (loadError) {
        return (
            <AgendaMiNegocioShell activeKey="apariencia" description={description}>
                <PanelNotice tone="error">
                    {loadError}{' '}
                    <button type="button" className="font-semibold underline" onClick={() => setAttempt((n) => n + 1)}>Reintentar</button>
                </PanelNotice>
            </AgendaMiNegocioShell>
        );
    }
    if (!profile || !setup) {
        return (
            <AgendaMiNegocioLoading
                activeKey="apariencia"
                description={description}
                message="Cargando tu página…"
            />
        );
    }
    return <AgendaPageEditor key={profile.id} initialProfile={profile} setup={setup} initialTab={initialTab} description={description} />;
}

function AgendaPageEditor({ initialProfile, setup: initialSetup, initialTab, description }: {
    initialProfile: AgendaProfile;
    setup: SetupData;
    initialTab: AgendaPageTab;
    description: string;
}) {
    const vocab = useAgendaVocab();
    // El asistente puede crear el primer servicio y el horario: se reflejan al tiro.
    const [setup, setSetup] = useState(initialSetup);
    const [wizardOpen, setWizardOpen] = useState(false);
    const [tab, setTab] = useState<AgendaPageTab>(initialTab);
    const [mobilePane, setMobilePane] = useState<'edit' | 'preview'>('edit');
    const [profile, setProfile] = useState(initialProfile);
    const isPro = hasAgendaFullAccess(profile);

    const initialConfig = initialProfile.operatorSiteLandingConfig ?? emptyOperatorSiteLandingConfig();
    const [config, setConfig] = useState<OperatorSiteLandingConfig>(initialConfig);
    const [draft, setDraft] = useState<AgendaPageProfileDraft>(() => currentProfileDraft(initialProfile));
    const [content, setContent] = useState<OperatorSiteLandingContent>(() => initialConfig.draft ?? initialConfig.published ?? EMPTY_PAGE_CONTENT);
    const [appearance, setAppearance] = useState<OperatorSiteLandingAppearance>(() => initialConfig.draftAppearance ?? publishedAppearance(initialProfile));
    const [brief, setBrief] = useState<OperatorSiteLandingBrief>(initialConfig.brief);

    const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
    const [saveError, setSaveError] = useState('');
    const [operation, setOperation] = useState<'publish' | 'discard' | 'hide' | 'preview' | null>(null);
    const [notice, setNotice] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);
    const [confirmDiscard, setConfirmDiscard] = useState(false);
    const [aiBusy, setAiBusy] = useState<OperatorSiteLandingGenerationTarget | null>(null);
    const [aiError, setAiError] = useState<AgendaPageAi['error']>(null);
    const [npsRows, setNpsRows] = useState<NpsResponseRow[] | null>(isPro ? null : []);
    const [reviewBusy, setReviewBusy] = useState<string | null>(null);
    const [scrollTo, setScrollTo] = useState<string | null>(null);
    // Bloque abierto en «Contenido». Si falta lo básico, parte en la portada.
    const [openBlock, setOpenBlock] = useState<AgendaPageBlock | null>(() => (
        !initialProfile.displayName?.trim() || !initialProfile.avatarUrl ? 'portada' : null
    ));

    // Versiones: cada edición suma una; se guarda hasta alcanzar la última.
    const [version, setVersion] = useState(0);
    const versionRef = useRef(0);
    const savedVersionRef = useRef(0);
    const savingRef = useRef<Promise<boolean> | null>(null);
    const configRef = useRef(config);
    const profileRef = useRef(profile);
    const stateRef = useRef({ draft, content, appearance, brief });
    stateRef.current = { draft, content, appearance, brief };
    configRef.current = config;
    profileRef.current = profile;

    const touch = useCallback(() => {
        versionRef.current += 1;
        setVersion(versionRef.current);
        setNotice(null);
        setConfirmDiscard(false);
    }, []);

    const changeDraft = useCallback((patch: Partial<AgendaPageProfileDraft>) => {
        setDraft((current) => ({ ...current, ...patch }));
        touch();
    }, [touch]);
    const changeContent = useCallback(<K extends keyof OperatorSiteLandingContent>(field: K, value: OperatorSiteLandingContent[K]) => {
        setContent((current) => ({ ...current, [field]: value }));
        touch();
    }, [touch]);
    const changeAppearance = useCallback(<K extends keyof OperatorSiteLandingAppearance>(field: K, value: OperatorSiteLandingAppearance[K]) => {
        setAppearance((current) => ({ ...current, [field]: value }));
        touch();
    }, [touch]);
    const changeBrief = useCallback((next: OperatorSiteLandingBrief) => {
        setBrief(next);
        touch();
    }, [touch]);

    useEffect(() => {
        if (!isPro) return;
        let active = true;
        void fetchNpsResponses().then((rows) => { if (active) setNpsRows(rows); }).catch(() => { if (active) setNpsRows([]); });
        return () => { active = false; };
    }, [isPro]);

    const flush = useCallback(async (): Promise<boolean> => {
        if (savingRef.current) await savingRef.current;
        if (versionRef.current === savedVersionRef.current) return true;
        const target = versionRef.current;
        const run = (async () => {
            setSaveState('saving');
            const current = stateRef.current;
            const published = profileRef.current;
            const pro = hasAgendaFullAccess(published);
            const publishedConfig = configRef.current;
            const payload = {
                profile: sameProfileDraft(current.draft, publishedProfileDraft(published)) ? null : profileDraftPayload(current.draft),
                ...(pro ? {
                    brief: current.brief,
                    content: sameJson(current.content, publishedConfig.published ?? EMPTY_PAGE_CONTENT) ? null : current.content,
                    appearance: sameJson({ ...current.appearance, avatarUrl: null }, { ...publishedAppearance(published), avatarUrl: null })
                        ? null
                        : { ...current.appearance, avatarUrl: current.draft.avatarUrl },
                } : {}),
            };
            const result = await saveAgendaPageDraft(payload, { profileId: published.id, revision: publishedConfig.draftRevision ?? null });
            if (!result.ok || !result.config) {
                setSaveState('error');
                setSaveError(result.error ?? 'No pudimos guardar tus cambios.');
                return false;
            }
            configRef.current = result.config;
            setConfig(result.config);
            savedVersionRef.current = target;
            setSaveState('saved');
            setSaveError('');
            return true;
        })();
        savingRef.current = run;
        const ok = await run;
        savingRef.current = null;
        if (ok && versionRef.current !== target) return flushRef.current();
        return ok;
    }, []);
    const flushRef = useRef(flush);
    flushRef.current = flush;

    // Guardado automático tras dejar de escribir.
    useEffect(() => {
        if (version === savedVersionRef.current) return;
        const timer = window.setTimeout(() => void flushRef.current(), AUTOSAVE_MS);
        return () => window.clearTimeout(timer);
    }, [version]);

    // Al salir con cambios sin guardar, se intenta guardar igual.
    useEffect(() => {
        const onLeave = () => {
            if (versionRef.current !== savedVersionRef.current) void flushRef.current();
        };
        window.addEventListener('pagehide', onLeave);
        return () => {
            window.removeEventListener('pagehide', onLeave);
            onLeave();
        };
    }, []);

    const dirty = version !== savedVersionRef.current;
    const hasSomeCopy = Boolean(content.heroHeadline || content.heroSubheadline || content.highlights.length || draft.bio?.trim());
    const hasUnpublished = dirty
        || Boolean(config.draftProfile)
        || (isPro && (Boolean(config.draftAppearance) || !sameJson(config.draft, config.published)));

    // Requisitos para la primera publicación (misma guía que Inicio).
    const checks = useMemo(
        () => agendaSetupChecks({ ...profile, displayName: draft.displayName }, setup.services, setup.availability),
        [profile, draft.displayName, setup],
    );
    const canPublish = profile.isPublished ? Boolean(draft.displayName.trim()) : agendaCanPublish(checks);
    const missingSteps = useMemo(
        () => buildAgendaSetupSteps(checks, vocab.clients).filter((step) => step.id !== 'publicar' && !step.complete),
        [checks, vocab.clients],
    );

    function applyPublishedProfile(next: AgendaProfile) {
        profileRef.current = next;
        setProfile(next);
        window.dispatchEvent(new CustomEvent('simple:agenda-profile-changed'));
        window.dispatchEvent(new Event('simple:agenda-setup-changed'));
    }

    async function publish() {
        if (operation || !canPublish) return;
        setOperation('publish');
        setNotice(null);
        const saved = await flush();
        if (!saved) {
            setOperation(null);
            setNotice({ tone: 'error', message: 'No pudimos guardar tus últimos cambios. Inténtalo de nuevo.' });
            return;
        }
        const result = await publishAgendaLandingDraft({ profileId: profile.id, revision: configRef.current.draftRevision ?? null });
        setOperation(null);
        if (!result.ok || !result.config) {
            setNotice({ tone: 'error', message: result.error ?? 'No pudimos publicar. Tus cambios siguen guardados.' });
            return;
        }
        configRef.current = result.config;
        setConfig(result.config);
        const wasPublished = profile.isPublished;
        applyPublishedProfile({ ...profileRef.current, ...result.profile, isPublished: true, operatorSiteLandingConfig: result.config });
        window.dispatchEvent(new CustomEvent('simple:agenda-publish-changed', { detail: { isPublished: true } }));
        setNotice({ tone: 'success', message: wasPublished ? 'Listo: tu página ya muestra los cambios.' : 'Tu página está publicada. Ya pueden reservar contigo.' });
    }

    async function discard() {
        if (operation) return;
        setOperation('discard');
        if (savingRef.current) await savingRef.current;
        const result = await discardAgendaPageDraft({ profileId: profile.id, revision: configRef.current.draftRevision ?? null });
        setOperation(null);
        setConfirmDiscard(false);
        if (!result.ok || !result.config) {
            setNotice({ tone: 'error', message: result.error ?? 'No pudimos descartar los cambios.' });
            return;
        }
        configRef.current = result.config;
        setConfig(result.config);
        setDraft(publishedProfileDraft(profile));
        setContent(result.config.published ?? EMPTY_PAGE_CONTENT);
        setAppearance(publishedAppearance(profile));
        setBrief(result.config.brief);
        savedVersionRef.current = versionRef.current;
        setVersion(versionRef.current);
        setSaveState('idle');
        setNotice({ tone: 'success', message: 'Volviste a lo que está publicado.' });
    }

    async function hidePage() {
        if (operation) return;
        setOperation('hide');
        const result = await saveAgendaProfile({ isPublished: false });
        setOperation(null);
        if (!result.ok) {
            setNotice({ tone: 'error', message: result.error ?? 'No pudimos ocultar tu página.' });
            return;
        }
        const next = { ...profile, isPublished: false };
        profileRef.current = next;
        setProfile(next);
        window.dispatchEvent(new CustomEvent('simple:agenda-publish-changed', { detail: { isPublished: false } }));
        window.dispatchEvent(new Event('simple:agenda-setup-changed'));
        setNotice({ tone: 'success', message: 'Tu página está oculta. Publícala cuando quieras volver a recibir reservas.' });
    }

    async function runAi(target: OperatorSiteLandingGenerationTarget) {
        if (aiBusy) return;
        setAiBusy(target);
        setAiError(null);
        const saved = await flush();
        if (!saved) {
            setAiBusy(null);
            setAiError({ target, message: 'Primero guardamos tus cambios y no se pudo. Inténtalo de nuevo.' });
            return;
        }
        const current = stateRef.current;
        const result = await generateAgendaLandingPage(
            current.brief,
            { ...current.appearance, avatarUrl: current.draft.avatarUrl },
            { profileId: profile.id, revision: configRef.current.draftRevision ?? null },
            current.content,
            target,
        );
        setAiBusy(null);
        if (!result.ok || !result.config?.draft) {
            setAiError({ target, message: result.error ?? 'No pudimos escribir una propuesta. Puedes escribirla tú.' });
            return;
        }
        configRef.current = result.config;
        setConfig(result.config);
        const generated = result.config.draft;
        setContent((prev) => {
            const next = { ...prev };
            if (target === 'all' || target === 'hero') {
                next.heroHeadline = generated.heroHeadline;
                next.heroSubheadline = generated.heroSubheadline;
            }
            if (target === 'all' || target === 'about') {
                next.aboutTitle = generated.aboutTitle;
                next.aboutText = '';
            }
            if (target === 'all' || target === 'highlights') {
                next.highlightsTitle = generated.highlightsTitle;
                next.highlights = generated.highlights;
            }
            if (target === 'all' || target === 'seo') {
                next.seoTitle = generated.seoTitle;
                next.seoDescription = generated.seoDescription;
            }
            return next;
        });
        // La presentación vive en un solo lugar: tu «Sobre mí».
        if ((target === 'all' || target === 'about') && generated.aboutText.trim()) {
            setDraft((prev) => ({ ...prev, bio: generated.aboutText }));
        }
        touch();
    }

    /** Asistente «Haz mi página»: la IA escribe y, en Pro, también elige estilo, color y orden. */
    async function runWizard(nextBrief: OperatorSiteLandingBrief, applyDesign: boolean): Promise<{ error: string } | { result: AgendaPageWizardResult }> {
        setBrief(nextBrief);
        stateRef.current = { ...stateRef.current, brief: nextBrief };
        touch();
        const saved = await flush();
        if (!saved) return { error: 'Primero guardamos tus cambios y no se pudo. Inténtalo de nuevo.' };
        const current = stateRef.current;
        const result = await generateAgendaLandingPage(
            nextBrief,
            { ...current.appearance, avatarUrl: current.draft.avatarUrl },
            { profileId: profile.id, revision: configRef.current.draftRevision ?? null },
            current.content,
            'all',
        );
        if (!result.ok || !result.generated) {
            // Errores técnicos (HTTP 500, tiempo agotado) no le dicen nada al profesional.
            const technical = !result.error || /^HTTP \d+/.test(result.error);
            return { error: technical ? 'No pudimos armar tu página ahora. Inténtalo de nuevo en un momento.' : result.error! };
        }
        if (result.config) {
            configRef.current = result.config;
            setConfig(result.config);
        }
        const generated = result.generated;
        const preset = pageContentExamplesFor(vocab.subtype).wizard;
        const faqs = generated.faqs ?? [];
        if (isPro) {
            setContent((prev) => ({
                ...prev,
                heroHeadline: generated.heroHeadline,
                heroSubheadline: generated.heroSubheadline,
                aboutTitle: generated.aboutTitle,
                aboutText: '',
                highlightsTitle: generated.highlightsTitle,
                highlights: generated.highlights,
                seoTitle: generated.seoTitle,
                seoDescription: generated.seoDescription,
                faqs: faqs.length ? faqs : prev.faqs,
                ...(applyDesign ? {
                    sectionOrder: preset.sectionOrder,
                    sections: { ...prev.sections, about: true, highlights: true, faq: true },
                } : {}),
            }));
            if (applyDesign) {
                setAppearance((prev) => ({ ...prev, layout: preset.layout, accentColor: preset.accentColor }));
            }
        }
        // La presentación vive en tu «Sobre mí» (también en Gratis).
        if (generated.aboutText.trim()) setDraft((prev) => ({ ...prev, bio: generated.aboutText }));
        setScrollTo('inicio');
        touch();
        return {
            result: {
                about: Boolean(generated.aboutText.trim()),
                hero: isPro,
                highlights: isPro ? generated.highlights.length : 0,
                faqs: isPro ? faqs.length : 0,
                design: isPro && applyDesign ? `«${WIZARD_LAYOUT_LABELS[preset.layout] ?? preset.layout}»` : null,
                order: isPro && applyDesign,
            },
        };
    }

    async function createWizardService(service: PageSuggestedService): Promise<string | null> {
        const servesPresential = Boolean(profile.servesPresential);
        const result = await createAgendaService({
            name: service.name,
            durationMinutes: service.durationMinutes,
            price: service.price > 0 ? String(service.price) : null,
            isOnline: Boolean(profile.servesOnline) || !servesPresential,
            isPresential: servesPresential,
            kind: 'appointment',
        });
        if (!result.ok || !result.service) return result.error ?? 'No pudimos crear tu servicio.';
        const created = result.service;
        setSetup((prev) => ({ ...prev, services: [...prev.services, created] }));
        return null;
    }

    async function saveWizardSchedule(rules: Array<Partial<AvailabilityRule>>): Promise<string | null> {
        const result = await replaceAgendaAvailability(rules);
        if (!result.ok) return result.error ?? 'No pudimos guardar tu horario.';
        const saved = result.rules ?? [];
        setSetup((prev) => ({ ...prev, availability: { ...prev.availability, rules: saved } }));
        return null;
    }

    async function toggleReview(id: string, isPublic: boolean) {
        setReviewBusy(id);
        const result = await toggleNpsReviewVisibility(id, isPublic);
        setReviewBusy(null);
        if (!result.ok) {
            setNotice({ tone: 'error', message: result.error ?? 'No pudimos cambiar la reseña.' });
            return;
        }
        setNpsRows((rows) => rows?.map((row) => (row.id === id ? { ...row, isPublic: result.isPublic ?? isPublic } : row)) ?? rows);
    }

    const aiBlockedReason = !profile.profession?.trim()
        ? 'Elige tu rubro en Mi negocio › Datos del negocio para usar la IA.'
        : !draft.displayName.trim()
            ? 'Escribe tu nombre en la Portada para usar la IA.'
            : !checks.hasServices
                ? 'Crea al menos un servicio para que la IA sepa qué ofreces.'
                : null;
    const ai: AgendaPageAi = { run: (target) => void runAi(target), busy: aiBusy, error: aiError, blockedReason: aiBlockedReason };

    // Vista previa en vivo.
    const frameRef = useRef<HTMLIFrameElement | null>(null);
    const previewState = useMemo<AgendaPagePreviewState>(() => ({
        profile: draft,
        content: isPro ? content : null,
        appearance: { ...appearance, avatarUrl: draft.avatarUrl },
        reviews: isPro ? publicReviewsFromNps(npsRows ?? []) : null,
        scrollTo,
    }), [draft, content, appearance, isPro, npsRows, scrollTo]);
    const previewStateRef = useRef(previewState);
    previewStateRef.current = previewState;

    const sendPreview = useCallback(() => {
        const target = frameRef.current?.contentWindow;
        if (!target) return;
        target.postMessage({ type: PAGE_PREVIEW_STATE_MESSAGE, state: previewStateRef.current }, window.location.origin);
    }, []);

    useEffect(() => {
        const onMessage = (event: MessageEvent) => {
            if (event.origin !== window.location.origin || event.source !== frameRef.current?.contentWindow) return;
            const data = event.data as { type?: string; section?: string } | null;
            if (data?.type === PAGE_PREVIEW_READY_MESSAGE) sendPreview();
            if (data?.type === PAGE_PREVIEW_SECTION_MESSAGE && typeof data.section === 'string') {
                // Tocar una sección en la vista previa abre su bloque en el editor.
                const block = blockForPreviewSection(data.section);
                if (!block) return;
                setTab('contenido');
                setMobilePane('edit');
                setOpenBlock(block);
                window.requestAnimationFrame(() => {
                    document.getElementById(`bloque-${block}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                });
            }
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, [sendPreview]);

    useEffect(() => {
        const timer = window.setTimeout(sendPreview, 120);
        return () => window.clearTimeout(timer);
    }, [previewState, sendPreview]);

    const livePreviewSrc = `/vista-previa?embed=1&live=1&profile=${encodeURIComponent(profile.id)}`;
    const fullPreviewUrl = `/vista-previa?draft=1&profile=${encodeURIComponent(profile.id)}`;

    async function openFullPreview() {
        if (operation) return;
        const previewTab = window.open('about:blank', '_blank');
        if (previewTab) previewTab.opener = null;
        setOperation('preview');
        const saved = await flush();
        setOperation(null);
        if (!saved) {
            previewTab?.close();
            return;
        }
        if (previewTab) previewTab.location.href = fullPreviewUrl;
        else window.open(fullPreviewUrl, '_blank', 'noopener,noreferrer');
    }

    function changeTab(next: string) {
        const key = next as AgendaPageTab;
        setTab(key);
        setScrollTo(key === 'contenido' ? 'inicio' : null);
        window.history.replaceState(window.history.state, '', TAB_PATHS[key]);
    }

    const publicUrl = profile.slug ? `/${profile.slug}` : null;
    const statusText = saveState === 'saving'
        ? 'Guardando…'
        : saveState === 'error'
            ? saveError
            : hasUnpublished
                ? profile.isPublished ? 'Tienes cambios sin publicar.' : 'Tu página aún no está publicada.'
                : profile.isPublished
                    ? 'Todo publicado.'
                    : 'Tu página aún no está publicada.';

    const place = {
        servesOnline: Boolean(profile.servesOnline),
        servesPresential: Boolean(profile.servesPresential),
        locations: setup.locations.filter((location) => location.isActive).length,
        hasSchedule: checks.hasAvailability,
    };
    const wizardActive = wizardOpen && tab === 'contenido';
    const busy = operation === 'publish' || operation === 'discard';

    // Barra de publicación: fija mientras haya algo por publicar.
    const publishBar = (
        <PanelCard size="md" className={`${(hasUnpublished || !profile.isPublished) && canPublish ? 'sticky bottom-20 z-20 shadow-md lg:bottom-3' : ''} space-y-3`}>
            {notice ? <PanelNotice tone={notice.tone}>{notice.message}</PanelNotice> : null}
            {!profile.isPublished && missingSteps.length > 0 ? (
                <p className="text-xs text-fg-muted">
                    Para publicar te falta:{' '}
                    {missingSteps.map((step, index) => (
                        <span key={step.id}>
                            {index > 0 ? ' · ' : null}
                            {step.id === 'perfil' && !checks.hasName
                                ? <button type="button" className="font-semibold text-fg underline underline-offset-2" onClick={() => changeTab('contenido')}>tu nombre</button>
                                : <Link href={step.href} className="font-semibold text-fg underline underline-offset-2">{step.label.toLowerCase()}</Link>}
                        </span>
                    ))}
                </p>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="inline-flex items-center gap-1.5 text-sm text-fg-secondary" role="status">
                    {saveState === 'saving' ? <IconLoader2 size={14} className="animate-spin" aria-hidden /> : !hasUnpublished && profile.isPublished ? <IconCheck size={14} className="text-accent-ink" aria-hidden /> : null}
                    {statusText}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                    {hasUnpublished && profile.isPublished ? (
                        confirmDiscard ? (
                            <>
                                <span className="text-xs text-fg-muted">¿Volver a lo publicado?</span>
                                <PanelButton variant="ghost" size="sm" disabled={busy} onClick={() => void discard()}>
                                    {operation === 'discard' ? 'Descartando…' : 'Sí, descartar'}
                                </PanelButton>
                                <PanelButton variant="ghost" size="sm" onClick={() => setConfirmDiscard(false)}>No</PanelButton>
                            </>
                        ) : (
                            <PanelButton variant="ghost" size="sm" disabled={busy} onClick={() => setConfirmDiscard(true)}>Descartar cambios</PanelButton>
                        )
                    ) : null}
                    <PanelButton
                        variant="primary"
                        disabled={busy || !canPublish || (profile.isPublished && !hasUnpublished)}
                        onClick={() => void publish()}
                    >
                        {operation === 'publish' ? 'Publicando…' : profile.isPublished ? 'Publicar cambios' : 'Publicar mi página'}
                    </PanelButton>
                </div>
            </div>
        </PanelCard>
    );

    return (
        <AgendaMiNegocioShell
            activeKey="apariencia"
            description={description}
            headerActions={publicUrl && profile.isPublished ? (
                <a href={publicUrl} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 border border-(--border) px-3 text-fg hover:bg-(--bg-subtle) agenda-panel-btn-outline justify-center h-10 rounded-button text-sm font-medium">
                    <IconEye size={15} aria-hidden /> Ver mi página
                </a>
            ) : undefined}
        >
            <PanelSectionTabs items={myPageTabs} activeKey={tab} onChange={changeTab} ariaLabel="Partes de tu página" />

            {/* Celular: editar o mirar */}
            <div className="inline-flex gap-1 rounded-xl border border-(--border) bg-(--bg-subtle) p-1 min-[90rem]:hidden" role="group" aria-label="Modo">
                {([['edit', 'Editar', IconPencil], ['preview', 'Vista previa', IconEye]] as const).map(([key, label, Icon]) => (
                    <button
                        key={key}
                        type="button"
                        aria-pressed={mobilePane === key}
                        onClick={() => setMobilePane(key)}
                        className={`inline-flex h-9 items-center gap-1.5 rounded-button px-3 text-sm font-semibold ${mobilePane === key ? 'bg-(--surface) text-fg shadow-xs' : 'text-fg-muted'}`}
                    >
                        <Icon size={15} aria-hidden /> {label}
                    </button>
                ))}
            </div>

            <div className="grid grid-cols-1 min-w-0 gap-6 min-[90rem]:grid-cols-[minmax(0,1fr)_400px] min-[90rem]:items-start">
                <div className={`min-w-0 space-y-5 ${mobilePane === 'preview' ? 'hidden min-[90rem]:block' : ''}`}>
                    {tab === 'contenido' && wizardOpen ? (
                        <AgendaPageWizard
                            isPro={isPro}
                            replacing={hasSomeCopy}
                            preset={pageContentExamplesFor(vocab.subtype).wizard}
                            brief={brief}
                            needs={{
                                name: !draft.displayName.trim(),
                                photo: !draft.avatarUrl,
                                service: !checks.hasServices,
                                schedule: !checks.hasAvailability,
                                contact: !(draft.publicPhone || draft.publicWhatsapp || draft.publicEmail),
                            }}
                            draft={draft}
                            onDraftChange={changeDraft}
                            avatarSrc={resolveAppMediaUrl(draft.avatarUrl)}
                            blockedReason={profile.profession?.trim() ? null : 'Elige tu rubro en Mi negocio › Datos del negocio para que la IA sepa qué escribir.'}
                            onCreateService={createWizardService}
                            onSaveSchedule={saveWizardSchedule}
                            onGenerate={runWizard}
                            onPublish={() => { setWizardOpen(false); void publish(); }}
                            canPublish={canPublish}
                            isPublished={Boolean(profile.isPublished)}
                            publishing={operation === 'publish'}
                            onShowPreview={() => setMobilePane('preview')}
                            onClose={() => { setWizardOpen(false); setMobilePane('edit'); }}
                        />
                    ) : tab === 'contenido' ? (
                        <AgendaPageContentTab
                            profile={profile}
                            isPro={isPro}
                            draft={draft}
                            onDraftChange={changeDraft}
                            content={content}
                            onContentChange={changeContent}
                            appearance={appearance}
                            onAppearanceChange={changeAppearance}
                            brief={brief}
                            onBriefChange={changeBrief}
                            ai={ai}
                            npsRows={npsRows}
                            reviewBusy={reviewBusy}
                            onToggleReview={(id, next) => void toggleReview(id, next)}
                            onFocusSection={setScrollTo}
                            place={place}
                            services={setup.services.filter((service) => service.isActive).map((service) => ({ id: service.id, name: service.name }))}
                            openBlock={openBlock}
                            onOpenBlock={setOpenBlock}
                            wizard={{
                                // En Gratis el asistente se usa una vez; rehacer es Pro.
                                available: isPro || !config.aiWizardUsedAt,
                                blockedReason: profile.profession?.trim() ? null : 'Elige tu rubro en Mi negocio › Datos del negocio para usar la IA.',
                                open: () => { setWizardOpen(true); window.scrollTo({ top: 0, behavior: 'smooth' }); },
                            }}
                            disabled={busy}
                        />
                    ) : tab === 'diseno' ? (
                        isPro ? (
                            <AgendaPageDesignTab profile={profile} appearance={appearance} onChange={changeAppearance} disabled={busy} />
                        ) : (
                            <ProLockedBlock title="Diseño de tu página" description="Elige el estilo, el color y el tema de tu página. En Gratis usas el diseño estándar de SimpleAgenda." />
                        )
                    ) : (
                        <AgendaPageShareTab
                            profile={profile}
                            isPro={isPro}
                            draft={draft}
                            onDraftChange={changeDraft}
                            content={content}
                            onContentChange={changeContent}
                            ai={ai}
                            previewUrl={fullPreviewUrl}
                            onHidePage={() => void hidePage()}
                            hiding={operation === 'hide'}
                            disabled={busy}
                        />
                    )}
                    {/* Con el asistente abierto, publica desde su último paso (y la barra no tapa sus botones). */}
                    {wizardActive ? null : publishBar}
                </div>

                <div className={`min-[90rem]:sticky min-[90rem]:top-24 ${mobilePane === 'edit' ? 'hidden min-[90rem]:block' : ''}`}>
                    <AgendaPagePreviewFrame
                        src={livePreviewSrc}
                        frameRef={frameRef}
                        onOpenFull={() => void openFullPreview()}
                        openingFull={operation === 'preview'}
                    />
                    {mobilePane === 'preview' && !wizardActive ? <div className="mt-4 min-[90rem]:hidden">{publishBar}</div> : null}
                </div>
            </div>
        </AgendaMiNegocioShell>
    );
}
