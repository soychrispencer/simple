'use client';

import Link from 'next/link';
import { useRef, type ReactNode } from 'react';
import { IconArrowRight, IconChevronLeft, IconChevronRight } from '@tabler/icons-react';

/** Fila de publicaciones que se desliza con el dedo; en computador, con las flechas. */
export function ListingRow({ title, href, linkLabel, children }: {
    title: string;
    href: string;
    linkLabel: string;
    children: ReactNode;
}) {
    const rowRef = useRef<HTMLDivElement>(null);
    const move = (direction: 1 | -1) => {
        const row = rowRef.current;
        row?.scrollBy({ left: direction * row.clientWidth * 0.8, behavior: 'smooth' });
    };

    return (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-4">
            <div className="flex items-center justify-between gap-3">
                <h2 className="type-section-title">{title}</h2>
                <div className="flex items-center gap-2">
                    <Link href={href} className="simple-link">{linkLabel} <IconArrowRight size={18} aria-hidden /></Link>
                    <div className="simple-group hidden lg:inline-flex">
                        <button type="button" className="simple-round" onClick={() => move(-1)} aria-label="Anteriores"><IconChevronLeft size={20} /></button>
                        <button type="button" className="simple-round" onClick={() => move(1)} aria-label="Siguientes"><IconChevronRight size={20} /></button>
                    </div>
                </div>
            </div>
            <div className="simple-listing-row" ref={rowRef}>{children}</div>
        </section>
    );
}
