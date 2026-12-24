import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

/** Redes que solo existen dentro del servidor o de su proveedor. */
const PRIVATE = new BlockList();
for (const [net, prefix] of [
    ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
    ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) PRIVATE.addSubnet(net, prefix, 'ipv4');
for (const [net, prefix] of [['::', 128], ['::1', 128], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) {
    PRIVATE.addSubnet(net, prefix, 'ipv6');
}

export function isPrivateAddress(address: string): boolean {
    const mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1];
    const ip = mapped ?? address;
    const family = isIP(ip);
    if (!family) return true;
    // Un IPv4 escrito en hexadecimal dentro de IPv6 (::ffff:7f00:1) nunca es un destino legítimo.
    if (/^::ffff:/i.test(ip)) return true;
    return PRIVATE.check(ip, family === 4 ? 'ipv4' : 'ipv6');
}

/**
 * Una dirección que escribe un usuario y a la que llamará el servidor: debe ser HTTPS y resolver
 * solo a redes públicas. Se revisa al guardar y de nuevo antes de cada envío, porque el DNS cambia.
 */
export async function isPublicHttpsUrl(
    raw: string,
    resolve: (host: string) => Promise<Array<{ address: string }>> = (host) => lookup(host, { all: true }),
): Promise<boolean> {
    let url: URL;
    try {
        url = new URL(raw);
    } catch {
        return false;
    }
    if (url.protocol !== 'https:' || url.username || url.password) return false;
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (isIP(host)) return !isPrivateAddress(host);
    try {
        const addresses = await resolve(host);
        return addresses.length > 0 && addresses.every(({ address }) => !isPrivateAddress(address));
    } catch {
        return false;
    }
}
