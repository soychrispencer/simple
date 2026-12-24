/** Platform core: verticals activate capabilities; core never hardcodes app names in new publish logic. */

export type PlatformCapability =
    | 'publications'
    | 'crm'
    | 'messages'
    | 'valuation'
    | 'boost'
    | 'calendar'
    | 'booking'
    | 'payments'
    | 'availability'
    | 'portal'
    | 'menu'
    | 'orders'
    | 'pos'
    | 'kitchen'
    | 'tables'
    | 'delivery';

/** Tipo de publicación (UI: “¿Qué quieres publicar?”). */
export type PublishType = 'sale' | 'rent' | 'auction' | 'project' | 'service' | 'product';

export type VerticalId = 'autos' | 'propiedades' | 'agenda' | 'serenatas' | 'resto';

export type VerticalConfig = {
    id: VerticalId;
    name: string;
    publishTypes: readonly PublishType[];
    capabilities: readonly PlatformCapability[];
};

export const VERTICAL_CONFIGS: Record<'autos' | 'propiedades', VerticalConfig> = {
    autos: {
        id: 'autos',
        name: 'SimpleAutos',
        publishTypes: ['sale', 'rent', 'auction', 'service', 'product'],
        capabilities: ['publications', 'crm', 'messages', 'valuation', 'boost'],
    },
    propiedades: {
        id: 'propiedades',
        name: 'SimplePropiedades',
        publishTypes: ['sale', 'rent', 'project', 'service', 'product'],
        capabilities: ['publications', 'crm', 'messages', 'valuation', 'boost'],
    },
};

export function getVerticalConfig(verticalId: 'autos' | 'propiedades'): VerticalConfig {
    return VERTICAL_CONFIGS[verticalId];
}

export function isCatalogPublishType(type: PublishType): boolean {
    return type === 'service' || type === 'product';
}
