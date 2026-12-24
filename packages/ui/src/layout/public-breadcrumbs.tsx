'use client';

import Link from 'next/link';

type PublicBreadcrumbItem = {
    label: string;
    href?: string;
};

export function PublicBreadcrumbs(props: { items: PublicBreadcrumbItem[]; className?: string }) {
    const { items, className } = props;

    return (
        <nav className={`text-(--fg-muted) ${className ?? 'mb-6 flex min-w-0 items-center gap-1.5 text-xs'}`} aria-label="Ruta de navegación">
            {items.map((item, index) => (
                <span key={`${item.label}-${index}`} className={`inline-flex items-center gap-1.5 ${index === items.length - 1 ? 'min-w-0' : 'shrink-0'}`}>
                    {item.href ? (
                        <Link href={item.href} className="py-1.5 text-(--fg-secondary) transition-colors hover:text-(--fg)">
                            {item.label}
                        </Link>
                    ) : (
                        <span className="truncate text-(--fg)" aria-current="page">{item.label}</span>
                    )}
                    {index < items.length - 1 ? <span aria-hidden="true">/</span> : null}
                </span>
            ))}
        </nav>
    );
}
