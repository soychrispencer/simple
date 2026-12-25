import type { ComponentType, ReactNode } from 'react';
import { IconCheck, type Icon } from '@tabler/icons-react';

type LinkType = ComponentType<{ href: string; className?: string; children: ReactNode }>;

export type SimpleTask = { icon: Icon; title: string; detail?: string; href: string; done?: boolean };

/** Lista de pendientes del inicio de un panel; lo hecho queda con su marca. */
export function SimpleTaskList({ title, tasks, LinkComponent }: { title: string; tasks: SimpleTask[]; LinkComponent: LinkType }) {
    return (
        <section className="simple-card px-5 pt-5 pb-2">
            <h2 className="mb-1 text-xl font-semibold tracking-tight">{title}</h2>
            <ul>
                {tasks.map((task, index) => (
                    <li key={`${task.title}-${index}`} className="simple-row">
                        <LinkComponent href={task.href} className="simple-row__main">
                            <span className="simple-row__icon">{task.done ? <IconCheck size={20} aria-hidden /> : <task.icon size={20} aria-hidden />}</span>
                            <span className="min-w-0 flex-1">
                                <span className={`simple-row__title simple-row__title--wrap ${task.done ? 'text-(--fg-muted)' : ''}`}>{task.title}</span>
                                {task.done || task.detail ? <span className="simple-row__detail whitespace-normal!">{task.done ? 'Listo' : task.detail}</span> : null}
                            </span>
                        </LinkComponent>
                    </li>
                ))}
            </ul>
        </section>
    );
}
