import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ClientProviders } from '@/components/client-providers';
import { ThemeProvider } from '@simple/ui/theme';
import { simpleFontClassName } from '@simple/ui/fonts';
import { buildSimpleAppMetadata } from '@simple/config';

export const metadata: Metadata = {
    ...buildSimpleAppMetadata('simpletickets'),
    appleWebApp: {
        capable: true,
        statusBarStyle: 'default',
        title: 'SimpleTickets',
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
            <body className={`${simpleFontClassName} simpletickets-root`}>
                <ThemeProvider defaultTheme="light">
                    <ClientProviders>{children}</ClientProviders>
                </ThemeProvider>
            </body>
        </html>
    );
}
