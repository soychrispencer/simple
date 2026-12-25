'use client';

import Link from 'next/link';
import { SimpleLoading } from '@simple/ui/layout';
import { Footer } from '@/components/layout/footer';
import { SerenatasChromeHeader } from '@/components/layout/serenatas-chrome-header';
import { serenatasPublicNavLinks } from '@/components/layout/landing-header';
import { MariachiProfileContent } from '@/components/public/mariachi-profile-content';
import { useMarketplaceGroup, type MarketplaceGroupData } from '@/hooks/use-marketplace-group';

export function PublicMariachiPage({ slug, initialData }: { slug: string; initialData?: MarketplaceGroupData }) {
    const { group, services, packs, promotions, loading, error } = useMarketplaceGroup(slug, { fallbackData: initialData });

    return (
        <div className="flex min-h-dvh min-w-0 flex-col overflow-x-clip bg-(--bg) text-(--fg)">
            <SerenatasChromeHeader publicLinks={serenatasPublicNavLinks} />
            <main className="flex-1">
                {loading ? (
                    <div className="grid min-h-80 place-items-center"><SimpleLoading label="Cargando mariachi" /></div>
                ) : error || !group ? (
                    <div className="container-app py-6">
                        <div className="simple-card grid justify-items-start gap-2 p-6">
                            <h1 className="type-section-title">Este mariachi no está disponible</h1>
                            <p className="text-(--fg-muted)">{error ?? 'Puede que haya pausado su perfil. Mira otros grupos cerca de ti.'}</p>
                            <Link href="/mariachis" className="simple-chip simple-chip--ink mt-2">Ver mariachis</Link>
                        </div>
                    </div>
                ) : (
                    <MariachiProfileContent group={group} services={services} packs={packs} promotions={promotions} />
                )}
            </main>
            <Footer />
        </div>
    );
}
