'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { IconArrowRight, IconSearch } from '@tabler/icons-react';
import { MediaImage } from '@simple/ui/content';
import { formatClp } from '@/lib/format';
import { tiendasFetch, type TiendasSuggestResponse } from '@/lib/tiendas-api';

const EMPTY: TiendasSuggestResponse = { stores: [], categories: [], products: [] };

/** Buscador con sugerencias de productos, tiendas y categorías mientras se escribe. */
export function ProductSearch({ initialQuery = '', onSearch, className = '' }: {
    initialQuery?: string;
    /** Sin esto, lleva al listado. */
    onSearch?: (query: string) => void;
    className?: string;
}) {
    const router = useRouter();
    const boxRef = useRef<HTMLDivElement>(null);
    const [text, setText] = useState(initialQuery);
    const [open, setOpen] = useState(false);
    const [suggestions, setSuggestions] = useState<TiendasSuggestResponse>(EMPTY);
    const term = text.trim();

    useEffect(() => setText(initialQuery), [initialQuery]);

    useEffect(() => {
        if (!open || term.length < 2) {
            setSuggestions(EMPTY);
            return;
        }
        let current = true;
        const timer = window.setTimeout(async () => {
            const res = await tiendasFetch<TiendasSuggestResponse>(`/api/public/tiendas/suggest?q=${encodeURIComponent(term)}`);
            if (current && res.data) setSuggestions(res.data);
        }, 160);
        return () => {
            current = false;
            window.clearTimeout(timer);
        };
    }, [open, term]);

    useEffect(() => {
        const close = (event: PointerEvent) => {
            if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
        };
        document.addEventListener('pointerdown', close);
        return () => document.removeEventListener('pointerdown', close);
    }, []);

    const hasSuggestions = suggestions.products.length + suggestions.stores.length + suggestions.categories.length > 0;

    return (
        <div ref={boxRef} className={`relative z-20 ${className}`} onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false); }}>
            <form
                role="search"
                className="simple-search"
                onSubmit={(event) => {
                    event.preventDefault();
                    setOpen(false);
                    if (onSearch) onSearch(term);
                    else router.push(term ? `/explorar?q=${encodeURIComponent(term)}` : '/explorar');
                }}
            >
                <IconSearch size={20} className="shrink-0" aria-hidden />
                <input value={text} onFocus={() => setOpen(true)} onChange={(event) => { setText(event.target.value); setOpen(true); }} placeholder="Qué necesitas" aria-label="Buscar productos y tiendas" enterKeyHint="search" autoComplete="off" />
                <button type="submit" className="simple-search__go" aria-label="Buscar"><IconArrowRight size={22} stroke={2} /></button>
            </form>

            {open && hasSuggestions ? (
                <div className="animate-scale-in absolute inset-x-0 top-[calc(100%+0.5rem)] max-h-[60dvh] overflow-y-auto rounded-[1.75rem] bg-(--surface) px-5 py-2 text-(--fg) shadow-(--shadow-lg)">
                    {suggestions.products.map((product) => (
                        <Link key={product.id} href={`/producto/${product.slug}`} className="simple-row" onClick={() => setOpen(false)}>
                            <Thumb src={product.primaryImageUrl} />
                            <span className="min-w-0 flex-1">
                                <span className="simple-row__title">{product.title}</span>
                                <span className="simple-row__detail">{product.store.displayName}</span>
                            </span>
                            <span className="simple-row__end font-semibold">{formatClp(product.priceClp)}</span>
                        </Link>
                    ))}
                    {suggestions.stores.map((store) => (
                        <Link key={store.id} href={`/tienda/${store.slug}`} className="simple-row" onClick={() => setOpen(false)}>
                            <Thumb src={store.logoUrl} />
                            <span className="min-w-0 flex-1">
                                <span className="simple-row__title">{store.displayName}</span>
                                <span className="simple-row__detail">Tienda{store.communeName ? ` en ${store.communeName}` : ''}</span>
                            </span>
                        </Link>
                    ))}
                    {suggestions.categories.map((category) => (
                        <Link key={category.id} href={`/explorar?category=${encodeURIComponent(category.slug)}`} className="simple-row" onClick={() => setOpen(false)}>
                            <span className="simple-row__icon"><IconSearch size={18} aria-hidden /></span>
                            <span className="simple-row__title">Todo en {category.name}</span>
                        </Link>
                    ))}
                </div>
            ) : null}
        </div>
    );
}

function Thumb({ src }: { src?: string | null }) {
    return (
        <span className="size-12 shrink-0 overflow-hidden rounded-2xl bg-(--bg-muted)">
            {src ? <MediaImage src={src} alt="" className="size-full object-cover" /> : null}
        </span>
    );
}
