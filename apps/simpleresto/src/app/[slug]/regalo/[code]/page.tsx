import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { IconGift } from '@tabler/icons-react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { TableQr } from '@/components/tables/table-qr';
import { ThemeToggle } from '@/components/theme-toggle';
import { fetchPublicGiftCard } from '@/lib/public-menu';

export const metadata: Metadata = { title: 'Tarjeta de regalo', robots: { index: false, follow: false }, referrer: 'no-referrer' };

/** La tarjeta que recibe la persona regalada: se muestra en el local para pagar. */
export default async function GiftCardPage({ params }: { params: Promise<{ slug: string; code: string }> }) {
    const card = await fetchPublicGiftCard((await params).code);
    if (!card) notFound();
    const amount = (value: number) => formatMoney({ amountMinor: value, currency: card.currency as CurrencyCode });
    return (
        <main className="rm-page min-h-screen">
            <header className="mx-auto flex w-full max-w-lg items-center justify-between px-5 pt-6 sm:px-8">
                <Link href={`/${card.location.slug}`} className="text-sm font-semibold">{card.location.name}</Link>
                <ThemeToggle />
            </header>
            <div className="mx-auto w-full max-w-lg px-5 pb-16 pt-10 text-center sm:px-8">
                <span className="rm-track-icon" data-status="received"><IconGift size={30} stroke={1.8} aria-hidden /></span>
                <h1 className="mt-5 font-display text-3xl font-semibold tracking-tight">{card.recipientName ? `Un regalo para ${card.recipientName}` : 'Un regalo para ti'}</h1>
                {card.message ? <p className="mx-auto mt-2 max-w-sm text-[15px] text-fg-secondary">“{card.message}”</p> : null}
                <section className="rm-ticket mt-8">
                    <p className="text-sm text-fg-secondary">Saldo en {card.location.name}</p>
                    <p className="mt-1 font-display text-4xl font-semibold tracking-tight tabular-nums">{amount(card.balanceMinor)}</p>
                    {card.balanceMinor < card.initialMinor ? <p className="text-sm text-fg-muted">de {amount(card.initialMinor)}</p> : null}
                    <div className="ro-qr-card mx-auto mt-5 w-full max-w-52"><TableQr value={card.code} label="Código de la tarjeta" /></div>
                    <p className="mt-4 font-mono text-lg font-semibold tracking-wider">{card.code}</p>
                </section>
                <p className="mx-auto mt-4 max-w-xs text-sm text-fg-secondary">Muestra este código al pagar. Puedes usarlo en varias visitas. Quien tenga el código puede gastarlo.</p>
            </div>
        </main>
    );
}
