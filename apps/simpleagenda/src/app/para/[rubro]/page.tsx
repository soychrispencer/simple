import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AgendaLandingPage } from '@/components/landing/agenda-landing-page';
import { getLandingRubro, LANDING_RUBROS } from '@/lib/landing-rubros';

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://simpleagenda.app').replace(/\/$/, '');

type Params = { params: Promise<{ rubro: string }> };

export function generateStaticParams() {
    return LANDING_RUBROS.map((rubro) => ({ rubro: rubro.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: Params): Promise<Metadata> {
    const rubro = getLandingRubro((await params).rubro);
    if (!rubro) return {};
    const url = `${APP_URL}/para/${rubro.slug}`;
    return {
        title: rubro.title,
        description: rubro.description,
        alternates: { canonical: url },
        openGraph: {
            title: rubro.title,
            description: rubro.description,
            url,
            images: [{ url: `${APP_URL}${rubro.hero.image.src}`, width: rubro.hero.image.width, height: rubro.hero.image.height, alt: rubro.hero.image.alt }],
        },
    };
}

export default async function RubroLandingPage({ params }: Params) {
    const rubro = getLandingRubro((await params).rubro);
    if (!rubro) notFound();

    return <AgendaLandingPage hero={rubro.hero} initialIndustry={rubro.industry} extraQuestions={rubro.questions} />;
}
