'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import Script from 'next/script';
import { captureUtmParams, track } from '@/lib/analytics';

/*
 * Google Analytics 4 y píxel de Meta para medir la publicidad (2026-12-07).
 *
 * - Solo se activan si están configurados los IDs (variables de compilación):
 *   NEXT_PUBLIC_GA_MEASUREMENT_ID (G-XXXXXXX) y NEXT_PUBLIC_META_PIXEL_ID.
 *   Sin IDs no se carga nada ni aparece el aviso.
 * - Se cargan solo con consentimiento y solo en páginas de marketing (`/` y
 *   `/para/*`). Nunca en `/panel` (datos de pacientes) ni en la página de un
 *   profesional (datos de sus clientes).
 * - Los UTMs se guardan en sessionStorage al llegar (first-party) para que
 *   POST /api/auth/register los registre en admin_audit_logs aunque el usuario
 *   no acepte cookies de terceros.
 */
const RAW_GA_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() || '';
const RAW_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim() || '';
const GA_ID = /^[A-Z0-9-]+$/i.test(RAW_GA_ID) ? RAW_GA_ID : '';
const PIXEL_ID = /^\d+$/.test(RAW_PIXEL_ID) ? RAW_PIXEL_ID : '';
const CONSENT_KEY = 'simpleagenda:cookie-consent';
export const CONSENT_RESET_EVENT = 'simpleagenda:cookie-consent-reset';

type Consent = 'granted' | 'denied' | null;

function isMarketingPath(path: string): boolean {
    return path === '/' || path === '/para' || path.startsWith('/para/');
}

function readConsent(): Consent {
    try {
        const value = window.localStorage.getItem(CONSENT_KEY);
        return value === 'granted' || value === 'denied' ? value : null;
    } catch {
        return null;
    }
}

export function MarketingAnalytics() {
    const pathname = usePathname() ?? '/';
    const enabled = Boolean(GA_ID || PIXEL_ID);
    const [consent, setConsent] = useState<Consent>(null);
    const [ready, setReady] = useState(false);
    // Solo se carga en rutas de marketing con consentimiento.
    const [loaded, setLoaded] = useState(false);
    const marketing = isMarketingPath(pathname);

    useEffect(() => {
        setConsent(readConsent());
        setReady(true);
        const reset = () => {
            try { window.localStorage.removeItem(CONSENT_KEY); } catch { /* sin almacenamiento */ }
            setConsent(null);
        };
        window.addEventListener(CONSENT_RESET_EVENT, reset);
        return () => window.removeEventListener(CONSENT_RESET_EVENT, reset);
    }, []);

    // Guarda UTMs de llegada en sessionStorage (first-party) aunque no haya IDs o consentimiento.
    useEffect(() => {
        if (marketing) captureUtmParams();
    }, [marketing, pathname]);

    useEffect(() => {
        if (!enabled || consent !== 'granted') return;
        if (marketing) setLoaded(true);
    }, [enabled, consent, marketing]);

    // Registro completado. Con Google termina en su página de retorno, donde la medición
    // se carga solo si la persona ya la había aceptado.
    useEffect(() => {
        const onRegistered = (event: Event) => {
            const method = (event as CustomEvent<{ method?: string }>).detail?.method ?? 'email';
            if (isMarketingPath(window.location.pathname)) {
                track('sign_up', { method });
                return;
            }
            if (method !== 'google' || readConsent() !== 'granted') return;
            setLoaded(true);
            window.setTimeout(() => track('sign_up', { method }), 300);
        };
        window.addEventListener('simple:auth-registered', onRegistered);
        return () => window.removeEventListener('simple:auth-registered', onRegistered);
    }, []);

    // Vistas al navegar entre rutas de marketing; la primera la envían los scripts al cargar.
    const lastPath = useRef<string | null>(null);
    useEffect(() => {
        if (!loaded) return;
        if (lastPath.current === null) {
            lastPath.current = pathname;
            return;
        }
        if (lastPath.current === pathname) return;
        lastPath.current = pathname;
        if (!marketing) return;
        window.gtag?.('event', 'page_view', { page_path: pathname, page_location: window.location.href });
        window.fbq?.('track', 'PageView');
    }, [loaded, marketing, pathname]);

    function choose(value: 'granted' | 'denied') {
        try { window.localStorage.setItem(CONSENT_KEY, value); } catch { /* sin almacenamiento */ }
        setConsent(value);
    }

    if (!enabled) return null;

    return (
        <>
            {loaded && GA_ID ? (
                <>
                    <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="afterInteractive" />
                    <Script id="ga4-init" strategy="afterInteractive">
                        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());gtag('config','${GA_ID}',{send_page_view:false,anonymize_ip:true});(function(p){if(p==='/'||p==='/para'||p.indexOf('/para/')===0){gtag('event','page_view',{page_path:p,page_location:location.href});}})(location.pathname);`}
                    </Script>
                </>
            ) : null}
            {loaded && PIXEL_ID ? (
                <Script id="meta-pixel-init" strategy="afterInteractive">
                    {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${PIXEL_ID}');(function(p){if(p==='/'||p==='/para'||p.indexOf('/para/')===0){fbq('track','PageView');}})(location.pathname);`}
                </Script>
            ) : null}
            {ready && consent === null && marketing ? (
                <div role="region" aria-label="Aviso de cookies" className="agenda-cookie-banner">
                    <p className="agenda-cookie-banner__text">
                        Usamos cookies de Google y Meta para saber qué anuncios y páginas funcionan. Nunca en las páginas de reserva de los profesionales.{' '}
                        <a href="/privacidad#cookies" className="underline underline-offset-2">Más información</a>
                    </p>
                    <div className="agenda-cookie-banner__actions">
                        <button type="button" className="agenda-button agenda-button--outline" onClick={() => choose('denied')}>Rechazar</button>
                        <button type="button" className="agenda-button agenda-button--signal" onClick={() => choose('granted')}>Aceptar</button>
                    </div>
                </div>
            ) : null}
        </>
    );
}
