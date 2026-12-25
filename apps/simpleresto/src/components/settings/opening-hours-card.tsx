'use client';

import { useEffect, useState } from 'react';
import { IconCopy, IconPlus, IconX } from '@tabler/icons-react';
import { FormError, PanelButton, PanelSwitch, useToast } from '@simple/ui/panel';
import { SettingsSection } from '@/components/ui/settings-section';
import { WEEKDAY_LABEL, WEEKDAYS } from '@/lib/opening-hours';
import { restoApi, type OpeningPeriod, type RestoLocation } from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

const DEFAULT_PERIOD = { opens: '09:00', closes: '18:00' };
const MAX_PER_DAY = 3;

/** Horario de atención: turnos por día. Sin ningún día abierto, no se publica horario. */
export function OpeningHoursCard({ location, canManage, onUpdated }: {
    location: RestoLocation;
    canManage: boolean;
    onUpdated: (location: RestoLocation) => void;
}) {
    const { toast } = useToast();
    const key = useIdempotentKey('set-opening-hours');
    const saved = location.settings.openingHours;
    const [periods, setPeriods] = useState<OpeningPeriod[]>(saved ?? []);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const savedText = JSON.stringify(saved ?? []);
    useEffect(() => setPeriods(JSON.parse(savedText) as OpeningPeriod[]), [savedText]);

    const dirty = JSON.stringify(periods) !== savedText;
    const disabled = !canManage || saving;
    const ofDay = (day: number) => periods.filter((period) => period.day === day);

    function replaceDay(day: number, next: Array<Pick<OpeningPeriod, 'opens' | 'closes'>>) {
        setError(null);
        setPeriods((current) => WEEKDAYS.flatMap((item) => (item === day ? next.map(({ opens, closes }) => ({ day, opens, closes })) : current.filter((period) => period.day === item))));
    }

    /** Al abrir un día, copia el horario del último día abierto antes que él. */
    function toggleDay(day: number, open: boolean) {
        const reference = periods.filter((period) => period.day < day).at(-1)?.day ?? periods[0]?.day;
        replaceDay(day, !open ? [] : reference ? ofDay(reference) : [DEFAULT_PERIOD]);
    }

    function copyToOpenDays(day: number) {
        const source = ofDay(day);
        const openDays = new Set(periods.map((period) => period.day));
        setError(null);
        setPeriods(WEEKDAYS.flatMap((item) => (openDays.has(item) ? source.map((period) => ({ ...period, day: item })) : [])));
    }

    async function save() {
        if (periods.some((period) => !period.opens || !period.closes)) {
            setError('Completa las horas de apertura y cierre.');
            return;
        }
        const body = { expectedVersion: location.version, openingHours: periods.length ? periods : null };
        setSaving(true);
        setError(null);
        const result = await restoApi.updateLocationSettings(location.id, body, key.keyFor({ locationId: location.id, ...body }));
        setSaving(false);
        if (!result.ok) {
            const fresh = result.error.code === 'version_conflict' ? result.error.details?.location as RestoLocation | undefined : undefined;
            if (fresh?.id) onUpdated(fresh);
            setError(fresh?.id ? 'El local cambió en otro dispositivo. Revisa el horario y vuelve a guardar.' : result.error.message);
            return;
        }
        key.reset();
        onUpdated(result.data);
        toast('Horario guardado.', 'success');
    }

    return (
        <SettingsSection
            id="horario"
            title="Horario de atención"
            badge={saved ? null : <span className="rp-status">Sin publicar</span>}
            description="Aparece en tu menú público. Fuera de horario no se reciben pedidos a domicilio; los pedidos desde la mesa siguen funcionando."
        >
            <ul className="rp-settings-list grid">
                {WEEKDAYS.map((day) => {
                    const dayPeriods = ofDay(day);
                    const label = WEEKDAY_LABEL[day];
                    return (
                        <li key={day} className="flex flex-wrap items-start gap-x-4 gap-y-3 sm:flex-nowrap">
                            <div className="flex h-11 w-36 shrink-0 items-center gap-3">
                                <PanelSwitch checked={dayPeriods.length > 0} onChange={(open) => toggleDay(day, open)} disabled={disabled} ariaLabel={`Abierto el ${label.toLowerCase()}`} />
                                <span className="text-sm font-medium">{label}</span>
                            </div>
                            {dayPeriods.length === 0 ? (
                                <p className="flex h-11 items-center text-sm text-fg-muted">Cerrado</p>
                            ) : (
                                <div className="grid min-w-0 gap-2 sm:flex-1">
                                    {dayPeriods.map((period, index) => {
                                        const change = (patch: Partial<OpeningPeriod>) => replaceDay(day, dayPeriods.map((item, position) => (position === index ? { ...item, ...patch } : item)));
                                        const nextDay = Boolean(period.opens && period.closes) && period.closes <= period.opens;
                                        return (
                                            <div key={index} className="flex flex-wrap items-center gap-2">
                                                <input type="time" className="form-input h-11 w-28 tabular-nums" value={period.opens} disabled={disabled} onChange={(event) => change({ opens: event.target.value })} aria-label={`${label}: abre`} />
                                                <span className="text-sm text-fg-muted">a</span>
                                                <input type="time" className="form-input h-11 w-28 tabular-nums" value={period.closes} disabled={disabled} onChange={(event) => change({ closes: event.target.value })} aria-label={`${label}: cierra`} />
                                                {dayPeriods.length > 1 ? (
                                                    <button type="button" className="rp-icon-button" disabled={disabled} onClick={() => replaceDay(day, dayPeriods.filter((_, position) => position !== index))} aria-label={`Quitar turno del ${label.toLowerCase()}`}>
                                                        <IconX size={16} stroke={2} />
                                                    </button>
                                                ) : null}
                                                {nextDay ? <span className="text-sm text-fg-muted">{period.closes === period.opens ? 'Todo el día' : 'Cierra al día siguiente'}</span> : null}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                            {dayPeriods.length > 0 && canManage ? (
                                <div className="flex h-11 items-center gap-1 sm:ml-auto">
                                    {dayPeriods.length < MAX_PER_DAY ? (
                                        <button type="button" className="rp-icon-button" disabled={disabled} onClick={() => replaceDay(day, [...dayPeriods, { opens: '', closes: '' }])} aria-label={`Agregar turno al ${label.toLowerCase()}`} title="Agregar turno">
                                            <IconPlus size={16} stroke={2} />
                                        </button>
                                    ) : null}
                                    <button type="button" className="rp-icon-button" disabled={disabled} onClick={() => copyToOpenDays(day)} aria-label={`Copiar el horario del ${label.toLowerCase()} a los demás días abiertos`} title="Copiar a los demás días abiertos">
                                        <IconCopy size={16} stroke={1.8} />
                                    </button>
                                </div>
                            ) : null}
                        </li>
                    );
                })}
            </ul>
            {error ? <FormError className="mt-3">{error}</FormError> : null}
            {canManage && (dirty || saving) ? (
                <div className="mt-5 flex justify-end gap-2 border-t pt-5 border-border">
                    <PanelButton variant="secondary" className="h-10 px-4" disabled={saving} onClick={() => { setPeriods(saved ?? []); setError(null); }}>Descartar</PanelButton>
                    <PanelButton variant="primary" className="h-10 px-5" loading={saving} onClick={() => void save()}>Guardar horario</PanelButton>
                </div>
            ) : null}
        </SettingsSection>
    );
}
