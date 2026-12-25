'use client';

import { BrandLogo } from '@simple/ui/brand';
import { MarketplaceFooter } from '@simple/ui/layout';

export function Footer() {
    return (
        <MarketplaceFooter
            logo={<BrandLogo appId="simpletickets" size="sm" />}
            description="Entradas para eventos de Chile, sin cargo por servicio."
            copyrightName="SimpleTickets"
            legalLinks={[
                { label: 'Términos y condiciones', href: '/terminos' },
                { label: 'Privacidad', href: '/privacidad' },
            ]}
            legalNotice="Cada organizador es responsable de su evento y recibe los pagos directo en su cuenta. Simple no recibe ni guarda ese dinero."
        />
    );
}
