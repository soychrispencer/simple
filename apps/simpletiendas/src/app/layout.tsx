import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ClientProviders } from '@/components/client-providers';
import { MarketingPixels } from '@/components/analytics/marketing-pixels';
import { ThemeProvider } from '@simple/ui/theme';
import { simpleFontClassName } from '@simple/ui/fonts';
import { buildSimpleAppMetadata } from '@simple/config';
import { TIENDAS_SITE_URL } from '@/lib/site-url';

export const metadata: Metadata = {
    ...buildSimpleAppMetadata('simpletiendas'),
    metadataBase: new URL(TIENDAS_SITE_URL),
    appleWebApp: {
        capable: true,
        statusBarStyle: 'default',
        title: 'SimpleTiendas',
    },
};

export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
    maximumScale: 1,
    viewportFit: 'cover',
    themeColor: '#7859FF',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="es" data-scroll-behavior="smooth" suppressHydrationWarning>
            <body className={`${simpleFontClassName} simpletiendas-root`}>
                <ThemeProvider defaultTheme="light">
                    <ClientProviders>{children}</ClientProviders>
                </ThemeProvider>
                <MarketingPixels />
            </body>
        </html>
    );
}
