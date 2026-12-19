'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
    IconArrowLeft,
    IconExternalLink,
    IconPlus,
    IconTrash,
    IconUpload,
} from '@tabler/icons-react';
import {
    TICKET_EVENT_CATEGORY_OPTIONS,
    TICKET_MIN_AGE_PRESETS,
    type TicketEventView,
    type TicketOrganizerView,
    type TicketTicketTypeInput,
} from '@simple/types';
import { PanelButton, PanelCard, useToast } from '@simple/ui/panel';
import { createOrganizerEvent, fetchOrganizerBrands, updateOrganizerEvent, uploadTicketImage } from '@/lib/tickets-api';

function toLocalDatetimeInput(iso: string | undefined, fallbackOffsetHours = 24): string {
    const d = iso ? new Date(iso) : new Date(Date.now() + fallbackOffsetHours * 3600_000);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function EventWizard({ initialEvent }: { initialEvent?: TicketEventView }) {
    const router = useRouter();
    const { toast } = useToast();
    const isEdit = Boolean(initialEvent);

    const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
    const [saving, setSaving] = useState(false);
    const [uploadingCover, setUploadingCover] = useState(false);

    const [title, setTitle] = useState(initialEvent?.title ?? '');
    const [brands, setBrands] = useState<TicketOrganizerView[]>([]);
    const [organizerId, setOrganizerId] = useState(initialEvent?.organizer?.id ?? '');
    const [description, setDescription] = useState(initialEvent?.description ?? '');

    useEffect(() => {
        void fetchOrganizerBrands()
            .then((list) => {
                setBrands(list);
                if (!organizerId && list[0]?.id) {
                    setOrganizerId(list[0].id);
                }
            })
            .catch(() => {});
    }, [organizerId]);
    const [category, setCategory] = useState(initialEvent?.categories?.[0] ?? 'music');
    const [coverImageUrl, setCoverImageUrl] = useState(initialEvent?.coverImageUrl ?? '');
    const [modality, setModality] = useState<'in_person' | 'online' | 'hybrid'>(initialEvent?.modality ?? 'in_person');

    const [startsAt, setStartsAt] = useState(() => toLocalDatetimeInput(initialEvent?.startsAt, 48));
    const [endsAt, setEndsAt] = useState(() => toLocalDatetimeInput(initialEvent?.endsAt, 52));
    const [venueName, setVenueName] = useState(initialEvent?.venueName ?? '');
    const [venueAddress, setVenueAddress] = useState(initialEvent?.venueAddress ?? '');
    const [venueCommune, setVenueCommune] = useState(initialEvent?.venueCommune ?? '');

    const [ticketTypes, setTicketTypes] = useState<TicketTicketTypeInput[]>(() =>
        initialEvent?.ticketTypes?.length
            ? initialEvent.ticketTypes.map((t) => ({
                id: t.id,
                name: t.name,
                description: t.description,
                kind: t.kind,
                price: t.price,
                quantity: t.quantity,
                minPerOrder: t.minPerOrder,
                maxPerOrder: t.maxPerOrder,
            }))
            : [
                { name: 'Preventa', description: 'Cupo limitado', kind: 'paid', price: 8000, quantity: 100, minPerOrder: 1, maxPerOrder: 6 },
                { name: 'General', description: 'Admisión general', kind: 'paid', price: 12000, quantity: 200, minPerOrder: 1, maxPerOrder: 6 },
            ],
    );

    const [capacity, setCapacity] = useState<string>(initialEvent?.capacity != null ? String(initialEvent.capacity) : '');
    const [maxPerOrder, setMaxPerOrder] = useState<number>(initialEvent?.maxTicketsPerOrder ?? 10);
    const [minAge, setMinAge] = useState<number | null>(initialEvent?.minAge ?? null);
    const [attendeeInfo, setAttendeeInfo] = useState(initialEvent?.attendeeInfo ?? '');
    const [refundPolicyText, setRefundPolicyText] = useState(
        initialEvent?.refundPolicyText ?? 'Cambios y devoluciones sujetos a las condiciones del organizador y la Ley de Protección al Consumidor.',
    );

    async function handleCoverUpload(file: File | null) {
        if (!file) return;
        setUploadingCover(true);
        try {
            const url = await uploadTicketImage(file, 'cover');
            setCoverImageUrl(url);
            toast('Portada subida correctamente', 'success');
        } catch (err) {
            toast(err instanceof Error ? err.message : 'Error subiendo portada', 'error');
        } finally {
            setUploadingCover(false);
        }
    }

    function addTicketType() {
        setTicketTypes((prev) => [
            ...prev,
            { name: '', description: '', kind: 'paid', price: 10000, quantity: 100, minPerOrder: 1, maxPerOrder: 6 },
        ]);
    }

    function updateType(index: number, patch: Partial<TicketTicketTypeInput>) {
        setTicketTypes((prev) => prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)));
    }

    function removeType(index: number) {
        setTicketTypes((prev) => prev.filter((_, idx) => idx !== index));
    }

    async function handleSave(targetStatus: 'draft' | 'published') {
        if (!title.trim()) {
            toast('Ingresa el nombre del evento.', 'error');
            setStep(1);
            return;
        }
        if (!venueName.trim() || !venueAddress.trim() || !startsAt || !endsAt) {
            toast('Completa lugar, fecha de inicio y fecha de término.', 'error');
            setStep(2);
            return;
        }
        const cleanTypes = ticketTypes.filter((t) => t.name.trim().length > 0);
        if (cleanTypes.length === 0) {
            toast('Agrega al menos un tipo de entrada con nombre.', 'error');
            setStep(3);
            return;
        }

        setSaving(true);
        try {
            const payload = {
                organizerId: organizerId || null,
                title: title.trim(),
                description: description.trim() || null,
                attendeeInfo: attendeeInfo.trim() || null,
                refundPolicyText: refundPolicyText.trim() || null,
                coverImageUrl: coverImageUrl.trim() || null,
                modality,
                startsAt: new Date(startsAt).toISOString(),
                endsAt: new Date(endsAt).toISOString(),
                timezone: 'America/Santiago',
                venueName: venueName.trim(),
                venueAddress: venueAddress.trim(),
                venueCommune: venueCommune.trim() || null,
                capacity: capacity.trim() ? Number(capacity) : null,
                maxTicketsPerOrder: maxPerOrder,
                minAge,
                categories: [category],
                status: targetStatus,
                ticketTypes: cleanTypes,
            };

            const saved = isEdit && initialEvent
                ? await updateOrganizerEvent(initialEvent.id, payload)
                : await createOrganizerEvent(payload);

            toast(targetStatus === 'published' ? 'Evento publicado' : 'Borrador guardado', 'success');
            if (!isEdit) {
                router.push(`/panel/eventos/${encodeURIComponent(saved.id)}`);
            } else {
                router.refresh();
            }
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No pudimos guardar el evento', 'error');
        } finally {
            setSaving(false);
        }
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <Link href="/panel/eventos" className="inline-flex items-center gap-1.5 text-xs font-medium text-(--fg-muted) hover:text-(--fg)">
                    <IconArrowLeft size={15} />
                    Volver a eventos
                </Link>
                <div className="flex flex-wrap items-center gap-2">
                    {initialEvent?.status === 'published' ? (
                        <Link href={`/evento/${encodeURIComponent(initialEvent.slug)}`} target="_blank">
                            <PanelButton variant="secondary" size="sm">
                                <IconExternalLink size={14} />
                                Ver página pública
                            </PanelButton>
                        </Link>
                    ) : null}
                    <PanelButton variant="secondary" size="sm" disabled={saving} onClick={() => handleSave('draft')}>
                        Guardar borrador
                    </PanelButton>
                    <PanelButton variant="accent" size="sm" disabled={saving} onClick={() => handleSave('published')}>
                        {saving ? 'Guardando…' : 'Publicar evento'}
                    </PanelButton>
                </div>
            </div>

            {/* Stepper */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                    { id: 1 as const, label: '1. Información general' },
                    { id: 2 as const, label: '2. Lugar y horario' },
                    { id: 3 as const, label: '3. Tipos de entradas' },
                    { id: 4 as const, label: '4. Reglas y políticas' },
                ].map((item) => (
                    <button
                        key={item.id}
                        type="button"
                        onClick={() => setStep(item.id)}
                        className={`rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                            step === item.id
                                ? 'border-(--accent) bg-(--accent-soft) text-(--accent)'
                                : 'border-(--border) bg-(--surface) text-(--fg-secondary) hover:border-(--border-strong)'
                        }`}
                    >
                        {item.label}
                    </button>
                ))}
            </div>

            <PanelCard className="p-5 sm:p-6">
                {step === 1 ? (
                    <div className="space-y-4">
                        {brands.length > 1 ? (
                            <div>
                                <label className="mb-1 block text-xs font-semibold text-(--fg-secondary)">Marca organizadora</label>
                                <select
                                    value={organizerId}
                                    onChange={(e) => setOrganizerId(e.target.value)}
                                    className="form-input h-10 w-full rounded-[10px] border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                                >
                                    {brands.map((b) => (
                                        <option key={b.id} value={b.id}>{b.displayName}</option>
                                    ))}
                                </select>
                            </div>
                        ) : null}
                        <div>
                            <label className="mb-1 block text-xs font-semibold text-(--fg-secondary)">Nombre del evento *</label>
                            <input
                                type="text"
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                placeholder="Ej: Lanzamiento Disco en Vivo — Sala Metrónomo"
                                className="form-input h-10 w-full rounded-[10px] border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                            />
                        </div>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div>
                                <label className="mb-1 block text-xs font-semibold text-(--fg-secondary)">Categoría</label>
                                <select
                                    value={category}
                                    onChange={(e) => setCategory(e.target.value)}
                                    className="form-input h-10 w-full rounded-[10px] border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                                >
                                    {TICKET_EVENT_CATEGORY_OPTIONS.map((opt) => (
                                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="mb-1 block text-xs font-semibold text-(--fg-secondary)">Modalidad</label>
                                <select
                                    value={modality}
                                    onChange={(e) => setModality(e.target.value as 'in_person' | 'online' | 'hybrid')}
                                    className="form-input h-10 w-full rounded-[10px] border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                                >
                                    <option value="in_person">Presencial</option>
                                    <option value="online">Online</option>
                                    <option value="hybrid">Híbrido</option>
                                </select>
                            </div>
                        </div>
                        <div>
                            <label className="mb-1 block text-xs font-semibold text-(--fg-secondary)">Descripción</label>
                            <textarea
                                rows={4}
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                placeholder="Describe la experiencia, artistas invitados, apertura de puertas..."
                                className="form-input w-full rounded-[10px] border border-(--border) bg-(--bg-subtle) p-3 text-sm"
                            />
                        </div>
                        <div>
                            <label className="mb-1.5 block text-xs font-semibold text-(--fg-secondary)">Imagen de portada</label>
                            <div className="flex flex-wrap items-center gap-4">
                                <label className="inline-flex cursor-pointer items-center gap-2 rounded-[10px] border border-(--border) bg-(--bg-subtle) px-3.5 py-2 text-xs font-semibold text-(--fg) hover:border-(--border-strong)">
                                    <IconUpload size={15} />
                                    {uploadingCover ? 'Subiendo…' : 'Subir afiche'}
                                    <input
                                        type="file"
                                        accept="image/*"
                                        className="hidden"
                                        onChange={(e) => void handleCoverUpload(e.target.files?.[0] ?? null)}
                                    />
                                </label>
                                {coverImageUrl ? (
                                    <img src={coverImageUrl} alt="Portada" className="h-16 w-28 rounded-lg border border-(--border) object-cover" />
                                ) : null}
                            </div>
                        </div>
                    </div>
                ) : null}

                {step === 2 ? (
                    <div className="space-y-4">
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div>
                                <label className="mb-1 block text-xs font-semibold text-(--fg-secondary)">Inicio (hora Chile) *</label>
                                <input
                                    type="datetime-local"
                                    value={startsAt}
                                    onChange={(e) => setStartsAt(e.target.value)}
                                    className="form-input h-10 w-full rounded-[10px] border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                                />
                            </div>
                            <div>
                                <label className="mb-1 block text-xs font-semibold text-(--fg-secondary)">Término *</label>
                                <input
                                    type="datetime-local"
                                    value={endsAt}
                                    onChange={(e) => setEndsAt(e.target.value)}
                                    className="form-input h-10 w-full rounded-[10px] border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                                />
                            </div>
                        </div>
                        <div>
                            <label className="mb-1 block text-xs font-semibold text-(--fg-secondary)">Recinto / Local *</label>
                            <input
                                type="text"
                                value={venueName}
                                onChange={(e) => setVenueName(e.target.value)}
                                placeholder="Ej: Teatro Nescafé de las Artes"
                                className="form-input h-10 w-full rounded-[10px] border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                            />
                        </div>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div>
                                <label className="mb-1 block text-xs font-semibold text-(--fg-secondary)">Dirección *</label>
                                <input
                                    type="text"
                                    value={venueAddress}
                                    onChange={(e) => setVenueAddress(e.target.value)}
                                    placeholder="Av. Manuel Montt 032"
                                    className="form-input h-10 w-full rounded-[10px] border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                                />
                            </div>
                            <div>
                                <label className="mb-1 block text-xs font-semibold text-(--fg-secondary)">Comuna / Ciudad</label>
                                <input
                                    type="text"
                                    value={venueCommune}
                                    onChange={(e) => setVenueCommune(e.target.value)}
                                    placeholder="Providencia, Santiago"
                                    className="form-input h-10 w-full rounded-[10px] border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                                />
                            </div>
                        </div>
                    </div>
                ) : null}

                {step === 3 ? (
                    <div className="space-y-4">
                        <div className="flex items-center justify-between">
                            <div>
                                <h3 className="text-sm font-semibold text-(--fg)">Tipos de entrada</h3>
                                <p className="text-xs text-(--fg-muted)">Define precio CLP (0 para gratis), cupos y límite por comprador.</p>
                            </div>
                            <PanelButton type="button" variant="secondary" size="sm" onClick={addTicketType}>
                                <IconPlus size={14} />
                                Agregar tipo
                            </PanelButton>
                        </div>

                        <div className="space-y-3">
                            {ticketTypes.map((tt, idx) => (
                                <div key={tt.id ?? idx} className="rounded-xl border border-(--border) bg-(--bg-subtle) p-4 space-y-3">
                                    <div className="grid gap-3 sm:grid-cols-4">
                                        <div className="sm:col-span-2">
                                            <label className="mb-1 block text-[11px] font-semibold text-(--fg-secondary)">Nombre *</label>
                                            <input
                                                type="text"
                                                value={tt.name}
                                                onChange={(e) => updateType(idx, { name: e.target.value })}
                                                placeholder="Preventa 1 / General / VIP"
                                                className="form-input h-9 w-full rounded-lg border border-(--border) bg-(--surface) px-2.5 text-sm"
                                            />
                                        </div>
                                        <div>
                                            <label className="mb-1 block text-[11px] font-semibold text-(--fg-secondary)">Precio CLP</label>
                                            <input
                                                type="number"
                                                min={0}
                                                value={tt.price}
                                                onChange={(e) => updateType(idx, { price: Math.max(0, Number(e.target.value || 0)) })}
                                                className="form-input h-9 w-full rounded-lg border border-(--border) bg-(--surface) px-2.5 text-sm"
                                            />
                                        </div>
                                        <div>
                                            <label className="mb-1 block text-[11px] font-semibold text-(--fg-secondary)">Cupos *</label>
                                            <input
                                                type="number"
                                                min={1}
                                                value={tt.quantity}
                                                onChange={(e) => updateType(idx, { quantity: Math.max(1, Number(e.target.value || 1)) })}
                                                className="form-input h-9 w-full rounded-lg border border-(--border) bg-(--surface) px-2.5 text-sm"
                                            />
                                        </div>
                                    </div>
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <input
                                            type="text"
                                            value={tt.description ?? ''}
                                            onChange={(e) => updateType(idx, { description: e.target.value })}
                                            placeholder="Descripción opcional (ej. Incluye cover o acceso preferente)"
                                            className="form-input h-9 flex-1 rounded-lg border border-(--border) bg-(--surface) px-2.5 text-xs"
                                        />
                                        <div className="flex items-center gap-2">
                                            <label className="text-[11px] text-(--fg-muted)">Máx/orden</label>
                                            <input
                                                type="number"
                                                min={1}
                                                max={50}
                                                value={tt.maxPerOrder ?? 6}
                                                onChange={(e) => updateType(idx, { maxPerOrder: Math.max(1, Number(e.target.value || 1)) })}
                                                className="form-input h-9 w-16 rounded-lg border border-(--border) bg-(--surface) px-2 text-xs"
                                            />
                                            {ticketTypes.length > 1 ? (
                                                <button
                                                    type="button"
                                                    onClick={() => removeType(idx)}
                                                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-(--border) text-(--color-error) hover:bg-(--color-error-bg)"
                                                >
                                                    <IconTrash size={15} />
                                                </button>
                                            ) : null}
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                ) : null}

                {step === 4 ? (
                    <div className="space-y-4">
                        <div className="grid gap-4 sm:grid-cols-3">
                            <div>
                                <label className="mb-1 block text-xs font-semibold text-(--fg-secondary)">Capacidad total recinto (opcional)</label>
                                <input
                                    type="number"
                                    min={1}
                                    value={capacity}
                                    onChange={(e) => setCapacity(e.target.value)}
                                    placeholder="Sin límite global"
                                    className="form-input h-10 w-full rounded-[10px] border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                                />
                            </div>
                            <div>
                                <label className="mb-1 block text-xs font-semibold text-(--fg-secondary)">Máximo entradas por compra</label>
                                <input
                                    type="number"
                                    min={1}
                                    max={50}
                                    value={maxPerOrder}
                                    onChange={(e) => setMaxPerOrder(Math.max(1, Number(e.target.value || 1)))}
                                    className="form-input h-10 w-full rounded-[10px] border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                                />
                            </div>
                            <div>
                                <label className="mb-1 block text-xs font-semibold text-(--fg-secondary)">Edad mínima</label>
                                <select
                                    value={minAge == null ? '' : String(minAge)}
                                    onChange={(e) => setMinAge(e.target.value ? Number(e.target.value) : null)}
                                    className="form-input h-10 w-full rounded-[10px] border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                                >
                                    {TICKET_MIN_AGE_PRESETS.map((p) => (
                                        <option key={p.label} value={p.value == null ? '' : String(p.value)}>
                                            {p.label}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>
                        <div>
                            <label className="mb-1 block text-xs font-semibold text-(--fg-secondary)">Información importante para asistentes</label>
                            <textarea
                                rows={2}
                                value={attendeeInfo}
                                onChange={(e) => setAttendeeInfo(e.target.value)}
                                placeholder="Apertura de puertas, estacionamiento, accesibilidad..."
                                className="form-input w-full rounded-[10px] border border-(--border) bg-(--bg-subtle) p-3 text-sm"
                            />
                        </div>
                        <div>
                            <label className="mb-1 block text-xs font-semibold text-(--fg-secondary)">Política de cambios y devoluciones</label>
                            <textarea
                                rows={2}
                                value={refundPolicyText}
                                onChange={(e) => setRefundPolicyText(e.target.value)}
                                className="form-input w-full rounded-[10px] border border-(--border) bg-(--bg-subtle) p-3 text-sm"
                            />
                        </div>
                    </div>
                ) : null}

                <div className="mt-6 flex items-center justify-between border-t border-(--border) pt-4">
                    <PanelButton
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={step === 1}
                        onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : s))}
                    >
                        Anterior
                    </PanelButton>
                    {step < 4 ? (
                        <PanelButton
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={() => setStep((s) => (s < 4 ? ((s + 1) as 1 | 2 | 3 | 4) : s))}
                        >
                            Siguiente
                        </PanelButton>
                    ) : (
                        <PanelButton type="button" variant="accent" size="sm" disabled={saving} onClick={() => handleSave('published')}>
                            {saving ? 'Publicando…' : 'Publicar evento'}
                        </PanelButton>
                    )}
                </div>
            </PanelCard>
        </div>
    );
}
