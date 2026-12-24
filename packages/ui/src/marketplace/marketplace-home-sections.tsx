import { IconClock, IconShieldCheck, IconTrendingUp, IconUsers } from '@tabler/icons-react';
import { PanelButtonLink, PanelCard } from '../panel/index.js';

const REASONS = [
    { key: 'verified', title: 'Verificado', icon: IconShieldCheck },
    { key: 'fast', title: 'Rápido', icon: IconClock },
    { key: 'boost', title: 'Boost', icon: IconTrendingUp },
    { key: 'community', title: 'Comunidad', icon: IconUsers },
] as const;

export type MarketplaceHomeClosingProps = {
    reasonsSubtitle: string;
    reasons: Record<(typeof REASONS)[number]['key'], string>;
    ctaText: string;
    assistedLabel: string;
};

/** «¿Por qué Simple?» y llamado final a publicar. */
export function MarketplaceHomeClosing({ reasonsSubtitle, reasons, ctaText, assistedLabel }: MarketplaceHomeClosingProps) {
    return (
        <>
            <section className="container-app section-marketing">
                <h2 className="type-public-title text-center mb-4 text-(--fg)">¿Por qué Simple?</h2>
                <p className="text-center text-base mb-12 text-(--fg-muted)">{reasonsSubtitle}</p>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    {REASONS.map(({ key, title, icon: Icon }) => (
                        <PanelCard key={key} size="md" className="h-full">
                            <div className="mb-3 text-(--fg-muted)"><Icon size={20} /></div>
                            <h3 className="text-base font-semibold mb-1.5 text-(--fg)">{title}</h3>
                            <p className="text-sm leading-relaxed text-(--fg-secondary)">{reasons[key]}</p>
                        </PanelCard>
                    ))}
                </div>
            </section>

            <section className="border-t border-(--border)">
                <div className="container-app section-marketing text-center">
                    <h2 className="type-public-title mb-4 text-(--fg)">¿Listo para empezar?</h2>
                    <p className="text-base mb-8 text-(--fg-muted)">{ctaText}</p>
                    <div className="flex flex-wrap items-center justify-center gap-3">
                        <PanelButtonLink variant="primary" href="/panel/publicar" className="h-12 px-8 text-sm">Publicar gratis</PanelButtonLink>
                        <PanelButtonLink variant="secondary" href="/servicios/venta-asistida" className="h-12 px-8 text-sm">{assistedLabel}</PanelButtonLink>
                    </div>
                </div>
            </section>
        </>
    );
}
