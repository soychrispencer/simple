'use client';

import { IconArrowRight } from '@tabler/icons-react';
import { PanelButtonLink } from '@simple/ui/panel';
import { MarketplaceHomeClosing, MarketplaceHomeHero, type MarketplaceHomeSlide } from '@simple/ui/marketplace';
import { HomeListingSliders } from '@/components/home/home-listing-sliders';
import { PropertyHubSection } from '@/components/home/property-hub-section';
import HubSearchShell from '@/components/search/hub-search-shell';
import { getCardAdPlaceholders } from '@/lib/ad-placeholders';
import { AD_UPDATE_EVENT, fetchPublicAdCampaigns } from '@/lib/advertising';

const SLIDES: MarketplaceHomeSlide[] = [
    {
        headline: 'Compra y arrienda propiedades en Chile.',
        sub: 'El marketplace inmobiliario: casas, departamentos y proyectos verificados.',
        cta: 'Ver propiedades',
        href: '/ventas',
        imageUrl: '/hero/home.jpg',
        heroPosition: 'center right',
    },
    {
        headline: 'Arriendos claros y seguros.',
        sub: 'Encuentra departamentos y casas con condiciones transparentes y soporte.',
        cta: 'Ver arriendos',
        href: '/arriendos',
        imageUrl: '/hero/rent.jpg',
        heroPosition: 'center center',
    },
    {
        headline: 'Proyectos inmobiliarios en preventa.',
        sub: 'Invierte desde plano con precios de lanzamiento y tipologías claras.',
        cta: 'Ver proyectos',
        href: '/proyectos',
        imageUrl: '/hero/projects.jpg',
        heroPosition: 'center right',
    },
];

const ADVERTISING = { AD_UPDATE_EVENT, fetchPublicAdCampaigns };

export default function HomePage() {
    return (
        <div>
            <MarketplaceHomeHero
                appName="SimplePropiedades"
                slides={SLIDES}
                advertising={ADVERTISING}
                adPlaceholders={getCardAdPlaceholders()}
                search={<HubSearchShell />}
            />
            <HomeListingSliders />
            <PropertyHubSection />
            <section className="container-app py-10 sm:py-12">
                <div className="grid grid-cols-1 items-center gap-5 rounded-2xl border p-6 sm:p-8 md:grid-cols-[minmax(0,1fr)_auto] bg-(--surface) border-(--border)">
                    <div className="max-w-2xl">
                        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-(--fg-muted)">Alianzas inmobiliarias</p>
                        <h2 className="type-public-title text-(--fg)">Un canal digital, con el nivel de apoyo que tu equipo necesita.</h2>
                        <p className="mt-2 text-sm leading-relaxed text-(--fg-secondary)">Publicación de inventario autorizado o comercialización asistida para venta y arriendo.</p>
                    </div>
                    <PanelButtonLink variant="secondary" href="/alianzas-inmobiliarias" className="h-11 px-5 text-sm">
                        Conocer alianzas <IconArrowRight size={15} />
                    </PanelButtonLink>
                </div>
            </section>
            <MarketplaceHomeClosing
                reasonsSubtitle="La plataforma que simplifica todo."
                reasons={{
                    verified: 'Propiedades revisadas y corredores certificados.',
                    fast: 'Publica en minutos. Encuentra compradores en días.',
                    boost: 'Destaca tus propiedades y multiplica visitas.',
                    community: 'Miles de compradores y arrendatarios activos.',
                }}
                ctaText="Publica una propiedad o solicita apoyo para comercializarla."
                assistedLabel="Gestión para propietarios"
            />
        </div>
    );
}
