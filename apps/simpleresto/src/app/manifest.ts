import type { MetadataRoute } from 'next';
import { buildSimpleAppManifest } from '@simple/config';

export default function manifest(): MetadataRoute.Manifest {
    return {
        ...buildSimpleAppManifest('simpleresto'),
        // La app instalada es la del equipo: abre directo en el panel.
        id: '/panel',
        start_url: '/panel',
        display: 'standalone',
    };
}
