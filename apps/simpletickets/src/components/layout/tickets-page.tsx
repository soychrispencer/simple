import type { ReactNode } from 'react';
import { SimplePage } from '@simple/ui/layout';
import { Footer } from '@/components/layout/footer';
import { Header } from '@/components/layout/header';
import { MobileNav } from '@/components/layout/mobile-nav';

/** Marco de las páginas abiertas de Tickets. */
export function TicketsPage({ children, dock }: { children: ReactNode; dock?: boolean }) {
    return <SimplePage header={<Header />} footer={<Footer />} bar={<MobileNav />} dock={dock}>{children}</SimplePage>;
}
