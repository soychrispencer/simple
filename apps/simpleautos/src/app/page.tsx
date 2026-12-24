'use client';

import { MarketplaceHomeClosing, MarketplaceHomeHero, type MarketplaceHomeSlide } from '@simple/ui/marketplace';
import { HomeListingSliders } from '@/components/home/home-listing-sliders';
import { AutomotiveHubSection } from '@/components/home/automotive-hub-section';
import HubSearchShell from '@/components/search/hub-search-shell';
import { getCardAdPlaceholders } from '@/lib/ad-placeholders';
import { AD_UPDATE_EVENT, fetchPublicAdCampaigns } from '@/lib/advertising';

const SLIDES: MarketplaceHomeSlide[] = [
    {
        headline: 'Compra y vende autos en Chile.',
        sub: 'El marketplace de vehículos verificados: explora, publica o participa en subastas.',
        cta: 'Ver autos',
        href: '/ventas?section=sale',
        imageUrl: '/hero/discover.jpg',
        heroPosition: 'center right',
    },
    {
        headline: 'Publica tu auto y vende más rápido.',
        sub: 'Súbelo en minutos o deja que nuestro equipo gestione la venta por ti.',
        cta: 'Publicar auto',
        href: '/panel/publicar',
        imageUrl: '/hero/sell.jpg',
        heroPosition: 'center center',
    },
    {
        headline: 'Subastas reales de vehículos.',
        sub: 'Puja en vivo y consigue mejores precios en autos verificados.',
        cta: 'Ver subastas',
        href: '/subastas',
        imageUrl: '/hero/auction.jpg',
        heroPosition: 'center right',
    },
];

const ADVERTISING = { AD_UPDATE_EVENT, fetchPublicAdCampaigns };

export default function HomePage() {
    return (
        <div>
            <MarketplaceHomeHero
                appName="SimpleAutos"
                slides={SLIDES}
                advertising={ADVERTISING}
                adPlaceholders={getCardAdPlaceholders()}
                search={<HubSearchShell />}
            />
            <HomeListingSliders />
            <AutomotiveHubSection />
            <MarketplaceHomeClosing
                reasonsSubtitle="La plataforma que simplifica cada paso."
                reasons={{
                    verified: 'Todas las publicaciones pasan por moderación.',
                    fast: 'Publica en menos de 3 minutos.',
                    boost: 'Destaca tus publicaciones y multiplica visitas.',
                    community: 'Miles de compradores y vendedores activos.',
                }}
                ctaText="Publica gratis o deja que nos encarguemos con venta asistida."
                assistedLabel="Venta asistida"
            />
        </div>
    );
}
