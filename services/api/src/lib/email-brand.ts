import {
    getSimpleAppBrand,
    getSimpleBrandIconDataUri,
    type SimpleAppId,
} from '@simple/config';

/** Branding por vertical para correos transaccionales (auth, agenda, etc.). */

export type EmailBrandProfile = {
    appId: SimpleAppId;
    appName: string;
    productName: string;
    accent: string;
    accentSoft: string;
    surface: string;
    onSurface: string;
    title: string;
    tagline: string;
    /** Segunda parte del wordmark (p. ej. "Serenatas" en SimpleSerenatas). */
    wordmarkSecondary: string;
    supportLabel: string;
    supportEmail: string;
    /** Ícono incrustado (mismo arte que `/icon` de cada app). */
    logoDataUri: string;
    /** URL pública del ícono (`{origin}/icon`) cuando el origin es HTTPS. */
    logoUrl: string;
    siteUrl: string;
};

function wordmarkSecondaryFrom(shortName: string): string {
    return shortName.replace(/^Simple/, '') || shortName;
}

function enrichBrand(
    appId: SimpleAppId,
    origin: string,
    overrides: Pick<EmailBrandProfile, 'surface' | 'onSurface' | 'tagline' | 'supportLabel' | 'supportEmail'> &
        Partial<Pick<EmailBrandProfile, 'accent' | 'accentSoft'>>,
): EmailBrandProfile {
    const configBrand = getSimpleAppBrand(appId);
    const siteUrl = origin.replace(/\/$/, '');
    const logoUrl = `${siteUrl}/icon`;
    return {
        appId,
        appName: configBrand.name,
        productName: 'Simple',
        accent: overrides.accent ?? configBrand.accentLight,
        accentSoft: overrides.accentSoft ?? '#f8fafc',
        surface: overrides.surface,
        onSurface: overrides.onSurface,
        title: configBrand.name,
        tagline: overrides.tagline,
        wordmarkSecondary: wordmarkSecondaryFrom(configBrand.shortName),
        supportLabel: overrides.supportLabel,
        supportEmail: overrides.supportEmail,
        logoDataUri: getSimpleBrandIconDataUri(appId),
        logoUrl,
        siteUrl,
    };
}

export function getEmailBrandProfile(origin: string): EmailBrandProfile {
    try {
        const url = new URL(origin);
        const host = url.hostname.toLowerCase();
        const port = url.port;
        const base = origin;

        if (host.includes('simpleserenatas') || port === '3005') {
            return enrichBrand('simpleserenatas', base, {
                accent: '#E11D48',
                accentSoft: '#fff1f2',
                surface: '#9f1239',
                onSurface: 'rgba(255,255,255,0.9)',
                tagline: 'Serenatas y mariachis, cuando las necesites',
                supportLabel: 'equipo SimpleSerenatas',
                supportEmail: 'soporte@simpleplataforma.app',
            });
        }
        if (host.includes('simpleautos') || port === '3002') {
            return enrichBrand('simpleautos', base, {
                surface: '#10141d',
                onSurface: 'rgba(255,255,255,0.88)',
                tagline: 'Compra y vende autos con confianza',
                supportLabel: 'equipo SimpleAutos',
                supportEmail: 'soporte@simpleplataforma.app',
            });
        }
        if (host.includes('simplepropiedades') || port === '3003') {
            return enrichBrand('simplepropiedades', base, {
                surface: '#0f172a',
                onSurface: 'rgba(255,255,255,0.88)',
                tagline: 'Propiedades claras, decisiones seguras',
                supportLabel: 'equipo SimplePropiedades',
                supportEmail: 'soporte@simpleplataforma.app',
            });
        }
        if (host.includes('simpleagenda') || port === '3004') {
            return getAgendaEmailBrand(base);
        }
        if (host.includes('simpletickets') || port === '3006') {
            return enrichBrand('simpletickets', base, {
                accent: '#0E7490',
                accentSoft: '#ecfeff',
                surface: '#111111',
                onSurface: 'rgba(255,255,255,0.92)',
                tagline: 'Tus eventos, tus entradas, tu dinero. Sin comisiones por venta.',
                supportLabel: 'equipo SimpleTickets',
                supportEmail: 'soporte@simpleplataforma.app',
            });
        }
        if (host.includes('simplefans') || port === '3008') {
            return enrichBrand('simplefans', base, {
                accent: '#0284C7',
                accentSoft: '#f0f9ff',
                surface: '#0c4a6e',
                onSurface: 'rgba(255,255,255,0.92)',
                tagline: 'Tus fans. Tu contenido. 0% comisión Simple.',
                supportLabel: 'equipo SimpleFans',
                supportEmail: 'hola@simpleplataforma.app',
            });
        }
        if (host.includes('simpleresto') || port === '3007') {
            // Ámbar oscuro para botones con texto blanco (5.9:1); #FAB42F queda para la marca.
            return enrichBrand('simpleresto', base, {
                accent: '#8A5A00',
                accentSoft: '#fff8e6',
                surface: '#1c1404',
                onSurface: 'rgba(255,255,255,0.9)',
                tagline: 'El sistema operativo de tu negocio gastronómico',
                supportLabel: 'equipo SimpleResto',
                supportEmail: 'hola@simpleplataforma.app',
            });
        }
        if (host.includes('simpletiendas') || port === '3009') {
            return enrichBrand('simpletiendas', base, {
                accent: '#7859FF',
                accentSoft: '#f4f1ff',
                surface: '#2a1a6e',
                onSurface: 'rgba(255,255,255,0.92)',
                tagline: 'Compra y vende con seguridad. 0% comisión Simple.',
                supportLabel: 'equipo SimpleTiendas',
                supportEmail: 'soporte@simpleplataforma.app',
            });
        }
        if (host.includes('admin.simpleplataforma.app') || port === '3000') {
            return enrichBrand('simpleplataforma', base, {
                surface: '#0f172a',
                onSurface: 'rgba(255,255,255,0.88)',
                tagline: 'Tu ecosistema digital en un solo lugar',
                supportLabel: 'equipo Simple',
                supportEmail: 'hola@simpleplataforma.app',
            });
        }
        if (host.includes('simpleplataforma') || port === '3001') {
            return enrichBrand('simpleplataforma', base, {
                surface: '#0f172a',
                onSurface: 'rgba(255,255,255,0.88)',
                tagline: 'Tu ecosistema digital en un solo lugar',
                supportLabel: 'equipo Simple',
                supportEmail: 'soporte@simpleplataforma.app',
            });
        }
    } catch {
        /* origin inválido */
    }
    return enrichBrand('simpleplataforma', 'https://simpleplataforma.app', {
        surface: '#0f172a',
        onSurface: 'rgba(255,255,255,0.88)',
        tagline: 'Tu ecosistema digital en un solo lugar',
        supportLabel: 'equipo Simple',
        supportEmail: 'soporte@simpleplataforma.app',
    });
}

export function getAgendaEmailBrand(origin = 'https://simpleagenda.app'): EmailBrandProfile {
    return enrichBrand('simpleagenda', origin, {
        surface: '#0f766e',
        onSurface: 'rgba(255,255,255,0.9)',
        tagline: 'Agenda profesional sin fricción',
        supportLabel: 'SimpleAgenda',
        supportEmail: 'agenda@simpleplataforma.app',
    });
}

export type EmailBrandVertical = 'agenda' | 'autos' | 'propiedades' | 'serenatas' | 'tickets' | 'fans' | 'tiendas' | 'resto' | 'platform';

export function getEmailBrandProfileForVertical(vertical: EmailBrandVertical | null | undefined): EmailBrandProfile {
    if (vertical === 'agenda') return getAgendaEmailBrand('https://simpleagenda.app');
    if (vertical === 'autos') return getEmailBrandProfile('https://simpleautos.app');
    if (vertical === 'propiedades') return getEmailBrandProfile('https://simplepropiedades.app');
    if (vertical === 'serenatas') return getEmailBrandProfile('https://simpleserenatas.app');
    // SimpleTickets todavía no tiene dominio: sus enlaces van a la portada de Simple.
    if (vertical === 'tickets') {
        const portal = getEmailBrandProfile('https://simpleplataforma.app');
        return { ...getEmailBrandProfile('http://localhost:3006'), siteUrl: portal.siteUrl, logoUrl: portal.logoUrl };
    }
    if (vertical === 'fans') return getEmailBrandProfile('https://simplefans.app');
    if (vertical === 'resto') return getEmailBrandProfile('https://simpleresto.app');
    if (vertical === 'tiendas') return getEmailBrandProfile('https://simpletiendas.app');
    return getEmailBrandProfile('https://simpleplataforma.app');
}
