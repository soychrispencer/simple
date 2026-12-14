'use client';

import { BrandLogo } from '@simple/ui/brand';
import { MarketplaceFooter } from '@simple/ui/layout';
import { LANDING_RUBROS } from '@/lib/landing-rubros';

const legalLinks = [
    { label: 'Novedades', href: '/novedades' },
    { label: 'Privacidad', href: '/privacidad' },
    { label: 'Términos', href: '/terminos' },
];

const rubroSection = {
    title: 'Agenda para',
    links: LANDING_RUBROS.map((rubro) => ({ label: rubro.label, href: `/para/${rubro.slug}` })),
};

const socialLinks = [
    { label: 'Instagram', href: 'https://www.instagram.com/simpleagenda.app/' },
];

export function Footer() {
    return (
        <MarketplaceFooter
            logo={<BrandLogo appId="simpleagenda" size="sm" />}
            description="Agenda online, página de reservas y cobros para profesionales y centros en Chile."
            legalNotice="SimpleAgenda es un servicio de gestión de citas. No vendemos tus datos ni los de tus clientes: los usamos solo para operar tu agenda, y puedes exportarlos cuando quieras."
            copyrightName="SimpleAgenda"
            legalLinks={legalLinks}
            sections={[rubroSection]}
            socialLinks={socialLinks}
            contactEmail="agenda@simpleplataforma.app"
        />
    );
}
