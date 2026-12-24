import type { AdPlacementSection } from '@/lib/advertising';

export type AdPlaceholderVisual = {
    imageUrl: string;
    label: string;
};

const HOME_PLACEHOLDER: AdPlaceholderVisual = {
    imageUrl: '/hero/home.jpg',
    label: 'Espacio publicitario',
};

const RENT_PLACEHOLDER: AdPlaceholderVisual = {
    imageUrl: '/hero/rent.jpg',
    label: 'Espacio publicitario',
};

const PROJECTS_PLACEHOLDER: AdPlaceholderVisual = {
    imageUrl: '/hero/projects.jpg',
    label: 'Espacio publicitario',
};

const INLINE_PLACEHOLDERS: Record<AdPlacementSection, AdPlaceholderVisual> = {
    home: HOME_PLACEHOLDER,
    ventas: HOME_PLACEHOLDER,
    arriendos: RENT_PLACEHOLDER,
    subastas: HOME_PLACEHOLDER,
    proyectos: PROJECTS_PLACEHOLDER,
    mariachis: HOME_PLACEHOLDER,
    professionals: HOME_PLACEHOLDER,
};

const CARD_PLACEHOLDERS: AdPlaceholderVisual[] = [
    HOME_PLACEHOLDER,
    RENT_PLACEHOLDER,
    PROJECTS_PLACEHOLDER,
];

export function getInlineAdPlaceholder(section: AdPlacementSection): AdPlaceholderVisual {
    return INLINE_PLACEHOLDERS[section];
}

export function getCardAdPlaceholders(): AdPlaceholderVisual[] {
    return CARD_PLACEHOLDERS;
}
