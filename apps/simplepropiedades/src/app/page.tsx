'use client';

import { useState } from 'react';
import Link from 'next/link';
import { IconArrowRight } from '@tabler/icons-react';
import { MarketplaceHomeClosing, MarketplaceHomeHero, type MarketplaceHomeMode } from '@simple/ui/marketplace';
import { HomeListingSliders } from '@/components/home/home-listing-sliders';
import { PropertyHubSection } from '@/components/home/property-hub-section';
import HomeSearchBox, { type PropertiesTab } from '@/components/search/home-searchbox';
import { AD_UPDATE_EVENT, fetchPublicAdCampaigns } from '@/lib/advertising';
import type { PublicListingSection } from '@/lib/public-listings';

const MODES: MarketplaceHomeMode<PropertiesTab>[] = [
    { key: 'comprar', label: 'Comprar', placeholder: 'Comuna o tipo de propiedad', href: '/ventas' },
    { key: 'arrendar', label: 'Arrendar', placeholder: 'Comuna o tipo de propiedad', href: '/arriendos' },
    { key: 'proyectos', label: 'Proyectos', placeholder: 'Comuna o proyecto', href: '/proyectos' },
];

const SECTION_BY_MODE: Record<PropertiesTab, PublicListingSection> = { comprar: 'sale', arrendar: 'rent', proyectos: 'project' };

const LINKS = [
    { href: '/servicios', label: 'Servicios' },
    { href: '/productos', label: 'Productos' },
];

const ADVERTISING = { AD_UPDATE_EVENT, fetchPublicAdCampaigns };

export default function HomePage() {
    const [mode, setMode] = useState<PropertiesTab>('comprar');

    return (
        <>
            <MarketplaceHomeHero
                title="Tu próximo hogar está aquí"
                photo={{ src: '/hero/home.jpg', alt: 'Casa con jardín iluminada al anochecer' }}
                modes={MODES}
                mode={mode}
                onModeChange={setMode}
                links={LINKS}
                filters={<HomeSearchBox listingTab={mode} showAdvanced />}
                advertising={ADVERTISING}
            >
                <HomeListingSliders section={SECTION_BY_MODE[mode]} />
            </MarketplaceHomeHero>
            <PropertyHubSection />
            <section className="container-app pb-10 lg:pb-16">
                <Link href="/alianzas-inmobiliarias" className="simple-card flex items-center justify-between gap-6 p-6 lg:p-10">
                    <span className="grid max-w-2xl gap-1">
                        <span className="type-section-title">¿Tienes una corredora?</span>
                        <span className="text-(--fg-muted)">Publica tu inventario o comercialízalo con nuestro apoyo, en venta y arriendo.</span>
                    </span>
                    <span className="simple-round simple-round--muted" aria-hidden><IconArrowRight size={20} /></span>
                </Link>
            </section>
            <MarketplaceHomeClosing
                title="Publica tu propiedad hoy"
                text="Hazlo gratis por tu cuenta o pide apoyo para venderla o arrendarla."
                actionLabel="Publicar gratis"
                assistedLabel="Gestión para propietarios"
                reasons={[
                    { title: 'Revisado', text: 'Todas las publicaciones pasan por moderación.' },
                    { title: 'Rápido', text: 'Publicas en minutos, desde el celular.' },
                    { title: 'Visible', text: 'Destaca tu propiedad cuando quieras más visitas.' },
                ]}
            />
        </>
    );
}
