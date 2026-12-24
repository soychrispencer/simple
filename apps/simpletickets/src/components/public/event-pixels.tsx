'use client';

import { useEffect, useState } from 'react';

const CONSENT_KEY = 'simpletickets:medicion';
type Win = Window & { fbq?: any; _fbq?: any; dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };

/** Envía el evento solo si la persona aceptó la medición del organizador. */
export function trackPixel(name: 'ViewContent' | 'InitiateCheckout' | 'Purchase', data: { value?: number; currency?: string; id?: string } = {}) {
    if (typeof window === 'undefined') return;
    const w = window as Win;
    const { id, ...params } = data;
    w.fbq?.('track', name, params, id ? { eventID: id } : undefined);
    const ga = { ViewContent: 'view_item', InitiateCheckout: 'begin_checkout', Purchase: 'purchase' }[name];
    w.gtag?.('event', ga, { ...params, ...(id ? { transaction_id: id } : {}) });
}

function addScript(src: string) {
    if (document.querySelector(`script[src="${src}"]`)) return;
    const script = document.createElement('script');
    script.async = true;
    script.src = src;
    document.head.appendChild(script);
}

export function EventPixels({ metaPixelId, gaMeasurementId, onReady }: { metaPixelId?: string | null; gaMeasurementId?: string | null; onReady?: () => void }) {
    const [consent, setConsent] = useState<string | null>('pending');
    const enabled = Boolean(metaPixelId || gaMeasurementId);

    useEffect(() => {
        try { setConsent(window.localStorage.getItem(CONSENT_KEY)); } catch { setConsent('no'); }
    }, []);

    useEffect(() => {
        if (consent !== 'si' || !enabled) return;
        const w = window as Win;
        if (metaPixelId && !w.fbq) {
            const fbq: any = (...args: unknown[]) => { if (fbq.callMethod) fbq.callMethod(...args); else fbq.queue.push(args); };
            fbq.push = fbq;
            fbq.loaded = true;
            fbq.version = '2.0';
            fbq.queue = [];
            w.fbq = fbq;
            w._fbq = fbq;
            addScript('https://connect.facebook.net/en_US/fbevents.js');
            fbq('init', metaPixelId);
            fbq('track', 'PageView');
        }
        if (gaMeasurementId && !w.gtag) {
            w.dataLayer = w.dataLayer ?? [];
            // gtag necesita el objeto arguments original.
            w.gtag = function gtag() { w.dataLayer!.push(arguments); };
            w.gtag('js', new Date());
            w.gtag('config', gaMeasurementId);
            addScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaMeasurementId)}`);
        }
        onReady?.();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [consent, enabled, metaPixelId, gaMeasurementId]);

    if (!enabled || consent !== null) return null;
    const choose = (value: 'si' | 'no') => {
        try { window.localStorage.setItem(CONSENT_KEY, value); } catch { /* sin almacenamiento: vale solo ahora */ }
        setConsent(value);
    };
    return (
        <div role="region" aria-label="Medición de visitas" className="fixed inset-x-3 bottom-20 z-50 mx-auto flex max-w-lg flex-wrap items-center justify-between gap-3 rounded-2xl border border-(--border) bg-(--surface) p-4 shadow-lg lg:bottom-4">
            <p className="min-w-0 flex-1 text-sm text-(--fg-muted)">Este organizador usa herramientas de medición para saber cómo funcionan sus anuncios.</p>
            <div className="flex gap-2">
                <button type="button" className="simple-chip simple-chip--soft" onClick={() => choose('no')}>No, gracias</button>
                <button type="button" className="simple-chip simple-chip--soft" onClick={() => choose('si')}>Permitir</button>
            </div>
        </div>
    );
}
