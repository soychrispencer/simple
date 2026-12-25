import type { ComponentType, ReactNode } from 'react';
import { IconCheck, type Icon } from '@tabler/icons-react';

type LinkType = ComponentType<{ href: string; className?: string; children: ReactNode; 'aria-label'?: string }>;

type SeeAll = { label: string } & ({ href: string; onClick?: never } | { href?: never; onClick: () => void });

/** Tarjeta con título y filas (`simple-row`), con un «Ver todo» opcional. La usan los inicios y resúmenes de todas las apps. */
export function SimpleListCard({ title, seeAll, ordered = false, LinkComponent, children }: {
    title: string;
    seeAll?: SeeAll;
    /** El orden importa, p. ej. las horas del día. */
    ordered?: boolean;
    LinkComponent?: LinkType;
    children: ReactNode;
}) {
    const List = ordered ? 'ol' : 'ul';
    const Anchor = LinkComponent ?? 'a';
    const linkClass = 'shrink-0 text-sm text-(--fg-muted)';
    return (
        <section className="simple-card px-5 pt-5 pb-2" aria-label={title}>
            <div className="mb-1 flex items-baseline justify-between gap-3">
                <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
                {!seeAll ? null : seeAll.href !== undefined
                    ? <Anchor href={seeAll.href} className={linkClass}>{seeAll.label}</Anchor>
                    : <button type="button" onClick={seeAll.onClick} className={linkClass}>{seeAll.label}</button>}
            </div>
            <List>{children}</List>
        </section>
    );
}

export type SimpleTask = {
    key?: string;
    icon: Icon;
    title: string;
    detail?: string;
    /** Dónde se resuelve. */
    href?: string;
    done?: boolean;
    /** Lo que dice el botón de la fila: «Responder», «Cobrar». */
    action?: string;
    /** Si se resuelve ahí mismo; si no, el botón lleva a `href`. */
    onAction?: () => void;
};

/** Lo que espera a la persona: cada fila dice qué pasa y su botón, qué hacer. Lo hecho queda con su marca. */
export function SimpleTaskList({ title, tasks, limit = tasks.length, seeAll, LinkComponent }: {
    title: string;
    tasks: SimpleTask[];
    limit?: number;
    /** Solo aparece si quedan filas fuera. */
    seeAll?: SeeAll;
    LinkComponent: LinkType;
}) {
    if (tasks.length === 0) return null;
    return (
        <SimpleListCard title={title} seeAll={tasks.length > limit ? seeAll : undefined} LinkComponent={LinkComponent}>
            {tasks.slice(0, limit).map((task, index) => {
                const main = (
                    <>
                        <span className="simple-row__icon">{task.done ? <IconCheck size={20} aria-hidden /> : <task.icon size={20} aria-hidden />}</span>
                        <span className="min-w-0 flex-1">
                            <span className={`simple-row__title simple-row__title--wrap ${task.done ? 'text-(--fg-muted)' : ''}`}>{task.title}</span>
                            {task.done || task.detail ? <span className="simple-row__detail whitespace-normal!">{task.done ? 'Listo' : task.detail}</span> : null}
                        </span>
                    </>
                );
                const name = task.action ? `${task.action}: ${task.title}` : undefined;
                return (
                    <li key={task.key ?? `${task.title}-${index}`} className="simple-row">
                        {task.href ? <LinkComponent href={task.href} className="simple-row__main">{main}</LinkComponent> : <span className="simple-row__main">{main}</span>}
                        {!task.action || task.done ? null : task.onAction
                            ? <button type="button" onClick={task.onAction} className="simple-chip shrink-0" aria-label={name}>{task.action}</button>
                            : task.href ? <LinkComponent href={task.href} className="simple-chip shrink-0" aria-label={name}>{task.action}</LinkComponent> : null}
                    </li>
                );
            })}
        </SimpleListCard>
    );
}
