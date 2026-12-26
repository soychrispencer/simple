import type { NextConfig } from 'next';

const apiBackendUrl = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4000';

const nextConfig: NextConfig = {
    output: 'standalone',
    devIndicators: false,
    allowedDevOrigins: ['127.0.0.1', 'localhost'],
    transpilePackages: ['@simple/types', '@simple/config', '@simple/utils', '@simple/ui', '@simple/auth', '@simple/marketplace-header'],
    experimental: {
        // Leer una carta o una factura con IA puede pasar los 30 s que Next espera por defecto.
        proxyTimeout: 100_000,
        optimizePackageImports: ['@tabler/icons-react', '@simple/ui', '@simple/auth'],
    },
    images: {
        remotePatterns: [
            { protocol: 'https', hostname: '**' },
            { protocol: 'http', hostname: 'localhost' },
            { protocol: 'http', hostname: '127.0.0.1' },
        ],
        formats: ['image/webp'],
        minimumCacheTTL: 60 * 60 * 24 * 31,
        qualities: [65, 75],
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
};

export default nextConfig;
