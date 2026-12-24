'use client';

import { useState } from 'react';
import { MarketplaceHomeClosing, MarketplaceHomeHero, type MarketplaceHomeMode } from '@simple/ui/marketplace';
import { AutomotiveHubSection } from '@/components/home/automotive-hub-section';
import { HomeListingSliders } from '@/components/home/home-listing-sliders';
import HomeSearchBox, { type AutosTab } from '@/components/search/home-searchbox';
import { AD_UPDATE_EVENT, fetchPublicAdCampaigns } from '@/lib/advertising';
import type { PublicListingSection } from '@/lib/public-listings';

const MODES: MarketplaceHomeMode<AutosTab>[] = [
    { key: 'comprar', label: 'Comprar', placeholder: 'Marca, modelo o año', href: '/ventas?section=sale' },
    { key: 'arrendar', label: 'Arrendar', placeholder: 'Marca, modelo o comuna', href: '/arriendos' },
    { key: 'subastas', label: 'Subastas', placeholder: 'Marca, modelo o año', href: '/subastas' },
];

const SECTION_BY_MODE: Record<AutosTab, PublicListingSection> = { comprar: 'sale', arrendar: 'rent', subastas: 'auction' };

const LINKS = [
    { href: '/servicios', label: 'Servicios' },
    { href: '/productos', label: 'Productos' },
];

const ADVERTISING = { AD_UPDATE_EVENT, fetchPublicAdCampaigns };

export default function HomePage() {
    const [mode, setMode] = useState<AutosTab>('comprar');

    return (
        <>
            <MarketplaceHomeHero
                title="Tu próximo auto está aquí"
                photo={{ src: '/hero/discover.jpg', alt: 'Auto estacionado al atardecer' }}
                modes={MODES}
                mode={mode}
                onModeChange={setMode}
                links={LINKS}
                filters={<HomeSearchBox listingTab={mode} />}
                advertising={ADVERTISING}
            >
                <HomeListingSliders section={SECTION_BY_MODE[mode]} />
            </MarketplaceHomeHero>
            <AutomotiveHubSection />
            <MarketplaceHomeClosing
                title="Vende el tuyo en minutos"
                text="Publica gratis por tu cuenta o deja que nos encarguemos de la venta."
                actionLabel="Publicar gratis"
                assistedLabel="Venta asistida"
                reasons={[
                    { title: 'Revisado', text: 'Todas las publicaciones pasan por moderación.' },
                    { title: 'Rápido', text: 'Publicas en menos de 3 minutos, desde el celular.' },
                    { title: 'Visible', text: 'Destaca tu publicación cuando quieras más visitas.' },
                ]}
            />
        </>
    );
}
