import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { IconArmchair } from '@tabler/icons-react';
import { TableOrder } from '@/components/table-order/table-order';
import { ThemeToggle } from '@/components/theme-toggle';
import { LanguagePicker, LanguageProvider, T } from '@/lib/i18n';
import { fetchPublicTable } from '@/lib/public-menu';

/**
 * Página a la que llega el QR de una mesa (Fase 3): carta del local más pedido,
 * sin cuenta. El token es la credencial, por eso no se indexa ni se filtra en el Referer.
 */
export const metadata: Metadata = { title: 'Pide desde tu mesa', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default async function TableOrderPage({ params }: { params: Promise<{ slug: string; token: string }> }) {
    const { slug, token } = await params;
    const data = await fetchPublicTable(token);
    if (!data) notFound();
    const { table, calls, menu } = data;
    // Si el local cambió su dirección, los QR ya impresos siguen sirviendo.
    if (slug !== menu.location.slug) redirect(`/${menu.location.slug}/mesa/${token}`);

    return (
        <LanguageProvider languages={menu.location.languages}>
        <main className="rm-page min-h-screen">
            <header className="rm-hero relative overflow-hidden">
                <div aria-hidden className="rm-hero-glow" />
                <div className="relative mx-auto flex w-full max-w-5xl items-start justify-between gap-4 px-5 pb-6 pt-6 sm:px-8 sm:pb-8 sm:pt-8">
                    <div className="min-w-0">
                        <p className="text-sm font-medium text-fg-secondary">{menu.location.name}</p>
                        <h1 className="mt-1 flex items-center gap-3 font-display text-[2rem] font-semibold leading-[1.05] tracking-[-0.03em] sm:text-5xl">
                            <IconArmchair size={30} stroke={1.8} aria-hidden className="shrink-0 text-accent-ink" />
                            {table.name}
                        </h1>
                        <p className="mt-2 text-[15px] text-fg-secondary"><T>Elige, envía y te lo llevan a la mesa.</T></p>
                    </div>
                    <div className="flex items-center gap-2"><LanguagePicker /><ThemeToggle /></div>
                </div>
            </header>
            <TableOrder tableToken={token} tableName={table.name} calls={calls} menu={menu} />
            <footer className="rm-footer border-t px-5 py-10 text-center text-xs text-fg-muted">
                <T vars={{ currency: menu.location.currency }}>{menu.location.pricesIncludeTax ? 'Precios en {currency}, impuestos incluidos.' : 'Precios en {currency}, sin impuestos.'}</T> Menú creado con SimpleResto.
            </footer>
        </main>
        </LanguageProvider>
    );
}
