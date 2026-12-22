import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { IconFileTypePdf } from '@tabler/icons-react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { ThemeToggle } from '@/components/theme-toggle';
import { fetchPublicReceipt } from '@/lib/public-menu';
import { restoFiscalApi } from '@/lib/resto-api';

export const metadata: Metadata = { title: 'Tu boleta', robots: { index: false, follow: false }, referrer: 'no-referrer' };

/** Boleta electrónica que el cliente abre desde el QR, el correo o su pedido. */
export default async function ReceiptPage({ params }: { params: Promise<{ slug: string; token: string }> }) {
    const { token } = await params;
    const receipt = await fetchPublicReceipt(token);
    if (!receipt) notFound();
    const amount = (value: number) => formatMoney({ amountMinor: value, currency: receipt.currency as CurrencyCode });
    const date = new Intl.DateTimeFormat('es-CL', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${receipt.issuedOn}T00:00:00Z`));
    return (
        <main className="rm-page min-h-screen">
            <header className="mx-auto flex w-full max-w-lg items-center justify-between px-5 pt-6 sm:px-8">
                <Link href={`/${receipt.location.slug}`} className="text-sm font-semibold">{receipt.location.name}</Link>
                <ThemeToggle />
            </header>
            <div className="mx-auto w-full max-w-lg px-5 pb-16 pt-10 sm:px-8">
                <h1 className="font-display text-3xl font-semibold tracking-tight">{receipt.kind === 'receipt' ? 'Tu boleta' : 'Nota de crédito'}</h1>
                <p className="mt-2 text-[15px] text-fg-secondary">N.º {receipt.folio} · {date}</p>
                <section className="rm-ticket mt-8">
                    <p className="text-sm text-fg-secondary">Total</p>
                    <p className="mt-1 font-display text-4xl font-semibold tracking-tight tabular-nums">{amount(receipt.totalMinor)}</p>
                    <dl className="mt-5 grid gap-1.5 border-t border-border pt-4 text-sm text-fg-secondary">
                        {receipt.exemptMinor > 0 ? <div className="flex justify-between"><dt>Exento</dt><dd className="tabular-nums">{amount(receipt.exemptMinor)}</dd></div> : (
                            <>
                                <div className="flex justify-between"><dt>Neto</dt><dd className="tabular-nums">{amount(receipt.netMinor)}</dd></div>
                                <div className="flex justify-between"><dt>IVA incluido</dt><dd className="tabular-nums">{amount(receipt.taxMinor)}</dd></div>
                            </>
                        )}
                    </dl>
                </section>
                <a href={restoFiscalApi.pdfUrl(token)} target="_blank" rel="noopener noreferrer" className="rm-cta mt-6 w-full justify-center"><IconFileTypePdf size={20} stroke={1.8} aria-hidden /> Ver documento</a>
                <p className="mt-4 text-center text-xs text-fg-muted">{receipt.testMode ? 'Documento de prueba, sin validez tributaria.' : 'El documento oficial con timbre del SII es el PDF.'}</p>
            </div>
        </main>
    );
}
