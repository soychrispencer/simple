'use client';

import { useState, useRef } from 'react';
import { IconRocket, IconShare3, IconCopy, IconBrandWhatsapp, IconBrandInstagram, IconCheck } from '@tabler/icons-react';
import { formatListingPrice } from '@simple/utils';
import { PanelStatusBadge } from '../panel/panel-primitives';
import ListingEngagementRow from './shared/listing-engagement-row';
import ListingOwnerActions from './shared/listing-owner-actions';
import ListingAnchoredMenu from './shared/listing-anchored-menu';
import { buildReelSpecsFromMetaTags } from './shared/build-reel-specs';
import { ownerStatusPalette, variantBadgeLabel } from './shared/utils';
import MarketplaceReelListingCard from './marketplace-reel-listing-card';
import type { MarketplaceReelChip } from './marketplace-reel-listing-card';
import type { ListingPrice, OwnerListingCardProps } from './types';

function formatOwnerCardPrice(price: ListingPrice): string {
    const caption = price.caption?.trim() ?? '';
    if (/^(UF|USD)$/i.test(caption)) {
        return formatListingPrice(`${caption.toUpperCase()} ${price.amount}`);
    }
    if (price.secondary && /^(UF|USD)\b/i.test(price.secondary.trim())) {
        return formatListingPrice(price.secondary);
    }
    return formatListingPrice(`$${price.amount}`);
}

export default function OwnerListingCard(props: OwnerListingCardProps) {
    const {
        id,
        href,
        title,
        price,
        variant,
        accent = 'autos',
        images,
        location,
        metaTags,
        status,
        statusLabel,
        engagement,
        secondaryActions,
        mode,
        onClick,
        busyActionKey,
        onShare,
        onBoost,
        shareOptions,
    } = props;

    const palette = ownerStatusPalette(status, statusLabel);

    const statusBadge = (
        <PanelStatusBadge
            label={palette.label}
            tone={palette.tone}
            variant="solid"
            size="sm"
            className="shadow-sm"
        />
    );

    const handleBoost = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (onBoost) onBoost(id);
    };


    // Vertical boost button — estilo reel (mismo CTA que el público)
    const boostReelButton = (
        <button
            type="button"
            disabled={!onBoost}
            onClick={handleBoost}
            className="simple-chip simple-chip--soft min-w-0 flex-1 justify-center gap-1.5"
        >
            <IconRocket size={16} className="shrink-0" />
            Impulsar
        </button>
    );

    // Share menu dropdown component
    const ShareMenuDropdown = () => {
        const [open, setOpen] = useState(false);
        const [copied, setCopied] = useState(false);
        const anchorRef = useRef<HTMLSpanElement | null>(null);

        const hasSharePanel = Boolean(shareOptions?.onOpenSharePanel);
        const hasQuickShare = Boolean(
            shareOptions
            && !hasSharePanel
            && (shareOptions.onCopyLink || shareOptions.onShareWhatsapp || shareOptions.onShareInstagram),
        );
        const canShare = hasSharePanel || hasQuickShare || onShare;

        if (!canShare) return null;

        const handleCopy = () => {
            if (shareOptions?.onCopyLink) {
                shareOptions.onCopyLink();
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
            }
        };

        const handleWhatsapp = () => {
            if (shareOptions?.onShareWhatsapp) {
                shareOptions.onShareWhatsapp();
                setOpen(false);
            }
        };

        const handleInstagram = () => {
            if (shareOptions?.onShareInstagram) {
                shareOptions.onShareInstagram();
                setOpen(false);
            }
        };

        const handleClick = (e: React.MouseEvent) => {
            e.stopPropagation();
            if (shareOptions?.onOpenSharePanel) {
                shareOptions.onOpenSharePanel();
                return;
            }
            if (hasQuickShare) {
                setOpen((v) => !v);
            } else if (onShare) {
                onShare(id);
            }
        };

        return (
            <span ref={anchorRef} className="inline-flex shrink-0">
                <button
                    type="button"
                    onClick={handleClick}
                    className="simple-round simple-round--muted"
                    aria-label="Compartir"
                    aria-expanded={open}
                >
                    <IconShare3 size={18} />
                </button>
                <ListingAnchoredMenu
                    open={open && hasQuickShare}
                    anchorRef={anchorRef}
                    onClose={() => setOpen(false)}
                    placement="auto"
                    width={192}
                    ariaLabel="Compartir"
                >
                    {shareOptions?.onCopyLink && (
                        <button
                            type="button"
                            role="menuitem"
                            onClick={handleCopy}
                            className="listing-owner-menu-item flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition hover:bg-(--bg-muted)"
                        >
                            {copied ? <IconCheck size={14} className="text-success" /> : <IconCopy size={14} />}
                            <span>{copied ? 'Copiado' : 'Copiar link'}</span>
                        </button>
                    )}
                    {shareOptions?.onShareWhatsapp && (
                        <button
                            type="button"
                            role="menuitem"
                            onClick={handleWhatsapp}
                            className="listing-owner-menu-item flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition hover:bg-(--bg-muted)"
                        >
                            <IconBrandWhatsapp size={14} className="text-success" />
                            <span>WhatsApp</span>
                        </button>
                    )}
                    {shareOptions?.onShareInstagram && (
                        <button
                            type="button"
                            role="menuitem"
                            onClick={handleInstagram}
                            className="listing-owner-menu-item flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition hover:bg-(--bg-muted)"
                        >
                            <IconBrandInstagram size={14} className="text-(--brand-instagram)" />
                            <span>Instagram</span>
                        </button>
                    )}
                </ListingAnchoredMenu>
            </span>
        );
    };

    const activate = () => {
        if (onClick) onClick(id);
        else if (typeof window !== 'undefined') window.location.href = href;
    };

    const reelChips: MarketplaceReelChip[] = [
        { label: variantBadgeLabel(variant) },
    ];

    return (
        <MarketplaceReelListingCard
            mode={mode}
            accent={accent}
            href={href}
            title={title}
            price={formatOwnerCardPrice(price)}
            location={location}
            images={images.map((image) => image.src)}
            specs={buildReelSpecsFromMetaTags(metaTags, accent)}
            chips={reelChips}
            onNavigate={activate}
            shareText={title}
            footerActions={(
                <>
                    <div className="flex flex-wrap items-center gap-2">
                        {statusBadge}
                        <ListingEngagementRow engagement={engagement} />
                    </div>
                    <div className="flex items-center gap-2">
                        {boostReelButton}
                        <ShareMenuDropdown />
                        <ListingOwnerActions
                            variant="reel"
                            secondary={secondaryActions}
                            busyActionKey={busyActionKey}
                            menuPlacement="auto"
                        />
                    </div>
                </>
            )}
            className={mode === 'grid' ? 'h-full' : undefined}
        />
    );
}
