import Link from 'next/link';
import { IconArrowRight } from '@tabler/icons-react';
import type { NewsItem } from './use-agenda-news';

type NewsListProps = {
    items: NewsItem[] | null;
    failed: boolean;
    /** En la página pública los botones hacia el panel no sirven a quien no tiene cuenta. */
    hidePanelLinks?: boolean;
};

export function NewsList({ items, failed, hidePanelLinks = false }: NewsListProps) {
    if (failed) return <p className="text-sm text-fg-muted">No pudimos cargar las novedades. Vuelve a intentarlo en un momento.</p>;
    if (!items) return <p className="text-sm text-fg-muted">Cargando novedades…</p>;
    if (!items.length) return <p className="text-sm text-fg-muted">Todavía no hay novedades.</p>;

    return (
        <ul className="space-y-4">
            {items.map((item) => {
                const showLink = item.linkHref && !(hidePanelLinks && item.linkHref.startsWith('/panel'));
                return (
                    <li key={item.id} className="rounded-2xl border border-border bg-surface p-5">
                        <time dateTime={item.publishedAt} className="text-xs text-fg-muted">
                            {new Date(item.publishedAt).toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' })}
                        </time>
                        <h2 className="mt-1 text-lg font-semibold text-fg">{item.title}</h2>
                        <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-fg-muted">{item.body}</p>
                        {showLink ? (
                            <Link href={item.linkHref!} className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-accent-ink">
                                {item.linkLabel || 'Ver más'} <IconArrowRight size={16} aria-hidden="true" />
                            </Link>
                        ) : null}
                    </li>
                );
            })}
        </ul>
    );
}
