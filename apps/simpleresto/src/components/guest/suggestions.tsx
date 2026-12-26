'use client';

import { useMemo } from 'react';
import { IconPlus } from '@tabler/icons-react';
import { MediaImage } from '@simple/ui/content';
import { money } from '@/components/public-menu/menu-browser';
import type { useOrderCart } from '@/components/table-order/use-order-cart';
import { useT } from '@/lib/i18n';
import type { PublicMenu } from '@/lib/public-menu';

const MAX = 3;

/** Lo que otros clientes pidieron junto a lo que ya está en el pedido. Solo lo que se agrega con un toque. */
export function Suggestions({ menu, cart }: { menu: PublicMenu; cart: ReturnType<typeof useOrderCart> }) {
    const t = useT();
    const products = useMemo(() => {
        const all = new Map(menu.categories.flatMap((category) => category.products).map((product) => [product.id, product]));
        const inCart = new Set(cart.lines.map((line) => line.productId));
        const wanted = new Set(cart.lines.flatMap((line) => all.get(line.productId)?.goesWith ?? []));
        return [...wanted]
            .flatMap((id) => all.get(id) ?? [])
            .filter((product) => !inCart.has(product.id) && product.available && product.modifierGroups.every((group) => group.minSelect === 0))
            .slice(0, MAX);
    }, [cart.lines, menu.categories]);
    if (products.length === 0 || cart.full) return null;
    return (
        <section className="mt-7 border-t border-border pt-6">
            <h3 className="text-sm font-semibold">{t('Suele pedirse con')}</h3>
            <ul className="mt-3 grid gap-2">
                {products.map((product) => (
                    <li key={product.id}>
                        <button type="button" className="rm-suggestion" onClick={() => cart.add({ productId: product.id, optionIds: [], quantity: 1, note: null })}>
                            {product.imageUrl ? <MediaImage src={product.imageUrl} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover" /> : null}
                            <span className="min-w-0 flex-1 truncate text-left text-base font-medium">{product.name}</span>
                            <span className="text-sm tabular-nums text-fg-secondary">{money(product.price.amountMinor, product.price.currency)}</span>
                            <span className="rm-suggestion-add" aria-label={t('Agregar')}><IconPlus size={16} stroke={2.2} aria-hidden /></span>
                        </button>
                    </li>
                ))}
            </ul>
        </section>
    );
}
