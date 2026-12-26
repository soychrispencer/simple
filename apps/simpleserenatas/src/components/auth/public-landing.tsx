'use client';

import { useCallback, useState, type FormEvent, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { IconArrowRight } from '@tabler/icons-react';
import { MarketplaceHomeClosing } from '@simple/ui/marketplace';
import { PublicAdCardRow } from '@simple/ui/public-advertising';
import { resolveOperatorLandingCopy } from '@simple/utils';
import { FeaturedMariachisSection } from '@/components/landing/featured-mariachis-section';
import { Footer } from '@/components/layout/footer';
import { LandingHeader } from '@/components/layout/landing-header';
import { MobileNav } from '@/components/layout/mobile-nav';
import { MarketplaceSearchPanel } from '@/components/public/marketplace-search-panel';
import { useLandingHashScroll } from '@/hooks/use-landing-hash-scroll';
import type { FeaturedGroup } from '@/lib/featured-groups';
import { defaultLandingSearch, marketplaceCatalogHref, type MarketplaceSearchFilters } from '@/lib/marketplace-search';

type PublicLandingProps = {
    onRegister: () => void;
    featured: FeaturedGroup[] | null;
    /** Header con sesión iniciada; sin él va el de visita. */
    header?: ReactNode;
};

const PHOTO = {
    src: 'https://images.unsplash.com/photo-1769230367366-13ed92feb145?auto=format&fit=crop&w=1800&q=82',
    alt: 'Mariachis tocando en una celebración',
};

const STEPS = [
    { title: 'Elige un mariachi', text: 'Mira sus fotos, servicios, zonas y precios.' },
    { title: 'Pide tu fecha', text: 'Cuéntanos dónde, a qué hora y para quién es.' },
    { title: 'Recibe la confirmación', text: 'El mariachi revisa su agenda y te responde.' },
];

export function PublicLanding({ onRegister, featured, header }: PublicLandingProps) {
    const router = useRouter();
    useLandingHashScroll();
    const copy = resolveOperatorLandingCopy('serenatas');
    const [search, setSearch] = useState<MarketplaceSearchFilters>(defaultLandingSearch);

    const submitSearch = useCallback((event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        router.push(marketplaceCatalogHref(search));
    }, [router, search]);

    return (
        <div className="simple-bar-space flex min-h-dvh min-w-0 flex-col overflow-x-clip bg-(--bg) text-(--fg)">
            {header ?? <LandingHeader />}

            <main className="flex-1">
                <div id="hero" className="container-app simple-enter grid grid-cols-[minmax(0,1fr)] gap-4 pt-3 pb-10 lg:gap-6 lg:pt-8 lg:pb-16">
                    <h1 className="type-hero-title max-w-[11ch] lg:max-w-none">Una serenata que no se olvida</h1>
                    <MarketplaceSearchPanel value={search} onChange={setSearch} onSubmit={submitSearch} photo={PHOTO} />
                    <FeaturedMariachisSection groups={featured} date={search.date} />
                    <PublicAdCardRow vertical="serenatas" />
                </div>

                <section id="como-funciona" className="container-app grid scroll-mt-24 grid-cols-[minmax(0,1fr)] gap-4 pb-12 lg:gap-6 lg:pb-20">
                    <div className="grid gap-1">
                        <h2 className="type-section-title">De la idea a la serenata</h2>
                        <p className="max-w-[60ch] text-(--fg-muted)">Para cumpleaños, aniversarios, bodas, sorpresas y hasta reconciliaciones.</p>
                    </div>
                    <ol className="simple-card grid px-5 py-2 lg:grid-cols-3 lg:gap-8 lg:p-8">
                        {STEPS.map((step, index) => (
                            <li key={step.title} className="simple-row lg:border-0! lg:py-0">
                                <span className="simple-row__icon" aria-hidden>{index + 1}</span>
                                <span className="min-w-0">
                                    <span className="simple-row__title simple-row__title--wrap">{step.title}</span>
                                    <span className="mt-0.5 block text-sm text-(--fg-muted)">{step.text}</span>
                                </span>
                            </li>
                        ))}
                    </ol>
                </section>

                <MarketplaceHomeClosing
                    id="para-duenos"
                    title="¿Tienes un mariachi?"
                    text={copy.sectionSubtitle}
                    actionLabel={copy.sectionCta}
                    onAction={onRegister}
                    note={copy.sectionFootnote}
                    reasons={copy.benefits.map((benefit) => ({ title: benefit.title, text: benefit.desc }))}
                />

                <section id="musicos" className="container-app scroll-mt-24 pb-12 lg:pb-20">
                    <button type="button" onClick={onRegister} className="simple-card flex w-full items-center justify-between gap-4 p-6 text-left lg:p-8">
                        <span>
                            <span className="block text-xl font-semibold tracking-tight">¿Eres músico?</span>
                            <span className="mt-1 block text-(--fg-muted)">Crea tu cuenta, elige «Soy músico» y recibe invitaciones de más grupos.</span>
                        </span>
                        <span className="simple-round simple-round--muted" aria-hidden><IconArrowRight size={20} /></span>
                    </button>
                </section>
            </main>

            <Footer />
            <MobileNav />
        </div>
    );
}
