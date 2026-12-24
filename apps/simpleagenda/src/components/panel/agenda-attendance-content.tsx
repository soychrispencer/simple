'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { IconBrandGoogle, IconCheck, IconClock, IconMapPin, IconVideo } from '@tabler/icons-react';
import {
    AGENDA_LOCATIONS_CHANGED_EVENT,
    inferTimezoneFromStructuredLocation,
    normalizeStructuredLocation,
    normalizeTimezone,
    timezoneOptionLabel,
    timezoneShortLabel,
} from '@simple/utils';
import type { StructuredLocation } from '@simple/types';
import {
    BUSINESS_OPERATING_TIMEZONE_HINT,
    PanelBlockHeader,
    PanelCard,
    PanelNotice,
    PanelSectionSaveFooter,
    StructuredLocationFields,
    businessOperatingTimezoneLabel,
} from '@simple/ui/panel';
import {
    fetchAgendaLocations,
    fetchAgendaProfile,
    saveAgendaProfile,
    type AgendaLocation,
} from '@/lib/agenda-api';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { AgendaBusinessLocationsContent } from '@/components/panel/agenda-consultorios-content';
import {
    agendaBusinessLocationFromProfile,
    agendaBusinessLocationToProfilePayload,
} from '@/components/panel/agenda-business-location-fields';

function ModalityOption({
    active,
    disabled,
    icon,
    title,
    description,
    onToggle,
}: {
    active: boolean;
    disabled: boolean;
    icon: React.ReactNode;
    title: string;
    description: string;
    onToggle: () => void;
}) {
    return (
        <button
            type="button"
            disabled={disabled}
            aria-pressed={active}
            onClick={onToggle}
            className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition ${
                active
                    ? 'border-(--accent) bg-(--accent-subtle)/40'
                    : 'border-(--border) bg-(--surface) hover:border-(--fg-muted)/40'
            }`}
        >
            <div className="flex items-center gap-3">
                <span
                    className="flex size-9 shrink-0 items-center justify-center rounded-xl"
                    style={{
                        background: active ? 'var(--accent-subtle)' : 'var(--bg-subtle)',
                        color: active ? 'var(--accent-ink)' : 'var(--fg-muted)',
                    }}
                >
                    {icon}
                </span>
                <div>
                    <p className="text-sm font-semibold text-fg">{title}</p>
                    <p className="text-xs text-fg-muted">{description}</p>
                </div>
            </div>
            <span
                className={`flex size-5 items-center justify-center rounded-full border ${
                    active ? 'border-(--accent) bg-(--accent) text-(--accent-contrast)' : 'border-(--border)'
                }`}
            >
                {active ? <IconCheck size={12} stroke={2.5} /> : null}
            </span>
        </button>
    );
}

/** Cómo y dónde atiende: modalidad, comuna/zona horaria y direcciones presenciales. */
export function AgendaAttendanceContent() {
    const vocab = useAgendaVocab();
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [error, setError] = useState('');

    const [servesOnline, setServesOnline] = useState(true);
    const [servesPresential, setServesPresential] = useState(false);
    const [timezone, setTimezone] = useState('America/Santiago');
    const [businessLocation, setBusinessLocation] = useState<StructuredLocation>(() =>
        normalizeStructuredLocation({ countryCode: 'CL' }),
    );
    const [businessLocations, setBusinessLocations] = useState<AgendaLocation[]>([]);
    const [googleConnected, setGoogleConnected] = useState(false);
    const [meetingUrl, setMeetingUrl] = useState('');
    const [savedMeetingUrl, setSavedMeetingUrl] = useState('');
    const [meetingSaving, setMeetingSaving] = useState(false);
    const [meetingSaved, setMeetingSaved] = useState(false);
    const [meetingError, setMeetingError] = useState('');

    useEffect(() => {
        let active = true;
        void Promise.all([fetchAgendaProfile(), fetchAgendaLocations()]).then(([profile, locations]) => {
            if (!active) return;
            if (!profile) {
                setLoadError('No encontramos el perfil de tu negocio.');
                setLoading(false);
                return;
            }
            setServesOnline(profile.servesOnline ?? true);
            setServesPresential(profile.servesPresential ?? false);
            setTimezone(profile.timezone ?? 'America/Santiago');
            setGoogleConnected(Boolean(profile.googleCalendarConnected));
            setMeetingUrl(profile.defaultMeetingUrl ?? '');
            setSavedMeetingUrl(profile.defaultMeetingUrl ?? '');
            let location = agendaBusinessLocationFromProfile(profile);
            const defaultLocation = locations.find((item) => item.isDefault) ?? null;
            if (defaultLocation) {
                location = normalizeStructuredLocation({
                    countryCode: profile.countryCode || 'CL',
                    regionName: defaultLocation.region,
                    localityName: defaultLocation.city,
                });
            }
            setBusinessLocation(location);
            setBusinessLocations(locations);
            setLoading(false);
        }).catch(() => {
            if (!active) return;
            setLoadError('No pudimos cargar cómo atiendes.');
            setLoading(false);
        });
        return () => { active = false; };
    }, []);

    useEffect(() => {
        const reload = () => {
            void fetchAgendaLocations().then((locations) => {
                setBusinessLocations(locations);
                const defaultLocation = locations.find((item) => item.isDefault) ?? null;
                if (defaultLocation) {
                    setBusinessLocation((current) => normalizeStructuredLocation({
                        countryCode: current.countryCode || 'CL',
                        regionName: defaultLocation.region,
                        localityName: defaultLocation.city,
                    }));
                }
            });
        };
        window.addEventListener(AGENDA_LOCATIONS_CHANGED_EVENT, reload);
        return () => window.removeEventListener(AGENDA_LOCATIONS_CHANGED_EVENT, reload);
    }, []);

    const defaultLocation = useMemo(
        () => businessLocations.find((item) => item.isDefault) ?? null,
        [businessLocations],
    );
    const operatingTimezone = useMemo(
        () => normalizeTimezone(timezone ?? inferTimezoneFromStructuredLocation(businessLocation)),
        [timezone, businessLocation],
    );
    const showLocationsManager = servesPresential || businessLocations.length > 0;

    const touch = () => {
        setSaved(false);
        setError('');
    };

    const handleSave = async () => {
        if (saving) return;
        touch();
        if (!servesOnline && !servesPresential) {
            setError('Selecciona al menos una modalidad de atención (Online o Presencial).');
            return;
        }
        setSaving(true);
        try {
            const result = await saveAgendaProfile({
                servesOnline,
                servesPresential,
                ...agendaBusinessLocationToProfilePayload(businessLocation),
                address: servesPresential && defaultLocation?.isActive ? defaultLocation.addressLine : null,
            });
            if (!result.ok) {
                setError(result.error ?? 'No pudimos guardar los cambios.');
                return;
            }
            if (result.profile?.timezone) setTimezone(result.profile.timezone);
            setSaved(true);
            window.dispatchEvent(new CustomEvent('simple:agenda-profile-changed'));
        } catch {
            setError('No pudimos comprobar el guardado. Revisa tu conexión e inténtalo de nuevo.');
        } finally {
            setSaving(false);
        }
    };

    const handleSaveMeeting = async () => {
        if (meetingSaving) return;
        setMeetingSaved(false);
        setMeetingError('');
        const value = meetingUrl.trim();
        if (value && !/^https:\/\/\S+$/i.test(value)) {
            setMeetingError('El enlace debe empezar con https:// (por ejemplo, https://zoom.us/j/…).');
            return;
        }
        setMeetingSaving(true);
        try {
            const result = await saveAgendaProfile({ defaultMeetingUrl: value || null });
            if (!result.ok) {
                setMeetingError(result.error ?? 'No pudimos guardar la sala.');
                return;
            }
            const stored = result.profile?.defaultMeetingUrl ?? (value || '');
            setMeetingUrl(stored);
            setSavedMeetingUrl(stored);
            setMeetingSaved(true);
        } catch (err) {
            setMeetingError(err instanceof Error ? err.message : 'No pudimos guardar la sala.');
        } finally {
            setMeetingSaving(false);
        }
    };

    if (loading) {
        return <p role="status" className="text-sm text-fg-muted">Cargando…</p>;
    }
    if (loadError) {
        return <PanelNotice tone="error">{loadError}</PanelNotice>;
    }

    return (
        <div className="grid min-w-0 gap-6">
            <PanelCard size="lg" className="space-y-6">
                <PanelBlockHeader
                    title="Modalidad de atención"
                    description={`Tus ${vocab.clients} verán si atiendes online, presencial o ambas.`}
                    className="mb-0"
                />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <ModalityOption
                        active={servesOnline}
                        disabled={saving}
                        icon={<IconVideo size={18} />}
                        title="Atención online"
                        description="Videollamada o remoto"
                        onToggle={() => { setServesOnline((value) => !value); touch(); }}
                    />
                    <ModalityOption
                        active={servesPresential}
                        disabled={saving}
                        icon={<IconMapPin size={18} />}
                        title="Atención presencial"
                        description="En consulta, oficina o local"
                        onToggle={() => { setServesPresential((value) => !value); touch(); }}
                    />
                </div>

                <div className="space-y-4 border-t border-(--border) pt-5">
                    <StructuredLocationFields
                        value={businessLocation}
                        onChange={(next) => { setBusinessLocation(normalizeStructuredLocation(next)); touch(); }}
                        disabled={saving}
                        regionLabel="Región"
                        localityLabel="Comuna / ciudad"
                        showTimezonePreview={false}
                    />
                    <div className="flex items-start gap-2.5 rounded-xl border border-(--border) bg-(--bg-subtle) px-3.5 py-2.5 text-xs text-fg-muted">
                        <IconClock size={15} className="mt-0.5 shrink-0 text-accent-ink" aria-hidden />
                        <span>
                            {businessOperatingTimezoneLabel('agenda')}:{' '}
                            <strong className="text-fg">
                                {timezoneOptionLabel(operatingTimezone)} ({timezoneShortLabel(operatingTimezone)})
                            </strong>
                            {' · '}
                            {BUSINESS_OPERATING_TIMEZONE_HINT}
                        </span>
                    </div>
                </div>

                <PanelSectionSaveFooter
                    saving={saving}
                    saved={saved}
                    saveError={error || null}
                    onSave={() => void handleSave()}
                    saveLabel="Guardar modalidad"
                    savedMessage="Modalidad y ubicación guardadas."
                />
            </PanelCard>

            {servesOnline && (
                <PanelCard size="lg" className="space-y-5">
                    <div id="videollamada" className="scroll-mt-24">
                        <PanelBlockHeader
                            title="Videollamada"
                            description={`El enlace se agrega solo a cada cita online y le llega a tus ${vocab.clients} en la confirmación y los recordatorios.`}
                            className="mb-0"
                        />
                    </div>
                    <div
                        className="flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3"
                        style={{ borderColor: googleConnected ? 'var(--accent)' : 'var(--border)', background: googleConnected ? 'color-mix(in oklab, var(--accent-subtle) 40%, transparent)' : 'var(--bg-subtle)' }}
                    >
                        <span
                            className="flex size-9 shrink-0 items-center justify-center rounded-xl"
                            style={{ background: googleConnected ? 'var(--accent-subtle)' : 'var(--surface)', color: googleConnected ? 'var(--accent-ink)' : 'var(--fg-muted)' }}
                        >
                            <IconBrandGoogle size={18} aria-hidden />
                        </span>
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-fg">
                                {googleConnected ? 'Google Meet automático: activo' : 'Google Meet automático'}
                            </p>
                            <p className="text-xs text-fg-muted">
                                {googleConnected
                                    ? 'Cada cita online crea su propia sala de Meet en tu Google Calendar.'
                                    : 'Conecta Google Calendar y cada cita online tendrá su propia sala de Meet.'}
                            </p>
                        </div>
                        {!googleConnected && (
                            <Link
                                href="/panel/configuracion/integraciones"
                                className="inline-flex min-h-9 items-center rounded-xl border px-3 text-xs font-semibold text-fg transition-colors hover:bg-(--surface)"
                                style={{ borderColor: 'var(--border)' }}
                            >
                                Conectar Google
                            </Link>
                        )}
                    </div>
                    <div className="space-y-1.5">
                        <label htmlFor="agenda-default-meeting-url" className="text-sm font-semibold text-fg">
                            {googleConnected ? 'Sala fija de respaldo (opcional)' : 'Sala fija (opcional)'}
                        </label>
                        <p className="text-xs text-fg-muted">
                            {googleConnected
                                ? 'Se usa solo si Google no logra crear la sala de una cita.'
                                : 'Tu enlace de Zoom, Meet, Teams o Jitsi. Se agrega a todas tus citas online.'}
                        </p>
                        <input
                            id="agenda-default-meeting-url"
                            type="url"
                            inputMode="url"
                            value={meetingUrl}
                            onChange={(event) => { setMeetingUrl(event.target.value); setMeetingSaved(false); setMeetingError(''); }}
                            placeholder="https://zoom.us/j/123456789"
                            maxLength={500}
                            disabled={meetingSaving}
                            className="field-input"
                        />
                    </div>
                    <PanelSectionSaveFooter
                        saving={meetingSaving}
                        saved={meetingSaved}
                        saveError={meetingError || null}
                        onSave={() => void handleSaveMeeting()}
                        disabled={meetingUrl.trim() === savedMeetingUrl.trim()}
                        saveLabel="Guardar sala"
                        savedMessage={meetingUrl.trim() ? 'Sala guardada. Se usará en tus próximas citas online.' : 'Sala quitada.'}
                    />
                </PanelCard>
            )}

            <PanelCard size="lg" className="space-y-4">
                <div id="ubicaciones" className="scroll-mt-24">
                    <PanelBlockHeader
                        title="Direcciones presenciales"
                        description="Tus consultas o sedes. Marca cuál se muestra en tu página."
                        className="mb-4"
                    />
                    {showLocationsManager ? (
                        <AgendaBusinessLocationsContent />
                    ) : (
                        <p className="text-xs text-fg-muted">
                            Activa <strong>Atención presencial</strong> y guarda para agregar tus direcciones.
                        </p>
                    )}
                </div>
            </PanelCard>
        </div>
    );
}
