declare global {
    interface Window {
        fbq?: (...args: unknown[]) => void;
    }
}

const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim() ?? '';

export function isMetaPixelEnabled(): boolean {
    return PIXEL_ID.length > 0;
}

export function getMetaPixelId(): string {
    return PIXEL_ID;
}
