import { JsonLd } from '@simple/ui/content';
import type { Metadata } from 'next';
import './globals.css';
import { ThemeProvider } from '@simple/ui/theme';
import { simpleGeistClassName } from '@simple/ui/fonts-simple';
import { ClientProviders } from '@/components/client-providers';
import { buildSimpleAppMetadata, buildSimpleSiteSchema, simpleAppViewport } from '@simple/config';

export const metadata: Metadata = buildSimpleAppMetadata('simpleautos');

export const viewport = simpleAppViewport;

export default function RootLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <html lang="es" data-scroll-behavior="smooth" suppressHydrationWarning>
            <body className={simpleGeistClassName}>
                <ThemeProvider>
                    <ClientProviders>
                        {children}
                    </ClientProviders>
                </ThemeProvider>
                <JsonLd data={buildSimpleSiteSchema('simpleautos', '/ventas?q=')} />
            </body>
        </html>
    );
}
