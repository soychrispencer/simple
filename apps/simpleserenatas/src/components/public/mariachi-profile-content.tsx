'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { MediaImage } from '@simple/ui/content';
import { BrandIcon } from '@simple/ui/brand';
import { PublicBreadcrumbs, SimpleAction } from '@simple/ui/layout';
import { formatBusinessServiceModality } from '@simple/utils';
import { money } from '@/components/panel/shared';
import { MariachiRepertoireSection } from '@/components/public/mariachi-repertoire-section';
import { MariachiReviewsSection } from '@/components/public/mariachi-reviews-section';
import { MariachiSaveButton } from '@/components/public/mariachi-save-button';
import { useSerenataRequestModal } from '@/components/serenata-request/serenata-request-modal-context';
import { useMarketplaceRequestBlock } from '@/hooks/use-marketplace-request-block';
import { cheapestService, formatGroupRating, isRecentlyCreatedGroup, profileLocation, profileZonesSummary } from '@/lib/marketplace-group-display';
import { formatMarketplaceDate } from '@/lib/marketplace-search';
import { formatPromotionDates, formatPromotionDiscountLabel, packEffectivePrice, packHasPromoPrice } from '@/lib/serenata-catalog-display';
import { serviceEffectivePrice, serviceHasPromoPrice } from '@/lib/service-pricing';
import type { ProviderGroup, ProviderGroupService, ProviderGroupServicePack, ProviderGroupServicePromotion } from '@/lib/serenatas-api';

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function serviceDetail(service: ProviderGroupService): string {
    const songs = service.songsIncluded ?? 0;
    return [
        plural(service.musiciansCount, 'músico', 'músicos'),
        `${service.durationMinutes} minutos`,
        songs > 0 ? plural(songs, 'canción a elegir', 'canciones a elegir') : null,
        service.isOnline ? formatBusinessServiceModality(service)?.toLowerCase() : null,
    ].filter(Boolean).join(', ');
}

function Price({ value, before }: { value: number; before?: number | null }) {
    return (
        <span className="text-right">
            {before ? <s className="block text-sm text-(--fg-muted)">{money(before)}</s> : null}
            <span className="simple-listing__price">{money(value)}</span>
        </span>
    );
}

/** Ficha pública de un mariachi: foto, datos que ayudan a decidir y el botón para pedir la serenata. */
export function MariachiProfileContent({ group, services, packs, promotions }: {
    group: ProviderGroup;
    services: ProviderGroupService[];
    packs: ProviderGroupServicePack[];
    promotions: ProviderGroupServicePromotion[];
}) {
    const { openRequest } = useSerenataRequestModal();
    const searchParams = useSearchParams();
    const date = searchParams.get('fecha')?.trim() || searchParams.get('date')?.trim() || undefined;
    const { ready, reason } = useMarketplaceRequestBlock(group);
    const servicesRef = useRef<HTMLElement>(null);
    const [servicesVisible, setServicesVisible] = useState(false);

    const sorted = useMemo(() => {
        const cheapest = cheapestService(services);
        return cheapest ? [cheapest, ...services.filter((service) => service.id !== cheapest.id)] : services;
    }, [services]);
    const main = sorted[0] ?? null;
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const selected = sorted.find((service) => service.id === selectedId) ?? main;

    const rating = formatGroupRating(group);
    const zones = profileZonesSummary(group);
    const description = group.description?.trim();

    useEffect(() => {
        if (!servicesRef.current) return;
        const observer = new IntersectionObserver(([entry]) => setServicesVisible(entry.isIntersecting), { rootMargin: '0px 0px -45% 0px' });
        observer.observe(servicesRef.current);
        return () => observer.disconnect();
    }, []);

    const request = () => {
        if (selected) openRequest({ group, service: selected, date });
    };
    const action = selected ? (
        <SimpleAction onClick={request} disabled={!ready} detail={`${servicesVisible || selectedId ? selected.name : 'Desde'} ${money(serviceEffectivePrice(selected))}`}>
            Pedir serenata
        </SimpleAction>
    ) : null;

    return (
        <div className="container-app pb-28 lg:pt-6 lg:pb-16">
            <PublicBreadcrumbs
                className="mb-6 hidden items-center gap-1.5 text-sm lg:flex"
                items={[{ label: 'Inicio', href: '/' }, { label: 'Mariachis', href: '/mariachis' }, { label: group.name }]}
            />

            <div className="simple-enter grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_26rem] lg:grid-rows-[auto_1fr] lg:gap-x-10">
                <div className="simple-photo">
                    {group.coverUrl ? (
                        <div className="simple-photo__slide"><MediaImage src={group.coverUrl} alt={`Foto de ${group.name}`} sizes="(max-width: 1023px) 100vw, 60vw" loading="eager" className="size-full object-cover" /></div>
                    ) : (
                        <div className="simple-photo__empty"><BrandIcon appId="simpleserenatas" size="xl" variant="ghost" /><p>Aún no sube su foto</p></div>
                    )}
                    {isRecentlyCreatedGroup(group) ? <div className="simple-listing__chips"><span>Nuevo</span></div> : null}
                    <div className="simple-photo__actions"><MariachiSaveButton providerGroupId={group.id} className="simple-round" /></div>
                </div>

                <aside className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
                    <div className="grid gap-6 lg:sticky lg:top-24">
                        <header className="flex items-center gap-4">
                            {group.logoUrl ? <MediaImage src={group.logoUrl} alt="" className="size-14 shrink-0 rounded-full object-cover" /> : null}
                            <div className="grid min-w-0 gap-1">
                                <h1 className="text-[1.75rem] leading-[1.12] font-semibold tracking-tight text-pretty">{group.name}</h1>
                                <p className="text-(--fg-muted)">{profileLocation(group)}</p>
                            </div>
                        </header>

                        {main ? (
                            <dl className="simple-facts">
                                {[
                                    { value: String(main.musiciansCount), label: main.musiciansCount === 1 ? 'músico' : 'músicos' },
                                    { value: String(main.durationMinutes), label: 'minutos' },
                                    rating
                                        ? { value: rating.split(' ')[0], label: 'de 5' }
                                        : { value: String(services.length), label: services.length === 1 ? 'servicio' : 'servicios' },
                                ].map((fact) => (
                                    <div key={fact.label} className="simple-stat flex-col-reverse">
                                        <dt className="simple-stat__label truncate">{fact.label}</dt>
                                        <dd className="simple-stat__value truncate">{fact.value}</dd>
                                    </div>
                                ))}
                            </dl>
                        ) : null}

                        {selected ? (
                            <div className="simple-price">
                                <p className="text-sm text-(--fg-muted)">{selectedId ? selected.name : 'Desde'}</p>
                                <p className="simple-price__amount">{money(serviceEffectivePrice(selected))}</p>
                            </div>
                        ) : null}
                        {date ? <p className="simple-notice">Para el {formatMarketplaceDate(date)}</p> : null}
                        {reason ? <p className="simple-notice">{reason}</p> : null}
                        <div className="hidden lg:block">{action}</div>
                    </div>
                </aside>

                <div className="grid content-start gap-8 lg:gap-10">
                    <section ref={servicesRef} className="grid gap-3">
                        <h2 className="type-section-title">Elige tu serenata</h2>
                        {sorted.length === 0 ? <p className="text-(--fg-muted)">Este mariachi aún no publica sus servicios.</p> : (
                            <div className="grid gap-3" role="radiogroup" aria-label="Servicios">
                                {sorted.map((service) => (
                                    <button key={service.id} type="button" role="radio" aria-checked={service.id === selected?.id} onClick={() => setSelectedId(service.id)} className="simple-option">
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-lg font-semibold tracking-tight">{service.name}</span>
                                            <span className="mt-0.5 block text-sm text-(--fg-muted)">{serviceDetail(service)}</span>
                                            {service.description ? <span className="mt-2 block text-sm">{service.description}</span> : null}
                                        </span>
                                        <Price value={serviceEffectivePrice(service)} before={serviceHasPromoPrice(service) ? service.price : null} />
                                    </button>
                                ))}
                            </div>
                        )}
                    </section>

                    {promotions.length > 0 ? (
                        <section className="grid gap-3">
                            <h2 className="type-section-title">Ofertas</h2>
                            <ul className="simple-card px-5 py-2">
                                {promotions.map((promotion) => {
                                    const detail = [promotion.description, formatPromotionDates(promotion)].filter(Boolean).join(' · ');
                                    return (
                                        <li key={promotion.id} className="simple-row justify-between">
                                            <span className="min-w-0">
                                                <span className="simple-row__title simple-row__title--wrap">{promotion.label}</span>
                                                {detail ? <span className="mt-0.5 block text-sm text-(--fg-muted)">{detail}</span> : null}
                                            </span>
                                            <span className="simple-listing__discount shrink-0">{formatPromotionDiscountLabel(promotion)}</span>
                                        </li>
                                    );
                                })}
                            </ul>
                        </section>
                    ) : null}

                    {description || zones ? (
                        <section className="grid gap-3">
                            <h2 className="type-section-title">Sobre el grupo</h2>
                            {description ? <p className="max-w-[68ch] leading-relaxed whitespace-pre-wrap text-(--fg-secondary)">{description}</p> : null}
                            {zones ? <p className="text-(--fg-secondary)">Va a {zones}.</p> : null}
                        </section>
                    ) : null}

                    <MariachiRepertoireSection groupSlug={group.slug} />

                    {packs.length > 0 ? (
                        <section className="grid gap-3">
                            <h2 className="type-section-title">Varias serenatas en un pago</h2>
                            <ul className="simple-card px-5 py-2">
                                {packs.map((pack) => (
                                    <li key={pack.id} className="simple-row">
                                        {pack.imageUrl ? <MediaImage src={pack.imageUrl} alt="" className="size-14 shrink-0 rounded-2xl object-cover" /> : null}
                                        <span className="min-w-0 flex-1">
                                            <span className="simple-row__title simple-row__title--wrap">{pack.name}</span>
                                            <span className="mt-0.5 block text-sm text-(--fg-muted)">
                                                {plural(pack.sessionsCount, 'serenata', 'serenatas')}{pack.validityDays ? `, para usar en ${pack.validityDays} días` : ''}
                                            </span>
                                            {pack.description ? <span className="mt-1 block text-sm">{pack.description}</span> : null}
                                        </span>
                                        <Price value={packEffectivePrice(pack)} before={packHasPromoPrice(pack) ? pack.price : null} />
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ) : null}

                    <MariachiReviewsSection group={group} />
                </div>
            </div>

            {action ? <div className="simple-dock">{action}</div> : null}
        </div>
    );
}
