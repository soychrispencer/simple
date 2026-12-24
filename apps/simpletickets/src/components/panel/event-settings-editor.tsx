'use client';

import { IconPlus, IconTrash } from '@tabler/icons-react';
import type { TicketEventQuestion, TicketEventSettings } from '@simple/types';
import { AreaField, Field, newId, SelectField, Toggle } from './fields';

type Props = { settings: TicketEventSettings; onChange: (patch: Partial<TicketEventSettings>) => void };
const int = (value: string, min = 0) => Math.max(min, Math.round(Number(value) || 0));
const Group = ({ title, children }: { title: string; children: React.ReactNode }) => <section><h3 className="mb-1 text-base font-semibold text-(--fg)">{title}</h3>{children}</section>;

export function EventSettingsEditor({ settings: s, onChange }: Props) {
    return (
        <div className="space-y-8">
            <Group title="Entradas">
                <Toggle label="Transferir a otra persona" hint="El código anterior deja de servir." checked={s.allowTransfers} onChange={(allowTransfers) => onChange({ allowTransfers })} />
                <Toggle label="Reventa oficial" hint="Quien no pueda ir la vende aquí, nunca más cara de lo que pagó. Al venderse, se le devuelve por el mismo medio de pago." checked={s.allowResale} onChange={(allowResale) => onChange({ allowResale })} />
                <Toggle label="QR que cambia solo" hint="Una captura de pantalla no sirve. La entrada se abre siempre desde el celular, sin PDF." checked={s.dynamicQr} onChange={(dynamicQr) => onChange({ dynamicQr })} />
                <Toggle label="Mostrar el QR solo cerca del evento" hint="Reduce la reventa informal." checked={s.qrReleaseHours != null} onChange={(on) => onChange({ qrReleaseHours: on ? 24 : null })}>
                    <Field label="Horas antes del inicio" type="number" min={1} max={720} value={s.qrReleaseHours ?? 24} onChange={(v) => onChange({ qrReleaseHours: int(v, 1) })} />
                </Toggle>
                <Toggle label="Límite por persona" hint="Suma todas las compras hechas con el mismo correo." checked={s.maxPerBuyer != null} onChange={(on) => onChange({ maxPerBuyer: on ? 4 : null })}>
                    <Field label="Máximo de entradas" type="number" min={1} max={100} value={s.maxPerBuyer ?? 4} onChange={(v) => onChange({ maxPerBuyer: int(v, 1) })} />
                </Toggle>
                <Toggle label="Certificado de asistencia" hint="Quien entró puede descargarlo después." checked={s.certificateEnabled} onChange={(certificateEnabled) => onChange({ certificateEnabled })} />
            </Group>
            <Group title="Venta">
                <Toggle label="Fila virtual" hint="Para lanzamientos con mucha demanda: entra un grupo a la vez y nadie pierde su lugar." checked={s.queueEnabled} onChange={(queueEnabled) => onChange({ queueEnabled })}>
                    <Field label="Personas comprando a la vez" type="number" min={1} max={5000} value={s.queueMaxActive} onChange={(v) => onChange({ queueMaxActive: int(v, 1) })} />
                </Toggle>
                <Toggle label="No dejar butacas sueltas" hint="Evita compras que dejen un solo asiento vacío entre dos ocupados." checked={s.preventOrphanSeats} onChange={(preventOrphanSeats) => onChange({ preventOrphanSeats })} />
                <Toggle label="Lista de espera automática" hint="Al liberarse cupos, avisa por orden de llegada a quienes alcanza." checked={s.autoWaitlist} onChange={(autoWaitlist) => onChange({ autoWaitlist })} />
                <Toggle label="Recordar compras sin terminar" hint="Un solo correo a quien dejó su compra a medias." checked={s.abandonedRecovery} onChange={(abandonedRecovery) => onChange({ abandonedRecovery })} />
                <Toggle label="Aporte voluntario" checked={s.donationsEnabled} onChange={(donationsEnabled) => onChange({ donationsEnabled })}>
                    <Field label="Texto del aporte" value={s.donationLabel} maxLength={120} onChange={(donationLabel) => onChange({ donationLabel })} />
                </Toggle>
                <Toggle label="Devoluciones en línea" hint="Reciben la opción de pedirla; tú apruebas. Si cambias la fecha o el lugar, pueden pedirla siempre." checked={s.refundRequestsEnabled} onChange={(refundRequestsEnabled) => onChange({ refundRequestsEnabled })}>
                    <Field label="Hasta cuántas horas antes" type="number" min={0} max={2160} value={s.refundDeadlineHours} onChange={(v) => onChange({ refundDeadlineHours: int(v) })} />
                </Toggle>
            </Group>
            <Group title="Difusión">
                <Toggle label="Invita y gana" hint="Cada comprador recibe su enlace para invitar amigos." checked={s.referralEnabled} onChange={(referralEnabled) => onChange({ referralEnabled })}>
                    <Field label="Descuento para el amigo (%)" type="number" min={0} max={100} value={s.referralFriendPercent} onChange={(v) => onChange({ referralFriendPercent: Math.min(100, int(v)) })} />
                    <Field label="Amigos para ganar" type="number" min={1} max={100} value={s.referralGoal} onChange={(v) => onChange({ referralGoal: int(v, 1) })} />
                    <Field label="Premio" className="sm:col-span-2" value={s.referralReward} placeholder="Una bebida gratis en la barra" maxLength={200} onChange={(referralReward) => onChange({ referralReward })} />
                </Toggle>
                <Toggle label="Mostrar cuántas personas van" checked={s.showAttendeeCount} onChange={(showAttendeeCount) => onChange({ showAttendeeCount })} />
            </Group>
            <Group title="Día del evento">
                <Toggle label="Salir y volver a entrar" checked={s.allowReentry} onChange={(allowReentry) => onChange({ allowReentry })} />
                <Toggle label="Consumo con la entrada" hint="Cargas saldo en caja y lo cobras escaneando el mismo QR." checked={s.cashlessEnabled} onChange={(cashlessEnabled) => onChange({ cashlessEnabled })} />
            </Group>
        </div>
    );
}

export function EventQuestionsEditor({ settings: s, onChange }: Props) {
    const setQuestion = (index: number, patch: Partial<TicketEventQuestion>) => onChange({ questions: s.questions.map((q, i) => (i === index ? { ...q, ...patch } : q)) });
    return (
        <div className="space-y-4">
            <Toggle label="Pedir el nombre de cada asistente" checked={s.requireAttendeeNames} onChange={(requireAttendeeNames) => onChange({ requireAttendeeNames })} />
            <div className="flex items-center justify-between gap-3">
                <div><h3 className="text-base font-semibold text-(--fg)">Preguntas al comprar</h3><p className="tk-hint">Talla, alergias, empresa. Las respuestas quedan en la venta y en la lista de asistentes.</p></div>
                <button type="button" disabled={s.questions.length >= 20} className="tk-btn-ghost shrink-0" onClick={() => onChange({ questions: [...s.questions, { id: newId(), label: '', type: 'text', options: [], required: false, scope: 'order' }] })}><IconPlus size={14} />Pregunta</button>
            </div>
            {s.questions.map((q, i) => (
                <div key={q.id} className="tk-panel space-y-3">
                    <Field label="Pregunta" value={q.label} onChange={(label) => setQuestion(i, { label })} />
                    <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_1fr_auto_auto]">
                        <SelectField label="Respuesta" value={q.type} onChange={(v) => setQuestion(i, { type: v as TicketEventQuestion['type'] })} options={[{ value: 'text', label: 'Texto' }, { value: 'select', label: 'Elegir una opción' }, { value: 'checkbox', label: 'Casilla' }]} />
                        <SelectField label="Se pregunta" value={q.scope} onChange={(v) => setQuestion(i, { scope: v as TicketEventQuestion['scope'] })} options={[{ value: 'order', label: 'Una vez por compra' }, { value: 'attendee', label: 'A cada asistente' }]} />
                        <label className="tk-check h-10 items-center"><input type="checkbox" className="!mt-0" checked={q.required} onChange={(e) => setQuestion(i, { required: e.target.checked })} />Obligatoria</label>
                        <button type="button" aria-label="Quitar pregunta" className="tk-step" onClick={() => onChange({ questions: s.questions.filter((_, x) => x !== i) })}><IconTrash size={15} /></button>
                    </div>
                    {q.type === 'select' ? <AreaField label="Opciones, una por línea" rows={3} value={q.options.join('\n')} onChange={(v) => setQuestion(i, { options: v.split('\n') })} /> : null}
                </div>
            ))}
        </div>
    );
}

export function EventContentEditor({ settings: s, onChange }: Props) {
    return (
        <div className="space-y-6">
            <Field label="Video de YouTube o Vimeo" type="url" value={s.videoUrl ?? ''} placeholder="https://youtu.be/…" onChange={(v) => onChange({ videoUrl: v || null })} />
            <section className="space-y-3">
                <div className="flex items-center justify-between gap-3"><h3 className="text-base font-semibold text-(--fg)">Programa</h3>
                    <button type="button" className="tk-btn-ghost" onClick={() => onChange({ program: [...s.program, { id: newId(), time: '', title: '', description: '' }] })}><IconPlus size={14} />Actividad</button></div>
                {s.program.map((p, i) => {
                    const set = (patch: Partial<typeof p>) => onChange({ program: s.program.map((x, n) => (n === i ? { ...x, ...patch } : x)) });
                    return (
                        <div key={p.id} className="tk-panel grid grid-cols-1 items-end gap-3 sm:grid-cols-[7rem_1fr_1.4fr_auto]">
                            <Field label="Hora" value={p.time} placeholder="20:30" onChange={(time) => set({ time })} />
                            <Field label="Qué pasa" value={p.title} onChange={(title) => set({ title })} />
                            <Field label="Detalle" value={p.description} onChange={(description) => set({ description })} />
                            <button type="button" aria-label="Quitar actividad" className="tk-step" onClick={() => onChange({ program: s.program.filter((_, n) => n !== i) })}><IconTrash size={15} /></button>
                        </div>
                    );
                })}
            </section>
            <section className="space-y-3">
                <div className="flex items-center justify-between gap-3"><div><h3 className="text-base font-semibold text-(--fg)">Preguntas frecuentes</h3><p className="tk-hint">También responden solas las dudas que escriban en la página.</p></div>
                    <button type="button" className="tk-btn-ghost shrink-0" onClick={() => onChange({ faqs: [...s.faqs, { id: newId(), question: '', answer: '' }] })}><IconPlus size={14} />Agregar</button></div>
                {s.faqs.map((f, i) => {
                    const set = (patch: Partial<typeof f>) => onChange({ faqs: s.faqs.map((x, n) => (n === i ? { ...x, ...patch } : x)) });
                    return (
                        <div key={f.id} className="tk-panel space-y-3">
                            <div className="flex items-end gap-3"><Field className="flex-1" label="Pregunta" value={f.question} onChange={(question) => set({ question })} />
                                <button type="button" aria-label="Quitar pregunta frecuente" className="tk-step" onClick={() => onChange({ faqs: s.faqs.filter((_, n) => n !== i) })}><IconTrash size={15} /></button></div>
                            <AreaField label="Respuesta" rows={2} value={f.answer} onChange={(answer) => set({ answer })} />
                        </div>
                    );
                })}
            </section>
        </div>
    );
}

/** Quita filas que quedaron vacías antes de guardar. */
export function cleanSettings(s: TicketEventSettings): TicketEventSettings {
    return {
        ...s,
        questions: s.questions.filter((q) => q.label.trim()).map((q) => ({ ...q, options: q.type === 'select' ? q.options.map((o) => o.trim()).filter(Boolean) : [] })),
        program: s.program.filter((p) => p.title.trim()),
        faqs: s.faqs.filter((f) => f.question.trim() && f.answer.trim()),
    };
}
