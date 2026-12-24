'use client';

import { BrandLogo } from '@simple/ui/brand';
import { MarketplaceFooter } from '@simple/ui/layout';

export function Footer() {
    return (
        <MarketplaceFooter
            logo={<BrandLogo appId="simpletiendas" size="sm" />}
            description="Tiendas de Chile que venden directo, sin comisión por venta."
            copyrightName="SimpleTiendas"
            legalLinks={[
                { label: 'Términos y condiciones', href: '/terminos' },
                { label: 'Privacidad', href: '/privacidad' },
            ]}
            legalNotice="Cada tienda vende, cobra y despacha por su cuenta. Simple no recibe ni guarda el dinero de las compras."
        />
    );
}
