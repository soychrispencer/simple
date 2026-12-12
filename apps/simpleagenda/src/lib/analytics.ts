/**
 * Analítica de producto, sin proveedor atado.
 *
 * Escribe en `window.dataLayer`, en `window.gtag` (Google Analytics) y en
 * `window.fbq` (píxel de Meta) si están cargados. Los proveedores solo se cargan
 * en las páginas de marketing y con consentimiento: ver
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
        // La ruta permite separar la portada de cada página por rubro.
        props = { page: window.location.pathname, ...props };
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
