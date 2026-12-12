import type { NextConfig } from 'next';
import path from 'path';

const apiBackendUrl = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4000';

const nextConfig: NextConfig = {
    output: 'standalone',
    // Monorepo: el build standalone debe incluir los paquetes @simple/* (igual que las demás apps).
    outputFileTracingRoot: path.join(process.cwd(), '../..'),
    allowedDevOrigins: ['127.0.0.1', 'localhost'],
    devIndicators: false,
    transpilePackages: ['@simple/types', '@simple/config', '@simple/utils', '@simple/ui', '@simple/auth', '@simple/marketplace-header'],
    experimental: {
        optimizePackageImports: ['@tabler/icons-react', '@simple/ui', '@simple/auth'],
    },
    images: {
        remotePatterns: [
            { protocol: 'https', hostname: '**' },
            { protocol: 'http', hostname: 'localhost' },
            { protocol: 'http', hostname: '127.0.0.1' },
        ],
        formats: ['image/avif', 'image/webp'],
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
