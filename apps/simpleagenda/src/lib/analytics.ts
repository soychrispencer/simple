/**
 * Analítica de producto, sin proveedor atado.
 *
 * Escribe en `window.dataLayer`, en `window.gtag` (Google Analytics) y en
 * `window.fbq` (píxel de Meta) si están cargados. Los proveedores solo se cargan
 * con consentimiento en las páginas de marketing (`/` y `/para/*`), nunca en
 * `/panel` ni en páginas de reserva de profesionales: ver
 * `components/analytics/marketing-analytics.tsx`. Sin proveedores, no hace nada.
 */
export type AgendaEventName = 'landing_cta_click' | 'demo_start' | 'demo_confirm'
    | 'public_booking_start' | 'public_booking_submitted' | 'subscription_checkout_started'
    | 'sign_up' | 'industry_select' | 'contact_whatsapp';

export type AgendaEventProps = Record<string, string | number | boolean | undefined>;

declare global {
    interface Window {
        dataLayer?: unknown[];
        gtag?: (...args: unknown[]) => void;
        fbq?: (...args: unknown[]) => void;
    }
}

// Clave compartida con @simple/auth para enviar atribución en POST /api/auth/register.
const UTM_STORAGE_KEY = 'simple:utm';
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const;

export function captureUtmParams(): void {
    if (typeof window === 'undefined') return;
    try {
        const params = new URLSearchParams(window.location.search);
        const found: Record<string, string> = {};
        for (const key of UTM_KEYS) {
            const val = params.get(key)?.trim();
            if (val) found[key] = val.slice(0, 120);
        }
        if (Object.keys(found).length > 0) {
            found.landingPath = window.location.pathname.slice(0, 180);
            window.sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(found));
        } else if (!window.sessionStorage.getItem(UTM_STORAGE_KEY)) {
            window.sessionStorage.setItem(
                UTM_STORAGE_KEY,
                JSON.stringify({ landingPath: window.location.pathname.slice(0, 180) }),
            );
        }
    } catch {
        // Sin almacenamiento disponible.
    }
}

export function readUtmParams(): Record<string, string> {
    if (typeof window === 'undefined') return {};
    try {
        const raw = window.sessionStorage.getItem(UTM_STORAGE_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const out: Record<string, string> = {};
        for (const key of UTM_KEYS) {
            if (typeof parsed[key] === 'string' && parsed[key]) {
                out[key] = parsed[key] as string;
            }
        }
        return out;
    } catch {
        return {};
    }
}

/*
 * Eventos que pueden salir hacia Google y Meta. Las reservas públicas quedan
 * fuera a propósito: ocurren en la página de un profesional y son datos de sus
 * clientes, no nuestros.
 */
const AD_EVENTS: Partial<Record<AgendaEventName, { meta: string; standard: boolean }>> = {
    landing_cta_click: { meta: 'AgendaCtaClick', standard: false },
    demo_start: { meta: 'DemoStart', standard: false },
    demo_confirm: { meta: 'DemoConfirm', standard: false },
    industry_select: { meta: 'IndustrySelect', standard: false },
    contact_whatsapp: { meta: 'Contact', standard: true },
    sign_up: { meta: 'CompleteRegistration', standard: true },
    subscription_checkout_started: { meta: 'InitiateCheckout', standard: true },
};

export function track(event: AgendaEventName, props: AgendaEventProps = {}): void {
    if (typeof window === 'undefined') return;

    try {
        const forAds = AD_EVENTS[event];
        // La ruta y los UTMs de sesión permiten atribuir registros por rubro y anuncio.
        const utms = forAds ? readUtmParams() : {};
        props = { page: window.location.pathname, ...utms, ...props };
        if (forAds) {
            window.gtag?.('event', event, props);
            if (window.fbq) {
                if (forAds.standard) window.fbq('track', forAds.meta, props);
                else window.fbq('trackCustom', forAds.meta, props);
            }
        }

        if (process.env.NODE_ENV !== 'production') {
            console.info('[analytics]', event, props, forAds ? '' : '(solo local)');
        }
    } catch {
        // La analítica nunca debe romper la interfaz.
    }
}
