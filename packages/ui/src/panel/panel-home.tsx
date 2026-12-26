'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { IconArrowRight, IconPhoto, IconPlus, type Icon } from '@tabler/icons-react';
import { MediaImage } from '../content/media-image.js';
import { SimpleTaskList, type SimpleTask } from '../layout/simple-tasks.js';
import { usePanelHeaderTabs } from './panel-display.js';

type Target = { href: string; onClick?: never } | { href?: never; onClick: () => void };

/** Encabezado del inicio: título del momento y fecha. `actions` queda junto al título. */
export function PanelHomeHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
    const sectionTabs = usePanelHeaderTabs();

    return (
        <header>
            <div className="panel-title-row flex items-start justify-between gap-x-4 lg:justify-start">
                <div className="min-w-0">
                    <h1 className="type-page-title">{title}</h1>
                    {description ? <p className="mt-2 text-(--fg-muted) first-letter:uppercase">{description}</p> : null}
                </div>
                {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
            </div>
            {sectionTabs ? <div className="mt-5">{sectionTabs}</div> : null}
        </header>
    );
}

/** Inicio de un panel: encabezado, columna principal (`PanelHomeMain`) y costado (`PanelHomeSide`). */
export function PanelHome({ title, description, actions, children }: { title: string; description?: ReactNode; actions?: ReactNode; children: ReactNode }) {
    return (
        <div className="simple-enter grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-3 lg:items-start">
            <div className="mb-1 min-w-0 lg:col-span-3"><PanelHomeHeader title={title} description={description} actions={actions} /></div>
            {children}
        </div>
    );
}

export function PanelHomeMain({ children }: { children: ReactNode }) {
    return <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:col-span-2">{children}</div>;
}

export function PanelHomeSide({ children }: { children: ReactNode }) {
    return <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">{children}</div>;
}

/** En el celular, el botón grande de la app como redondo junto al título, si no está en la barra de abajo. */
export function PanelHomeAction({ label, ...target }: { label: string } & Target) {
    const className = 'simple-round bg-(--accent) text-(--accent-contrast) lg:hidden';
    const icon = <IconPlus size={20} aria-hidden />;
    return target.href !== undefined
        ? <Link href={target.href} className={className} aria-label={label}>{icon}</Link>
        : <button type="button" onClick={target.onClick} className={className} aria-label={label}>{icon}</button>;
}

export type PanelSignalCardProps = {
    title: string;
    /** Lo que se lee primero: un monto, una cantidad o un nombre. */
    value: ReactNode;
    detail?: ReactNode;
    /** Un dato breve a la derecha del título. */
    aside?: ReactNode;
    /** Nombres y frases van más chicos que los números. */
    text?: boolean;
    action?: { label: string; icon?: Icon; external?: boolean } & Target;
    /** `ink` cuando la app no tiene color propio. */
    tone?: 'signal' | 'ink';
};

/** El protagonista de la pantalla: un solo bloque de color con lo más útil del momento y su botón. */
export function PanelSignalCard({ title, value, detail, aside, text = false, action, tone = 'signal' }: PanelSignalCardProps) {
    const ActionIcon = action?.icon;
    const label = action ? <>{ActionIcon ? <ActionIcon size={20} aria-hidden /> : null}{action.label}</> : null;
    const buttonClass = `simple-card__button mt-6 ${tone === 'ink' ? 'bg-white! text-black!' : ''}`;

    return (
        <section className={`simple-card simple-card--${tone} flex flex-col p-5`} aria-label={title}>
            <div className="flex items-baseline justify-between gap-3">
                <p className="font-semibold">{title}</p>
                {aside ? <p className="shrink-0 text-sm">{aside}</p> : null}
            </div>
            <p className={text ? 'type-section-title mt-4 line-clamp-2' : 'mt-2 truncate text-[2.5rem] leading-none font-semibold tracking-tighter tabular-nums lg:text-[2.75rem]'}>{value}</p>
            {detail ? <p className={text ? 'mt-1 text-sm' : 'mt-3 text-sm'}>{detail}</p> : null}
            {action ? <span className="flex-1" /> : null}
            {!action ? null : action.href === undefined
                ? <button type="button" onClick={action.onClick} className={buttonClass}>{label}</button>
                : action.external
                    ? <a href={action.href} target="_blank" rel="noopener noreferrer" className={buttonClass}>{label}</a>
                    : <Link href={action.href} className={buttonClass}>{label}</Link>}
        </section>
    );
}

/** Los primeros pasos de quien recién llega: el que sigue va en el bloque de color y los demás quedan a la vista, con su marca al terminar. */
export function PanelStart({ title, steps, signal = true }: {
    /** Para qué sirven los pasos: «Para empezar a vender». */
    title: string;
    /** `action` es lo que dice el botón cuando el paso es el que sigue. */
    steps: SimpleTask[];
    /** Sin bloque de color cuando la pantalla ya tiene otro. */
    signal?: boolean;
}) {
    const next = signal ? steps.find((step) => !step.done && step.href) : undefined;
    return (
        <>
            {next?.href ? (
                <PanelSignalCard
                    text
                    title={`Paso ${steps.indexOf(next) + 1} de ${steps.length}`}
                    value={next.title}
                    detail={next.detail}
                    action={{ href: next.href, label: next.action ?? 'Empezar' }}
                />
            ) : null}
            <SimpleTaskList title={title} tasks={steps.filter((step) => step !== next).map((step) => ({ ...step, action: undefined }))} LinkComponent={Link} />
        </>
    );
}

export type PanelShelfItem = { id: string; href: string; title: string; detail?: string; price?: string; image?: string | null };

/** Una fila de fotos para descubrir o retomar: lo que guardaste, lo recién publicado. Ocupa todo el ancho del inicio. */
export function PanelHomeShelf({ title, seeAll, items }: { title: string; seeAll: { href: string; label: string }; items: PanelShelfItem[] }) {
    if (items.length === 0) return null;
    return (
        <section className="mt-4 grid min-w-0 gap-4 lg:col-span-3" aria-label={title}>
            <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
                <Link href={seeAll.href} className="shrink-0 text-sm text-(--fg-muted)">{seeAll.label}</Link>
            </div>
            <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {items.slice(0, 4).map((item) => (
                    <li key={item.id} className="grid min-w-0">
                        <Link href={item.href} className="simple-listing">
                            <span className="simple-listing__media">
                                {item.image ? <MediaImage src={item.image} alt="" className="size-full object-cover" loading="lazy" /> : <span className="simple-listing__empty"><IconPhoto size={24} aria-hidden /></span>}
                            </span>
                            <span className="simple-listing__body">
                                <span className="simple-listing__title">{item.title}</span>
                                {item.detail ? <span className="simple-listing__detail truncate">{item.detail}</span> : null}
                                {item.price ? <span className="simple-listing__price mt-auto pt-1">{item.price}</span> : null}
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
}

export type PanelFigure = { label: string; value: ReactNode; detail?: ReactNode; /** A dónde lleva; sin destino, solo informa. */ href?: string };
export type PanelFigureLink = { href: string; title: string; detail?: string };

function PanelLead({ label, value, detail, href }: { label: string; value: ReactNode; detail?: ReactNode; href?: string }) {
    const content = (
        <>
            <span className="text-sm text-(--fg-muted)">{label}</span>
            <span key={String(value)} className="animate-slide-up truncate text-4xl font-semibold tracking-tighter tabular-nums">{value}</span>
            {detail ? <span className="text-sm text-(--fg-muted)">{detail}</span> : null}
        </>
    );
    return href ? <Link href={href} className="grid gap-1">{content}</Link> : <div className="grid gap-1">{content}</div>;
}

/** Los números de un vistazo, en una sola tarjeta: `lead` es el que importa, con su comparación y su gráfico; debajo, accesos o lo que la app necesite. Sin números todavía, quedan solo los accesos. */
export function PanelFiguresCard({ title, detail, link, lead, wide = false, figures, links = [], children }: {
    title: string;
    lead?: { label: string; value: ReactNode; detail?: ReactNode; href?: string; chart?: ReactNode };
    /** Una línea bajo el título: con qué se compara, de qué fechas son. */
    detail?: string;
    /** Tarjeta a todo el ancho: los números van en una sola fila. */
    wide?: boolean;
    link?: { href: string; label: string };
    figures: PanelFigure[];
    links?: PanelFigureLink[];
    children?: ReactNode;
}) {
    return (
        <section className="simple-card grid grid-cols-[minmax(0,1fr)] gap-5 p-5" aria-label={title}>
            <div className="flex items-baseline justify-between gap-3">
                <div className="min-w-0">
                    <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
                    {detail ? <p className="mt-1 text-sm text-(--fg-muted)">{detail}</p> : null}
                </div>
                {link ? <Link href={link.href} className="text-sm text-(--fg-muted)">{link.label}</Link> : null}
            </div>
            {lead ? (
                <div className="grid gap-4">
                    <PanelLead {...lead} />
                    {lead.chart}
                </div>
            ) : null}
            {figures.length > 0 ? <div className={`grid grid-cols-2 gap-x-4 gap-y-5 ${wide ? 'sm:grid-cols-3 xl:grid-cols-6' : ''} ${lead ? 'border-t border-(--border) pt-5' : ''}`}>
                {figures.map((figure, index) => {
                    const className = `simple-stat rounded-none bg-transparent p-0 ${!wide && figures.length % 2 === 1 && index === 0 ? 'col-span-2' : ''}`;
                    const content = (
                        <>
                            {/* Al cambiar, el número nuevo entra con el movimiento común. */}
                            <span key={String(figure.value)} className="simple-stat__value animate-slide-up">{figure.value}</span>
                            <span className="simple-stat__label">{figure.label}</span>
                            {figure.detail ? <span className="simple-stat__label">{figure.detail}</span> : null}
                        </>
                    );
                    return figure.href ? <Link key={figure.label} href={figure.href} className={className}>{content}</Link> : <div key={figure.label} className={className}>{content}</div>;
                })}
            </div> : null}
            {children}
            {links.length > 0 ? (
                <ul className={figures.length > 0 ? '-mb-2 border-t border-(--border) pt-1' : '-mt-4 -mb-2'}>
                    {links.map((item) => (
                        <li key={item.href} className="simple-row">
                            <Link href={item.href} className="simple-row__main">
                                <span className="min-w-0 flex-1">
                                    <span className="simple-row__title">{item.title}</span>
                                    {item.detail ? <span className="simple-row__detail">{item.detail}</span> : null}
                                </span>
                                <IconArrowRight size={20} className="shrink-0" aria-hidden />
                            </Link>
                        </li>
                    ))}
                </ul>
            ) : null}
        </section>
    );
}
