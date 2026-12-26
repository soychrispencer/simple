'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
    createAdvertisingClient,
    getActiveCampaignsByFormat,
    getCampaignDestinationHref,
    type AdCampaign,
    type AdvertisingVertical,
} from '@simple/utils';

/** Avisos pagados de la portada. Sin campañas activas no ocupa lugar. */
export function PublicAdCardRow({ vertical, max = 3, className = '' }: { vertical: AdvertisingVertical; max?: number; className?: string }) {
    const client = useMemo(() => createAdvertisingClient(vertical), [vertical]);
    const [campaigns, setCampaigns] = useState<AdCampaign[]>([]);

    useEffect(() => {
        const sync = () => {
            void client.fetchPublicAdCampaigns().then((all) => setCampaigns(getActiveCampaignsByFormat(all, 'card').slice(0, max)));
        };
        sync();
        window.addEventListener(client.AD_UPDATE_EVENT, sync);
        return () => window.removeEventListener(client.AD_UPDATE_EVENT, sync);
    }, [client, max]);

    if (campaigns.length === 0) return null;

    return (
        <section className={`grid gap-3 md:grid-cols-3 ${className}`.trim()} aria-label="Publicidad">
            {campaigns.map((campaign) => {
                const href = getCampaignDestinationHref(campaign);
                const external = /^https?:\/\//.test(href);
                const title = campaign.overlayEnabled ? campaign.overlayTitle?.trim() : '';
                const subtitle = campaign.overlayEnabled ? campaign.overlaySubtitle?.trim() : '';
                const content = (
                    <>
                        <span className="text-sm">Publicidad</span>
                        {title ? <span className="text-xl font-semibold tracking-tight">{title}</span> : null}
                        {subtitle ? <span className="line-clamp-2 text-sm">{subtitle}</span> : null}
                    </>
                );
                return (
                    <div key={campaign.id} className="relative min-h-44 overflow-hidden rounded-[2.25rem] bg-(--bg-muted) text-white">
                        <picture>
                            {campaign.mobileImageDataUrl ? <source media="(max-width: 767px)" srcSet={campaign.mobileImageDataUrl} /> : null}
                            <img src={campaign.desktopImageDataUrl} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
                        </picture>
                        {href === '#' ? <div className="simple-cover__ad">{content}</div> : (
                            <Link href={href} target={external ? '_blank' : undefined} rel={external ? 'noopener noreferrer' : undefined} className="simple-cover__ad" aria-label={title ? `Publicidad: ${title}` : 'Ir al anuncio'}>
                                {content}
                            </Link>
                        )}
                    </div>
                );
            })}
        </section>
    );
}

export { InlineResultAd } from './inline-result-ad';
