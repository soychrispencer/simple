import type { AdPlacementSection } from '@/lib/advertising';

export type AdPlaceholderVisual = {
    imageUrl: string;
    label: string;
};

const DISCOVER_PLACEHOLDER: AdPlaceholderVisual = {
    imageUrl: '/hero/discover.jpg',
    label: 'Espacio publicitario',
};

const SELL_PLACEHOLDER: AdPlaceholderVisual = {
    imageUrl: '/hero/sell.jpg',
    label: 'Espacio publicitario',
};

const AUCTION_PLACEHOLDER: AdPlaceholderVisual = {
    imageUrl: '/hero/auction.jpg',
    label: 'Espacio publicitario',
};

const INLINE_PLACEHOLDERS: Record<AdPlacementSection, AdPlaceholderVisual> = {
    home: DISCOVER_PLACEHOLDER,
    ventas: DISCOVER_PLACEHOLDER,
    arriendos: SELL_PLACEHOLDER,
    subastas: AUCTION_PLACEHOLDER,
    proyectos: DISCOVER_PLACEHOLDER,
    mariachis: DISCOVER_PLACEHOLDER,
    professionals: DISCOVER_PLACEHOLDER,
};

const CARD_PLACEHOLDERS: AdPlaceholderVisual[] = [
    DISCOVER_PLACEHOLDER,
    SELL_PLACEHOLDER,
    AUCTION_PLACEHOLDER,
];

export function getInlineAdPlaceholder(section: AdPlacementSection): AdPlaceholderVisual {
    return INLINE_PLACEHOLDERS[section];
}

export function getCardAdPlaceholders(): AdPlaceholderVisual[] {
    return CARD_PLACEHOLDERS;
}
