'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { IconLoader2, IconAlertCircle } from '@tabler/icons-react';
import {
    BusinessSchedulePanel,
    usePanelUndo,
    type BusinessBlockedDaysFormState,
} from '@simple/ui/panel';
import {
    buildFullWeekScheduleDays,
    BUSINESS_SCHEDULE_DEFAULTS,
    BUSINESS_SCHEDULE_TYPICAL_WEEK_SAVE,
    DEFAULT_TIMEZONE,
    deriveCommonWeeklyBreak,
    mapWeeklyRulesForSave,
    parseDateTimeInTimezone,
    ruleKeyFromDayOfWeek,
    validateWeeklyScheduleState,
    type CommonWeeklyBreak,
} from '@simple/utils';
import {
    fetchAgendaAvailability,
    fetchAgendaProfile,
    fetchAgendaServices,
    replaceAgendaAvailability,
    createBlockedSlot,
    deleteBlockedSlot,
    notifyAgendaSetupChanged,
    type AvailabilityRule,
    type BlockedSlot,
} from '@/lib/agenda-api';

type RuleDraft = {
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    isActive: boolean;
    modality: string;
};

function buildSnapshot(
    alwaysOpen: boolean,
    scheduleNote: string,
    weeklyBreak: CommonWeeklyBreak,
    rules: RuleDraft[],
): string {
    return JSON.stringify({ alwaysOpen, scheduleNote, weeklyBreak, rules });
}

function rulesFromAvailability(data: AvailabilityRule[]): RuleDraft[] {
    return buildFullWeekScheduleDays<AvailabilityRule>(data, {
        defaultStartTime: BUSINESS_SCHEDULE_DEFAULTS.startTime,
        defaultEndTime: BUSINESS_SCHEDULE_DEFAULTS.endTime,
        defaultActive: BUSINESS_SCHEDULE_DEFAULTS.defaultActive,
    }).map((rule) => ({
        dayOfWeek: rule.dayOfWeek,
        startTime: rule.startTime ?? BUSINESS_SCHEDULE_DEFAULTS.startTime,
        endTime: rule.endTime ?? BUSINESS_SCHEDULE_DEFAULTS.endTime,
        isActive: rule.isActive !== false,
        modality: rule.modality ?? 'both',
    }));
}

export function AgendaScheduleContent() {
    const undo = usePanelUndo();
    const [rules, setRules] = useState<RuleDraft[]>([]);
    const [blockedSlots, setBlockedSlots] = useState<BlockedSlot[]>([]);
    const [alwaysOpen, setAlwaysOpen] = useState(false);
    const [scheduleNote, setScheduleNote] = useState('');
    const [weeklyBreak, setWeeklyBreak] = useState<CommonWeeklyBreak>({ enabled: false, startTime: '13:00', endTime: '14:00' });
    const [savedSnapshot, setSavedSnapshot] = useState('');
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [defaultError, setDefaultError] = useState('');
    const [weeklySaving, setWeeklySaving] = useState(false);
    const [weeklyStatus, setWeeklyStatus] = useState('');
    const [ruleErrors, setRuleErrors] = useState<Record<string, string>>({});
    const [breakError, setBreakError] = useState('');
    const [loadingDefault, setLoadingDefault] = useState(false);

    const [showBlockedForm, setShowBlockedForm] = useState(false);
    const [blockedForm, setBlockedForm] = useState<BusinessBlockedDaysFormState>({
        mode: 'fullDay',
        startDate: '',
        endDate: '',
        startTime: '09:00',
        endTime: '10:00',
        reason: '',
    });
    const [businessTimezone, setBusinessTimezone] = useState(DEFAULT_TIMEZONE);
    // Cómo se puede atender según los servicios activos (sin servicios, según «Dónde atiendes»).
    const [offered, setOffered] = useState({ online: false, presential: false });

    const load = async () => {
        setLoading(true);
        setLoadError('');
        try {
            const [data, profile, services] = await Promise.all([
                fetchAgendaAvailability(),
                fetchAgendaProfile().catch(() => null),
                fetchAgendaServices().catch(() => []),
            ]);
            const active = services.filter((service) => service.isActive !== false);
            setOffered(active.length > 0
                ? { online: active.some((service) => service.isOnline), presential: active.some((service) => service.isPresential) }
                : { online: Boolean(profile?.servesOnline), presential: Boolean(profile?.servesPresential) });
            if (profile?.timezone) setBusinessTimezone(profile.timezone);
            const nextRules = rulesFromAvailability(data.rules);
            const breakConfig = deriveCommonWeeklyBreak(data.rules);
            setRules(nextRules);
            setBlockedSlots(data.blockedSlots.slice().sort((a, b) => a.startsAt.localeCompare(b.startsAt)));
            setAlwaysOpen(data.alwaysOpen);
            setScheduleNote(data.scheduleNote ?? '');
            setWeeklyBreak(breakConfig);
            setSavedSnapshot(buildSnapshot(data.alwaysOpen, data.scheduleNote ?? '', breakConfig, nextRules));
            setWeeklyStatus('');
            setBreakError('');
            setRuleErrors({});
        } catch {
            setLoadError('No se pudo cargar el horario. Verifica tu conexión e intenta de nuevo.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { void load(); }, []);

    const weeklyDirty = useMemo(
        () => buildSnapshot(alwaysOpen, scheduleNote, weeklyBreak, rules) !== savedSnapshot,
        [alwaysOpen, scheduleNote, weeklyBreak, rules, savedSnapshot],
    );

    const setDraft = (key: string, field: 'startTime' | 'endTime', value: string) => {
        const dayOfWeek = Number(key.replace('day-', ''));
        setRules((prev) => prev.map((rule) => (
            rule.dayOfWeek === dayOfWeek ? { ...rule, [field]: value } : rule
        )));
        setWeeklyStatus('');
        setRuleErrors((prev) => {
            if (!(key in prev)) return prev;
            const next = { ...prev };
            delete next[key];
            return next;
        });
    };

    const handleToggle = (key: string) => {
        const dayOfWeek = Number(key.replace('day-', ''));
        setRules((prev) => prev.map((rule) => (
            rule.dayOfWeek === dayOfWeek ? { ...rule, isActive: !rule.isActive } : rule
        )));
        setWeeklyStatus('');
    };

    const handleModalityChange = (key: string, value: string) => {
        const dayOfWeek = Number(key.replace('day-', ''));
        setRules((prev) => prev.map((rule) => (rule.dayOfWeek === dayOfWeek ? { ...rule, modality: value } : rule)));
        setWeeklyStatus('');
    };

    const handleSaveWeeklyRules = async () => {
        const { ruleErrors: nextErrors, breakError: nextBreakError } = validateWeeklyScheduleState({
            alwaysOpen,
            rules,
            weeklyBreak,
        });
        setRuleErrors(nextErrors);
        setBreakError(nextBreakError ?? '');
        if (nextBreakError || Object.keys(nextErrors).length > 0) return;

        setWeeklySaving(true);
        setWeeklyStatus('');
        const result = await replaceAgendaAvailability(
            mapWeeklyRulesForSave(rules, { alwaysOpen, weeklyBreak }).map((rule) => ({
                ...rule,
                modality: rules.find((item) => item.dayOfWeek === rule.dayOfWeek)?.modality ?? 'both',
            })),
            { alwaysOpen, scheduleNote: scheduleNote.trim() || null },
        );
        setWeeklySaving(false);
        if (!result.ok) {
            setWeeklyStatus(result.error ?? 'No se pudo guardar el horario.');
            return;
        }
        const breakConfig = result.rules ? deriveCommonWeeklyBreak(result.rules) : weeklyBreak;
        setWeeklyBreak(breakConfig);
        setSavedSnapshot(buildSnapshot(alwaysOpen, scheduleNote, breakConfig, rules));
        setWeeklyStatus('Guardado');
        notifyAgendaSetupChanged();
    };

    const handleLoadDefaults = async () => {
        setLoadingDefault(true);
        setDefaultError('');
        const result = await replaceAgendaAvailability(BUSINESS_SCHEDULE_TYPICAL_WEEK_SAVE, {
            alwaysOpen: false,
            scheduleNote: null,
        });
        if (!result.ok) {
            setDefaultError(result.error ?? 'No se pudo cargar el horario típico.');
            setLoadingDefault(false);
            return;
        }
        await load();
        notifyAgendaSetupChanged();
        setLoadingDefault(false);
    };

    const resetBlockedForm = () => {
        setShowBlockedForm(false);
        setBlockedForm({
            mode: 'fullDay',
            startDate: '',
            endDate: '',
            startTime: '09:00',
            endTime: '10:00',
            reason: '',
        });
    };

    const handleAddBlockedSlot = async () => {
        let startsAtIso: string;
        let endsAtIso: string;
        let error = '';

        if (blockedForm.mode === 'fullDay') {
            if (!blockedForm.startDate || !blockedForm.endDate) error = 'Selecciona las fechas de inicio y fin.';
            else if (blockedForm.endDate < blockedForm.startDate) error = 'La fecha de fin debe ser igual o posterior a la de inicio.';
            else {
                startsAtIso = parseDateTimeInTimezone(`${blockedForm.startDate}T00:00:00`, businessTimezone).toISOString();
                endsAtIso = parseDateTimeInTimezone(`${blockedForm.endDate}T23:59:59`, businessTimezone).toISOString();
            }
        } else if (!blockedForm.startDate) {
            error = 'Selecciona la fecha del bloqueo.';
        } else if (blockedForm.endTime <= blockedForm.startTime) {
            error = 'La hora de fin debe ser posterior a la de inicio.';
        } else {
            startsAtIso = parseDateTimeInTimezone(`${blockedForm.startDate}T${blockedForm.startTime}:00`, businessTimezone).toISOString();
            endsAtIso = parseDateTimeInTimezone(`${blockedForm.startDate}T${blockedForm.endTime}:00`, businessTimezone).toISOString();
        }

        if (error) {
            setBlockedForm((prev) => ({ ...prev, error }));
            return;
        }

        setBlockedForm((prev) => ({ ...prev, saving: true, error: '' }));
        const result = await createBlockedSlot({
            startsAt: startsAtIso!,
            endsAt: endsAtIso!,
            reason: blockedForm.reason || undefined,
        });
        setBlockedForm((prev) => ({ ...prev, saving: false }));
        if (!result.ok) {
            setBlockedForm((prev) => ({ ...prev, error: result.error ?? 'Error al guardar el bloqueo.' }));
            return;
        }
        if (result.slot) {
            setBlockedSlots((prev) => [...prev, result.slot!].sort((a, b) => a.startsAt.localeCompare(b.startsAt)));
        }
        resetBlockedForm();
    };

    const handleDeleteBlockedSlot = (id: string) => {
        const slot = blockedSlots.find((s) => s.id === id);
        if (!slot) return;
        setBlockedSlots((prev) => prev.filter((s) => s.id !== id));
        undo.run({
            message: 'Bloqueo quitado',
            commit: () => deleteBlockedSlot(id),
            revert: () => setBlockedSlots((prev) => (prev.some((s) => s.id === id) ? prev : [...prev, slot].sort((a, b) => a.startsAt.localeCompare(b.startsAt)))),
            errorMessage: 'No pudimos quitar el bloqueo.',
        });
    };

    const scheduleDays = useMemo(
        () => buildFullWeekScheduleDays(rules, {
            defaultStartTime: BUSINESS_SCHEDULE_DEFAULTS.startTime,
            defaultEndTime: BUSINESS_SCHEDULE_DEFAULTS.endTime,
            defaultActive: BUSINESS_SCHEDULE_DEFAULTS.defaultActive,
        }).map((rule) => ({
            key: ruleKeyFromDayOfWeek(rule.dayOfWeek),
            dayOfWeek: rule.dayOfWeek,
            dayLabel: rule.dayLabel,
            startTime: rule.startTime,
            endTime: rule.endTime,
            isActive: rule.isActive,
        })),
        [rules],
    );

    const unbookable = (['online', 'presential'] as const).flatMap((value) => {
        // Sin ninguna modalidad conocida no hay nada que comparar.
        if (alwaysOpen || offered[value] || !(offered.online || offered.presential)) return [];
        const names = scheduleDays
            .filter((day) => day.isActive && rules.find((rule) => rule.dayOfWeek === day.dayOfWeek)?.modality === value)
            .map((day) => day.dayLabel.toLowerCase());
        return names.length > 0 ? [{ value, names: names.join(', ') }] : [];
    });

    // Se elige por día solo si hay servicios de las dos formas, o para corregir un día que quedó sin reservas.
    const mixedModality = (offered.online && offered.presential) || unbookable.length > 0;

    if (loading) {
        return (
            <div className="flex items-center gap-2 text-sm text-fg-muted">
                <IconLoader2 size={16} className="animate-spin" /> Cargando horario...
            </div>
        );
    }

    if (loadError) {
        return (
            <div className="space-y-4">
                <div className="rounded-2xl border px-5 py-4 text-sm flex items-center gap-3" style={{ borderColor: 'var(--color-error-border)', background: 'var(--color-error-bg)', color: 'var(--color-error)' }}>
                    <IconAlertCircle size={16} className="shrink-0" />
                    <div>
                        <p className="font-medium">{loadError}</p>
                        <button type="button" className="underline text-xs mt-1 opacity-80 hover:opacity-100" onClick={() => void load()}>
                            Reintentar
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {defaultError ? (
                <div className="mb-4 rounded-2xl border px-4 py-3 text-sm flex items-center gap-2" style={{ borderColor: 'var(--color-error-border)', background: 'var(--color-error-bg)', color: 'var(--color-error)' }}>
                    <IconAlertCircle size={15} className="shrink-0" />
                    {defaultError}
                </div>
            ) : null}

            {unbookable.map((item) => (
                <div key={item.value} role="status" className="flex items-start gap-2 rounded-2xl border border-(--color-warning-border) bg-(--color-warning-bg) px-4 py-3 text-sm text-fg">
                    <IconAlertCircle size={16} className="mt-0.5 shrink-0" />
                    <p>
                        No recibirás reservas el {item.names}: está como solo {item.value === 'online' ? 'online' : 'presencial'} y
                        ninguno de tus servicios activos se atiende así. <Link href="/panel/mis-servicios" className="underline underline-offset-2">Revisar servicios</Link>
                    </p>
                </div>
            ))}

            <div id="agenda-availability" className="scroll-mt-24">
            <BusinessSchedulePanel
                hideTitle
                days={scheduleDays}
                alwaysOpen={alwaysOpen}
                onAlwaysOpenChange={alwaysOpen ? (value) => {
                    setAlwaysOpen(value);
                    setWeeklyStatus('');
                } : undefined}
                onStartTimeChange={(key, value) => setDraft(key, 'startTime', value)}
                onEndTimeChange={(key, value) => setDraft(key, 'endTime', value)}
                onDayToggle={handleToggle}
                onModalityChange={mixedModality && !alwaysOpen ? handleModalityChange : undefined}
                dayModality={Object.fromEntries(rules.map((rule) => [ruleKeyFromDayOfWeek(rule.dayOfWeek), rule.modality]))}
                weeklyBreak={{
                    enabled: weeklyBreak.enabled,
                    startTime: weeklyBreak.startTime,
                    endTime: weeklyBreak.endTime,
                    onEnabledChange: (enabled) => {
                        setWeeklyBreak((prev) => ({ ...prev, enabled }));
                        setBreakError('');
                        setWeeklyStatus('');
                    },
                    onStartTimeChange: (value) => {
                        setWeeklyBreak((prev) => ({ ...prev, startTime: value }));
                        setBreakError('');
                        setWeeklyStatus('');
                    },
                    onEndTimeChange: (value) => {
                        setWeeklyBreak((prev) => ({ ...prev, endTime: value }));
                        setBreakError('');
                        setWeeklyStatus('');
                    },
                    error: breakError || null,
                }}
                fieldsDisabled={alwaysOpen}
                showLoadTypicalSchedule
                onLoadTypicalSchedule={() => void handleLoadDefaults()}
                loadingTypicalSchedule={loadingDefault}
                blockedSlots={blockedSlots}
                showBlockedForm={showBlockedForm}
                onShowBlockedFormChange={setShowBlockedForm}
                blockedForm={blockedForm}
                onBlockedFormFieldChange={(key, value) => setBlockedForm((prev) => ({ ...prev, [key]: value }))}
                onBlockedSubmit={() => void handleAddBlockedSlot()}
                onBlockedCancel={resetBlockedForm}
                onDeleteBlockedSlot={handleDeleteBlockedSlot}
                deletingBlockedSlotId={null}
                ruleErrors={ruleErrors}
                batchSave={{
                    dirty: weeklyDirty,
                    saving: weeklySaving,
                    status: weeklyStatus,
                    onSave: () => void handleSaveWeeklyRules(),
                }}
            />
            </div>
        </div>
    );
}
