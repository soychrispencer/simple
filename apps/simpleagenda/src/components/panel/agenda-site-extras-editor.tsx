'use client';

/**
 * Formación, registro, convenios de salud y galería de fotos de la página web.
 * Trayectoria y convenios se editan en Perfil (se guardan con «Guardar perfil»);
 * la galería vive en Página web › Fotos y se guarda por su cuenta.
 */

import { useMemo, useRef, useState } from 'react';
import {
    IconArrowDown,
    IconArrowUp,
    IconCheck,
    IconLoader2,
    IconPhotoPlus,
    IconPlus,
    IconSchool,
    IconShieldCheck,
    IconTrash,
} from '@tabler/icons-react';
import { PanelBlockHeader, PanelCard, PanelField, PanelSectionSaveFooter } from '@simple/ui/panel';
import {
    AGENDA_SITE_EXTRAS_LIMITS,
    CHILE_ISAPRES,
    normalizeAgendaSiteExtras,
    resolveAppMediaUrl,
    type AgendaSiteExtras,
} from '@simple/utils';
import { saveAgendaProfile, uploadAvatar } from '@/lib/agenda-api';

type EditorProps = {
    value: AgendaSiteExtras;
    onChange: (next: AgendaSiteExtras) => void;
    disabled?: boolean;
};

function ToggleChip({ active, label, onClick, disabled }: { active: boolean; label: string; onClick: () => void; disabled?: boolean }) {
    return (
        <button
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={onClick}
            className={`inline-flex min-h-10 items-center gap-2 rounded-xl border px-3.5 text-sm font-medium transition ${
                active
                    ? 'border-(--accent) bg-(--accent-subtle)/40 text-fg'
                    : 'border-(--border) bg-(--surface) text-fg-secondary hover:border-(--fg-muted)/40'
            }`}
        >
            <span
                className={`flex size-4.5 items-center justify-center rounded-md border ${
                    active ? 'border-(--accent) bg-(--accent) text-(--accent-contrast)' : 'border-(--border)'
                }`}
                aria-hidden="true"
            >
                {active ? <IconCheck size={11} stroke={3} /> : null}
            </span>
            {label}
        </button>
    );
}

export function AgendaCredentialsCard({ value, onChange, disabled }: EditorProps) {
    const update = (patch: Partial<AgendaSiteExtras>) => onChange({ ...value, ...patch });
    const updateCoverage = (patch: Partial<AgendaSiteExtras['coverage']>) => update({ coverage: { ...value.coverage, ...patch } });
    const education = value.education;
    const canAddEducation = education.length < AGENDA_SITE_EXTRAS_LIMITS.education;

    const setEducation = (index: number, patch: Partial<AgendaSiteExtras['education'][number]>) => {
        update({ education: education.map((item, i) => (i === index ? { ...item, ...patch } : item)) });
    };

    const toggleIsapre = (name: string) => {
        const list = value.coverage.isapres.includes(name)
            ? value.coverage.isapres.filter((item) => item !== name)
            : [...value.coverage.isapres, name];
        updateCoverage({ isapres: list });
    };

    return (
        <PanelCard size="lg" className="space-y-6">
            <PanelBlockHeader
                title="Formación y credenciales"
                description="Genera confianza: aparecen en tu página web en la sección «Trayectoria»."
                className="mb-0"
            />

            <div className="grid gap-4 sm:grid-cols-2">
                <PanelField
                    label="Años de experiencia (opcional)"
                    icon={<IconSchool size={14} />}
                >
                    <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={70}
                        className="form-input"
                        disabled={disabled}
                        value={value.yearsExperience ?? ''}
                        onChange={(event) => {
                            const next = event.target.value === '' ? null : Number(event.target.value);
                            update({ yearsExperience: next !== null && Number.isFinite(next) ? next : null });
                        }}
                        placeholder="Ej.: 10"
                    />
                </PanelField>
                <PanelField
                    label="N° de registro en la Superintendencia de Salud (opcional)"
                    hint="Si eres profesional de la salud. En tu página enlazamos al registro público para que lo verifiquen."
                    icon={<IconShieldCheck size={14} />}
                >
                    <input
                        type="text"
                        className="form-input"
                        disabled={disabled}
                        maxLength={30}
                        value={value.registryNumber}
                        onChange={(event) => update({ registryNumber: event.target.value })}
                        placeholder="Ej.: 123456"
                    />
                </PanelField>
            </div>

            <div>
                <p className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-fg-muted">Títulos y estudios</p>
                {education.length === 0 ? (
                    <p className="mb-3 text-sm text-fg-muted">Agrega tu título profesional, postítulos, magíster o especializaciones.</p>
                ) : (
                    <ul className="mb-3 grid gap-3">
                        {education.map((item, index) => (
                            <li key={index} className="grid gap-2 rounded-2xl border border-(--border) bg-(--bg-subtle)/40 p-3 sm:grid-cols-[1.4fr_1.2fr_0.5fr_auto] sm:items-center">
                                <input
                                    type="text"
                                    className="form-input"
                                    aria-label="Título o estudio"
                                    disabled={disabled}
                                    maxLength={AGENDA_SITE_EXTRAS_LIMITS.text}
                                    value={item.title}
                                    onChange={(event) => setEducation(index, { title: event.target.value })}
                                    placeholder="Ej.: Magíster en Psicología Clínica"
                                />
                                <input
                                    type="text"
                                    className="form-input"
                                    aria-label="Institución"
                                    disabled={disabled}
                                    maxLength={AGENDA_SITE_EXTRAS_LIMITS.text}
                                    value={item.institution}
                                    onChange={(event) => setEducation(index, { institution: event.target.value })}
                                    placeholder="Institución"
                                />
                                <input
                                    type="text"
                                    className="form-input"
                                    aria-label="Año"
                                    disabled={disabled}
                                    maxLength={20}
                                    value={item.year}
                                    onChange={(event) => setEducation(index, { year: event.target.value })}
                                    placeholder="Año"
                                />
                                <button
                                    type="button"
                                    disabled={disabled}
                                    onClick={() => update({ education: education.filter((_, i) => i !== index) })}
                                    className="inline-flex size-10 items-center justify-center justify-self-end rounded-xl text-fg-muted hover:bg-(--bg-subtle) hover:text-fg"
                                    aria-label={`Quitar ${item.title || 'estudio'}`}
                                >
                                    <IconTrash size={16} />
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
                {canAddEducation ? (
                    <button
                        type="button"
                        disabled={disabled}
                        onClick={() => update({ education: [...education, { title: '', institution: '', year: '' }] })}
                        className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-dashed border-(--border) px-3.5 text-sm font-semibold text-fg hover:border-(--fg-muted)/50"
                    >
                        <IconPlus size={15} /> Agregar estudio
                    </button>
                ) : null}
            </div>

            <div className="border-t border-(--border) pt-5">
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-fg-muted">Convenios y reembolsos</p>
                <p className="mb-3 text-xs text-fg-muted">Indica si atiendes con Fonasa o Isapres, o si entregas boleta para reembolso.</p>
                <div className="flex flex-wrap gap-2">
                    <ToggleChip disabled={disabled} active={value.coverage.fonasa} label="Fonasa" onClick={() => updateCoverage({ fonasa: !value.coverage.fonasa })} />
                    <ToggleChip disabled={disabled} active={value.coverage.isapre} label="Isapres" onClick={() => updateCoverage({ isapre: !value.coverage.isapre, isapres: value.coverage.isapre ? [] : value.coverage.isapres })} />
                    <ToggleChip disabled={disabled} active={value.coverage.reimbursement} label="Boleta para reembolso" onClick={() => updateCoverage({ reimbursement: !value.coverage.reimbursement })} />
                </div>
                {value.coverage.isapre ? (
                    <div className="mt-4">
                        <p className="mb-2 text-xs text-fg-muted">¿Con cuáles? (si no marcas ninguna, diremos «Isapres» en general)</p>
                        <div className="flex flex-wrap gap-2">
                            {CHILE_ISAPRES.map((name) => (
                                <ToggleChip key={name} disabled={disabled} active={value.coverage.isapres.includes(name)} label={name} onClick={() => toggleIsapre(name)} />
                            ))}
                        </div>
                    </div>
                ) : null}
                {value.coverage.fonasa || value.coverage.isapre || value.coverage.reimbursement ? (
                    <PanelField label="Aclaración (opcional)" className="mt-4">
                        <input
                            type="text"
                            className="form-input"
                            disabled={disabled}
                            maxLength={AGENDA_SITE_EXTRAS_LIMITS.note}
                            value={value.coverage.note}
                            onChange={(event) => updateCoverage({ note: event.target.value })}
                            placeholder="Ej.: Fonasa con bono PAD nivel 3"
                        />
                    </PanelField>
                ) : null}
            </div>
        </PanelCard>
    );
}

export function AgendaGalleryCard({ value, onChange, disabled }: EditorProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [uploading, setUploading] = useState(0);
    const [uploadError, setUploadError] = useState('');
    const gallery = value.gallery;
    const remaining = AGENDA_SITE_EXTRAS_LIMITS.gallery - gallery.length;

    const setGallery = (next: AgendaSiteExtras['gallery']) => onChange({ ...value, gallery: next });

    const move = (index: number, delta: number) => {
        const target = index + delta;
        if (target < 0 || target >= gallery.length) return;
        const next = [...gallery];
        [next[index], next[target]] = [next[target]!, next[index]!];
        setGallery(next);
    };

    const handleFiles = async (files: FileList | null) => {
        if (!files || files.length === 0) return;
        setUploadError('');
        const selected = Array.from(files).slice(0, Math.max(0, remaining));
        setUploading(selected.length);
        const added: AgendaSiteExtras['gallery'] = [];
        let failed = 0;
        for (const file of selected) {
            const result = await uploadAvatar(file, 'cover');
            if (result.ok && result.url) added.push({ url: result.url, caption: '' });
            else failed += 1;
            setUploading((count) => Math.max(0, count - 1));
        }
        if (added.length > 0) setGallery([...gallery, ...added]);
        if (failed > 0) setUploadError(failed === 1 ? 'No pudimos subir una foto. Usa JPG, PNG o WebP de hasta 10 MB.' : `No pudimos subir ${failed} fotos. Usa JPG, PNG o WebP de hasta 10 MB.`);
        if (inputRef.current) inputRef.current.value = '';
    };

    return (
        <PanelCard size="lg" className="space-y-5">
            <PanelBlockHeader
                title="Galería de fotos"
                description="Muestra tu consulta, tu equipo o tu trabajo. Aparecen en tu página web."
                className="mb-0"
            />

            {gallery.length > 0 ? (
                <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {gallery.map((item, index) => {
                        const src = resolveAppMediaUrl(item.url) ?? item.url;
                        return (
                            <li key={item.url} className="overflow-hidden rounded-2xl border border-(--border) bg-(--surface)">
                                <div className="relative aspect-[4/3] bg-(--bg-subtle)">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={src} alt={item.caption || `Foto ${index + 1}`} className="absolute inset-0 size-full object-cover" loading="lazy" />
                                    <div className="absolute right-2 top-2 flex gap-1">
                                        <button type="button" disabled={disabled || index === 0} onClick={() => move(index, -1)} className="inline-flex size-8 items-center justify-center rounded-lg bg-black/55 text-white disabled:opacity-40" aria-label="Mover antes">
                                            <IconArrowUp size={15} />
                                        </button>
                                        <button type="button" disabled={disabled || index === gallery.length - 1} onClick={() => move(index, 1)} className="inline-flex size-8 items-center justify-center rounded-lg bg-black/55 text-white disabled:opacity-40" aria-label="Mover después">
                                            <IconArrowDown size={15} />
                                        </button>
                                        <button type="button" disabled={disabled} onClick={() => setGallery(gallery.filter((_, i) => i !== index))} className="inline-flex size-8 items-center justify-center rounded-lg bg-black/55 text-white" aria-label="Quitar foto">
                                            <IconTrash size={15} />
                                        </button>
                                    </div>
                                    {index === 0 ? (
                                        <span className="absolute left-2 top-2 rounded-lg bg-black/55 px-2 py-1 text-[11px] font-semibold text-white">Principal</span>
                                    ) : null}
                                </div>
                                <input
                                    type="text"
                                    className="w-full border-0 border-t border-(--border) bg-transparent px-3 py-2.5 text-sm text-fg outline-none placeholder:text-fg-muted focus:bg-(--bg-subtle)/50"
                                    aria-label="Descripción de la foto"
                                    disabled={disabled}
                                    maxLength={AGENDA_SITE_EXTRAS_LIMITS.text}
                                    value={item.caption}
                                    onChange={(event) => setGallery(gallery.map((photo, i) => (i === index ? { ...photo, caption: event.target.value } : photo)))}
                                    placeholder="Descripción (opcional)"
                                />
                            </li>
                        );
                    })}
                </ul>
            ) : null}

            <div className="flex flex-wrap items-center gap-3">
                <input
                    ref={inputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    className="sr-only"
                    onChange={(event) => void handleFiles(event.target.files)}
                />
                <button
                    type="button"
                    disabled={disabled || uploading > 0 || remaining <= 0}
                    onClick={() => inputRef.current?.click()}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-dashed border-(--border) px-4 text-sm font-semibold text-fg hover:border-(--fg-muted)/50 disabled:opacity-60"
                >
                    {uploading > 0 ? <IconLoader2 size={16} className="animate-spin" /> : <IconPhotoPlus size={16} />}
                    {uploading > 0 ? `Subiendo ${uploading === 1 ? 'foto' : `${uploading} fotos`}…` : 'Agregar fotos'}
                </button>
                <span className="text-xs text-fg-muted">
                    {remaining > 0 ? `Hasta ${AGENDA_SITE_EXTRAS_LIMITS.gallery} fotos · te quedan ${remaining}.` : 'Llegaste al máximo de fotos.'}
                </span>
            </div>
            {uploadError ? <p role="alert" className="text-sm text-(--danger,#dc2626)">{uploadError}</p> : null}
        </PanelCard>
    );
}


/** Galería con guardado propio, para la pestaña Fotos de Página web. */
export function AgendaGalleryManager({ initial }: { initial: AgendaSiteExtras | null | undefined }) {
    const [baseline, setBaseline] = useState(() => normalizeAgendaSiteExtras(initial).gallery);
    const [value, setValue] = useState<AgendaSiteExtras>(() => normalizeAgendaSiteExtras(initial));
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [error, setError] = useState('');
    const dirty = useMemo(
        () => JSON.stringify(normalizeAgendaSiteExtras(value).gallery) !== JSON.stringify(baseline),
        [value, baseline],
    );

    const handleSave = async () => {
        if (saving) return;
        setSaving(true);
        setError('');
        setSaved(false);
        try {
            const gallery = normalizeAgendaSiteExtras(value).gallery;
            const result = await saveAgendaProfile({ siteExtras: { gallery } });
            if (!result.ok) {
                setError(result.error ?? 'No pudimos guardar las fotos.');
                return;
            }
            const next = normalizeAgendaSiteExtras(result.profile?.siteExtras ?? { ...value, gallery }).gallery;
            setBaseline(next);
            setValue((current) => ({ ...current, gallery: next }));
            setSaved(true);
            window.dispatchEvent(new CustomEvent('simple:agenda-profile-changed'));
        } catch {
            setError('No pudimos comprobar el guardado. Revisa tu conexión e inténtalo de nuevo.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="space-y-4">
            <AgendaGalleryCard
                value={value}
                onChange={(next) => {
                    setSaved(false);
                    setError('');
                    setValue(next);
                }}
                disabled={saving}
            />
            {dirty || saved || error ? (
                <PanelSectionSaveFooter
                    saving={saving}
                    saved={saved && !dirty}
                    saveError={error || null}
                    onSave={() => void handleSave()}
                    saveLabel="Guardar fotos"
                    savedMessage="Fotos guardadas. Ya se ven en tu página."
                />
            ) : null}
        </div>
    );
}
