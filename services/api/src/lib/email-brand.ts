import { getSimpleAppBrand, getSimpleBrandArtwork, type SimpleAppId } from '@simple/config';

/** Marca de cada app en los correos. El nombre, el color y el dibujo salen de `@simple/config`. */
export type EmailBrandProfile = {
    appId: SimpleAppId;
    appName: string;
    /** Color de la app y el tono que se lee encima. */
    color: string;
    contrast: string;
    /** Segunda parte del nombre («Agenda»); vacía en la marca Simple. */
    wordmark: string;
    supportEmail: string;
    siteUrl: string;
};

export type EmailBrandVertical = 'agenda' | 'autos' | 'propiedades' | 'serenatas' | 'tickets' | 'fans' | 'tiendas' | 'resto' | 'platform';

const SUPPORT = 'soporte@simpleplataforma.app';
const HELLO = 'hola@simpleplataforma.app';

type EmailApp = { appId: SimpleAppId; host: string; port: string; supportEmail: string };

// El orden importa: el dominio de SimpleAdmin contiene el de Simple.
const EMAIL_APPS: EmailApp[] = [
    { appId: 'simpleserenatas', host: 'simpleserenatas', port: '3005', supportEmail: SUPPORT },
    { appId: 'simpleautos', host: 'simpleautos', port: '3002', supportEmail: SUPPORT },
    { appId: 'simplepropiedades', host: 'simplepropiedades', port: '3003', supportEmail: SUPPORT },
    { appId: 'simpleagenda', host: 'simpleagenda', port: '3004', supportEmail: 'agenda@simpleplataforma.app' },
    { appId: 'simpletickets', host: 'simpletickets', port: '3006', supportEmail: SUPPORT },
    { appId: 'simplefans', host: 'simplefans', port: '3008', supportEmail: HELLO },
    { appId: 'simpleresto', host: 'simpleresto', port: '3007', supportEmail: HELLO },
    { appId: 'simpletiendas', host: 'simpletiendas', port: '3009', supportEmail: SUPPORT },
    { appId: 'simpleplataforma', host: 'admin.simpleplataforma.app', port: '3000', supportEmail: HELLO },
    { appId: 'simpleplataforma', host: 'simpleplataforma', port: '3001', supportEmail: SUPPORT },
];

function emailBrand(appId: SimpleAppId, origin: string, supportEmail: string): EmailBrandProfile {
    // La marca madre firma como «Simple», no como «SimplePlataforma».
    const name = appId === 'simpleplataforma' ? 'Simple' : getSimpleAppBrand(appId).name;
    const artwork = getSimpleBrandArtwork(appId);
    return {
        appId,
        appName: name,
        color: artwork.color,
        contrast: artwork.glyph,
        wordmark: name.replace(/^Simple/, ''),
        supportEmail,
        siteUrl: origin.replace(/\/$/, ''),
    };
}

export function getEmailBrandProfile(origin: string): EmailBrandProfile {
    try {
        const url = new URL(origin);
        const host = url.hostname.toLowerCase();
        const app = EMAIL_APPS.find((item) => host.includes(item.host) || url.port === item.port);
        if (app) return emailBrand(app.appId, origin, app.supportEmail);
    } catch {
        /* origin inválido */
    }
    return emailBrand('simpleplataforma', 'https://simpleplataforma.app', SUPPORT);
}

export function getEmailBrandProfileForVertical(vertical: EmailBrandVertical | null | undefined): EmailBrandProfile {
    // SimpleTickets todavía no tiene dominio: sus enlaces van a la portada de Simple.
    if (vertical === 'tickets') return emailBrand('simpletickets', 'https://simpleplataforma.app', SUPPORT);
    if (!vertical || vertical === 'platform') return getEmailBrandProfile('https://simpleplataforma.app');
    return getEmailBrandProfile(`https://simple${vertical}.app`);
}
