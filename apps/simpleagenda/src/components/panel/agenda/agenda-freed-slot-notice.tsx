import { IconBrandWhatsapp, IconX } from '@tabler/icons-react';
import type { WaitlistEntry } from '@/lib/agenda-api';
import { waitlistEntryMatchesSlot, type FreedSlot } from './agenda-waitlist-modal';

/** Aviso tras cancelar una cita: hay personas esperando un horario. */
export function AgendaFreedSlotNotice({ slot, waitlist, onNotify, onClose }: {
    slot: FreedSlot;
    waitlist: WaitlistEntry[];
    onNotify: () => void;
    onClose: () => void;
}) {
    const matching = waitlist.filter((entry) => waitlistEntryMatchesSlot(entry, slot)).length;
    return (
        <div role="status" className="mb-4 flex flex-col gap-2 rounded-xl border border-(--accent-border) bg-(--accent-soft) px-4 py-3 text-sm text-(--accent-ink) sm:flex-row sm:items-center sm:justify-between">
                <span>
                    Se liberó el {slot.label}.{' '}
                    {matching > 0
                        ? <strong>{matching === 1 ? 'Hay 1 persona esperando' : `Hay ${matching} personas esperando`} un horario así.</strong>
                        : <>Tienes {waitlist.length} {waitlist.length === 1 ? 'persona' : 'personas'} en lista de espera.</>}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                    <button type="button" onClick={() => onNotify()} className="agenda-panel-btn-accent inline-flex items-center gap-1.5 px-3 justify-center h-9 rounded-button text-sm font-medium">
                        <IconBrandWhatsapp size={14} aria-hidden /> Avisarles
                    </button>
                    <button type="button" onClick={() => onClose()} aria-label="Cerrar aviso" className="rounded-lg p-1.5 hover:bg-(--bg-subtle)">
                        <IconX size={14} aria-hidden />
                    </button>
                </span>
            </div>
    );
}
