'use client';

import Link from 'next/link';
import { IconArrowRight, IconReceipt2 } from '@tabler/icons-react';
import { money } from '@/components/public-menu/menu-browser';
import { useT } from '@/lib/i18n';
import type { RestoApiError } from '@/lib/resto-api';
import { QuantityStepper } from './quantity-stepper';
import type { ResolvedLine, useOrderCart } from './use-order-cart';

type Cart = ReturnType<typeof useOrderCart>;

/** El servidor señala las líneas por posición (`items.2`); la pantalla, por su id. */
export function errorsByLine(lines: ResolvedLine[], error: RestoApiError): Record<string, string> {
    const fieldErrors = error.details?.fieldErrors ?? {};
    const byLine: Record<string, string> = {};
    lines.forEach((line, index) => {
        const key = Object.keys(fieldErrors).find((field) => field === `items.${index}` || field.startsWith(`items.${index}.`));
        if (key) byLine[line.id] = fieldErrors[key];
    });
    return byLine;
}

export function LastOrderBanner({ slug, order }: { slug: string; order: Cart['lastOrder'] }) {
    const t = useT();
    if (!order) return null;
    return (
        <div className="mx-auto w-full max-w-5xl px-5 pt-4 sm:px-8">
            <Link href={`/${slug}/pedido/${order.trackingToken}`} className="rm-last-order">
                <IconReceipt2 size={18} stroke={1.8} aria-hidden />
                <span className="flex-1">{t('Tu pedido #{n} ya está enviado', { n: order.number })}</span>
                <span className="inline-flex items-center gap-1 font-semibold">{t('Ver estado')} <IconArrowRight size={16} stroke={2} aria-hidden /></span>
            </Link>
        </div>
    );
}

export function CartBar({ cart, currency, onOpen }: { cart: Cart; currency: string; onOpen: () => void }) {
    const t = useT();
    if (cart.count === 0) return null;
    return (
        <>
            <div className="h-24" aria-hidden />
            <div className="rm-cart-bar">
                <button type="button" className="rm-cta mx-auto w-full max-w-lg" onClick={onOpen}>
                    <span className="rm-cta-count">{cart.count}</span>
                    <span className="flex-1 text-left">{t('Ver mi pedido')}</span>
                    <span className="tabular-nums">{money(cart.estimateMinor, currency)}</span>
                </button>
            </div>
        </>
    );
}

export function CartLines({ cart, currency, errors, onChange }: { cart: Cart; currency: string; errors: Record<string, string>; onChange: (id: string, quantity: number) => void }) {
    const t = useT();
    return (
        <ul className="mt-5 grid gap-5">
            {cart.lines.map((line) => (
                <li key={line.id}>
                    <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                            <p className="text-[15px] font-semibold">{line.name}</p>
                            {line.options.length > 0 ? <p className="mt-0.5 text-sm text-fg-secondary">{line.options.join(', ')}</p> : null}
                            {line.note ? <p className="ro-note mt-0.5 text-sm">{line.note}</p> : null}
                        </div>
                        {line.available ? <span className="shrink-0 text-[15px] font-semibold tabular-nums">{money(line.estimateMinor, currency)}</span> : null}
                    </div>
                    {line.available ? (
                        <div className="mt-2">
                            <QuantityStepper value={line.quantity} min={0} label={line.name} onChange={(quantity) => onChange(line.id, quantity)} />
                        </div>
                    ) : (
                        <p className="mt-2 flex items-center justify-between gap-3 text-sm">
                            <span className="font-medium text-(--color-error)">{t('Ya no está disponible')}</span>
                            <button type="button" className="h-9 font-semibold underline underline-offset-4" onClick={() => onChange(line.id, 0)}>{t('Quitar')}</button>
                        </p>
                    )}
                    {errors[line.id] ? <p className="mt-2 text-sm font-medium text-(--color-error)">{errors[line.id]}</p> : null}
                </li>
            ))}
        </ul>
    );
}
