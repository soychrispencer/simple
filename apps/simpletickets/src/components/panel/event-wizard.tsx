'use client';

import { MediaImage } from '@simple/ui/content';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { IconArrowLeft, IconExternalLink, IconPhoto, IconPlus, IconUpload, IconX } from '@tabler/icons-react';
import {
    DEFAULT_TICKET_EVENT_SETTINGS, TICKET_EVENT_CATEGORY_OPTIONS, TICKET_MIN_AGE_PRESETS,
    type CreateTicketEventInput, type TicketEventView, type TicketOrganizerView, type TicketTicketTypeInput,
} from '@simple/types';
import { SimpleTabs } from '@simple/ui/layout';
import { PanelButton, PanelCard, useToast, PanelTextField, PanelAreaField, PanelSelectField } from '@simple/ui/panel';
import { createOrganizerEvent, fetchOrganizerBrands, fetchOrganizerEvents, updateOrganizerEvent, uploadTicketImage } from '@/lib/tickets-api';
import { draftEvent } from '@/lib/tickets-panel-api';
import { cleanSettings, EventContentEditor, EventQuestionsEditor, EventSettingsEditor } from './event-settings-editor';
import { fromLocalInput, messageOf, newId, toLocalInput } from './fields';
import { TicketTypeEditor } from './ticket-type-editor';

const STEPS = ['Lo básico', 'Fecha y lugar', 'Entradas', 'Página', 'Datos que pides', 'Opciones'] as const;
/** Parte de una hora habitual para un evento: las 21:00 de aquí a dos semanas. */
const inHours = (hours: number) => {
    const d = new Date();
    d.setHours(21 + hours, 0, 0, 0);
    return toLocalInput(d.toISOString());
};

function initialForm(e?: TicketEventView) {
    return {
        organizerId: e?.organizer?.id ?? '',
        title: e?.title ?? '',
        description: e?.description ?? '',
        category: e?.categories?.[0] ?? 'music',
        coverImageUrl: e?.coverImageUrl ?? '',
        gallery: e?.galleryImageUrls ?? [],
        modality: e?.modality ?? 'in_person' as const,
        onlineAccessUrl: e?.onlineAccessUrl ?? '',
        visibility: e?.visibility ?? 'public' as const,
        inviteCode: '',
        startsAt: e ? toLocalInput(e.startsAt) : inHours(24 * 14),
        endsAt: e ? toLocalInput(e.endsAt) : inHours(24 * 14 + 4),
        salesStartAt: toLocalInput(e?.salesStartAt),
        salesEndAt: toLocalInput(e?.salesEndAt),
        venueName: e?.venueName ?? '',
        venueAddress: e?.venueAddress ?? '',
        venueCommune: e?.venueCommune ?? '',
        capacity: e?.capacity != null ? String(e.capacity) : '',
        maxPerOrder: e?.maxTicketsPerOrder ?? 10,
        minAge: e?.minAge ?? null,
        attendeeInfo: e?.attendeeInfo ?? '',
        refundPolicyText: e?.refundPolicyText ?? '',
    };
}

const newType = (name = ''): TicketTicketTypeInput => ({ name, description: '', kind: 'paid', price: 10_000, quantity: 100, minPerOrder: 1, maxPerOrder: 6 });
const typesOf = (e: TicketEventView): TicketTicketTypeInput[] => e.ticketTypes.map((t) => ({
    id: t.id, name: t.name, description: t.description, kind: t.kind, price: t.basePrice ?? t.price, quantity: t.quantity,
    minPerOrder: t.minPerOrder, maxPerOrder: t.maxPerOrder, salesStartAt: t.salesStartAt ?? null, salesEndAt: t.salesEndAt ?? null,
    visibility: t.visibility, sortOrder: t.sortOrder, isActive: t.isActive, pricePhases: t.pricePhases ?? [], admitsPerUnit: t.admitsPerUnit ?? 1,
    flexiblePrice: t.flexiblePrice ?? false, requiresApproval: t.requiresApproval ?? false, passEventIds: t.passEvents?.map((p) => p.id) ?? [],
}));

async function readImage(file: File): Promise<{ mimeType: string; data: string }> {
    // Se reduce antes de enviar: un afiche de celular pesa demasiado y no aporta más detalle.
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return { mimeType: 'image/jpeg', data: canvas.toDataURL('image/jpeg', 0.85).split(',')[1]! };
}

export function EventWizard({ initialEvent, onSaved }: { initialEvent?: TicketEventView; onSaved?: (event: TicketEventView) => void }) {
    const router = useRouter();
    const { toast } = useToast();
    const [step, setStep] = useState(0);
    const [saving, setSaving] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [brands, setBrands] = useState<TicketOrganizerView[]>([]);
    const [events, setEvents] = useState<TicketEventView[]>([]);
    const [form, setForm] = useState(() => initialForm(initialEvent));
    const [types, setTypes] = useState<TicketTicketTypeInput[]>(() => (initialEvent ? typesOf(initialEvent) : [newType('General')]));
    const [settings, setSettings] = useState(initialEvent?.settings ?? DEFAULT_TICKET_EVENT_SETTINGS);
    const [aiPrompt, setAiPrompt] = useState('');
    const [aiBusy, setAiBusy] = useState(false);
    const flyer = useRef<File | null>(null);
    const [flyerName, setFlyerName] = useState('');
    const set = (patch: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...patch }));
    const live = Boolean(initialEvent && !['draft', 'scheduled'].includes(initialEvent.status));

    useEffect(() => {
        void fetchOrganizerBrands().then((list) => {
            setBrands(list);
            setForm((prev) => (prev.organizerId ? prev : { ...prev, organizerId: list[0]?.id ?? '' }));
        }).catch(() => {});
        void fetchOrganizerEvents().then((list) => setEvents(list.filter((e) => e.id !== initialEvent?.id && !['cancelled', 'completed'].includes(e.status)))).catch(() => {});
    }, [initialEvent?.id]);

    async function upload(files: FileList | null, target: 'cover' | 'gallery') {
        if (!files?.length) return;
        setUploading(true);
        try {
            const urls: string[] = [];
            for (const file of Array.from(files).slice(0, target === 'cover' ? 1 : 6 - form.gallery.length)) urls.push(await uploadTicketImage(file, 'cover'));
            setForm((prev) => (target === 'cover' ? { ...prev, coverImageUrl: urls[0]! } : { ...prev, gallery: [...prev.gallery, ...urls] }));
        } catch (err) {
            toast(messageOf(err, 'No pudimos subir la imagen.'), 'error');
        } finally {
            setUploading(false);
        }
    }

    async function draftWithAi() {
        setAiBusy(true);
        try {
            const draft = await draftEvent({ prompt: aiPrompt.trim() || undefined, image: flyer.current ? await readImage(flyer.current) : undefined });
            setForm((prev) => ({
                ...prev, title: draft.title || prev.title, description: draft.description || prev.description, attendeeInfo: draft.attendeeInfo || prev.attendeeInfo, category: draft.category,
                startsAt: draft.startsAt ? toLocalInput(draft.startsAt) : prev.startsAt, endsAt: draft.endsAt ? toLocalInput(draft.endsAt) : prev.endsAt,
                venueName: draft.venueName ?? prev.venueName, venueAddress: draft.venueAddress ?? prev.venueAddress,
            }));
            if (draft.ticketTypes.length) setTypes(draft.ticketTypes.map((t) => ({ ...newType(t.name), description: t.description, price: t.price, quantity: t.quantity, kind: t.price ? 'paid' : 'free' })));
            if (draft.faqs.length) setSettings((prev) => ({ ...prev, faqs: draft.faqs.map((f) => ({ id: newId(), ...f })) }));
            toast('Borrador listo. Revisa fechas, precios y cupos antes de publicar.', 'success');
        } catch (err) {
            toast(messageOf(err), 'error');
        } finally {
            setAiBusy(false);
        }
    }

    async function save(status?: 'draft' | 'published') {
        const fail = (message: string, at: number) => { toast(message, 'error'); setStep(at); };
        const startsAt = fromLocalInput(form.startsAt);
        const endsAt = fromLocalInput(form.endsAt);
        if (form.title.trim().length < 3) return fail('Escribe el nombre del evento.', 0);
        if (!startsAt || !endsAt || endsAt <= startsAt) return fail('Revisa las fechas: el término debe ser después del inicio.', 1);
        if (form.modality !== 'online' && (!form.venueName.trim() || !form.venueAddress.trim())) return fail('Completa el lugar y la dirección.', 1);
        if (form.modality !== 'in_person' && !form.onlineAccessUrl.trim() && status === 'published') return fail('Agrega el enlace para entrar en línea.', 1);
        const cleanTypes = types.filter((t) => t.name.trim());
        if (!cleanTypes.length) return fail('Agrega al menos una entrada con nombre.', 2);
        if (form.visibility === 'invite_only' && !form.inviteCode.trim() && !initialEvent?.hasInviteCode) return fail('Define el código de invitación.', 3);

        const payload: CreateTicketEventInput = {
            organizerId: form.organizerId || null, title: form.title.trim(), description: form.description.trim() || null,
            attendeeInfo: form.attendeeInfo.trim() || null, refundPolicyText: form.refundPolicyText.trim() || null,
            coverImageUrl: form.coverImageUrl || null, galleryImageUrls: form.gallery, modality: form.modality, visibility: form.visibility,
            onlineAccessMode: form.modality === 'in_person' ? null : 'after_purchase', onlineAccessUrl: form.modality === 'in_person' ? null : form.onlineAccessUrl.trim() || null,
            startsAt, endsAt, timezone: 'America/Santiago', salesStartAt: fromLocalInput(form.salesStartAt), salesEndAt: fromLocalInput(form.salesEndAt),
            venueName: form.venueName.trim() || 'En línea', venueAddress: form.venueAddress.trim() || 'En línea', venueCommune: form.venueCommune.trim() || null,
            capacity: form.capacity ? Number(form.capacity) : null, maxTicketsPerOrder: form.maxPerOrder, minAge: form.minAge, categories: [form.category, ...(initialEvent?.categories ?? []).slice(1).filter((c) => c !== form.category)],
            ticketTypes: cleanTypes.map((t, i) => ({ ...t, sortOrder: i })), settings: cleanSettings(settings),
            ...(form.visibility === 'invite_only' && form.inviteCode.trim() ? { inviteCode: form.inviteCode.trim() } : {}),
            ...(status ? { status } : {}),
        };
        setSaving(true);
        try {
            const saved = initialEvent ? await updateOrganizerEvent(initialEvent.id, payload) : await createOrganizerEvent(payload);
            toast(status === 'published' ? 'Evento publicado' : status === 'draft' ? 'Borrador guardado' : 'Cambios guardados', 'success');
            if (!initialEvent) router.push(`/panel/eventos/${encodeURIComponent(saved.id)}`);
            else {
                setTypes(typesOf(saved));
                onSaved?.(saved);
            }
        } catch (err) {
            toast(messageOf(err, 'No pudimos guardar el evento.'), 'error');
        } finally {
            setSaving(false);
        }
    }

    const actions = (
        <div className="flex flex-wrap gap-2">
            {initialEvent && live ? (
                <>
                    <Link href={`/evento/${encodeURIComponent(initialEvent.slug)}`} target="_blank" className="simple-chip simple-chip--soft"><IconExternalLink size={14} />Ver página</Link>
                    <PanelButton variant="primary" disabled={saving} onClick={() => void save()}>{saving ? 'Guardando…' : 'Guardar cambios'}</PanelButton>
                </>
            ) : (
                <>
                    <PanelButton variant="secondary" disabled={saving} onClick={() => void save('draft')}>Guardar borrador</PanelButton>
                    <PanelButton variant="primary" disabled={saving} onClick={() => void save('published')}>{saving ? 'Guardando…' : 'Publicar'}</PanelButton>
                </>
            )}
        </div>
    );

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                {initialEvent ? null : <Link href="/panel/eventos" className="simple-round" aria-label="Volver a eventos"><IconArrowLeft size={22} /></Link>}
                {actions}
            </div>

            {!initialEvent ? (
                <PanelCard className="space-y-3">
                    <div><h2 className="text-xl font-semibold tracking-tight">Cuéntalo y lo armamos</h2><p className="mt-1 text-sm text-(--fg-muted)">Escribe lo que tienes o sube el afiche. Tú revisas todo antes de publicar.</p></div>
                    <PanelAreaField label="Tu evento" rows={2} value={aiPrompt} onChange={setAiPrompt} placeholder="Tocata de tres bandas el sábado 14 a las 21:00 en Bar Aurora, 5 mil la preventa y 8 mil general" />
                    <div className="flex flex-wrap items-center gap-2">
                        <label className="simple-chip simple-chip--soft cursor-pointer"><IconPhoto size={14} />{flyerName || 'Subir afiche'}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { flyer.current = e.target.files?.[0] ?? null; setFlyerName(flyer.current?.name ?? ''); }} /></label>
                        <PanelButton variant="secondary" disabled={aiBusy || (!aiPrompt.trim() && !flyerName)} onClick={() => void draftWithAi()}>{aiBusy ? 'Preparando…' : 'Completar formulario'}</PanelButton>
                    </div>
                </PanelCard>
            ) : null}

            <SimpleTabs label="Partes del evento" value={STEPS[step]!} onChange={(id) => setStep(STEPS.indexOf(id))} items={STEPS.map((id) => ({ id, label: id }))} />

            <PanelCard size="lg">
                {step === 0 ? (
                    <div className="space-y-4">
                        {brands.length > 1 ? <PanelSelectField label="Organiza" value={form.organizerId} onChange={(organizerId) => set({ organizerId })} options={brands.map((b) => ({ value: b.id ?? '', label: b.displayName }))} /> : null}
                        <PanelTextField label="Nombre del evento" value={form.title} maxLength={180} onChange={(title) => set({ title })} />
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                            <PanelSelectField label="Categoría" value={form.category} onChange={(category) => set({ category })} options={TICKET_EVENT_CATEGORY_OPTIONS} />
                            <PanelSelectField label="Modalidad" value={form.modality} onChange={(v) => set({ modality: v as typeof form.modality })} options={[{ value: 'in_person', label: 'Presencial' }, { value: 'online', label: 'En línea' }, { value: 'hybrid', label: 'Presencial y en línea' }]} />
                            <PanelSelectField label="Edad mínima" value={form.minAge == null ? '' : String(form.minAge)} onChange={(v) => set({ minAge: v ? Number(v) : null })} options={TICKET_MIN_AGE_PRESETS.map((p) => ({ value: p.value == null ? '' : String(p.value), label: p.label }))} />
                        </div>
                        <PanelAreaField label="Descripción" rows={5} value={form.description} onChange={(description) => set({ description })} />
                        <div>
                            <p className="mb-1.5 block text-sm text-(--fg-muted)">Portada</p>
                            <div className="flex flex-wrap items-center gap-3">
                                {form.coverImageUrl ? <MediaImage src={form.coverImageUrl} alt="Portada actual" className="h-20 w-36 rounded-xl border border-(--border) object-cover" /> : null}
                                <label className="simple-chip simple-chip--soft cursor-pointer"><IconUpload size={14} />{uploading ? 'Subiendo…' : form.coverImageUrl ? 'Cambiar' : 'Subir imagen'}<input type="file" accept="image/*" className="sr-only" onChange={(e) => void upload(e.target.files, 'cover')} /></label>
                                <p className="mt-1 text-sm text-(--fg-muted)">Horizontal, idealmente 1600 × 900.</p>
                            </div>
                        </div>
                    </div>
                ) : null}

                {step === 1 ? (
                    <div className="space-y-4">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <PanelTextField label="Empieza" type="datetime-local" value={form.startsAt} onChange={(startsAt) => set({ startsAt })} />
                            <PanelTextField label="Termina" type="datetime-local" value={form.endsAt} onChange={(endsAt) => set({ endsAt })} />
                            <PanelTextField label="Venta desde (opcional)" type="datetime-local" value={form.salesStartAt} onChange={(salesStartAt) => set({ salesStartAt })} />
                            <PanelTextField label="Venta hasta (opcional)" type="datetime-local" value={form.salesEndAt} onChange={(salesEndAt) => set({ salesEndAt })} />
                        </div>
                        {live ? <p className="mt-1 text-sm text-(--fg-muted)">Si cambias la fecha o el lugar, avisamos por correo a quienes ya compraron y podrán pedir devolución.</p> : null}
                        {form.modality !== 'online' ? (
                            <>
                                <PanelTextField label="Lugar" value={form.venueName} onChange={(venueName) => set({ venueName })} />
                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <PanelTextField label="Dirección" value={form.venueAddress} onChange={(venueAddress) => set({ venueAddress })} />
                                    <PanelTextField label="Comuna" value={form.venueCommune} onChange={(venueCommune) => set({ venueCommune })} />
                                </div>
                            </>
                        ) : null}
                        {form.modality !== 'in_person' ? <PanelTextField label="Enlace para entrar en línea" type="url" value={form.onlineAccessUrl} placeholder="https://" onChange={(onlineAccessUrl) => set({ onlineAccessUrl })} hint="Solo lo ven quienes compraron, dentro de su entrada." /> : null}
                    </div>
                ) : null}

                {step === 2 ? (
                    <div className="space-y-4">
                        {types.map((type, i) => (
                            <TicketTypeEditor key={type.id ?? i} type={type} otherEvents={events} sold={initialEvent?.ticketTypes.find((t) => t.id === type.id)?.sold ?? 0}
                                onChange={(patch) => setTypes((prev) => prev.map((t, x) => (x === i ? { ...t, ...patch } : t)))}
                                onRemove={types.length > 1 ? () => setTypes((prev) => prev.filter((_, x) => x !== i)) : null} />
                        ))}
                        <button type="button" className="simple-chip simple-chip--soft" disabled={types.length >= 30} onClick={() => setTypes((prev) => [...prev, newType()])}><IconPlus size={14} />Agregar entrada</button>
                        <div className="grid grid-cols-1 gap-4 border-t border-(--border) pt-4 sm:grid-cols-2">
                            <PanelTextField label="Capacidad total (opcional)" type="number" min={1} value={form.capacity} onChange={(capacity) => set({ capacity })} hint="Tope para la suma de todas las entradas." />
                            <PanelTextField label="Máximo de entradas por compra" type="number" min={1} max={50} value={form.maxPerOrder} onChange={(v) => set({ maxPerOrder: Math.max(1, Number(v) || 1) })} />
                        </div>
                    </div>
                ) : null}

                {step === 3 ? (
                    <div className="space-y-6">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <PanelSelectField label="Quién puede verlo" value={form.visibility} onChange={(v) => set({ visibility: v as typeof form.visibility })} options={[{ value: 'public', label: 'Público, aparece en la cartelera' }, { value: 'private', label: 'Solo con el enlace' }, { value: 'invite_only', label: 'Con código de invitación' }]} />
                            {form.visibility === 'invite_only' ? <PanelTextField label="Código de invitación" value={form.inviteCode} onChange={(inviteCode) => set({ inviteCode })} placeholder={initialEvent?.hasInviteCode ? 'Ya definido. Escribe para cambiarlo' : ''} /> : null}
                        </div>
                        <EventContentEditor settings={settings} onChange={(patch) => setSettings((prev) => ({ ...prev, ...patch }))} />
                        <div>
                            <p className="mb-1.5 block text-sm text-(--fg-muted)">Galería (hasta 6 fotos)</p>
                            <div className="flex flex-wrap gap-3">
                                {form.gallery.map((url) => (
                                    <div key={url} className="relative"><MediaImage src={url} alt="" className="h-20 w-20 rounded-xl border border-(--border) object-cover" />
                                        <button type="button" aria-label="Quitar foto" onClick={() => set({ gallery: form.gallery.filter((g) => g !== url) })} className="tap-target absolute -top-2 -right-2 grid size-8 place-items-center rounded-button bg-(--fg) text-(--bg)"><IconX size={16} /></button></div>
                                ))}
                                {form.gallery.length < 6 ? <label className="flex h-20 w-20 cursor-pointer items-center justify-center rounded-xl border border-dashed border-(--border) text-(--fg-muted)"><IconPlus size={18} /><span className="sr-only">Agregar fotos</span><input type="file" multiple accept="image/*" className="sr-only" onChange={(e) => void upload(e.target.files, 'gallery')} /></label> : null}
                            </div>
                        </div>
                        <PanelAreaField label="Antes de venir" rows={3} value={form.attendeeInfo} onChange={(attendeeInfo) => set({ attendeeInfo })} placeholder="Apertura de puertas, estacionamiento, accesibilidad" />
                        <PanelAreaField label="Cambios y devoluciones" rows={2} value={form.refundPolicyText} onChange={(refundPolicyText) => set({ refundPolicyText })} />
                    </div>
                ) : null}
                {step === 4 ? <EventQuestionsEditor settings={settings} onChange={(patch) => setSettings((prev) => ({ ...prev, ...patch }))} /> : null}
                {step === 5 ? <EventSettingsEditor settings={settings} onChange={(patch) => setSettings((prev) => ({ ...prev, ...patch }))} /> : null}

                <div className="mt-6 flex items-center justify-between gap-3 border-t border-(--border) pt-4">
                    <PanelButton variant="secondary" disabled={step === 0} onClick={() => setStep(step - 1)}>Anterior</PanelButton>
                    {step < STEPS.length - 1 ? <PanelButton variant="primary" onClick={() => setStep(step + 1)}>Siguiente</PanelButton> : actions}
                </div>
            </PanelCard>
        </div>
    );
}
