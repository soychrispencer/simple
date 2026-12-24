import type { Metadata } from 'next';
import { buildSimpleAppMetadata, simpleAppViewport } from '@simple/config';
import { simpleFontClassName } from '@simple/ui/fonts';
import { ClientProviders } from '@/components/client-providers';
import { MetaPixel } from '@/components/meta-pixel';
import { ThemeProvider } from '@simple/ui/theme';
import './globals.css';

export const metadata: Metadata = buildSimpleAppMetadata('simpleserenatas');

export const viewport = simpleAppViewport;

export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="es" data-scroll-behavior="smooth" suppressHydrationWarning>
            <body className={simpleFontClassName}>
                <ThemeProvider>
                    <MetaPixel />
                    <ClientProviders>{children}</ClientProviders>
                </ThemeProvider>
            </body>
        </html>
    );
}
