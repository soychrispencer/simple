import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ClientProviders } from '@/components/client-providers';
import { ThemeProvider } from '@simple/ui/theme';
import { simpleFontClassName } from '@simple/ui/fonts';
import { buildSimpleAppMetadata } from '@simple/config';

export const metadata: Metadata = {
    ...buildSimpleAppMetadata('simpleresto'),
    appleWebApp: {
        capable: true,
        statusBarStyle: 'default',
        title: 'SimpleResto',
    },
};

export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
    viewportFit: 'cover',
    themeColor: [
        { media: '(prefers-color-scheme: light)', color: '#ffffff' },
        { media: '(prefers-color-scheme: dark)', color: '#0c0c0e' },
    ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="es" data-scroll-behavior="smooth" suppressHydrationWarning>
            <body className={simpleFontClassName}>
                <ThemeProvider>
                    <ClientProviders>{children}</ClientProviders>
                </ThemeProvider>
            </body>
        </html>
    );
}
