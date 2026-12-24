'use client';

import { useEffect, useMemo, useState } from 'react';
import { IconCash, IconLoader2 } from '@tabler/icons-react';
import { MercadoPagoIntegrationCard } from '@simple/ui/integrations';
import {
    BusinessBookingPoliciesSection,
    PanelSectionSaveFooter,
    BusinessPaymentMethodsEditor,
    BUSINESS_PAYMENT_METHODS_PAGE,
    PanelBlockHeader,
    PanelCard,
    PanelNotice,
    PanelSwitch,
} from '@simple/ui/panel';
import {
    AGENDA_PRICING,
    businessPaymentMethodsFromRecord,
    emptyBusinessPaymentMethodsValue,
    generateBusinessBookingPolicies,
    getBusinessPaymentMethodsSaveError,
    serializeBusinessPaymentMethodsWrite,
    bookingTermsFromRecord,
    serializeBookingTermsWrite,
    type BusinessPaymentMethodsValue,
} from '@simple/utils';
import { confirmWhatsappPack, fetchAgendaProfile, saveAgendaProfile, startWhatsappPackCheckout, type AgendaProfile } from '@/lib/agenda-api';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import {
    DepositSettingsFields,
    depositFormError,
    depositFormFromProfile,
    type DepositForm,
} from '@/components/panel/payments/deposit-settings-fields';
import { BookingRulesEditor, RuleDisclosure } from '@/components/panel/booking-rules-editor';
import { agendaNoShowPolicySentence } from '@simple/utils';
import { NoShowPolicyFields } from '@/components/panel/payments/no-show-policy-fields';
import { MercadoPagoFeeNotice } from '@/components/panel/payments/mercadopago-fee-notice';

type BookingForm = {
    confirmationMode: 'auto' | 'manual';
    allowsRecurrentBooking: boolean;
    whatsappRemindersEnabled: boolean;
    bookingWindowDays: number;
    cancellationHours: number;
    minNoticeHours: number;
    bookingTermsText: string;
    noShowPolicy: string;
};

function applyProfileToBookingForm(profile: AgendaProfile): BookingForm {
    return {
        confirmationMode: (profile.confirmationMode as 'auto' | 'manual') ?? 'auto',
        allowsRecurrentBooking: profile.allowsRecurrentBooking ?? true,
        whatsappRemindersEnabled: profile.whatsappRemindersEnabled ?? true,
        bookingWindowDays: profile.bookingWindowDays ?? 30,
        cancellationHours: profile.cancellationHours ?? 24,
        minNoticeHours: profile.minNoticeHours ?? 0,
        bookingTermsText: bookingTermsFromRecord(profile),
        noShowPolicy: profile.depositNoShowPolicy ?? 'forfeit',
    };
}

function bookingFormDirty(profile: AgendaProfile, form: BookingForm): boolean {
    return form.confirmationMode !== ((profile.confirmationMode as 'auto' | 'manual') ?? 'auto')
        || form.allowsRecurrentBooking !== (profile.allowsRecurrentBooking ?? true)
        || form.whatsappRemindersEnabled !== (profile.whatsappRemindersEnabled ?? true)
        || form.bookingWindowDays !== (profile.bookingWindowDays ?? 30)
        || form.cancellationHours !== (profile.cancellationHours ?? 24)
        || form.minNoticeHours !== (profile.minNoticeHours ?? 0)
        || form.bookingTermsText !== bookingTermsFromRecord(profile)
        || form.noShowPolicy !== (profile.depositNoShowPolicy ?? 'forfeit');
}

function paymentFormDirty(profile: AgendaProfile, form: BusinessPaymentMethodsValue, deposit?: DepositForm | null, acceptsCash?: boolean): boolean {
    const baseline = businessPaymentMethodsFromRecord(profile);
    if (JSON.stringify(form) !== JSON.stringify(baseline)) return true;
    if (acceptsCash !== undefined && acceptsCash !== Boolean(profile.acceptsCash)) return true;
    return deposit ? JSON.stringify(deposit) !== JSON.stringify(depositFormFromProfile(profile)) : false;
}

type PackNotice = { tone: 'success' | 'warning' | 'error'; text: string };

/** Al volver de Mercado Pago: lee el resultado, confirma la recarga y limpia la dirección. */
async function resolveWhatsappPackReturn(): Promise<{ notice: PackNotice; quota?: AgendaProfile['whatsappQuota'] | null } | null> {
    const url = new URL(window.location.href);
    const outcome = url.searchParams.get('wa_pack');
    if (!outcome) return null;
    const paymentId = url.searchParams.get('payment_id') ?? url.searchParams.get('collection_id') ?? '';
    window.history.replaceState(null, '', url.pathname);

    if (outcome === 'failure') return { notice: { tone: 'error', text: 'El pago no se completó y la recarga no se sumó.' } };
    if (outcome === 'success' && paymentId && paymentId !== 'null') {
        const result = await confirmWhatsappPack(paymentId);
        if (result.ok) {
            return {
                notice: { tone: 'success', text: `Listo: sumamos ${result.creditsAdded ?? AGENDA_PRICING.whatsappPackSize} recordatorios por WhatsApp a tu cuenta.` },
                quota: result.whatsappQuota,
            };
        }
    }
    return { notice: { tone: 'warning', text: 'Tu pago está en proceso. La recarga se suma sola apenas Mercado Pago lo apruebe.' } };
}

export function AgendaConfiguracionesContent({ section = 'all' }: { section?: 'all' | 'rules' | 'reminders' | 'payments' }) {
    const vocab = useAgendaVocab();
    const showRules = section === 'all' || section === 'rules';
    const showReminders = section === 'all' || section === 'reminders';
    const showPayments = section === 'all' || section === 'payments';
    const [profile, setProfile] = useState<AgendaProfile | null>(null);
    const [bookingForm, setBookingForm] = useState<BookingForm | null>(null);
    const [paymentForm, setPaymentForm] = useState<BusinessPaymentMethodsValue>(emptyBusinessPaymentMethodsValue());
    const [depositForm, setDepositForm] = useState<DepositForm | null>(null);
    const [acceptsCash, setAcceptsCash] = useState(false);
    const [mpConnected, setMpConnected] = useState(false);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');
    const [saved, setSaved] = useState(false);
    const [generatingPolicies, setGeneratingPolicies] = useState(false);
    const [policiesError, setPoliciesError] = useState<string | null>(null);
    const [packNotice, setPackNotice] = useState<PackNotice | null>(null);
    const [packLoading, setPackLoading] = useState(false);

    useEffect(() => {
        let active = true;
        const load = async () => {
            setLoading(true);
            setLoadError(false);
            try {
                const loaded = await fetchAgendaProfile();
                if (!active) return;
                if (!loaded) {
                    setLoadError(true);
                    return;
                }
                const packReturn = showReminders ? await resolveWhatsappPackReturn() : null;
                if (packReturn) setPackNotice(packReturn.notice);
                if (!active) return;
                setProfile(packReturn?.quota ? { ...loaded, whatsappQuota: packReturn.quota } : loaded);
                setBookingForm(applyProfileToBookingForm(loaded));
                setPaymentForm(businessPaymentMethodsFromRecord(loaded));
                setDepositForm(depositFormFromProfile(loaded));
                setAcceptsCash(Boolean(loaded.acceptsCash));
                setMpConnected(Boolean(loaded.mpConnected));
            } catch {
                if (active) setLoadError(true);
            } finally {
                if (active) setLoading(false);
            }
        };
        void load();
        return () => { active = false; };
    }, [loadAttempt, showReminders]);

    const buyWhatsappPack = async () => {
        setPackLoading(true);
        setPackNotice(null);
        const result = await startWhatsappPackCheckout();
        if (result.ok && result.checkoutUrl) {
            window.location.href = result.checkoutUrl;
            return;
        }
        setPackNotice({ tone: 'error', text: result.error ?? 'No pudimos iniciar el pago de la recarga.' });
        setPackLoading(false);
    };

    const setBooking = <K extends keyof BookingForm>(key: K, value: BookingForm[K]) => {
        setSaved(false);
        setBookingForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    };

    const rulesDirty = useMemo(() => {
        if (!profile || !bookingForm) return false;
        return bookingFormDirty(profile, bookingForm);
    }, [profile, bookingForm]);

    const paymentsDirty = useMemo(() => {
        if (!profile) return false;
        return paymentFormDirty(profile, paymentForm, depositForm, acceptsCash);
    }, [profile, paymentForm, depositForm, acceptsCash]);

    const remindersDirty = useMemo(() => {
        if (!profile || !bookingForm) return false;
        return applyProfileToBookingForm(profile).whatsappRemindersEnabled !== bookingForm.whatsappRemindersEnabled;
    }, [profile, bookingForm]);

    const profileDirty = useMemo(() => {
        if (!profile || !bookingForm) return false;
        if (section === 'reminders') return applyProfileToBookingForm(profile).whatsappRemindersEnabled !== bookingForm.whatsappRemindersEnabled;
        if (section === 'rules') return bookingFormDirty(profile, bookingForm);
        if (section === 'payments') return paymentFormDirty(profile, paymentForm, depositForm, acceptsCash);
        return bookingFormDirty(profile, bookingForm) || paymentFormDirty(profile, paymentForm, depositForm, acceptsCash);
    }, [profile, bookingForm, paymentForm, depositForm, acceptsCash, section]);

    const hasChanges = section === 'rules'
        ? rulesDirty
        : section === 'reminders'
            ? remindersDirty
        : section === 'payments'
            ? paymentsDirty
            : (rulesDirty || paymentsDirty);

    const handleGeneratePolicies = async () => {
        if (!profile || !bookingForm) return;
        setGeneratingPolicies(true);
        setPoliciesError(null);
        const result = await generateBusinessBookingPolicies({
            vertical: 'agenda',
            profession: profile.profession ?? '',
            displayName: profile.displayName ?? '',
            cancellationHours: bookingForm.cancellationHours,
            bookingWindowDays: bookingForm.bookingWindowDays,
            existingText: bookingForm.bookingTermsText,
            clientLabel: vocab.client,
        });
        setGeneratingPolicies(false);
        if (result.ok && result.text) {
            setBooking('bookingTermsText', result.text);
        } else {
            setPoliciesError(result.error || 'No pudimos generar las políticas. Intenta de nuevo en un momento.');
        }
    };

    const handleSave = async () => {
        if (!bookingForm) return;
        if (showPayments) {
            const paymentError = getBusinessPaymentMethodsSaveError(paymentForm)
                ?? (paymentForm.requiresAdvancePayment && depositForm ? depositFormError(depositForm) : null);
            if (paymentError) {
                setSaveError(paymentError);
                return;
            }
        }
        setSaving(true);
        setSaveError('');
        setSaved(false);

        if (profileDirty) {
            const { noShowPolicy: _noShowPolicy, ...bookingFormFields } = bookingForm;
            const payload: Record<string, unknown> = {
                ...(showRules ? {
                    ...bookingFormFields,
                    depositNoShowPolicy: bookingForm.noShowPolicy,
                    ...serializeBookingTermsWrite(bookingForm.bookingTermsText),
                } : {}),
                ...(showReminders && !showRules ? { whatsappRemindersEnabled: bookingForm.whatsappRemindersEnabled } : {}),
                ...(showPayments ? { ...serializeBusinessPaymentMethodsWrite(paymentForm), acceptsCash } : {}),
                ...(showPayments && depositForm ? {
                    advancePaymentMode: depositForm.advancePaymentMode,
                    depositType: depositForm.depositType,
                    ...(depositForm.advancePaymentMode === 'deposit' || depositFormError(depositForm) === null
                        ? { depositValue: Number(depositForm.depositValue) }
                        : {}),
                } : {}),
            };
            const result = await saveAgendaProfile(payload);
            if (!result.ok) {
                setSaving(false);
                setSaveError(result.error ?? 'No se pudo guardar la configuración.');
                return;
            }
            const nextProfile = result.profile ?? (profile ? { ...profile, ...payload } as AgendaProfile : null);
            if (nextProfile) {
                setProfile(nextProfile);
                if (showRules || showReminders) setBookingForm(applyProfileToBookingForm(nextProfile));
                if (showPayments) {
                    setPaymentForm(businessPaymentMethodsFromRecord(nextProfile));
                    setDepositForm(depositFormFromProfile(nextProfile));
                    setAcceptsCash(Boolean(nextProfile.acceptsCash));
                }
            }
        }

        setSaving(false);
        setSaved(true);
        setTimeout(() => setSaved(false), 2500);
    };

    if (loadError) {
        return (
            <PanelNotice tone="error">
                <p>No pudimos cargar los ajustes de reservas.</p>
                <button type="button" className="mt-2 font-semibold underline" onClick={() => setLoadAttempt((attempt) => attempt + 1)}>Reintentar</button>
            </PanelNotice>
        );
    }
    if (loading || !bookingForm) {
        return (
            <div className="flex items-center gap-2 text-sm text-fg-muted">
                <IconLoader2 size={16} className="animate-spin" /> Cargando configuración…
            </div>
        );
    }

    const automaticSelected = bookingForm.confirmationMode === 'auto';

    return (
        <div className="flex w-full min-w-0 flex-col gap-7">
            {showRules ? (
                <>
                    <section className="space-y-4">
                        <BookingRulesEditor
                            minNoticeHours={bookingForm.minNoticeHours}
                            bookingWindowDays={bookingForm.bookingWindowDays}
                            cancellationHours={bookingForm.cancellationHours}
                            automatic={automaticSelected}
                            allowsRecurrentBooking={bookingForm.allowsRecurrentBooking}
                            agendaClosed={profile?.acceptingBookings === false}
                            clientLabel={vocab.client}
                            clientsLabel={vocab.clients}
                            onMinNoticeHoursChange={(value) => setBooking('minNoticeHours', value)}
                            onBookingWindowDaysChange={(value) => setBooking('bookingWindowDays', value)}
                            onCancellationHoursChange={(value) => setBooking('cancellationHours', value)}
                            onAutomaticChange={(value) => setBooking('confirmationMode', value ? 'auto' : 'manual')}
                            onAllowsRecurrentBookingChange={(value) => setBooking('allowsRecurrentBooking', value)}
                        />

                        <RuleDisclosure
                            title={`Si el ${vocab.client} no llega`}
                            summary={profile?.requiresAdvancePayment
                                ? agendaNoShowPolicySentence(bookingForm.noShowPolicy, bookingForm.cancellationHours)
                                : 'Solo aplica si pides pago por adelantado.'}
                        >
                            <NoShowPolicyFields
                                value={bookingForm.noShowPolicy}
                                onChange={(next) => setBooking('noShowPolicy', next)}
                                cancellationHours={bookingForm.cancellationHours}
                                clientLabel={vocab.client}
                                requiresAdvancePayment={Boolean(profile?.requiresAdvancePayment)}
                            />
                        </RuleDisclosure>

                        <RuleDisclosure
                            title="Condiciones que aceptan al reservar"
                            summary={bookingForm.bookingTermsText.trim() || 'Sin condiciones escritas. Puedes generarlas con IA.'}
                        >
                            <BusinessBookingPoliciesSection
                                value={bookingForm.bookingTermsText}
                                onChange={(next) => setBooking('bookingTermsText', next)}
                                clientLabel={vocab.client}
                                generating={generatingPolicies}
                                generateError={policiesError}
                                onGenerate={handleGeneratePolicies}
                            />
                        </RuleDisclosure>
                    </section>
                </>
            ) : null}

            {showReminders ? (
                <>
                    {packNotice ? <PanelNotice tone={packNotice.tone}>{packNotice.text}</PanelNotice> : null}
                    {profile?.whatsappQuota ? (
                        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-3">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                    <h3 className="text-sm font-semibold text-fg">
                                        Recordatorios automáticos por WhatsApp
                                    </h3>
                                    <p className="text-xs mt-0.5 text-fg-muted">
                                        {profile.whatsappQuota.cloudConfigured
                                            ? 'Se envían 24 horas antes de la cita con botón de confirmación. Al agotarse la cuota del mes, siguen saliendo gratis por email y puedes enviar por wa.me en 1 clic.'
                                            : 'La conexión oficial de SimpleAgenda con WhatsApp está pendiente de configuración en Meta. Mientras tanto, los recordatorios por email y el contacto manual por wa.me siguen disponibles.'}
                                    </p>
                                </div>
                                {profile.whatsappQuota.planLimit > 0 && profile.whatsappQuota.cloudConfigured ? (
                                    <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer shrink-0 text-fg">
                                        <input
                                            type="checkbox"
                                            checked={bookingForm.whatsappRemindersEnabled}
                                            onChange={(e) => setBooking('whatsappRemindersEnabled', e.target.checked)}
                                            disabled={saving}
                                        />
                                        <span>{bookingForm.whatsappRemindersEnabled ? 'Activados' : 'Pausados'}</span>
                                    </label>
                                ) : profile.whatsappQuota.planLimit > 0 ? (
                                    <span className="text-xs font-medium shrink-0 text-fg-muted">
                                        Configuración pendiente
                                    </span>
                                ) : null}
                            </div>

                            {profile.whatsappQuota.totalLimit > 0 ? (
                                <div className="space-y-1.5">
                                    <div className="flex items-center justify-between text-xs">
                                        <span className="text-fg-secondary">
                                            Cuota mensual incluida
                                        </span>
                                        <span className="font-semibold text-fg">
                                            {profile.whatsappQuota.used} / {profile.whatsappQuota.totalLimit} usados
                                        </span>
                                    </div>
                                    <div className="h-2 overflow-hidden rounded-full bg-[var(--border)]">
                                        <div
                                            className="h-full rounded-full bg-[var(--accent)] transition-all"
                                            style={{
                                                width: `${Math.min(100, (profile.whatsappQuota.used / profile.whatsappQuota.totalLimit) * 100)}%`,
                                            }}
                                        />
                                    </div>
                                    <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-[11px] text-fg-muted">
                                            {profile.whatsappQuota.extraCredits > 0
                                                ? `Incluye ${profile.whatsappQuota.extraCredits} créditos prepago adicionales.`
                                                : '¿Necesitas más envíos este mes?'}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => void buyWhatsappPack()}
                                            disabled={packLoading}
                                            className="text-xs font-semibold hover:underline text-accent-ink disabled:opacity-60"
                                        >
                                            {packLoading
                                                ? 'Abriendo Mercado Pago…'
                                                : `Recargar +${AGENDA_PRICING.whatsappPackSize} WhatsApps ($${AGENDA_PRICING.whatsappPackNetClp.toLocaleString('es-CL')} + IVA) →`}
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <p className="text-xs text-fg-muted">
                                    Tu plan actual incluye recordatorios automáticos por email y envío manual por wa.me. Activa Pro (50/mes) o Negocios (120/mes) para envíos automáticos por WhatsApp.
                                </p>
                            )}
                        </section>
                    ) : (
                        <p className="text-xs text-fg-muted">
                            Los recordatorios por correo se envían solos 24 horas antes de cada cita.
                        </p>
                    )}
                </>
            ) : null}

            {showPayments ? (
                <section id="cobros" className={`scroll-mt-24 space-y-4 ${showRules ? 'border-t border-[var(--border)] pt-6' : ''}`}>
                    <PanelBlockHeader
                        title="Cómo te pagan"
                        description={BUSINESS_PAYMENT_METHODS_PAGE.description}
                        className="mb-0"
                    />
                    <BusinessPaymentMethodsEditor
                        value={paymentForm}
                        advancePaymentIsDeposit={depositForm?.advancePaymentMode === 'deposit'}
                        onChange={(next) => {
                            setSaved(false);
                            setPaymentForm(next);
                        }}
                        onSave={handleSave}
                        hideSaveButton
                        showSubscriptionNotice={false}
                        mercadoPago={{
                            mode: 'oauth',
                            connected: mpConnected,
                            inlineCard: true,
                        }}
                        advancePaymentSlot={depositForm ? (
                            <DepositSettingsFields
                                value={depositForm}
                                onChange={(next) => {
                                    setSaved(false);
                                    setDepositForm(next);
                                }}
                                cancellationHours={profile?.cancellationHours ?? 24}
                                clientLabel={vocab.client}
                            />
                        ) : null}
                        mercadoPagoSlot={(
                            <div id="mercadopago" className="scroll-mt-24">
                                <MercadoPagoIntegrationCard
                                    embedded
                                    vertical="agenda"
                                    description="Cobros online con tarjeta o débito en tu cuenta de MercadoPago. Sin comisión de Simple."
                                    subscriptionHref="/panel/configuracion/plan"
                                    lockedHint="Disponible con Pro, Negocios o una prueba activa."
                                    onConnectionChange={setMpConnected}
                                    extraControl={(
                                        <PanelSwitch
                                            checked={paymentForm.acceptsMp}
                                            onChange={(next: boolean) => {
                                                setSaved(false);
                                                setPaymentForm((curr) => ({ ...curr, acceptsMp: next }));
                                            }}
                                            ariaLabel={paymentForm.acceptsMp ? 'Dejar de aceptar MercadoPago' : 'Aceptar MercadoPago'}
                                        />
                                    )}
                                />
                                <MercadoPagoFeeNotice clientLabel={vocab.client} />
                            </div>
                        )}
                        copy={{
                            advancePaymentDescription: `Aplica a cualquier método activo. El ${vocab.client} verá las instrucciones antes de confirmar.`,
                            advancePaymentInstructionsHint: `Se muestran al ${vocab.client} en la pantalla de confirmación.`,
                            transferDescription: `El ${vocab.client} recibirá tus datos para transferirte.`,
                        }}
                    />
                    <PanelCard size="md">
                        <div className="flex items-start justify-between gap-4">
                            <div className="flex min-w-0 flex-1 items-start gap-3">
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
                                    <IconCash size={18} />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-sm font-semibold text-fg">Efectivo en la consulta</p>
                                    <p className="mt-0.5 text-xs text-fg-muted">
                                        Tu {vocab.client} verá que puede pagarte en efectivo al llegar. Aplica cuando no le pides pago anticipado.
                                        Lo que marques como pagado en efectivo aparece en la caja de Pagados.
                                    </p>
                                </div>
                            </div>
                            <PanelSwitch
                                checked={acceptsCash}
                                onChange={(next: boolean) => { setSaved(false); setAcceptsCash(next); }}
                                ariaLabel={acceptsCash ? 'Dejar de aceptar efectivo' : 'Aceptar efectivo en la consulta'}
                            />
                        </div>
                    </PanelCard>
                </section>
            ) : null}

            {section === 'reminders' && !(profile?.whatsappQuota?.cloudConfigured && profile.whatsappQuota.planLimit > 0) ? null : (
                <div className={section === 'rules' && hasChanges ? 'sticky bottom-24 z-20 rounded-2xl border border-(--border) bg-(--surface) px-4 pb-3 pt-1 shadow-lg lg:bottom-4' : undefined}>
                    <PanelSectionSaveFooter
                        saving={saving}    
                        saved={saved}    
                        saveError={saveError}    
                        disabled={!hasChanges}    
                        onSave={handleSave}
                    />
                </div>
            )}
        </div>
    );
}
