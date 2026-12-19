'use client';

import { BrandLogo } from '@simple/ui/brand';
import { MarketplaceFooter } from '@simple/ui/layout';

export function Footer() {
    return (
        <MarketplaceFooter
            logo={<BrandLogo appId="simpletickets" size="sm" />}
            description="SimpleTickets: tus eventos, tus entradas, tu dinero. Sin comisiones por venta."
            copyrightName="SimpleTickets"
            legalLinks={[
                { label: 'Términos y condiciones', href: '/terminos' },
                { label: 'Privacidad (Ley 21.719)', href: '/privacidad' },
            ]}
            legalNotice="SimpleTickets es una plataforma tecnológica de gestión de eventos y emisión de entradas sin comisión de plataforma. Cada organizador es responsable por la realización de su evento y los pagos son procesados directamente hacia su cuenta en la pasarela externa conectada."
        />
    );
}
