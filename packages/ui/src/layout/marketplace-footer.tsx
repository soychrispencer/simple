'use client';

import Link from 'next/link';
import { IconBrandInstagram, IconBrandWhatsapp, IconMail } from '@tabler/icons-react';
import { type ReactNode } from 'react';

export type MarketplaceFooterLink = { label: string; href: string };

export type MarketplaceFooterSection = {
    title: string;
    links: MarketplaceFooterLink[];
};

export type MarketplaceFooterProps = {
    logo: ReactNode;
    description: string;
    copyrightName: string;
    sections?: MarketplaceFooterSection[];
    platformLinks?: MarketplaceFooterLink[];
    currentPlatformHref?: string;
    legalLinks?: MarketplaceFooterLink[];
    socialLinks?: MarketplaceFooterLink[];
    /** Aviso legal opcional (financiero, marketplace, etc.). */
    legalNotice?: string;
    /** Muestra la columna de contacto del ecosistema (correo y WhatsApp). Por defecto, sí. */
    showContact?: boolean;
    /** Correo de contacto de la columna de contacto. Por defecto, el general de Simple. */
    contactEmail?: string;
    /** Muestra "Parte del ecosistema Simple. Desarrollado por Artestudio" tras el copyright. Por defecto, sí. */
    showEcosystemAttribution?: boolean;
};

const DEFAULT_LEGAL_NOTICE =
    'Simple es una plataforma tecnológica de publicación y gestión. No actúa como entidad financiera, corredora de propiedades ni concesionaria de vehículos salvo que se indique expresamente en un servicio contratado.';

const ECOSYSTEM_LINKS: MarketplaceFooterLink[] = [
    { label: 'Simple', href: 'https://simpleplataforma.app' },
    { label: 'SimpleAgenda', href: 'https://simpleagenda.app' },
    { label: 'SimpleAutos', href: 'https://simpleautos.app' },
    { label: 'SimplePropiedades', href: 'https://simplepropiedades.app' },
    { label: 'SimpleSerenatas', href: 'https://simpleserenatas.app' },
    { label: 'SimpleTiendas', href: 'https://simpletiendas.app' },
    { label: 'SimpleFans', href: 'https://simplefans.app' },
];

const CONTACT_LINKS: MarketplaceFooterLink[] = [
    { label: 'Correo', href: 'mailto:hola@simpleplataforma.app' },
    { label: 'WhatsApp', href: 'https://wa.me/56978623828' },
];

const defaultLegal: MarketplaceFooterLink[] = [
    { label: 'Términos de servicio', href: '/terms' },
    { label: 'Privacidad', href: '/privacy' },
];

function FooterLink({ link, children }: { link: MarketplaceFooterLink; children: ReactNode }) {
    const external = /^(https?:|mailto:|tel:)/.test(link.href);
    if (external) {
        return (
            <a
                href={link.href}
                target="_blank"
                rel="noreferrer"
                className="inline-block py-1.5 text-sm text-(--fg-muted) transition-colors hover:text-(--fg)"
            >
                {children}
            </a>
        );
    }
    return (
        <Link href={link.href} className="inline-block py-1.5 text-sm text-(--fg-muted) transition-colors hover:text-(--fg)">
            {children}
        </Link>
    );
}

function FooterIconLink({
    link,
    children,
}: {
    link: MarketplaceFooterLink;
    children: ReactNode;
}) {
    return (
        <a
            href={link.href}
            target="_blank"
            rel="noreferrer"
            aria-label={link.label}
            title={link.label}
            className="inline-flex size-10 items-center justify-center rounded-button border border-(--border) bg-(--surface) text-(--fg-muted) transition-colors hover:border-(--border-strong) hover:text-(--fg)"
        >
            {children}
        </a>
    );
}

export function MarketplaceFooter({
    logo,
    description,
    copyrightName,
    sections = [],
    currentPlatformHref,
    platformLinks = ECOSYSTEM_LINKS.filter((link) => link.href !== currentPlatformHref),
    legalLinks = defaultLegal,
    socialLinks = [],
    legalNotice = DEFAULT_LEGAL_NOTICE,
    showContact = true,
    contactEmail,
    showEcosystemAttribution = true,
}: MarketplaceFooterProps) {
    const hasSections = sections.length > 0;
    const hasPlatform = platformLinks && platformLinks.length > 0;
    const hasSocial = socialLinks.length > 0;

    return (
        <footer className="border-t border-(--border) bg-(--bg-subtle)">
            <div className="container-app py-14 md:py-20">
                <div className="mb-10 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.55fr)_minmax(220px,0.85fr)]">
                    <div className="space-y-4">
                        <Link href="/" className="flex shrink-0 items-center gap-2">
                            {logo}
                        </Link>
                        <p className="max-w-xs text-sm leading-relaxed text-(--fg-muted)">{description}</p>
                        {legalNotice ? (
                            <p className="footer-legal-notice">{legalNotice}</p>
                        ) : null}
                    </div>

                    <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
                        {hasSections
                            ? sections.map((section) => (
                                  <div key={section.title}>
                                      <h4 className="footer-section-title">{section.title}</h4>
                                      <ul>
                                          {section.links.map((link) => (
                                              <li key={link.href}>
                                                  <Link
                                                      href={link.href}
                                                      className="inline-block py-1.5 text-sm text-(--fg-muted) transition-colors hover:text-(--fg)"
                                                  >
                                                      {link.label}
                                                  </Link>
                                              </li>
                                          ))}
                                      </ul>
                                  </div>
                              ))
                            : null}

                        {hasPlatform ? (
                            <div>
                                <h4 className="footer-section-title">Ecosistema</h4>
                                <ul>
                                    {platformLinks!.map((link) => (
                                        <li key={link.href}>
                                            <FooterLink link={link}>{link.label}</FooterLink>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ) : null}

                    </div>

                    {showContact ? (
                        <div className="lg:text-right">
                            <h4 className="footer-section-title lg:text-right">Contacto</h4>
                            <div className="flex gap-2 lg:justify-end">
                                {(contactEmail ? [{ label: 'Correo', href: `mailto:${contactEmail}` }, ...CONTACT_LINKS.slice(1)] : CONTACT_LINKS).map((link) => (
                                    <FooterIconLink key={link.href} link={link}>
                                        {link.href.startsWith('mailto:')
                                            ? <IconMail size={18} stroke={1.8} />
                                            : <IconBrandWhatsapp size={18} stroke={1.8} />}
                                    </FooterIconLink>
                                ))}
                                {hasSocial
                                    ? socialLinks.map((link) => (
                                          <FooterIconLink key={link.href} link={link}>
                                              <IconBrandInstagram size={18} stroke={1.8} />
                                          </FooterIconLink>
                                      ))
                                    : null}
                            </div>
                            <p className="mt-3 text-xs leading-relaxed text-(--fg-muted)">
                                Atención comercial del ecosistema Simple.
                            </p>
                        </div>
                    ) : null}
                </div>

                <div className="flex flex-col items-center justify-between gap-4 border-t border-(--border) pt-8 sm:flex-row">
                    <p className="text-center text-sm text-(--fg-muted) sm:text-left">
                        © {new Date().getFullYear()} {copyrightName}.
                        {showEcosystemAttribution ? (
                            <>
                                {' '}Parte del ecosistema Simple. Desarrollado por{' '}
                                <a
                                    href="https://www.artestudio.cl"
                                    target="_blank"
                                    rel="noreferrer"
                                    className="font-medium text-(--fg-secondary) transition-colors hover:text-(--fg)"
                                >
                                    Artestudio
                                </a>
                                .
                            </>
                        ) : null}
                    </p>
                    <nav className="flex flex-wrap items-center justify-center gap-x-4 text-sm">
                        {legalLinks.map((link) => (
                            <FooterLink key={link.href} link={link}>
                                {link.label}
                            </FooterLink>
                        ))}
                    </nav>
                </div>
            </div>
        </footer>
    );
}
