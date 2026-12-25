'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from 'react';
import {
    getOperatorSubtypes,
    getOperatorTierOptions,
    isOperatorSubtypeOther,
    normalizeOperatorSubtype,
    type PostRegistrationWizardAnswers,
    type WorkspaceVertical,
    type OperatorTier,
} from '@simple/utils';
import { BrandLogo } from '../brand/index.js';
import { PanelButton } from './panel-button.js';
import { PanelChoiceCard, PanelNotice } from './panel-primitives.js';
import { PanelField } from './panel-display.js';

export type SerenatasInitialRole = 'client' | 'musician' | 'owner';

type SaveResult = { ok: boolean; error?: string };

type Props = {
    vertical: WorkspaceVertical;
    initialStep?: number;
    initialAnswers?: Record<string, unknown>;
    initialAccountKind?: OperatorTier | null;
    initialSubtype?: string | null;
    initialSubtypeCustom?: string | null;
    initialAccountName?: string;
    isPersonalAccount?: boolean | null;
    existingBusinessWorkspaceNames?: string[];
    onProgress: (step: number, answers: PostRegistrationWizardAnswers) => Promise<SaveResult>;
    onComplete: (answers: PostRegistrationWizardAnswers) => Promise<SaveResult>;
    onDefer: (step: number, answers: PostRegistrationWizardAnswers) => Promise<SaveResult>;
};

type Choice = { id: string; label: string; description: string };

const ROLE_PROMPT: Record<Exclude<WorkspaceVertical, 'serenatas'>, string> = {
    propiedades: '¿Cómo trabajas con propiedades?',
    autos: '¿Cómo trabajas con vehículos?',
    agenda: '¿Cómo organizas tu agenda?',
};

const SERENATAS_ROLES: Choice[] = [
    { id: 'client', label: 'Quiero contratar', description: 'Buscar una serenata y organizar una celebración.' },
    { id: 'musician', label: 'Quiero trabajar como músico', description: 'Mostrar mi perfil y recibir oportunidades.' },
    { id: 'owner', label: 'Administro un mariachi o servicio', description: 'Organizar mi grupo y sus solicitudes. Incluye 14 días de prueba, sin pagar.' },
];

function getFirstTasks(vertical: WorkspaceVertical, answers: PostRegistrationWizardAnswers): Choice[] {
    if (vertical === 'serenatas') {
        if (answers.serenataRole === 'musician') {
            return [{ id: 'complete_musician_profile', label: 'Completar mi perfil de músico', description: 'Actívalo desde el selector de trabajo y agrega tus instrumentos y zonas.' }];
        }
        if (answers.serenataRole === 'owner') {
            return [{ id: 'prepare_provider_profile', label: 'Preparar mi negocio', description: 'Completa los datos de tu grupo o servicio.' }];
        }
        return [{ id: 'request_serenata', label: 'Encontrar una serenata', description: 'Explora opciones para tu celebración.' }];
    }

    if (vertical === 'propiedades') {
        if (answers.accountKind === 'company' && answers.operatorSubtype === 'developer') {
            return [
                { id: 'publish_project', label: 'Presentar un proyecto', description: 'Organiza el proyecto y sus unidades.' },
                { id: 'organize_contacts', label: 'Ordenar mis contactos', description: 'Empieza por tu cartera y seguimiento.' },
            ];
        }
        if (answers.accountKind === 'individual') {
            return [
                { id: 'publish_property', label: 'Publicar una propiedad', description: 'Crea un aviso con los datos y fotos del inmueble.' },
                { id: 'organize_contacts', label: 'Ordenar mis contactos', description: 'Guarda interesados y próximos pasos.' },
            ];
        }
        return [
            { id: 'load_portfolio', label: 'Cargar mi cartera', description: 'Reúne publicaciones propias o administradas.' },
            { id: 'organize_contacts', label: 'Ordenar mis contactos', description: 'Centraliza consultas y seguimiento.' },
        ];
    }

    if (vertical === 'autos') {
        if (answers.accountKind === 'individual') {
            return [
                { id: 'publish_vehicle', label: 'Publicar un vehículo', description: 'Crea un aviso con fotos y características.' },
                { id: 'organize_contacts', label: 'Ordenar mis contactos', description: 'Guarda consultas y próximos pasos.' },
            ];
        }
        return [
            { id: 'load_inventory', label: 'Cargar mi inventario', description: 'Reúne vehículos propios o en consignación.' },
            { id: 'organize_contacts', label: 'Ordenar mis contactos', description: 'Centraliza consultas y seguimiento.' },
        ];
    }

    if (answers.accountKind === 'company') {
        return [
            { id: 'configure_team_services', label: 'Configurar servicios y equipo', description: 'Prepara la agenda para tu centro o negocio.' },
            { id: 'set_availability', label: 'Definir disponibilidad', description: 'Organiza cuándo atiende cada profesional.' },
            { id: 'share_booking_link', label: 'Compartir mi agenda', description: 'Facilita que tus clientes reserven.' },
        ];
    }
    return [
        { id: 'configure_services', label: 'Configurar mis servicios', description: 'Define qué ofreces y cuánto dura cada atención.' },
        { id: 'set_availability', label: 'Definir mi disponibilidad', description: 'Organiza los horarios que quieres ofrecer.' },
        { id: 'share_booking_link', label: 'Compartir mi agenda', description: 'Facilita que tus clientes reserven.' },
    ];
}

function handleRadioGroupKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const nextKey = event.key === 'ArrowRight' || event.key === 'ArrowDown';
    const previousKey = event.key === 'ArrowLeft' || event.key === 'ArrowUp';
    if (!nextKey && !previousKey) return;

    const radios = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]'))
        .filter((radio) => !radio.disabled);
    if (radios.length < 2) return;

    event.preventDefault();
    const activeIndex = radios.indexOf(document.activeElement as HTMLButtonElement);
    const selectedIndex = radios.findIndex((radio) => radio.getAttribute('aria-checked') === 'true');
    const currentIndex = activeIndex >= 0 ? activeIndex : Math.max(0, selectedIndex);
    const nextIndex = (currentIndex + (nextKey ? 1 : -1) + radios.length) % radios.length;
    radios[nextIndex]?.focus();
    radios[nextIndex]?.click();
}

/** Marco de la bienvenida: una pregunta por pantalla y, abajo, un solo botón para seguir. */
function WizardFrame({ dialogRef, contentRef, headingRef, appId, title, description, step = 0, totalSteps = 1, saving, onSkip, onBack, onKeyDown, error, actionLabel, actionDisabled, onAction, children }: {
    dialogRef: RefObject<HTMLElement | null>;
    contentRef: RefObject<HTMLDivElement | null>;
    headingRef: RefObject<HTMLHeadingElement | null>;
    appId: `simple${WorkspaceVertical}`;
    title: string;
    description: string;
    step?: number;
    totalSteps?: number;
    saving: boolean;
    onSkip: () => void;
    onBack?: () => void;
    onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void;
    error: string | null;
    actionLabel: string;
    actionDisabled: boolean;
    onAction: () => void;
    children: ReactNode;
}) {
    return (
        <section
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="role-onboarding-step-title"
            aria-describedby="role-onboarding-step-description"
            tabIndex={-1}
            onKeyDown={onKeyDown}
            className="role-onboarding-gate fixed inset-0 z-[80] overflow-x-hidden overflow-y-auto bg-(--bg)"
        >
            <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col px-5 sm:px-6">
                <div className="flex items-center justify-between gap-3 py-5">
                    <BrandLogo appId={appId} size="sm" />
                    <PanelButton type="button" variant="ghost" onClick={onSkip} disabled={saving}>Ahora no</PanelButton>
                </div>

                <div ref={contentRef} className="flex-1 pt-6 pb-8 sm:pt-12">
                    {totalSteps > 1 ? (
                        <div
                            className="mb-6 flex w-28 gap-1.5"
                            role="progressbar"
                            aria-label="Progreso"
                            aria-valuemin={1}
                            aria-valuemax={totalSteps}
                            aria-valuenow={step + 1}
                            aria-valuetext={`Paso ${step + 1} de ${totalSteps}`}
                        >
                            {Array.from({ length: totalSteps }, (_, index) => (
                                <span aria-hidden="true" key={index} className={`h-1.5 flex-1 rounded-full ${index <= step ? 'bg-(--fg)' : 'bg-(--border)'}`} />
                            ))}
                        </div>
                    ) : null}
                    <h1 id="role-onboarding-step-title" ref={headingRef} tabIndex={-1} className="type-page-title focus:outline-none">{title}</h1>
                    <p id="role-onboarding-step-description" className="mt-2 mb-7 text-(--fg-muted)">{description}</p>
                    {children}
                </div>

                <div className="sticky bottom-0 bg-(--bg) pt-3 pb-[calc(env(safe-area-inset-bottom)+1.25rem)]">
                    {error ? <div role="alert"><PanelNotice tone="error" className="mb-3">{error}</PanelNotice></div> : null}
                    <div className="flex items-center gap-3">
                        {onBack ? <PanelButton type="button" variant="secondary" onClick={onBack} disabled={saving} className="min-h-14 px-6">Volver</PanelButton> : null}
                        <PanelButton type="button" variant="primary" onClick={onAction} loading={saving} disabled={actionDisabled} className="min-h-14 flex-1">{actionLabel}</PanelButton>
                    </div>
                </div>
            </div>
        </section>
    );
}

export function PostRegistrationRoleWizard({
    vertical,
    initialStep = 0,
    initialAnswers,
    initialAccountKind = null,
    initialSubtype,
    initialSubtypeCustom,
    initialAccountName,
    isPersonalAccount,
    existingBusinessWorkspaceNames = [],
    onProgress,
    onComplete,
    onDefer,
}: Props) {
    const isAgendaMinimal = vertical === 'agenda';
    const effectiveAgendaAccountKind: OperatorTier = isPersonalAccount === false ? 'company' : 'individual';
    const [step, setStep] = useState(Math.max(0, Math.min(initialStep, vertical === 'serenatas' || isAgendaMinimal ? 0 : 2)));
    const [accountKind, setAccountKind] = useState<OperatorTier | null>(
        isAgendaMinimal
            ? effectiveAgendaAccountKind
            : isPersonalAccount === false ? 'company' : (initialAnswers?.accountKind as OperatorTier | undefined) ?? initialAccountKind,
    );
    const [subtype, setSubtype] = useState<string | null>(
        typeof initialAnswers?.operatorSubtype === 'string' ? initialAnswers.operatorSubtype : initialSubtype ?? null,
    );
    const [subtypeCustom, setSubtypeCustom] = useState(
        typeof initialAnswers?.operatorSubtypeCustom === 'string' ? initialAnswers.operatorSubtypeCustom : initialSubtypeCustom ?? '',
    );
    const [companyName, setCompanyName] = useState(() => {
        const existingBusinessName = isPersonalAccount === true && existingBusinessWorkspaceNames.length === 1
            ? existingBusinessWorkspaceNames[0]
            : null;
        if (existingBusinessName) return existingBusinessName;
        if (typeof initialAnswers?.companyName === 'string') return initialAnswers.companyName;
        return isPersonalAccount === false ? initialAccountName ?? '' : '';
    });
    const [serenataRole, setSerenataRole] = useState<SerenatasInitialRole | null>(
        initialAnswers?.serenataRole === 'client' || initialAnswers?.serenataRole === 'musician' || initialAnswers?.serenataRole === 'owner'
            ? initialAnswers.serenataRole
            : null,
    );
    const [firstTask, setFirstTask] = useState(typeof initialAnswers?.firstTask === 'string' ? initialAnswers.firstTask : '');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const stepContentRef = useRef<HTMLDivElement>(null);
    const stepHeadingRef = useRef<HTMLHeadingElement>(null);
    const dialogRef = useRef<HTMLElement>(null);

    const tiers = vertical === 'serenatas' ? [] : getOperatorTierOptions(vertical);
    const isSharedBusiness = vertical !== 'serenatas' && isPersonalAccount === false;
    const existingBusinessWorkspaceName = isPersonalAccount === true && existingBusinessWorkspaceNames.length === 1
        ? existingBusinessWorkspaceNames[0]
        : null;
    const resolvedCompanyName = isSharedBusiness
        ? initialAccountName || companyName
        : existingBusinessWorkspaceName || companyName;
    const subtypeOptions = useMemo(
        () => vertical === 'serenatas' || !accountKind ? [] : getOperatorSubtypes(vertical, accountKind),
        [accountKind, vertical],
    );
    const selectedCustomSubtype = isOperatorSubtypeOther(subtype);
    const tasks = useMemo(
        () => getFirstTasks(vertical, { accountKind: accountKind ?? 'individual', operatorSubtype: subtype ?? undefined, serenataRole: serenataRole ?? undefined }),
        [accountKind, serenataRole, subtype, vertical],
    );
    const hasValidFirstTask = tasks.some((task) => task.id === firstTask);
    // En Serenatas cada perfil tiene un solo comienzo posible: no se pregunta.
    const finalStep = vertical === 'serenatas' ? 0 : 2;
    const totalSteps = finalStep + 1;
    const stepTitle = step === 0
        ? vertical === 'serenatas' ? '¿Qué quieres hacer?' : isSharedBusiness ? 'Configuremos tu empresa' : ROLE_PROMPT[vertical]
        : step === 1 && vertical !== 'serenatas' ? '¿A qué te dedicas?' : '¿Por dónde empezamos?';
    const stepDescription = step === 0
        ? vertical === 'serenatas' ? 'Después puedes sumar otros perfiles a tu cuenta.' : isSharedBusiness ? 'Tu equipo y sus permisos siguen igual.' : 'Puedes cambiarlo cuando quieras.'
        : step === 1 && vertical !== 'serenatas' ? 'Así ves primero lo que más usas.' : 'Te llevamos directo ahí.';
    const hasActivity = vertical === 'serenatas'
        ? Boolean(serenataRole)
        : Boolean(accountKind && subtype) && (!selectedCustomSubtype || Boolean(subtypeCustom.trim())) && (accountKind !== 'company' || Boolean(resolvedCompanyName.trim()));
    const canContinue = step === 0
        ? (vertical === 'serenatas'
            ? Boolean(serenataRole)
            : Boolean(accountKind) && !(accountKind === 'company' && isPersonalAccount === true && existingBusinessWorkspaceNames.length > 1))
        : step === 1 && vertical !== 'serenatas'
            ? hasActivity
            : hasValidFirstTask;

    useEffect(() => {
        const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        return () => {
            if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
        };
    }, []);

    useEffect(() => {
        dialogRef.current?.scrollTo(0, 0);
        stepHeadingRef.current?.focus({ preventScroll: true });
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const animation = stepContentRef.current?.animate(
            [
                { opacity: 0, transform: 'translateY(8px)' },
                { opacity: 1, transform: 'translateY(0)' },
            ],
            { duration: 220, easing: 'ease-out' },
        );
        return () => animation?.cancel();
    }, [step]);

    function getAnswers(): PostRegistrationWizardAnswers {
        if (vertical === 'serenatas') {
            return { serenataRole: serenataRole ?? undefined, firstTask: serenataRole ? tasks[0]?.id : undefined };
        }
        return {
            accountKind: accountKind ?? undefined,
            operatorSubtype: subtype ?? undefined,
            operatorSubtypeCustom: selectedCustomSubtype ? subtypeCustom.trim() : '',
            companyName: accountKind === 'company' ? resolvedCompanyName.trim() : undefined,
            firstTask: hasValidFirstTask ? firstTask : undefined,
        };
    }

    async function advance() {
        if (!canContinue || saving) return;
        setSaving(true);
        setError(null);
        const answers = getAnswers();
        try {
            if (step === finalStep) {
                const result = await onComplete(answers);
                if (!result.ok) setError(result.error ?? 'No pudimos guardar tus preferencias. Inténtalo nuevamente.');
                return;
            }
            const nextStep = step + 1;
            const result = await onProgress(nextStep, answers);
            if (!result.ok) {
                setError(result.error ?? 'No pudimos guardar tu avance. Inténtalo nuevamente.');
                return;
            }
            setStep(nextStep);
        } catch {
            setError('No pudimos guardar tus preferencias. Inténtalo nuevamente.');
        } finally {
            setSaving(false);
        }
    }

    async function goBack() {
        if (step <= 0 || saving) return;
        const previousStep = step - 1;
        setSaving(true);
        setError(null);
        try {
            const result = await onProgress(previousStep, getAnswers());
            if (!result.ok) {
                setError(result.error ?? 'No pudimos guardar tu avance. Inténtalo nuevamente.');
                return;
            }
            setStep(previousStep);
        } catch {
            setError('No pudimos guardar tu avance. Inténtalo nuevamente.');
        } finally {
            setSaving(false);
        }
    }

    async function defer() {
        if (saving) return;
        setSaving(true);
        setError(null);
        try {
            const result = await onDefer(step, getAnswers());
            if (!result.ok) setError(result.error ?? 'No pudimos guardar el avance.');
        } catch {
            setError('No pudimos guardar el avance. Inténtalo nuevamente.');
        } finally {
            setSaving(false);
        }
    }

    function handleDialogKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
        if (event.key === 'Escape') {
            event.preventDefault();
            void defer();
            return;
        }
        if (event.key !== 'Tab') return;

        const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? []).filter((element) => element.getClientRects().length > 0 && element.getAttribute('aria-hidden') !== 'true');
        if (!focusable.length) {
            event.preventDefault();
            dialogRef.current?.focus({ preventScroll: true });
            return;
        }

        const activeIndex = focusable.indexOf(document.activeElement as HTMLElement);
        if (event.shiftKey && activeIndex <= 0) {
            event.preventDefault();
            focusable[focusable.length - 1]?.focus();
        } else if (!event.shiftKey && (activeIndex === -1 || activeIndex === focusable.length - 1)) {
            event.preventDefault();
            focusable[0]?.focus();
        }
    }

    const agendaSubtypes = useMemo(
        () => isAgendaMinimal ? getOperatorSubtypes('agenda', effectiveAgendaAccountKind) : [],
        [effectiveAgendaAccountKind, isAgendaMinimal],
    );
    const canSubmitAgendaMinimal = isAgendaMinimal
        && Boolean(subtype)
        && (!selectedCustomSubtype || Boolean(subtypeCustom.trim()));

    async function completeAgendaMinimal() {
        if (!canSubmitAgendaMinimal || saving) return;
        setSaving(true);
        setError(null);
        try {
            const result = await onComplete({
                accountKind: effectiveAgendaAccountKind,
                operatorSubtype: subtype ?? undefined,
                operatorSubtypeCustom: selectedCustomSubtype ? subtypeCustom.trim() : '',
                companyName: effectiveAgendaAccountKind === 'company' ? (resolvedCompanyName.trim() || initialAccountName || 'Mi negocio') : undefined,
            });
            if (!result.ok) setError(result.error ?? 'No pudimos guardar tu actividad.');
        } catch {
            setError('No pudimos guardar tu actividad. Inténtalo nuevamente.');
        } finally {
            setSaving(false);
        }
    }

    if (isAgendaMinimal) {
        return (
            <WizardFrame
                dialogRef={dialogRef}
                contentRef={stepContentRef}
                headingRef={stepHeadingRef}
                appId="simpleagenda"
                title="¿A qué te dedicas?"
                description="Así tu agenda usa tus palabras. Puedes cambiarlo después."
                saving={saving}
                onSkip={() => void defer()}
                onKeyDown={handleDialogKeyDown}
                error={error}
                actionLabel="Empezar"
                actionDisabled={!canSubmitAgendaMinimal}
                onAction={() => void completeAgendaMinimal()}
            >
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2" role="radiogroup" aria-labelledby="role-onboarding-step-title" onKeyDown={handleRadioGroupKeyDown}>
                    {agendaSubtypes.map((option) => (
                        <PanelChoiceCard
                            key={option.id}
                            selected={subtype === option.id}
                            selectionMode="radio"
                            tabIndex={subtype === option.id || (!subtype && option.id === agendaSubtypes[0]?.id) ? 0 : -1}
                            disabled={saving}
                            onClick={() => {
                                const normalized = normalizeOperatorSubtype('agenda', effectiveAgendaAccountKind, option.id);
                                setSubtype(normalized);
                                if (!isOperatorSubtypeOther(normalized)) setSubtypeCustom('');
                                setError(null);
                            }}
                            className="transition-transform duration-150 hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
                        >
                            <span className="block text-sm font-semibold text-(--fg)">{option.label}</span>
                            {option.description ? (
                                <span className="mt-0.5 block text-xs leading-4 text-(--fg-muted)">{option.description}</span>
                            ) : null}
                        </PanelChoiceCard>
                    ))}
                </div>

                {selectedCustomSubtype ? (
                    <PanelField label="Tu actividad o especialidad" required>
                        <input
                            value={subtypeCustom}
                            maxLength={160}
                            disabled={saving}
                            autoFocus
                            onChange={(event) => setSubtypeCustom(event.target.value)}
                            placeholder="Ej. Nutrición deportiva"
                            className="form-input"
                        />
                    </PanelField>
                ) : null}
            </WizardFrame>
        );
    }

    return (
        <WizardFrame
            dialogRef={dialogRef}
            contentRef={stepContentRef}
            headingRef={stepHeadingRef}
            appId={`simple${vertical}`}
            title={stepTitle}
            description={stepDescription}
            step={step}
            totalSteps={totalSteps}
            saving={saving}
            onSkip={() => void defer()}
            onBack={step > 0 ? () => void goBack() : undefined}
            onKeyDown={handleDialogKeyDown}
            error={error}
            actionLabel={step === finalStep ? 'Entrar' : 'Continuar'}
            actionDisabled={!canContinue}
            onAction={() => void advance()}
        >
            {step === 0 ? (
                <>
                    <div className="grid gap-3" role="radiogroup" aria-labelledby="role-onboarding-step-title" onKeyDown={handleRadioGroupKeyDown}>
                        {vertical === 'serenatas' ? SERENATAS_ROLES.map((option) => {
                            return (
                                <PanelChoiceCard
                                    key={option.id}
                                    selected={serenataRole === option.id}
                                    selectionMode="radio"
                                    tabIndex={serenataRole === option.id || (!serenataRole && option.id === SERENATAS_ROLES[0]?.id) ? 0 : -1}
                                    disabled={saving}
                                    onClick={() => {
                                        setSerenataRole(option.id as SerenatasInitialRole);
                                        setFirstTask('');
                                    }}
                                    className="w-full"
                                >
                                    <span className="block font-semibold text-(--fg)">{option.label}</span>
                                    <span className="mt-1 block text-sm leading-5 text-(--fg-muted)">{option.description}</span>
                                </PanelChoiceCard>
                            );
                        }) : isSharedBusiness ? (
                            <div className="simple-card p-5">
                                <p className="font-semibold text-(--fg)">{companyName || 'Empresa'}</p>
                            </div>
                        ) : tiers.map((option) => (
                            <PanelChoiceCard
                                key={option.tier}
                                selected={accountKind === option.tier}
                                selectionMode="radio"
                                tabIndex={accountKind === option.tier || (!accountKind && option.tier === tiers[0]?.tier) ? 0 : -1}
                                disabled={saving}
                                onClick={() => {
                                    setAccountKind(option.tier);
                                    setSubtype(null);
                                    setSubtypeCustom('');
                                    setFirstTask('');
                                }}
                                className="w-full"
                            >
                                <span className="block font-semibold text-(--fg)">{option.label}</span>
                                <span className="mt-1 block text-sm leading-5 text-(--fg-muted)">{option.description}</span>
                            </PanelChoiceCard>
                        ))}
                    </div>
                    {!isSharedBusiness && accountKind === 'company' && isPersonalAccount === true ? (
                        <div className="mt-4 simple-card p-5">
                            {existingBusinessWorkspaceNames.length === 1 ? (
                                <>
                                    <p className="font-semibold text-(--fg)">Usaremos {existingBusinessWorkspaceName}</p>
                                    <p className="mt-1 text-sm leading-5 text-(--fg-muted)">Tu espacio personal seguirá disponible para cambiar cuando quieras.</p>
                                </>
                            ) : existingBusinessWorkspaceNames.length > 1 ? (
                                <>
                                    <p className="font-semibold text-(--fg)">Elige primero el espacio de empresa</p>
                                    <p className="mt-1 text-sm leading-5 text-(--fg-muted)">Pulsa “Ahora no”, cambia al espacio que quieres configurar y vuelve a continuar.</p>
                                </>
                            ) : (
                                <>
                                    <p className="font-semibold text-(--fg)">Tu cuenta personal se mantiene</p>
                                    <p className="mt-1 text-sm leading-5 text-(--fg-muted)">Al terminar, abriremos un espacio de empresa separado. Podrás volver al personal desde el selector.</p>
                                    <p className="mt-2 text-xs leading-4 text-(--fg-muted)">Es un espacio de trabajo en Simple; no constituye ni registra legalmente una empresa.</p>
                                </>
                            )}
                        </div>
                    ) : null}
                </>
            ) : step === 1 && vertical !== 'serenatas' ? (
                <>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup" aria-labelledby="role-onboarding-step-title" onKeyDown={handleRadioGroupKeyDown}>
                        {subtypeOptions.map((option) => (
                            <PanelChoiceCard
                                key={option.id}
                                selected={subtype === option.id}
                                selectionMode="radio"
                                tabIndex={subtype === option.id || (!subtype && option.id === subtypeOptions[0]?.id) ? 0 : -1}
                                disabled={saving}
                                onClick={() => {
                                    if (!accountKind) return;
                                    const normalized = normalizeOperatorSubtype(vertical, accountKind, option.id);
                                    setSubtype(normalized);
                                    if (!isOperatorSubtypeOther(normalized)) setSubtypeCustom('');
                                    setFirstTask('');
                                }}
                                className="min-h-24"
                            >
                                <span className="block font-semibold text-(--fg)">{option.label}</span>
                                {option.description ? <span className="mt-1 block text-sm leading-5 text-(--fg-muted)">{option.description}</span> : null}
                            </PanelChoiceCard>
                        ))}
                    </div>
                    {accountKind === 'company' ? (
                        <PanelField label={vertical === 'autos' ? 'Nombre de tu empresa o automotora' : 'Nombre de tu empresa o espacio'} required>
                            <input
                                value={resolvedCompanyName}
                                maxLength={160}
                                disabled={saving || isPersonalAccount === false || Boolean(existingBusinessWorkspaceName)}
                                onChange={(event) => setCompanyName(event.target.value)}
                                placeholder={vertical === 'autos' ? 'Ej. Automotora del Valle' : 'Ej. Inmobiliaria del Valle'}
                                className="form-input"
                            />
                        </PanelField>
                    ) : null}
                    {selectedCustomSubtype ? (
                        <PanelField label="Cuéntanos brevemente a qué te dedicas" required>
                            <input
                                value={subtypeCustom}
                                maxLength={160}
                                disabled={saving}
                                onChange={(event) => setSubtypeCustom(event.target.value)}
                                placeholder="Describe tu actividad"
                                className="form-input"
                            />
                        </PanelField>
                    ) : null}
                </>
            ) : (
                <>
                    <div className="grid gap-3" role="radiogroup" aria-labelledby="role-onboarding-step-title" onKeyDown={handleRadioGroupKeyDown}>
                        {tasks.map((task) => (
                            <PanelChoiceCard
                                key={task.id}
                                selected={firstTask === task.id}
                                selectionMode="radio"
                                tabIndex={firstTask === task.id || (!firstTask && task.id === tasks[0]?.id) ? 0 : -1}
                                disabled={saving}
                                onClick={() => setFirstTask(task.id)}
                                className="w-full"
                            >
                                <span className="block font-semibold text-(--fg)">{task.label}</span>
                                <span className="mt-1 block text-sm leading-5 text-(--fg-muted)">{task.description}</span>
                            </PanelChoiceCard>
                        ))}
                    </div>
                </>
            )}
        </WizardFrame>
    );
}
