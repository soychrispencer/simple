import { IconBan, IconPlus, IconX } from '@tabler/icons-react';
import { AgendaScrollModal } from '@/components/panel/agenda-scroll-modal';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import type { BlockedSlot } from '@/lib/agenda-api';
import { fmtDateTz } from '@/lib/format';
import { blockRangeLabel, capitalize } from './agenda-helpers';
import type { AgendaCalendar } from './use-agenda-calendar';

function formatSlotMenuTitle(date: Date, withTime: boolean): string {
    const day = date.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
    const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    const label = `${day.charAt(0).toUpperCase()}${day.slice(1)}`;
    return withTime ? `${label} · ${time}` : label;
}

/** Al tocar un espacio vacío: agendar o bloquear. */
export function AgendaSlotMenu({ at, withTime, onCreate, onBlock, onClose }: {
    at: Date;
    withTime: boolean;
    onCreate: () => void;
    onBlock: () => void;
    onClose: () => void;
}) {
    const vocab = useAgendaVocab();
    return (
        <AgendaScrollModal title={formatSlotMenuTitle(at, withTime)} onClose={onClose} size="md">
            <div className="grid gap-2">
                <button
                    type="button"
                    onClick={() => onCreate()}
                    className="agenda-panel-btn-outline flex items-center gap-3 rounded-xl border p-3 text-left transition-colors hover:bg-(--bg-subtle)"
                >
                    <span className="agenda-panel-btn-accent flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"><IconPlus size={18} aria-hidden /></span>
                    <span>
                        <span className="block text-sm font-semibold">Nueva cita</span>
                        <span className="block text-xs agenda-panel-muted">Agenda a un {vocab.client} en este horario.</span>
                    </span>
                </button>
                <button
                    type="button"
                    onClick={() => onBlock()}
                    className="agenda-panel-btn-outline flex items-center gap-3 rounded-xl border p-3 text-left transition-colors hover:bg-(--bg-subtle)"
                >
                    <span className="agenda-calendar-block flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"><IconBan size={18} aria-hidden /></span>
                    <span>
                        <span className="block text-sm font-semibold">Bloquear horario</span>
                        <span className="block text-xs agenda-panel-muted">Nadie podrá reservar online en ese rango.</span>
                    </span>
                </button>
            </div>
        </AgendaScrollModal>
    );
}

export function AgendaBlockedSlotModal({ slot, calendar, onRemove, onClose }: {
    slot: BlockedSlot;
    calendar: AgendaCalendar;
    onRemove: () => void;
    onClose: () => void;
}) {
    const range = calendar.blocksOn(calendar.tzDateKey(slot.startsAt)).find((block) => block.slot.id === slot.id);
    return (
        <AgendaScrollModal title="Horario bloqueado" onClose={onClose} size="md">
            <div className="flex flex-col gap-3">
                <p className="text-sm">
                    <span className="font-semibold">{capitalize(fmtDateTz(slot.startsAt, calendar.timezone))}</span>
                    {range ? <> · {blockRangeLabel(range.startMin, range.endMin)}</> : null}
                </p>
                {slot.reason ? <p className="text-sm agenda-panel-muted">{slot.reason}</p> : null}
                <div className="flex gap-3 border-t pt-3">
                    <button
                        type="button"
                        onClick={onRemove}
                        className="agenda-panel-btn-accent inline-flex flex-1 items-center justify-center gap-2 disabled:opacity-60 h-10 rounded-button text-sm font-medium"
                    >
                        <IconX size={14} aria-hidden /> Quitar bloqueo
                    </button>
                    <button type="button" onClick={() => onClose()} className="agenda-panel-btn-outline border px-4 transition-colors hover:bg-(--bg-subtle) inline-flex items-center justify-center h-10 rounded-button text-sm font-medium">
                        Cerrar
                    </button>
                </div>
            </div>
        </AgendaScrollModal>
    );
}
