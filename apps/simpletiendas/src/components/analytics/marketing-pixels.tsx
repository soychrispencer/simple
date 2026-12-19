'use client';

import Script from 'next/script';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { GA_MEASUREMENT_ID, META_PIXEL_ID } from '@/lib/analytics';

function RoutePageviewTracker() {
    const pathname = usePathname();
    const searchParams = useSearchParams();

    useEffect(() => {
        if (!pathname) return;
        const query = searchParams?.toString();
        const pagePath = query ? `${pathname}?${query}` : pathname;
        if (GA_MEASUREMENT_ID && window.gtag) {
            window.gtag('config', GA_MEASUREMENT_ID, { page_path: pagePath });
        }
        if (META_PIXEL_ID && window.fbq) {
            window.fbq('track', 'PageView');
        }
    }, [pathname, searchParams]);

    return null;
}

/**
 * Carga GA4 y/o Meta Pixel únicamente cuando sus variables de entorno están configuradas.
 * Sin variables configuradas no descarga scripts externos ni afecta el rendimiento local.
 */
export function MarketingPixels() {
    if (!GA_MEASUREMENT_ID && !META_PIXEL_ID) return null;

    return (
        <>
            {GA_MEASUREMENT_ID ? (
                <>
                    <Script
                        src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_MEASUREMENT_ID)}`}
                        strategy="afterInteractive"
                    />
                    <Script id="simpletiendas-ga4" strategy="afterInteractive">
                        {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
window.gtag = gtag;
gtag('js', new Date());
gtag('config', '${GA_MEASUREMENT_ID}', { anonymize_ip: true });`}
                    </Script>
                </>
            ) : null}

            {META_PIXEL_ID ? (
                <Script id="simpletiendas-meta-pixel" strategy="afterInteractive">
                    {`!function(f,b,e,v,n,t,s)
{if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};
if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];
s.parentNode.insertBefore(t,s)}(window, document,'script',
'https://connect.facebook.net/en_US/fbevents.js');
fbq('init', '${META_PIXEL_ID}');
fbq('track', 'PageView');`}
                </Script>
            ) : null}

            <Suspense fallback={null}>
                <RoutePageviewTracker />
            </Suspense>
        </>
    );
}
