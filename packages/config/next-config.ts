import path from 'node:path';
import type { NextConfig } from 'next';

/**
 * Configuración de Next común a todas las apps. Cada next.config.ts la importa por ruta relativa
 * porque se lee antes de compilar los paquetes, y solo declara lo que la diferencia.
 *
 * API_INTERNAL_URL es la API para el proxy y las páginas que se arman en el servidor.
 * NEXT_PUBLIC_API_URL va vacía en producción: el navegador usa siempre el mismo dominio (cookies).
 */
const apiBackendUrl = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4000';

const SECURITY_HEADERS = [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
];

/** Impide que otro sitio muestre estas páginas dentro de un marco para engañar con clics. */
const NO_FOREIGN_FRAMES = { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" };

type SimpleNextOptions = NextConfig & {
    /** Rutas que no se pueden insertar en otros sitios. Por defecto, todas. */
    protectedFromFrames?: string[];
};

export function buildSimpleNextConfig({ protectedFromFrames = ['/:path*'], experimental, ...overrides }: SimpleNextOptions = {}): NextConfig {
    return {
        output: 'standalone',
        poweredByHeader: false,
        // Monorepo: el build standalone debe incluir los paquetes @simple/*.
        outputFileTracingRoot: path.join(process.cwd(), '../..'),
        allowedDevOrigins: ['127.0.0.1', 'localhost'],
        transpilePackages: ['@simple/types', '@simple/config', '@simple/ui', '@simple/utils', '@simple/auth', '@simple/marketplace-header', '@simple/simulador-ui'],
        experimental: {
            optimizePackageImports: ['@tabler/icons-react', '@simple/ui', '@simple/auth'],
            ...experimental,
        },
        images: {
            // En desarrollo las fotos salen de este mismo computador.
            dangerouslyAllowLocalIP: process.env.NODE_ENV === 'development',
            remotePatterns: [
                { protocol: 'https', hostname: '**' },
                { protocol: 'http', hostname: 'localhost' },
                { protocol: 'http', hostname: '127.0.0.1' },
            ],
            // AVIF pesa menos, pero prepararlo tarda dos o tres segundos la primera vez que alguien ve la foto.
            formats: ['image/webp'],
            // Cada foto subida tiene su propio nombre: la versión lista sirve por un mes.
            minimumCacheTTL: 60 * 60 * 24 * 31,
            deviceSizes: [640, 750, 828, 1080, 1200, 1920],
            imageSizes: [96, 128, 256, 384, 640],
            qualities: [65, 72, 75],
        },
        async rewrites() {
            return [
                { source: '/api/:path*', destination: `${apiBackendUrl}/api/:path*` },
                { source: '/uploads/:path*', destination: `${apiBackendUrl}/uploads/:path*` },
            ];
        },
        async headers() {
            return [
                { source: '/:path*', headers: SECURITY_HEADERS },
                ...protectedFromFrames.map((source) => ({ source, headers: [NO_FOREIGN_FRAMES] })),
            ];
        },
        ...overrides,
    };
}
