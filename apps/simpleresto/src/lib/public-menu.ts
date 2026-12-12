/** Menú público de un local, tal como lo entrega `GET /api/resto/v1/public/menus/:slug`. */
export type PublicModifierGroup = {
    id: string;
    name: string;
    minSelect: number;
    maxSelect: number;
    options: Array<{ id: string; name: string; priceDeltaMinor: number }>;
};

export type PublicMenuProduct = {
    id: string;
    name: string;
    description: string | null;
    imageUrl: string | null;
    price: { amountMinor: number; currency: string };
    available: boolean;
    modifierGroups: PublicModifierGroup[];
};

export type PublicMenu = {
    location: {
        slug: string;
        name: string;
        businessName: string;
        businessType: string;
        addressLine: string | null;
        phone: string | null;
        currency: string;
        timezone: string;
        pricesIncludeTax: boolean;
    };
    categories: Array<{ id: string | null; name: string; products: PublicMenuProduct[] }>;
};

const API_BASE = (process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');

/** null = el menú no existe o no está publicado (la página responde 404). */
export async function fetchPublicMenu(slug: string): Promise<PublicMenu | null> {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(slug) || slug.length > 60) return null;
    const response = await fetch(`${API_BASE}/api/resto/v1/public/menus/${encodeURIComponent(slug.toLowerCase())}`, {
        headers: { 'X-Simple-App': 'simpleresto' },
        next: { revalidate: 30, tags: [`resto-menu:${slug.toLowerCase()}`] },
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`No se pudo cargar el menú (${response.status}).`);
    const body = await response.json() as { ok: boolean; data: PublicMenu };
    return body.data;
}
