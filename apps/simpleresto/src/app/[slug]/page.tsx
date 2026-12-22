import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { IconClock, IconMapPin, IconMoped, IconPhone, IconToolsKitchen2 } from '@tabler/icons-react';
import { DeliveryOrder } from '@/components/delivery/delivery-order';
import { MenuBrowser } from '@/components/public-menu/menu-browser';
import { OpeningHours } from '@/components/public-menu/opening-hours';
import { ThemeToggle } from '@/components/theme-toggle';
import { openingLabel } from '@/lib/opening-hours';
import { fetchPublicMenu } from '@/lib/public-menu';

/**
 * Menú público del local (Fase 2): la página a la que llega quien escanea el QR.
 * Se renderiza en el servidor con los datos de la API; el navegador no calcula precios.
 * Si el local tiene delivery (Fase 6), desde aquí se pide a domicilio; si no, es solo lectura.
 */
type PageProps = { params: Promise<{ slug: string }> };

const BUSINESS_TYPE_LABEL: Record<string, string> = {
    restaurant: 'Restaurante',
    cafe: 'Cafetería',
    food_truck: 'Food truck',
    bar: 'Bar',
    dark_kitchen: 'Cocina solo delivery',
    bakery: 'Panadería y pastelería',
    ice_cream: 'Heladería',
    fast_food: 'Comida rápida',
    other: 'Gastronomía',
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { slug } = await params;
    const menu = await fetchPublicMenu(slug);
    if (!menu) return { title: 'Menú no disponible · SimpleResto', robots: { index: false } };
    const title = menu.location.businessName === menu.location.name
        ? `Menú de ${menu.location.name}`
        : `Menú de ${menu.location.businessName} · ${menu.location.name}`;
    return {
        title,
        description: `Revisa la carta y los precios de ${menu.location.name}.`,
        alternates: { canonical: `/${menu.location.slug}` },
        openGraph: { title, type: 'website' },
    };
}

function initials(name: string): string {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]?.toUpperCase() ?? '').join('');
}

export default async function PublicMenuPage({ params }: PageProps) {
    const { slug } = await params;
    const menu = await fetchPublicMenu(slug);
    if (!menu) notFound();

    const { location } = menu;
    const title = location.businessName || location.name;
    const subtitle = location.businessName && location.businessName !== location.name ? location.name : null;
    const phoneHref = location.phone ? `tel:${location.phone.replace(/[^\d+]/g, '')}` : null;

    return (
        <main className="rm-page min-h-screen">
            <header className="rm-hero relative overflow-hidden">
                <div aria-hidden className="rm-hero-glow" />
                <div className="relative mx-auto w-full max-w-5xl px-5 pb-8 pt-6 sm:px-8 sm:pb-10 sm:pt-8">
                    <div className="flex items-center justify-between">
                        <span className="rm-eyebrow inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold">
                            <IconToolsKitchen2 size={14} stroke={2} aria-hidden />
                            {BUSINESS_TYPE_LABEL[location.businessType] ?? 'Gastronomía'}
                        </span>
                        <ThemeToggle />
                    </div>

                    <div className="mt-10 flex items-end gap-5 sm:mt-14">
                        <div className="rm-monogram flex h-16 w-16 shrink-0 items-center justify-center rounded-[20px] text-xl font-semibold sm:h-20 sm:w-20 sm:rounded-3xl sm:text-2xl" aria-hidden>
                            {initials(title)}
                        </div>
                        <div className="min-w-0">
                            <h1 className="text-[2rem] font-semibold leading-[1.05] tracking-[-0.03em] sm:text-5xl font-display">
                                {title}
                            </h1>
                            {subtitle ? <p className="mt-1.5 text-base sm:text-lg text-fg-secondary">{subtitle}</p> : null}
                        </div>
                    </div>

                    {location.addressLine || phoneHref || location.delivery || location.hours ? (

                        <div className="mt-6 flex flex-wrap gap-2">
                            {location.delivery ? (
                                <span className="rm-meta inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold">
                                    <IconMoped size={16} stroke={1.8} aria-hidden />
                                    {location.hours?.open === false ? 'Despacho a domicilio' : 'Pide a domicilio'}
                                </span>
                            ) : null}
                            {location.hours ? (
                                <span className="rm-meta inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm">
                                    <IconClock size={15} stroke={1.8} aria-hidden />
                                    {openingLabel(location.hours)}
                                </span>
                            ) : null}
                            {location.addressLine ? (
                                <span className="rm-meta inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm">
                                    <IconMapPin size={15} stroke={1.8} aria-hidden />
                                    {location.addressLine}
                                </span>
                            ) : null}
                            {phoneHref ? (
                                <a href={phoneHref} className="rm-meta rm-meta-link inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm">
                                    <IconPhone size={15} stroke={1.8} aria-hidden />
                                    {location.phone}
                                </a>
                            ) : null}
                        </div>
                    ) : null}
                </div>
            </header>

            {/* Cerrado, la carta se puede mirar pero no pedir a domicilio. */}
            {location.delivery && location.hours?.open !== false ? <DeliveryOrder menu={menu} /> : <MenuBrowser menu={menu} />}
            {location.hours ? <OpeningHours hours={location.hours} /> : null}

            <footer className="rm-footer border-t">
                <div className="mx-auto flex w-full max-w-5xl flex-col items-center gap-1.5 px-5 py-10 text-center text-xs sm:px-8 text-fg-muted">
                    <p>Precios en {location.currency}{location.pricesIncludeTax ? ', impuestos incluidos' : ', sin impuestos'}.</p>
                    <p>
                        Menú creado con{' '}
                        <Link href="/" className="font-semibold text-accent-ink">SimpleResto</Link>
                    </p>
                </div>
            </footer>
        </main>
    );
}
