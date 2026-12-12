import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
    return {
        name: 'SimpleAgenda',
        short_name: 'SimpleAgenda',
        description: 'Agenda online para citas, clientes y pagos.',
        id: '/panel',
        start_url: '/panel',
        scope: '/',
        display: 'standalone',
        lang: 'es-CL',
        background_color: '#FAFAFA',
        theme_color: '#002E32',
        icons: [
            { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            {
                src: '/icon',
                sizes: '512x512',
                type: 'image/png',
                purpose: 'any',
            },
            {
                src: '/apple-icon',
                sizes: '180x180',
                type: 'image/png',
            },
        ],
    };
}
