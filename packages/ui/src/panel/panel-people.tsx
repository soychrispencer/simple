'use client';

import type { ReactNode } from 'react';
import { IconArrowLeft, IconBrandWhatsapp } from '@tabler/icons-react';
import { joinClasses } from '../shared/join-classes.js';

/** Título de la sección: cuántos hay, con su nombre. Sin nadie todavía, solo el nombre. */
export function countTitle(count: number, one: string, many: string) {
    if (count === 0) return many.charAt(0).toUpperCase() + many.slice(1);
    return `${count.toLocaleString('es-CL')} ${count === 1 ? one : many}`;
}

export function personInitials(name: string) {
    const words = name.trim().split(/\s+/).filter(Boolean);
    return `${words[0]?.charAt(0) ?? ''}${words[1]?.charAt(0) ?? ''}`.toUpperCase() || '?';
}

export type PanelPerson = {
    key: string;
    name: string;
    detail?: ReactNode;
    /** Algo que la distingue ahora: «Ya entró», «2 sin leer». */
    tag?: ReactNode;
    /** Lo que importa de esa persona a la derecha: cuánto gastó, cuándo vino. */
    value?: ReactNode;
    valueDetail?: ReactNode;
    /** Con teléfono aparece «Escribir», que abre WhatsApp. */
    phone?: string | null;
    onOpen?: () => void;
    /** Opciones de la fila. */
    menu?: ReactNode;
    off?: boolean;
};

/** Lista de personas, igual en todas las apps: quién es, lo que importa de ella y cómo escribirle. */
export function PanelPeopleList({ label, people, busy = false }: { label: string; people: PanelPerson[]; busy?: boolean }) {
    return (
        <ul className={joinClasses('simple-card px-5 py-2 transition-opacity', busy && 'opacity-60')} aria-label={label}>
            {people.map((person) => {
                const digits = person.phone?.replace(/\D/g, '') ?? '';
                const main = (
                    <>
                        <span aria-hidden className="simple-row__icon">{personInitials(person.name)}</span>
                        <span className="min-w-0 flex-1">
                            <span className={joinClasses('simple-row__title', person.off && 'line-through')}>{person.name}</span>
                            {person.detail ? <span className="simple-row__detail">{person.detail}</span> : null}
                        </span>
                        {person.tag ? <span className="simple-tag shrink-0">{person.tag}</span> : null}
                        {person.value ? (
                            <span className="simple-row__end hidden sm:block">
                                <span className="block font-semibold tabular-nums">{person.value}</span>
                                {person.valueDetail ? <span className="simple-row__detail">{person.valueDetail}</span> : null}
                            </span>
                        ) : null}
                    </>
                );
                return (
                    <li key={person.key} className="simple-row">
                        {person.onOpen
                            ? <button type="button" onClick={person.onOpen} className="simple-row__main">{main}</button>
                            : <span className="simple-row__main">{main}</span>}
                        {digits.length >= 8 ? (
                            <a href={`https://wa.me/${digits}`} target="_blank" rel="noopener noreferrer" className="simple-chip simple-chip--soft hidden shrink-0 lg:inline-flex" aria-label={`Escribir a ${person.name} por WhatsApp`}>
                                <IconBrandWhatsapp size={18} aria-hidden /> Escribir
                            </a>
                        ) : null}
                        {person.menu}
                    </li>
                );
            })}
        </ul>
    );
}

/** Encabezado de la ficha de una persona: volver, su nombre y cómo contactarla. */
export function PanelPersonHeader({ name, detail, phone, back, onBack, menu, children }: {
    name: string;
    detail?: ReactNode;
    phone?: string | null;
    /** A dónde se vuelve: «Clientes». */
    back: string;
    onBack: () => void;
    /** Menú «…» junto al nombre. */
    menu?: ReactNode;
    /** Lo que se hace con esta persona, debajo del nombre. */
    children?: ReactNode;
}) {
    const digits = phone?.replace(/\D/g, '') ?? '';
    return (
        <header>
            <button type="button" onClick={onBack} className="mb-3 inline-flex min-h-8 items-center gap-1.5 text-sm text-(--fg-muted) hover:text-(--fg)">
                <IconArrowLeft size={16} aria-hidden /> {back}
            </button>
            <div className={menu ? 'flex items-start justify-between gap-3' : 'flex flex-wrap items-start justify-between gap-3'}>
                <div className="min-w-0">
                    <h1 className="type-page-title break-words">{name}</h1>
                    {detail ? <p className="mt-2 text-sm text-(--fg-muted)">{detail}</p> : null}
                </div>
                {digits.length >= 8 ? (
                    <a href={`https://wa.me/${digits}`} target="_blank" rel="noopener noreferrer" className="simple-chip"><IconBrandWhatsapp size={18} aria-hidden /> Escribir</a>
                ) : null}
                {menu}
            </div>
            {children}
        </header>
    );
}

/** Lo que ha pasado con esa persona, de lo más nuevo a lo más antiguo. */
export function PanelTimeline({ items }: { items: Array<{ key: string; title: string; detail?: ReactNode; when: string; dateTime?: string }> }) {
    return (
        <ol className="simple-card px-5 py-2">
            {items.map((item) => (
                <li key={item.key} className="simple-row">
                    <div className="min-w-0 flex-1">
                        <p className="simple-row__title simple-row__title--wrap">{item.title}</p>
                        {item.detail ? <p className="simple-row__detail whitespace-normal!">{item.detail}</p> : null}
                    </div>
                    <time dateTime={item.dateTime} className="shrink-0 text-sm text-(--fg-muted)">{item.when}</time>
                </li>
            ))}
        </ol>
    );
}
