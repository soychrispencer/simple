'use client';

import { BrandLogo } from '@simple/ui/brand';
import { MarketplaceFooter } from '@simple/ui/layout';

export function Footer() {
    return (
        <MarketplaceFooter
            logo={<BrandLogo appId="simpletiendas" size="sm" />}
            description="SimpleTiendas: el marketplace de Chile sin comisiones por venta. Compradores verificados y pago 100% directo a cada tienda."
            copyrightName="SimpleTiendas"
            legalLinks={[
                { label: 'Términos y condiciones', href: '/terminos' },
                { label: 'Privacidad (Ley 21.719)', href: '/privacidad' },
            ]}
            legalNotice="SimpleTiendas es una plataforma tecnológica por suscripción con 0% de comisión sobre ventas y cero custodia de fondos. Todas las cuentas requieren verificación para prevenir fraudes y los pagos ingresan directamente a la cuenta conectada de cada tienda."
        />
    );
}
