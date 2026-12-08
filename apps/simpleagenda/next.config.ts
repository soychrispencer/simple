import type { NextConfig } from 'next';
import path from 'path';

// Server-only URL for the API backend — used by rewrites (proxy) and SSR fetches.
// In production set API_INTERNAL_URL=https://api.simpleplataforma.app in Coolify.
// NEXT_PUBLIC_API_URL should be empty so client-side code uses same-origin requests
// that go through the rewrite proxy (avoids cross-site cookie issues).
const apiBackendUrl = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4000';

const nextConfig: NextConfig = {
    output: 'standalone',
    outputFileTracingRoot: path.join(process.cwd(), '../..'),
    allowedDevOrigins: ['127.0.0.1', 'localhost'],
    transpilePackages: ['@simple/types', '@simple/config', '@simple/ui', '@simple/utils', '@simple/auth', '@simple/marketplace-header'],
    experimental: {
        optimizePackageImports: ['@tabler/icons-react', '@simple/ui', '@simple/auth'],
        // La IA de «Mi página» puede tardar hasta 60 s; el proxy a la API corta a los 30 s por defecto.
        proxyTimeout: 75_000,
    },
    images: {
        remotePatterns: [
            { protocol: 'https', hostname: '**' },
            { protocol: 'http', hostname: 'localhost' },
            { protocol: 'http', hostname: '127.0.0.1' },
        ],
        formats: ['image/avif', 'image/webp'],
        deviceSizes: [640, 750, 828, 1080, 1200, 1920],
        imageSizes: [96, 128, 256, 384, 640],
        qualities: [72, 75],
    },
    async rewrites() {
        return [
            {
                source: '/api/:path*',
                destination: `${apiBackendUrl}/api/:path*`,
            },
            {
                source: '/uploads/:path*',
                destination: `${apiBackendUrl}/uploads/:path*`,
            },
        ];
    },
    async headers() {
        // La reserva se puede insertar en la web del profesional.
        return [
            {
                source: '/:slug/reservar',
                headers: [{ key: 'Content-Security-Policy', value: 'frame-ancestors *' }],
            },
        ];
    },
    async redirects() {
        return [
            { source: '/panel/mi-negocio/contacto', destination: '/panel/mi-negocio', permanent: true },
            { source: '/panel/mi-negocio/cobros', destination: '/panel/mi-negocio/configuraciones', permanent: true },
            { source: '/panel/mi-negocio/disponibilidad', destination: '/panel/mi-negocio/horarios', permanent: true },
        ];
    },
};

export default nextConfig;
