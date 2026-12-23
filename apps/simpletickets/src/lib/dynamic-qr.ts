import QRCode from 'qrcode';

const STEP_SECONDS = 20;

/** Mismo cálculo que la API: el código cambia cada 20 segundos y no necesita conexión. */
export async function buildDynamicPayload(code: string, dynamicKey: string, at = Date.now()): Promise<string> {
    const step = Math.floor(at / 1000 / STEP_SECONDS);
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', encoder.encode(dynamicKey), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(`${code}:${step}`)));
    const hex = Array.from(mac.slice(0, 8), (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `ST2.${code}.${step}.${hex}`;
}

export const msToNextStep = (at = Date.now()) => STEP_SECONDS * 1000 - (at % (STEP_SECONDS * 1000));

export const qrDataUrl = (payload: string) => QRCode.toDataURL(payload, { errorCorrectionLevel: 'M', margin: 1, width: 360 });
