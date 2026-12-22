import type { TicketCheckinInput, TicketCheckinResult, TicketCheckinView, TicketOfflineManifest } from '@simple/types';
import { buildDynamicPayload } from './dynamic-qr';

/** Copia de la lista y cola de ingresos en este teléfono, para seguir controlando sin conexión. */
export type QueuedCheckin = { eventId: string; label: string; payload: TicketCheckinInput };

const DB_NAME = 'simpletickets-puerta';

function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        const open = indexedDB.open(DB_NAME, 1);
        open.onupgradeneeded = () => open.result.createObjectStore('kv');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction('kv', mode);
            const request = run(tx.objectStore('kv'));
            // Se confirma cuando quedó guardado en disco, no antes.
            tx.oncomplete = () => { db.close(); resolve(request.result); };
            tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
        };
    });
}

export const loadManifest = (eventId: string) => withStore<TicketOfflineManifest | undefined>('readonly', (s) => s.get(`lista:${eventId}`));
export const storeManifest = (manifest: TicketOfflineManifest) => withStore('readwrite', (s) => s.put(manifest, `lista:${manifest.eventId}`));
export const deleteManifest = (eventId: string) => withStore('readwrite', (s) => s.delete(`lista:${eventId}`));
export const loadQueue = async () => (await withStore<QueuedCheckin[] | undefined>('readonly', (s) => s.get('cola'))) ?? [];
export const storeQueue = (queue: QueuedCheckin[]) => withStore('readwrite', (s) => s.put(queue, 'cola'));

const STEP_MS = 20_000;

async function sha256(text: string): Promise<string> {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
    return Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('');
}

type Entry = TicketOfflineManifest['tickets'][number];

/** Mismas reglas que el servidor: el código escrito no vale si lo lee la cámara, y el QR que cambia debe ser reciente. */
async function findEntry(manifest: TicketOfflineManifest, qr: string, camera: boolean, at: number): Promise<Entry | undefined> {
    const value = qr.trim();
    const dynamic = /^ST2\.(ST-[A-Z0-9]{6,20})\.(\d{1,12})\.([a-f0-9]{16})$/i.exec(value);
    if (dynamic) {
        const entry = manifest.tickets.find((t) => t.code === dynamic[1]!.toUpperCase());
        const step = Number(dynamic[2]);
        if (!entry?.dynamicKey || Math.abs(Math.floor(at / STEP_MS) - step) > 2) return undefined;
        const expected = await buildDynamicPayload(entry.code, entry.dynamicKey, step * STEP_MS);
        return expected.toLowerCase() === value.toLowerCase() ? entry : undefined;
    }
    if (/^ST-[A-Z0-9]{6,20}$/i.test(value)) return camera ? undefined : manifest.tickets.find((t) => t.code === value.toUpperCase());
    const hash = await sha256(value.startsWith('ST1.') ? value.slice(4).trim() : value);
    return manifest.tickets.find((t) => t.tokenHash === hash);
}

/** Decide con la copia local y la deja actualizada. */
export async function checkOffline(manifest: TicketOfflineManifest, input: { qrPayload: string; camera: boolean; direction: 'in' | 'out'; idempotencyKey: string; at: number }): Promise<TicketCheckinView> {
    const entry = await findEntry(manifest, input.qrPayload, input.camera, input.at);
    const decide = (): TicketCheckinResult => {
        if (!entry) return 'invalid';
        if (entry.status === 'void') return 'void';
        if (input.direction === 'out') {
            if (entry.status !== 'used' || !entry.inside) return 'not_inside';
            entry.inside = false;
            return 'checked_out';
        }
        if (entry.status === 'used') {
            if (entry.inside || !manifest.allowReentry) return 'already_used';
            entry.inside = true;
            return 'readmitted';
        }
        entry.status = 'used';
        entry.inside = true;
        return 'admitted';
    };
    const result = decide();
    return { result, idempotencyKey: input.idempotencyKey, ticket: entry ? { attendeeName: entry.name, ticketTypeName: entry.typeName, code: entry.code, seatLabel: entry.seatLabel } : null };
}

export const isMovement = (result: TicketCheckinResult) => result === 'admitted' || result === 'readmitted' || result === 'checked_out';
