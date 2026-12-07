'use client';

import type { ReactNode } from 'react';
import {
    closestCenter,
    DndContext,
    KeyboardSensor,
    PointerSensor,
    TouchSensor,
    useSensor,
    useSensors,
    type DragEndEvent,
} from '@dnd-kit/core';
import {
    arrayMove,
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
    verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { IconGripVertical } from '@tabler/icons-react';

export type PanelSortableItem = {
    id: string;
    /** Nombre corto para el lector de pantalla («Sobre mí»). */
    label: string;
    content: ReactNode;
};

/**
 * Lista que se ordena arrastrando desde la manilla (mouse, dedo con toque
 * largo, o teclado: espacio para tomar, flechas para mover, espacio para soltar).
 */
export function PanelSortableList({
    items,
    onReorder,
    disabled,
    align = 'center',
}: {
    items: PanelSortableItem[];
    onReorder: (ids: string[]) => void;
    disabled?: boolean;
    /** «start» deja la manilla arriba cuando la fila puede crecer (p. ej. un acordeón). */
    align?: 'center' | 'start';
}) {
    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
        useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    );
    const ids = items.map((item) => item.id);
    const labelOf = (id: string | number) => items.find((item) => item.id === id)?.label ?? '';

    function handleDragEnd(event: DragEndEvent) {
        const { active, over } = event;
        if (!over || active.id === over.id) return;
        const from = ids.indexOf(String(active.id));
        const to = ids.indexOf(String(over.id));
        if (from < 0 || to < 0) return;
        onReorder(arrayMove(ids, from, to));
    }

    return (
        <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
            accessibility={{
                screenReaderInstructions: {
                    draggable: 'Para mover, presiona espacio, usa las flechas y vuelve a presionar espacio para soltar. Escape cancela.',
                },
                announcements: {
                    onDragStart: ({ active }) => `Tomaste ${labelOf(active.id)}.`,
                    onDragOver: ({ active, over }) => (over ? `${labelOf(active.id)} va en la posición ${ids.indexOf(String(over.id)) + 1} de ${ids.length}.` : undefined),
                    onDragEnd: ({ active, over }) => (over ? `${labelOf(active.id)} quedó en la posición ${ids.indexOf(String(over.id)) + 1}.` : `Soltaste ${labelOf(active.id)}.`),
                    onDragCancel: ({ active }) => `Cancelaste el movimiento de ${labelOf(active.id)}.`,
                },
            }}
        >
            <SortableContext items={ids} strategy={verticalListSortingStrategy}>
                <ul className="divide-y divide-(--border) rounded-xl border border-(--border)">
                    {items.map((item) => (
                        <SortableRow key={item.id} item={item} disabled={disabled} align={align} />
                    ))}
                </ul>
            </SortableContext>
        </DndContext>
    );
}

function SortableRow({ item, disabled, align }: { item: PanelSortableItem; disabled?: boolean; align: 'center' | 'start' }) {
    const { setNodeRef, setActivatorNodeRef, transform, transition, isDragging, attributes, listeners } = useSortable({ id: item.id, disabled });
    return (
        <li
            ref={setNodeRef}
            className={`relative flex ${align === 'start' ? 'items-start' : 'items-center'} gap-2 bg-(--surface) px-2 py-2 first:rounded-t-xl last:rounded-b-xl ${isDragging ? 'z-10 shadow-lg' : ''}`}
            style={{ transform: CSS.Transform.toString(transform), transition }}
        >
            <button
                type="button"
                ref={setActivatorNodeRef}
                {...attributes}
                {...listeners}
                aria-label={`Mover ${item.label}`}
                disabled={disabled}
                className="inline-flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-(--bg-subtle) active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-50"
            >
                <IconGripVertical size={16} aria-hidden />
            </button>
            <div className="min-w-0 flex-1">{item.content}</div>
        </li>
    );
}
