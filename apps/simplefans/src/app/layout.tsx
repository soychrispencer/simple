import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ClientProviders } from '@/components/client-providers';
import { ThemeProvider } from '@simple/ui/theme';
import { simpleFontClassName } from '@simple/ui/fonts';
import { buildSimpleAppMetadata } from '@simple/config';

const baseMetadata = buildSimpleAppMetadata('simplefans');

export const metadata: Metadata = {
    ...baseMetadata,
    // La imagen para compartir sale de app/opengraph-image.tsx (no hay logo.png en public).
    openGraph: { ...baseMetadata.openGraph, images: undefined },
    twitter: { card: 'summary_large_image', title: baseMetadata.title, description: baseMetadata.description },
    appleWebApp: {
        capable: true,
        statusBarStyle: 'black-translucent',
        title: 'SimpleFans',
    },
};

export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
    maximumScale: 1,
    viewportFit: 'cover',
    themeColor: '#111111',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="es" data-scroll-behavior="smooth" suppressHydrationWarning>
            <body className={`${simpleFontClassName} simplefans-root`}>
                {/* SimpleFans parte en modo oscuro (estándar del rubro); el usuario puede cambiarlo. */}
                <ThemeProvider defaultTheme="dark">
                    <ClientProviders>{children}</ClientProviders>
                </ThemeProvider>
            </body>
        </html>
    );
}
