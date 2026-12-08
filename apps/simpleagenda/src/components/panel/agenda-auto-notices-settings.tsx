'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
    IconCake,
    IconClockHour4,
    IconLock,
    IconMoodSmile,
    IconPackage,
    IconBellRinging,
    IconUserQuestion,
} from '@tabler/icons-react';
import {
    BusinessOperationalAlertSettingRow,
    PanelBlockHeader,
    PanelSectionSaveFooter,
    PanelSwitch,
} from '@simple/ui/panel';
import {
    fetchAgendaAutoNoticesSummary,
    fetchAgendaProfile,
    hasAgendaFullAccess,
    saveAgendaProfile,
    type AgendaAutoMessageKind,
    type AgendaAutoMessages,
    type AgendaAutoNoticesSummary,
    type AgendaProfile,
} from '@/lib/agenda-api';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';

const DEFAULT_TEXTS: Record<AgendaAutoMessageKind, string> = {
    birthday: '¡Feliz cumpleaños, {nombre}! Te deseo un gran día. Un abrazo, {profesional}.',
    winback: 'Hola {nombre}, hace un tiempo que no nos vemos. Si quieres retomar, puedes reservar tu próxima hora cuando te acomode. Saludos, {profesional}.',
    packEnding: 'Hola {nombre}, a tu pack «{pack}» le queda {sesiones}. Si quieres seguir, puedes reservar o renovar cuando quieras. Saludos, {profesional}.',
};
const TEXT_MAX = 600;
const SURVEY_DELAYS = [
    { value: 1, label: '1 hora después' },
    { value: 2, label: '2 horas después' },
    { value: 4, label: '4 horas después' },
    { value: 24, label: 'Al día siguiente' },
];
const WINBACK_DAYS = [30, 45, 60, 90, 120, 180];

type NoticesForm = {
    reminder24hEnabled: boolean;
    reminder30minEnabled: boolean;
    surveyAutoEnabled: boolean;
    surveyDelayHours: number;
    autoMessages: AgendaAutoMessages;
};

function formFromProfile(profile: AgendaProfile): NoticesForm {
    const messages = profile.autoMessages;
    return {
        reminder24hEnabled: profile.reminder24hEnabled !== false,
        reminder30minEnabled: profile.reminder30minEnabled !== false,
        surveyAutoEnabled: profile.surveyAutoEnabled !== false,
        surveyDelayHours: profile.surveyDelayHours ?? 2,
        autoMessages: {
            birthday: { enabled: messages?.birthday.enabled ?? false, text: messages?.birthday.text ?? DEFAULT_TEXTS.birthday },
            winback: { enabled: messages?.winback.enabled ?? false, days: messages?.winback.days ?? 60, text: messages?.winback.text ?? DEFAULT_TEXTS.winback },
            packEnding: { enabled: messages?.packEnding.enabled ?? false, text: messages?.packEnding.text ?? DEFAULT_TEXTS.packEnding },
        },
    };
}

function fillPreview(text: string, values: Record<string, string>): string {
    return text.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
}

function ProNote({ children }: { children: ReactNode }) {
    return (
        <p className="flex items-center gap-2 rounded-xl border border-(--border) bg-(--bg-subtle) px-3 py-2 text-xs text-fg-muted">
            <IconLock size={14} className="shrink-0" aria-hidden />
            <span>{children} <Link href="/panel/configuracion/plan" className="font-semibold text-accent-ink">Ver planes</Link></span>
        </p>
    );
}

function MessageEditor({
    kind,
    value,
    onChange,
    disabled,
    placeholders,
    preview,
}: {
    kind: AgendaAutoMessageKind;
    value: string;
    onChange: (next: string) => void;
    disabled: boolean;
    placeholders: string[];
    preview: string;
}) {
    return (
        <div className="space-y-2 rounded-xl border border-(--border) bg-(--bg-subtle) p-3">
            <label className="block text-xs font-medium text-fg-muted" htmlFor={`auto-message-${kind}`}>Mensaje</label>
            <textarea
                id={`auto-message-${kind}`}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                rows={3}
                maxLength={TEXT_MAX}
                disabled={disabled}
                className="field-input"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-fg-muted">
                <span>Puedes usar {placeholders.map((p) => `{${p}}`).join(', ')}.</span>
                <span className="flex items-center gap-3">
                    {value !== DEFAULT_TEXTS[kind] ? (
                        <button type="button" className="font-semibold text-accent-ink" onClick={() => onChange(DEFAULT_TEXTS[kind])} disabled={disabled}>
                            Usar el texto sugerido
                        </button>
                    ) : null}
                    <span>{value.length}/{TEXT_MAX}</span>
                </span>
            </div>
            <p className="rounded-lg bg-(--surface) px-3 py-2 text-xs text-fg-secondary">
                <span className="font-semibold text-fg">Así lo recibe:</span> {preview}
            </p>
        </div>
    );
}

/**
 * Configuración › Avisos: recordatorios antes de la cita, encuesta después y mensajes
 * automáticos por segmento. `remindersExtra` muestra los recordatorios por WhatsApp.
 */
export function AgendaAutoNoticesSettings({ remindersExtra }: { remindersExtra?: ReactNode }) {
    const vocab = useAgendaVocab();
    const [profile, setProfile] = useState<AgendaProfile | null>(null);
    const [form, setForm] = useState<NoticesForm | null>(null);
    const [baseline, setBaseline] = useState('');
    const [summary, setSummary] = useState<AgendaAutoNoticesSummary | null>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;
        void Promise.all([fetchAgendaProfile(), fetchAgendaAutoNoticesSummary()]).then(([loaded, counts]) => {
            if (!active) return;
            setProfile(loaded);
            if (loaded) {
                const initial = formFromProfile(loaded);
                setForm(initial);
                setBaseline(JSON.stringify(initial));
            }
            setSummary(counts);
            setLoading(false);
        });
        return () => { active = false; };
    }, []);

    const isPro = profile ? hasAgendaFullAccess(profile) : false;
    const dirty = form ? JSON.stringify(form) !== baseline : false;
    const professionalName = profile?.displayName || 'Tu nombre';
    const clientExample = 'Camila';

    const previews = useMemo(() => {
        if (!form) return null;
        const base = { nombre: clientExample, profesional: professionalName };
        return {
            birthday: fillPreview(form.autoMessages.birthday.text, base),
            winback: fillPreview(form.autoMessages.winback.text, base),
            packEnding: fillPreview(form.autoMessages.packEnding.text, { ...base, pack: 'Pack 4 sesiones', sesiones: '1 sesión' }),
        };
    }, [form, clientExample, professionalName]);

    if (loading) return <p role="status" className="text-sm text-fg-muted">Cargando avisos…</p>;
    if (!profile || !form || !previews) return <p className="text-sm text-fg-muted">No pudimos cargar tus avisos. Actualiza la página.</p>;

    const update = (next: Partial<NoticesForm>) => {
        setSaved(false);
        setError('');
        setForm({ ...form, ...next });
    };
    const updateMessage = <K extends AgendaAutoMessageKind>(kind: K, patch: Partial<AgendaAutoMessages[K]>) => {
        update({ autoMessages: { ...form.autoMessages, [kind]: { ...form.autoMessages[kind], ...patch } } });
    };

    const handleSave = async () => {
        if (saving) return;
        for (const kind of ['birthday', 'winback', 'packEnding'] as const) {
            if (!form.autoMessages[kind].text.trim()) {
                setError('Los mensajes no pueden quedar vacíos.');
                return;
            }
        }
        setSaving(true);
        setError('');
        const payload = isPro ? form : { reminder24hEnabled: form.reminder24hEnabled, reminder30minEnabled: form.reminder30minEnabled };
        const result = await saveAgendaProfile(payload)
            .catch((err: unknown) => ({ ok: false as const, profile: undefined, error: err instanceof Error ? err.message : undefined }));
        setSaving(false);
        if (!result.ok) {
            setError(result.error ?? 'No pudimos guardar tus avisos.');
            return;
        }
        const next = result.profile ? formFromProfile(result.profile) : form;
        if (result.profile) setProfile(result.profile);
        setForm(next);
        setBaseline(JSON.stringify(next));
        setSaved(true);
    };

    const sentLabel = (count: number | undefined) => (summary && count !== undefined
        ? (count === 0 ? 'Aún no se ha enviado en los últimos 30 días.' : `Enviado ${count === 1 ? '1 vez' : `${count} veces`} en los últimos 30 días.`)
        : null);

    return (
        <div className="grid min-w-0 gap-8">
            <section className="space-y-4">
                <PanelBlockHeader
                    title={`Recordatorios a tus ${vocab.clients}`}
                    description="Se envían solos por correo antes de cada cita para que no se olviden."
                    className="mb-0"
                />
                <div className="space-y-3">
                    <BusinessOperationalAlertSettingRow
                        icon={IconBellRinging}
                        title="Un día antes"
                        description="Correo con la fecha, la hora y el enlace para cambiar o cancelar."
                        action={<PanelSwitch checked={form.reminder24hEnabled} onChange={() => update({ reminder24hEnabled: !form.reminder24hEnabled })} ariaLabel="Recordatorio un día antes" />}
                    />
                    <BusinessOperationalAlertSettingRow
                        icon={IconClockHour4}
                        title="30 minutos antes"
                        description="Un aviso corto justo antes, con el enlace de la videollamada si es online."
                        action={<PanelSwitch checked={form.reminder30minEnabled} onChange={() => update({ reminder30minEnabled: !form.reminder30minEnabled })} ariaLabel="Recordatorio 30 minutos antes" />}
                    />
                </div>
                {remindersExtra}
            </section>

            <section className="space-y-4">
                <PanelBlockHeader
                    title="Después de la cita"
                    description="Una encuesta corta para saber cómo les fue. Quienes ponen 5 estrellas reciben la invitación a dejar una reseña en Google."
                    className="mb-0"
                />
                {!isPro ? <ProNote>La encuesta automática es parte de Pro.</ProNote> : null}
                <BusinessOperationalAlertSettingRow
                    icon={IconMoodSmile}
                    title="Encuesta de satisfacción"
                    description={`Sale sola por correo después de cada cita atendida. ${sentLabel(summary?.survey) ?? ''}`.trim()}
                    action={<PanelSwitch checked={isPro && form.surveyAutoEnabled} onChange={() => update({ surveyAutoEnabled: !form.surveyAutoEnabled })} ariaLabel="Encuesta de satisfacción" disabled={!isPro} />}
                />
                {isPro && form.surveyAutoEnabled ? (
                    <div className="flex flex-wrap items-center gap-3 pl-1 text-sm">
                        <label htmlFor="survey-delay" className="text-xs font-medium text-fg-muted">¿Cuándo sale?</label>
                        <select
                            id="survey-delay"
                            value={form.surveyDelayHours}
                            onChange={(event) => update({ surveyDelayHours: Number(event.target.value) })}
                            className="field-input" style={{ width: 'auto', minWidth: '10rem' }}
                        >
                            {SURVEY_DELAYS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </select>
                        <Link href="/panel/mi-pagina/compartir" className="text-xs font-semibold text-accent-ink">
                            {profile.siteExtras?.googleReviewUrl ? 'Cambiar tu link de reseñas de Google' : 'Agrega tu link de reseñas de Google'}
                        </Link>
                    </div>
                ) : null}
            </section>

            <section className="space-y-4">
                <PanelBlockHeader
                    title="Mensajes automáticos"
                    description={`Para mantener el contacto con tus ${vocab.clients} sin tener que acordarte. Salen por correo entre las 10:00 y las 20:00, y cada persona puede darse de baja.`}
                    className="mb-0"
                />
                {!isPro ? <ProNote>Los mensajes automáticos son parte de Pro.</ProNote> : null}
                <div className="space-y-3">
                    <BusinessOperationalAlertSettingRow
                        icon={IconCake}
                        title="Cumpleaños"
                        description={`Un saludo el día de su cumpleaños. Solo a quienes tienen la fecha de nacimiento en su ficha. ${sentLabel(summary?.birthday) ?? ''}`.trim()}
                        action={<PanelSwitch checked={isPro && form.autoMessages.birthday.enabled} onChange={() => updateMessage('birthday', { enabled: !form.autoMessages.birthday.enabled })} ariaLabel="Mensaje de cumpleaños" disabled={!isPro} />}
                    />
                    {isPro && form.autoMessages.birthday.enabled ? (
                        <MessageEditor kind="birthday" value={form.autoMessages.birthday.text} onChange={(text) => updateMessage('birthday', { text })} disabled={saving} placeholders={['nombre', 'profesional']} preview={previews.birthday} />
                    ) : null}

                    <BusinessOperationalAlertSettingRow
                        icon={IconUserQuestion}
                        title="Sin volver"
                        description={`Una invitación a reservar cuando pasa un tiempo desde su última cita y no tiene otra agendada. Se envía una sola vez. ${sentLabel(summary?.winback) ?? ''}`.trim()}
                        action={<PanelSwitch checked={isPro && form.autoMessages.winback.enabled} onChange={() => updateMessage('winback', { enabled: !form.autoMessages.winback.enabled })} ariaLabel="Mensaje sin volver" disabled={!isPro} />}
                    />
                    {isPro && form.autoMessages.winback.enabled ? (
                        <div className="space-y-2">
                            <div className="flex flex-wrap items-center gap-3 pl-1">
                                <label htmlFor="winback-days" className="text-xs font-medium text-fg-muted">Escribir cuando pasen</label>
                                <select
                                    id="winback-days"
                                    value={form.autoMessages.winback.days}
                                    onChange={(event) => updateMessage('winback', { days: Number(event.target.value) })}
                                    className="field-input" style={{ width: 'auto', minWidth: '10rem' }}
                                >
                                    {WINBACK_DAYS.map((days) => <option key={days} value={days}>{days} días</option>)}
                                </select>
                                <span className="text-xs text-fg-muted">desde su última cita</span>
                            </div>
                            <MessageEditor kind="winback" value={form.autoMessages.winback.text} onChange={(text) => updateMessage('winback', { text })} disabled={saving} placeholders={['nombre', 'profesional']} preview={previews.winback} />
                        </div>
                    ) : null}

                    <BusinessOperationalAlertSettingRow
                        icon={IconPackage}
                        title="Pack por terminar"
                        description={`Aviso cuando a su pack le queda 1 sesión o vence en 7 días. ${sentLabel(summary?.packEnding) ?? ''}`.trim()}
                        action={<PanelSwitch checked={isPro && form.autoMessages.packEnding.enabled} onChange={() => updateMessage('packEnding', { enabled: !form.autoMessages.packEnding.enabled })} ariaLabel="Mensaje de pack por terminar" disabled={!isPro} />}
                    />
                    {isPro && form.autoMessages.packEnding.enabled ? (
                        <MessageEditor kind="packEnding" value={form.autoMessages.packEnding.text} onChange={(text) => updateMessage('packEnding', { text })} disabled={saving} placeholders={['nombre', 'profesional', 'pack', 'sesiones']} preview={previews.packEnding} />
                    ) : null}
                </div>
                <p className="text-xs text-fg-muted">Por WhatsApp también, cuando se active la conexión de WhatsApp de tu cuenta.</p>
            </section>

            {dirty || saved || error ? (
                <PanelSectionSaveFooter
                    saving={saving}
                    saved={saved}
                    saveError={error || null}
                    onSave={() => void handleSave()}
                    saveLabel="Guardar avisos"
                    savedMessage="Avisos guardados."
                />
            ) : null}
        </div>
    );
}
