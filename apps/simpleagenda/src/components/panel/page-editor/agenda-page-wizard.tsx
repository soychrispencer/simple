'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
    IconArrowLeft,
    IconCamera,
    IconCheck,
    IconLoader2,
    IconSparkles,
    IconX,
} from '@tabler/icons-react';
import { AvatarUpload, type AvatarUploadHandle } from '@simple/ui';
import { PanelNotice } from '@simple/ui/panel';
import {
    RAW_IMAGE_MAX_SIZE_KB,
    type OperatorSiteLandingBrief,
    type OperatorSiteLandingTone,
} from '@simple/utils';
import { uploadAvatar, type AvailabilityRule } from '@/lib/agenda-api';
import type { AgendaPageProfileDraft } from '@/lib/agenda-page-draft';
import type { PageSuggestedService, PageWizardPreset } from '@/lib/page-content-examples';
import { actionClassName, fieldClassName } from './page-editor-ui';

/** Lo que falta para que la página funcione; el asistente lo pide en la misma pantalla. */
export type AgendaPageWizardNeeds = {
    name: boolean;
    photo: boolean;
    service: boolean;
    schedule: boolean;
    contact: boolean;
};

/** Qué hizo el asistente, para mostrarlo al final. */
export type AgendaPageWizardResult = {
    about: boolean;
    hero: boolean;
    highlights: number;
    faqs: number;
    design: string | null;
    order: boolean;
};

export type AgendaPageWizardProps = {
    isPro: boolean;
    /** La página ya tenía textos: se reemplazan (lo publicado no cambia hasta publicar). */
    replacing: boolean;
    preset: PageWizardPreset;
    brief: OperatorSiteLandingBrief;
    needs: AgendaPageWizardNeeds;
    draft: AgendaPageProfileDraft;
    onDraftChange: (patch: Partial<AgendaPageProfileDraft>) => void;
    avatarSrc: string | null;
    /** Rubro elegido en Configuración; sin él la IA no sabe qué escribir. */
    blockedReason: string | null;
    onCreateService: (service: PageSuggestedService) => Promise<string | null>;
    onSaveSchedule: (rules: Array<Partial<AvailabilityRule>>) => Promise<string | null>;
    onGenerate: (brief: OperatorSiteLandingBrief, applyDesign: boolean) => Promise<{ error: string } | { result: AgendaPageWizardResult }>;
    onPublish: () => void;
    canPublish: boolean;
    isPublished: boolean;
    publishing: boolean;
    /** Celular: mostrar la vista previa. */
    onShowPreview: () => void;
    onClose: () => void;
};

const TONES: Array<{ value: OperatorSiteLandingTone; label: string; hint: string }> = [
    { value: 'cercano', label: 'Cercano', hint: 'Cálido, de tú a tú' },
    { value: 'profesional', label: 'Profesional', hint: 'Claro y formal' },
    { value: 'sereno', label: 'Sereno', hint: 'Tranquilo y contenedor' },
    { value: 'premium', label: 'Premium', hint: 'Cuidado y exclusivo' },
    { value: 'dinamico', label: 'Dinámico', hint: 'Con energía' },
];

const SCHEDULES: Array<{ id: string; label: string; days: number[]; start: string; end: string }> = [
    { id: 'semana', label: 'Lunes a viernes, 9:00 a 18:00', days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' },
    { id: 'tarde', label: 'Lunes a viernes, 10:00 a 20:00', days: [1, 2, 3, 4, 5], start: '10:00', end: '20:00' },
    { id: 'sabado', label: 'Lunes a sábado, 9:00 a 14:00', days: [1, 2, 3, 4, 5, 6], start: '09:00', end: '14:00' },
];

const WORKING_MESSAGES = [
    'Leyendo tu rubro y tus servicios…',
    'Escribiendo tu presentación…',
    'Preparando las preguntas frecuentes…',
    'Eligiendo estilo y color…',
    'Ordenando los bloques…',
];

type Step = 'audience' | 'differentiators' | 'tone' | 'facts' | 'working' | 'done';

const LAYOUT_LABELS: Record<string, string> = { booking: 'Agenda', portfolio: 'Portafolio', studio: 'Estudio' };

/** «Haz mi página en 1 minuto»: tres preguntas opcionales y la IA arma el resto. */
export function AgendaPageWizard(props: AgendaPageWizardProps) {
    const {
        isPro, replacing, preset, needs, draft, onDraftChange, avatarSrc, blockedReason,
        onCreateService, onSaveSchedule, onGenerate, onPublish, canPublish, isPublished, publishing,
        onShowPreview, onClose,
    } = props;
    const [brief, setBrief] = useState<OperatorSiteLandingBrief>(() => ({
        ...props.brief,
        tone: replacing ? props.brief.tone : preset.tone,
    }));
    const [applyDesign, setApplyDesign] = useState(!replacing);
    const [step, setStep] = useState<Step>('audience');
    const [error, setError] = useState('');
    const [result, setResult] = useState<AgendaPageWizardResult | null>(null);
    const [created, setCreated] = useState<string[]>([]);
    // Datos que faltan (se fijan al abrir, para no saltar pasos mientras se completan).
    const [asked] = useState(needs);
    const hasFacts = asked.name || asked.photo || asked.service || asked.schedule || asked.contact;
    const [serviceIndex, setServiceIndex] = useState(0);
    const [service, setService] = useState<PageSuggestedService>(preset.services[0]!);
    const [scheduleId, setScheduleId] = useState<string>(SCHEDULES[0]!.id);
    const [uploading, setUploading] = useState(false);
    const [workingIndex, setWorkingIndex] = useState(0);
    const avatarRef = useRef<AvatarUploadHandle>(null);
    const headingRef = useRef<HTMLHeadingElement>(null);
    // Lo ya creado en un intento anterior no se vuelve a crear al reintentar.
    const savedRef = useRef({ service: false, schedule: false });

    useEffect(() => {
        headingRef.current?.focus();
    }, [step]);

    useEffect(() => {
        if (step !== 'working') return;
        setWorkingIndex(0);
        const timer = window.setInterval(() => setWorkingIndex((index) => Math.min(index + 1, WORKING_MESSAGES.length - 1)), 1800);
        return () => window.clearInterval(timer);
    }, [step]);

    const order: Step[] = ['audience', 'differentiators', 'tone', ...(hasFacts ? ['facts' as const] : [])];
    const questionIndex = order.indexOf(step);

    function next() {
        setError('');
        const following = order[questionIndex + 1];
        if (following) setStep(following);
        else void build();
    }

    function back() {
        setError('');
        const previous = order[questionIndex - 1];
        if (previous) setStep(previous);
    }

    async function build() {
        if (asked.name && !draft.displayName.trim()) {
            setError('Escribe el nombre que verán en tu página.');
            return;
        }
        if (asked.service && (!service.name.trim() || service.durationMinutes < 15)) {
            setError('Revisa el nombre y la duración de tu servicio.');
            return;
        }
        setError('');
        setStep('working');
        const done: string[] = [];
        if (asked.service && !savedRef.current.service) {
            const failure = await onCreateService({ ...service, name: service.name.trim() });
            if (failure) {
                setStep('facts');
                setError(failure);
                return;
            }
            done.push(`Servicio «${service.name.trim()}»`);
            savedRef.current.service = true;
        }
        if (asked.schedule && !savedRef.current.schedule && scheduleId !== 'despues') {
            const schedule = SCHEDULES.find((item) => item.id === scheduleId)!;
            const failure = await onSaveSchedule(schedule.days.map((dayOfWeek) => ({
                dayOfWeek,
                startTime: schedule.start,
                endTime: schedule.end,
                breakStart: null,
                breakEnd: null,
                isActive: true,
            })));
            if (failure) {
                setStep('facts');
                setError(failure);
                return;
            }
            done.push(`Horario: ${schedule.label.toLowerCase()}`);
            savedRef.current.schedule = true;
        }
        setCreated((current) => [...current, ...done]);
        const outcome = await onGenerate(brief, isPro && applyDesign);
        if ('error' in outcome) {
            setStep(hasFacts ? 'facts' : 'tone');
            setError(outcome.error);
            return;
        }
        setResult(outcome.result);
        setStep('done');
    }

    async function upload(file: File, cropped: Blob) {
        setUploading(true);
        try {
            const uploadFile = cropped === file ? file : new File([cropped], 'logo.webp', { type: 'image/webp' });
            const uploaded = await uploadAvatar(uploadFile, 'logo');
            if (!uploaded.ok || !uploaded.url) throw new Error(uploaded.error ?? 'No se pudo subir la imagen.');
            return { url: uploaded.url };
        } finally {
            setUploading(false);
        }
    }

    const title = (text: string) => (
        <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold text-fg outline-none">{text}</h2>
    );
    const progress = step === 'working' || step === 'done' ? null : (
        <p className="text-xs font-semibold text-accent-ink">Paso {questionIndex + 1} de {order.length}</p>
    );
    const footer = (primary: string, options?: { skip?: boolean; disabled?: boolean }) => (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {questionIndex > 0 ? (
                <button type="button" className="inline-flex h-10 items-center gap-1.5 px-1 text-sm font-medium text-fg-muted hover:text-fg" onClick={back}>
                    <IconArrowLeft size={15} aria-hidden /> Atrás
                </button>
            ) : <span />}
            <div className="flex flex-wrap items-center gap-2">
                {options?.skip ? (
                    <button type="button" className="h-10 px-3 text-sm font-medium text-fg-muted hover:text-fg" onClick={next}>Saltar</button>
                ) : null}
                <button
                    type="button"
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-button px-4 text-sm font-semibold transition disabled:opacity-50 agenda-panel-btn-accent"
                    disabled={options?.disabled || uploading}
                    onClick={next}
                >
                    {primary === 'build' ? <><IconSparkles size={15} aria-hidden /> Armar mi página</> : primary}
                </button>
            </div>
        </div>
    );
    const lastPrimary = (current: Step) => (order[order.length - 1] === current ? 'build' : 'Siguiente');

    return (
        <section className="space-y-4 rounded-2xl border border-(--accent-border) bg-(--surface) p-5 shadow-xs" aria-label="Haz tu página con IA">
            <div className="flex items-start justify-between gap-3">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-fg">
                    <IconSparkles size={16} className="text-accent-ink" aria-hidden /> Haz tu página en 1 minuto
                </p>
                {step !== 'working' ? (
                    <button type="button" className="-mr-1 -mt-1 inline-flex h-8 w-8 items-center justify-center rounded-button text-fg-muted hover:bg-(--bg-subtle) hover:text-fg" aria-label="Cerrar el asistente" onClick={onClose}>
                        <IconX size={16} aria-hidden />
                    </button>
                ) : null}
            </div>

            {blockedReason ? (
                <PanelNotice tone="warning">
                    {blockedReason}{' '}
                    <Link href="/panel/configuracion" className="font-semibold underline">Ir a Configuración</Link>
                </PanelNotice>
            ) : null}

            {step === 'audience' ? (
                <div className="space-y-3">
                    {progress}
                    {title('¿A quién atiendes?')}
                    <p className="text-sm text-fg-muted">Con una frase basta. Si lo saltas, la IA escribe a partir de tu rubro y tus servicios.</p>
                    <textarea
                        className={fieldClassName}
                        rows={3}
                        maxLength={500}
                        value={brief.audience}
                        placeholder={preset.audiencePlaceholder}
                        onChange={(event) => setBrief({ ...brief, audience: event.target.value })}
                        aria-label="A quién atiendes"
                    />
                    {replacing ? <p className="text-xs text-fg-muted">Reemplazaremos los textos de tu página. Lo publicado no cambia hasta que publiques.</p> : null}
                    {footer('Siguiente', { skip: true, disabled: Boolean(blockedReason) })}
                </div>
            ) : null}

            {step === 'differentiators' ? (
                <div className="space-y-3">
                    {progress}
                    {title('¿Qué te distingue?')}
                    <p className="text-sm text-fg-muted">Tu enfoque, tu experiencia o algo que tus clientes valoren. Solo usamos lo que escribas; no inventamos títulos ni años de experiencia.</p>
                    <textarea
                        className={fieldClassName}
                        rows={3}
                        maxLength={700}
                        value={brief.differentiators}
                        placeholder={preset.differentiatorsPlaceholder}
                        onChange={(event) => setBrief({ ...brief, differentiators: event.target.value })}
                        aria-label="Qué te distingue"
                    />
                    {footer('Siguiente', { skip: true })}
                </div>
            ) : null}

            {step === 'tone' ? (
                <div className="space-y-3">
                    {progress}
                    {title('¿Cómo quieres sonar?')}
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Tono">
                        {TONES.map((tone) => (
                            <button
                                key={tone.value}
                                type="button"
                                role="radio"
                                aria-checked={brief.tone === tone.value}
                                onClick={() => setBrief({ ...brief, tone: tone.value })}
                                className={`flex min-h-12 flex-col items-start justify-center rounded-xl border px-3.5 py-2 text-left transition ${brief.tone === tone.value ? 'border-(--accent) bg-(--accent-subtle)/50' : 'border-(--border) hover:bg-(--bg-subtle)'}`}
                            >
                                <span className="text-sm font-semibold text-fg">{tone.label}</span>
                                <span className="text-xs text-fg-muted">{tone.hint}</span>
                            </button>
                        ))}
                    </div>
                    {isPro && replacing ? (
                        <label className="flex items-start gap-2 text-sm text-fg-secondary">
                            <input type="checkbox" className="mt-0.5" checked={applyDesign} onChange={(event) => setApplyDesign(event.target.checked)} />
                            Cambiar también el estilo, el color y el orden de los bloques
                        </label>
                    ) : null}
                    {footer(lastPrimary('tone'))}
                </div>
            ) : null}

            {step === 'facts' ? (
                <div className="space-y-4">
                    {progress}
                    {title('Lo último: tus datos')}
                    <p className="text-sm text-fg-muted">La IA no inventa estos datos. Complétalos aquí mismo; puedes cambiarlos cuando quieras.</p>

                    {asked.name ? (
                        <label className="block text-sm font-medium text-fg">
                            Nombre que verán en tu página
                            <input className={fieldClassName} maxLength={120} value={draft.displayName} onChange={(event) => onDraftChange({ displayName: event.target.value })} placeholder="Ej. Ps. Carolina Rojas" />
                        </label>
                    ) : null}

                    {asked.photo ? (
                        <div className="flex items-center gap-3">
                            <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border border-(--border) bg-(--bg-subtle) text-fg-muted">
                                {avatarSrc ? <img src={avatarSrc} alt="" className="h-full w-full object-cover" /> : <IconCamera size={20} aria-hidden />}
                            </span>
                            <div className="min-w-0">
                                <button type="button" className={actionClassName} disabled={uploading} onClick={() => avatarRef.current?.openPicker()}>
                                    {uploading ? <IconLoader2 size={14} className="animate-spin" aria-hidden /> : <IconCamera size={14} aria-hidden />}
                                    {avatarSrc ? 'Cambiar foto' : 'Subir tu foto o logo'}
                                </button>
                                <p className="mt-1 text-xs text-fg-muted">Opcional, pero una cara da más confianza.</p>
                            </div>
                        </div>
                    ) : null}

                    {asked.service && !savedRef.current.service ? (
                        <fieldset className="space-y-2">
                            <legend className="text-sm font-medium text-fg">Tu servicio principal</legend>
                            <div className="flex flex-wrap gap-2">
                                {preset.services.map((option, index) => (
                                    <button
                                        key={option.name}
                                        type="button"
                                        aria-pressed={serviceIndex === index}
                                        onClick={() => { setServiceIndex(index); setService(option); }}
                                        className={`h-9 rounded-full border px-3 text-sm font-medium transition ${serviceIndex === index ? 'border-(--accent) bg-(--accent-subtle)/50 text-fg' : 'border-(--border) text-fg-secondary hover:bg-(--bg-subtle)'}`}
                                    >
                                        {option.name}
                                    </button>
                                ))}
                            </div>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_120px_140px]">
                                <label className="block text-xs font-medium text-fg-secondary">
                                    Nombre
                                    <input className={fieldClassName} maxLength={120} value={service.name} onChange={(event) => setService({ ...service, name: event.target.value })} />
                                </label>
                                <label className="block text-xs font-medium text-fg-secondary">
                                    Duración (min)
                                    <input className={fieldClassName} type="number" min={15} step={5} inputMode="numeric" value={service.durationMinutes} onChange={(event) => setService({ ...service, durationMinutes: Number(event.target.value) || 0 })} />
                                </label>
                                <label className="block text-xs font-medium text-fg-secondary">
                                    Precio ($)
                                    <input className={fieldClassName} type="number" min={0} step={1000} inputMode="numeric" value={service.price} onChange={(event) => setService({ ...service, price: Math.max(0, Number(event.target.value) || 0) })} />
                                </label>
                            </div>
                            <p className="text-xs text-fg-muted">El precio es una sugerencia: pon el tuyo. Después puedes sumar más servicios en Mis servicios.</p>
                        </fieldset>
                    ) : null}

                    {asked.schedule && !savedRef.current.schedule ? (
                        <fieldset className="space-y-2">
                            <legend className="text-sm font-medium text-fg">¿Cuándo atiendes?</legend>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                {[...SCHEDULES, { id: 'despues', label: 'Lo configuro después' }].map((option) => (
                                    <label key={option.id} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-sm transition ${scheduleId === option.id ? 'border-(--accent) bg-(--accent-subtle)/50 text-fg' : 'border-(--border) text-fg-secondary hover:bg-(--bg-subtle)'}`}>
                                        <input type="radio" name="wizard-schedule" checked={scheduleId === option.id} onChange={() => setScheduleId(option.id)} />
                                        {option.label}
                                    </label>
                                ))}
                            </div>
                            <p className="text-xs text-fg-muted">Para recibir reservas necesitas un horario. Puedes ajustarlo día por día en Horarios.</p>
                        </fieldset>
                    ) : null}

                    {asked.contact ? (
                        <label className="block text-sm font-medium text-fg">
                            WhatsApp para consultas <span className="font-normal text-fg-muted">(opcional)</span>
                            <input className={fieldClassName} type="tel" inputMode="tel" maxLength={40} value={draft.publicWhatsapp ?? ''} onChange={(event) => onDraftChange({ publicWhatsapp: event.target.value || null })} placeholder="+56 9 1234 5678" />
                        </label>
                    ) : null}

                    {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                    {footer('build')}
                </div>
            ) : null}

            {step !== 'facts' && error ? <PanelNotice tone="error">{error}</PanelNotice> : null}

            {step === 'working' ? (
                <div className="flex flex-col items-center gap-3 py-8 text-center" role="status" aria-live="polite">
                    <IconLoader2 size={28} className="animate-spin text-accent-ink" aria-hidden />
                    {title('Armando tu página…')}
                    <p className="text-sm text-fg-muted">{WORKING_MESSAGES[workingIndex]}</p>
                </div>
            ) : null}

            {step === 'done' && result ? (
                <div className="space-y-4">
                    {title('¡Tu página está lista para revisar!')}
                    <ul className="space-y-1.5 text-sm text-fg-secondary">
                        {created.map((item) => <WizardDone key={item}>{item}</WizardDone>)}
                        {result.hero ? <WizardDone>Portada con titular y bajada</WizardDone> : null}
                        {result.about ? <WizardDone>Tu presentación («Sobre mí»)</WizardDone> : null}
                        {result.highlights ? <WizardDone>{result.highlights} puntos destacados</WizardDone> : null}
                        {result.faqs ? <WizardDone>{result.faqs} preguntas frecuentes</WizardDone> : null}
                        {result.design ? <WizardDone>Estilo {result.design} con el color de tu rubro</WizardDone> : null}
                        {result.order ? <WizardDone>Bloques ordenados para tu rubro</WizardDone> : null}
                    </ul>
                    <p className="text-sm text-fg-muted">Mírala en la vista previa. Nada se publica hasta que tú lo decidas.</p>
                    {!isPro ? (
                        <p className="rounded-xl bg-(--accent-subtle)/50 p-3 text-xs text-fg-secondary">
                            Con Pro, la IA también arma la portada, los puntos destacados, las preguntas frecuentes, el estilo y el color, y puedes rehacerla cuando quieras.{' '}
                            <Link href="/panel/configuracion/plan" className="font-semibold text-accent-ink hover:underline">Conocer Pro</Link>
                        </p>
                    ) : null}
                    {!canPublish ? <p className="text-xs text-fg-muted">Para publicar aún te falta algo; lo verás abajo, junto al botón Publicar.</p> : null}
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            className="inline-flex h-10 items-center justify-center gap-2 rounded-button px-4 text-sm font-semibold transition disabled:opacity-50 agenda-panel-btn-accent"
                            disabled={!canPublish || publishing}
                            onClick={onPublish}
                        >
                            {publishing ? 'Publicando…' : isPublished ? 'Publicar cambios' : 'Publicar mi página'}
                        </button>
                        <button type="button" className={`${actionClassName} xl:hidden`} onClick={onShowPreview}>Ver cómo quedó</button>
                        <button type="button" className={actionClassName} onClick={onClose}>Ajustar a mano</button>
                    </div>
                </div>
            ) : null}

            {asked.photo ? (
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
                        onUpload: (file, cropped) => upload(file, cropped),
                    }}
                    onSuccess={(url) => onDraftChange({ avatarUrl: url || null })}
                    onError={setError}
                />
            ) : null}
        </section>
    );
}

function WizardDone({ children }: { children: ReactNode }) {
    return (
        <li className="flex items-start gap-2">
            <IconCheck size={16} className="mt-0.5 shrink-0 text-accent-ink" aria-hidden />
            <span>{children}</span>
        </li>
    );
}

export { LAYOUT_LABELS as WIZARD_LAYOUT_LABELS };
