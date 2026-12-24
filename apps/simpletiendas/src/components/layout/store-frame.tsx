import type { ReactNode } from 'react';
import { Footer } from '@/components/layout/footer';
import { Header } from '@/components/layout/header';
import { MobileNav } from '@/components/layout/mobile-nav';

/** Marco de las páginas públicas: encabezado, contenido, pie y barra de abajo. */
export function StoreFrame({ children, dock = false }: {
    children: ReactNode;
    /** La página tiene su propia acción fija abajo, en vez de la barra. */
    dock?: boolean;
}) {
    return (
        <div className={`flex min-h-dvh min-w-0 flex-col overflow-x-clip ${dock ? 'pb-24 lg:pb-0' : 'simple-bar-space'}`}>
            <Header variant={dock ? 'product' : 'site'} />
            <main className="flex-1">{children}</main>
            <Footer />
            {dock ? null : <MobileNav />}
        </div>
    );
}
