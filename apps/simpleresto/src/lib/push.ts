import { restoPushApi, type RestoResult } from './resto-api';

export type PushState = 'unsupported' | 'unavailable' | 'denied' | 'off' | 'on';

const supported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function toBytes(base64: string): Uint8Array<ArrayBuffer> {
    const raw = atob((base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

export async function readPushState(): Promise<PushState> {
    if (!supported()) return 'unsupported';
    const key = await restoPushApi.key();
    if (!key.ok || !key.data.key) return 'unavailable';
    if (Notification.permission === 'denied') return 'denied';
    const registration = await navigator.serviceWorker.getRegistration('/');
    return await registration?.pushManager.getSubscription() ? 'on' : 'off';
}

/** Pide permiso y deja este dispositivo recibiendo los avisos del local. */
export async function enablePush(locationId: string): Promise<{ state: PushState; error?: string }> {
    if (!supported()) return { state: 'unsupported' };
    const key = await restoPushApi.key();
    if (!key.ok || !key.data.key) return { state: 'unavailable' };
    if (await Notification.requestPermission() !== 'granted') return { state: 'denied' };
    try {
        await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription()
            ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key.data.key) });
        const { keys } = subscription.toJSON();
        if (!keys?.p256dh || !keys.auth) throw new Error('sin claves');
        const saved: RestoResult<{ enabled: boolean }> = await restoPushApi.save(locationId, { endpoint: subscription.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } });
        return saved.ok ? { state: 'on' } : { state: 'off', error: saved.error.message };
    } catch {
        return { state: 'off', error: 'Este navegador no pudo activar los avisos. Prueba instalando SimpleResto en la pantalla de inicio.' };
    }
}

export async function disablePush(): Promise<PushState> {
    const registration = await navigator.serviceWorker.getRegistration('/');
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription) {
        await restoPushApi.remove(subscription.endpoint);
        await subscription.unsubscribe();
    }
    return 'off';
}
