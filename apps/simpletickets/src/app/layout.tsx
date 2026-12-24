import type { Metadata } from 'next';
import './globals.css';
import { ClientProviders } from '@/components/client-providers';
import { ThemeProvider } from '@simple/ui/theme';
import { simpleGeistClassName } from '@simple/ui/fonts-simple';
import { buildSimpleAppMetadata, simpleAppViewport } from '@simple/config';

export const metadata: Metadata = {
    ...buildSimpleAppMetadata('simpletickets'),
    appleWebApp: {
        capable: true,
        statusBarStyle: 'default',
        title: 'SimpleTickets',
    },
};

export const viewport = simpleAppViewport;

export default function RootLayout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="es" data-scroll-behavior="smooth" suppressHydrationWarning>
            <body className={simpleGeistClassName}>
                <ThemeProvider defaultTheme="light">
                    <ClientProviders>{children}</ClientProviders>
                </ThemeProvider>
            </body>
        </html>
    );
}
