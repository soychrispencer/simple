import type { Metadata } from 'next';
import { NewsPageContent } from './news-page-content';

export const metadata: Metadata = {
    title: 'Novedades',
    description: 'Las funciones nuevas y mejoras de SimpleAgenda.',
    alternates: { canonical: '/novedades' },
};

export default function NewsPage() {
    return (
        <div className="container-app panel-page max-w-3xl py-8">
            <h1 className="text-2xl font-bold text-fg">Novedades</h1>
            <p className="mb-6 mt-2 text-sm text-fg-muted">Lo último que sumamos a SimpleAgenda.</p>
            <NewsPageContent />
        </div>
    );
}
