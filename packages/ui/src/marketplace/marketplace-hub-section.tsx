import Link from 'next/link';
import type { ReactNode } from 'react';
import { IconArrowRight } from '@tabler/icons-react';

type HubCard = {
    title: string;
    text: string;
    href: string;
    icon: ReactNode;
    categories: Array<{ id: string; label: string }>;
};

/** Servicios y productos en la portada. */
export function MarketplaceHubSection({ title, cards }: { title: string; cards: HubCard[] }) {
    return (
        <section className="container-app pb-10 lg:pb-16">
            <h2 className="type-section-title mb-4">{title}</h2>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2 lg:gap-5">
                {cards.map((card) => (
                    <div key={card.href} className="simple-card grid grid-cols-[minmax(0,1fr)] gap-5 p-5 lg:p-8">
                        <Link href={card.href} className="flex items-center gap-4">
                            <span className="simple-round simple-round--muted" aria-hidden>{card.icon}</span>
                            <span className="min-w-0 flex-1">
                                <span className="block text-xl font-semibold tracking-tight">{card.title}</span>
                                <span className="block text-sm text-(--fg-muted)">{card.text}</span>
                            </span>
                            <IconArrowRight size={20} className="shrink-0" aria-hidden />
                        </Link>
                        <div className="simple-scroll-row -mx-5 px-5 lg:mx-0 lg:flex-wrap lg:px-0">
                            {card.categories.map((category) => (
                                <Link key={category.id} href={`${card.href}?category=${encodeURIComponent(category.id)}`} className="simple-chip simple-chip--soft">{category.label}</Link>
                            ))}
                        </div>
                    </div>
                ))}
            </div>
        </section>
    );
}
