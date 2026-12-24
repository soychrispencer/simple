import { logger } from '@simple/logger';
/**
 * Ayudas automáticas para revisar verificaciones de creadores (sin proveedor externo).
 *
 * No aprueban ni rechazan nada: entregan señales al revisor humano.
 * - Lectura del documento (OCR con Tesseract): busca la fecha de nacimiento declarada.
 * - Comparación de caras (Human, modelos abiertos): selfie vs foto del documento.
 * - Señal de foto de pantalla o impresa (antispoof de Human): orientativa.
 * - Huella de imagen (dHash): detecta fotos reutilizadas en otros perfiles.
 *
 * Límite conocido: no detecta documentos falsificados ni deepfakes elaborados.
 * Cuando haya ingresos, reemplazar por un proveedor especializado.
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';


export type KycDateCheck = {
    status: 'match' | 'not_found' | 'no_text' | 'error';
    declared: string;
    foundDates: string[];
    /** true si alguna fecha leída coincide con la declarada pero indica menor de 18. */
    declaredIsMinor: boolean;
};

export type KycFaceCheck = {
    status: 'same_person' | 'unsure' | 'different' | 'no_face_document' | 'no_face_selfie' | 'error';
    similarity: number | null;
    /** 0–1: probabilidad de que la selfie sea una persona real y no una foto de pantalla/impresa. */
    selfieRealScore: number | null;
    selfieFaces: number;
};

export type KycDuplicateCheck = {
    sameImageForBoth: boolean;
    reusedInOtherProfiles: number;
};

export type KycAutoChecks = {
    version: 1;
    ranAt: string;
    date: KycDateCheck;
    face: KycFaceCheck;
    duplicates: KycDuplicateCheck;
    hashes: { document: string | null; selfie: string | null };
    /** Resumen para el revisor: 'ok' | 'review' | 'alert'. */
    overall: 'ok' | 'review' | 'alert';
};

// ─── Fechas ────────────────────────────────────────────────────────────────

const MONTHS: Record<string, number> = {
    ene: 1, enero: 1, jan: 1, january: 1, janeiro: 1,
    feb: 2, febrero: 2, february: 2, fev: 2, fevereiro: 2,
    mar: 3, marzo: 3, march: 3, marco: 3,
    abr: 4, abril: 4, apr: 4, april: 4,
    may: 5, mayo: 5, mai: 5, maio: 5,
    jun: 6, junio: 6, june: 6, junho: 6,
    jul: 7, julio: 7, july: 7, julho: 7,
    ago: 8, agosto: 8, aug: 8, august: 8,
    sep: 9, set: 9, sept: 9, septiembre: 9, setiembre: 9, september: 9, setembro: 9,
    oct: 10, octubre: 10, october: 10, out: 10, outubro: 10,
    nov: 11, noviembre: 11, november: 11, novembro: 11,
    dic: 12, diciembre: 12, dec: 12, december: 12, dez: 12, dezembro: 12,
};

function isoDate(y: number, m: number, d: number): string | null {
    if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCMonth() !== m - 1) return null;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Extrae fechas de un texto OCR en formatos comunes de documentos latinoamericanos. */
export function extractDatesFromText(raw: string): string[] {
    const text = raw
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        // Confusiones típicas del OCR dentro de números.
        .replace(/(?<=\d)o|o(?=\d)/g, '0')
        .replace(/(?<=\d)[l|i](?=\d)/g, '1');
    const found = new Set<string>();

    // 31/12/1990 · 31-12-1990 · 31.12.1990 · 31 12 1990
    for (const m of text.matchAll(/\b(\d{1,2})\s?[./\- ]\s?(\d{1,2})\s?[./\- ]\s?(\d{4})\b/g)) {
        const iso = isoDate(Number(m[3]), Number(m[2]), Number(m[1]));
        if (iso) found.add(iso);
    }
    // 1990-12-31 · 1990/12/31
    for (const m of text.matchAll(/\b(\d{4})[./-](\d{1,2})[./-](\d{1,2})\b/g)) {
        const iso = isoDate(Number(m[1]), Number(m[2]), Number(m[3]));
        if (iso) found.add(iso);
    }
    // 31 DIC 1990 · 31 de diciembre de 1990 · 31 DIC/DEC 1990
    for (const m of text.matchAll(/\b(\d{1,2})\s*(?:de\s+)?([a-z]{3,10})(?:\s*\/\s*[a-z]{3,10})?\.?\s*(?:de\s+)?(\d{4})\b/g)) {
        const month = MONTHS[m[2]];
        if (!month) continue;
        const iso = isoDate(Number(m[3]), month, Number(m[1]));
        if (iso) found.add(iso);
    }
    return [...found].sort();
}

function ageAt(isoBirth: string, now = new Date()): number {
    const [y, m, d] = isoBirth.split('-').map(Number);
    let age = now.getUTCFullYear() - y;
    if (now.getUTCMonth() + 1 < m || (now.getUTCMonth() + 1 === m && now.getUTCDate() < d)) age -= 1;
    return age;
}

export function evaluateDeclaredBirthDate(declared: string, ocrText: string): KycDateCheck {
    const foundDates = extractDatesFromText(ocrText);
    const meaningful = ocrText.replace(/[^a-z0-9]/gi, '').length;
    if (meaningful < 15) {
        return { status: 'no_text', declared, foundDates, declaredIsMinor: false };
    }
    const match = foundDates.includes(declared);
    return {
        status: match ? 'match' : 'not_found',
        declared,
        foundDates,
        declaredIsMinor: match && ageAt(declared) < 18,
    };
}

// ─── OCR ───────────────────────────────────────────────────────────────────

let ocrWorkerPromise: Promise<import('tesseract.js').Worker> | null = null;

async function getOcrWorker() {
    if (!ocrWorkerPromise) {
        ocrWorkerPromise = (async () => {
            const { createWorker } = await import('tesseract.js');
            const spaPkg = path.dirname(require.resolve('@tesseract.js-data/spa/package.json'));
            // Datos de idioma locales: no se descarga nada en tiempo de ejecución.
            return createWorker('spa', 1, {
                langPath: path.join(spaPkg, '4.0.0_best_int'),
                cacheMethod: 'none',
                gzip: true,
            });
        })().catch((err) => {
            ocrWorkerPromise = null;
            throw err;
        });
    }
    return ocrWorkerPromise;
}

export async function readDocumentText(image: Buffer): Promise<string> {
    // Dos lecturas: una con contraste reforzado y otra casi original. Agrandar fotos chicas
    // emborrona el texto, así que solo se reducen las muy grandes. Se unen ambos textos.
    const base = sharp(image).rotate().resize({ width: 2400, withoutEnlargement: true });
    const variants = await Promise.all([
        base.clone().grayscale().normalize().png().toBuffer(),
        base.clone().grayscale().png().toBuffer(),
    ]);
    const worker = await getOcrWorker();
    const texts: string[] = [];
    for (const v of variants) {
        const { data } = await worker.recognize(v);
        texts.push(data.text ?? '');
    }
    return texts.join('\n');
}

// ─── Caras ─────────────────────────────────────────────────────────────────

type HumanInstance = {
    load: () => Promise<void>;
    detect: (input: unknown) => Promise<{ face: Array<{ embedding?: number[]; box: [number, number, number, number]; real?: number; live?: number }> }>;
    match: { similarity: (a: number[], b: number[], opts?: Record<string, unknown>) => number };
    tf: { node?: unknown; tensor3d: (data: Uint8Array, shape: [number, number, number], dtype: string) => { dispose: () => void } };
};

let humanPromise: Promise<HumanInstance> | null = null;
let fileFetchInstalled = false;

/**
 * La versión WASM de Human carga los modelos con fetch(), que en Node no admite file://.
 * Solo atendemos file:// leyendo del disco; todo lo demás sigue al fetch original.
 */
function installFileFetch() {
    if (fileFetchInstalled) return;
    fileFetchInstalled = true;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (url.startsWith('file://')) {
            const { readFile } = await import('node:fs/promises');
            const { fileURLToPath } = await import('node:url');
            const body = await readFile(fileURLToPath(url));
            const type = url.endsWith('.json') ? 'application/json' : 'application/octet-stream';
            return new Response(body, { status: 200, headers: { 'content-type': type } });
        }
        return originalFetch(input, init);
    }) as typeof fetch;
}

async function getHuman(): Promise<HumanInstance> {
    if (!humanPromise) {
        humanPromise = (async () => {
            const humanPkg = path.resolve(path.dirname(require.resolve('@vladmandic/human')), '..');
            const wasmDist = path.dirname(require.resolve('@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm.wasm'));
            installFileFetch();
            const mod = require(path.join(humanPkg, 'dist', 'human.node-wasm.js'));
            const Human = mod.Human ?? mod.default ?? mod;
            const human: HumanInstance = new Human({
                backend: 'wasm',
                wasmPath: `${wasmDist}${path.sep}`,
                modelBasePath: `${pathToFileURL(path.join(humanPkg, 'models')).href}/`,
                debug: false,
                async: true,
                cacheSensitivity: 0,
                face: {
                    enabled: true,
                    detector: { enabled: true, rotation: true, maxDetected: 4, minConfidence: 0.3, return: false },
                    mesh: { enabled: true },
                    iris: { enabled: false },
                    description: { enabled: true },
                    emotion: { enabled: false },
                    antispoof: { enabled: true },
                    liveness: { enabled: true },
                },
                body: { enabled: false },
                hand: { enabled: false },
                object: { enabled: false },
                gesture: { enabled: false },
                segmentation: { enabled: false },
            });
            await human.load();
            return human;
        })().catch((err) => {
            humanPromise = null;
            throw err;
        });
    }
    return humanPromise;
}

const MIN_FACE_PX = 56;

async function detectFaces(human: HumanInstance, image: Buffer) {
    const { data, info } = await sharp(image)
        .rotate()
        .resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true })
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    const tensor = human.tf.tensor3d(new Uint8Array(data), [info.height, info.width, 3], 'int32');
    try {
        const res = await human.detect(tensor);
        // Más grande primero: en la selfie, la cara grande es la persona; la chica, la del documento.
        return [...res.face]
            .filter((f) => Array.isArray(f.embedding) && f.embedding.length > 0)
            // Caras muy chicas (fondo, poca resolución) dan comparaciones poco fiables.
            .filter((f) => Math.min(f.box[2], f.box[3]) >= MIN_FACE_PX)
            .sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3]);
    } finally {
        tensor.dispose();
    }
}

/** Umbrales para el modelo faceres de Human (similitud 0–1). */
const SAME_PERSON_MIN = 0.7;
const UNSURE_MIN = 0.5;

export async function compareFaces(documentImage: Buffer, selfieImage: Buffer): Promise<KycFaceCheck> {
    const human = await getHuman();
    const [docFaces, selfieFaces] = await Promise.all([
        detectFaces(human, documentImage),
        detectFaces(human, selfieImage),
    ]);
    const realScore = selfieFaces[0]?.real ?? null;
    if (docFaces.length === 0) {
        return { status: 'no_face_document', similarity: null, selfieRealScore: realScore, selfieFaces: selfieFaces.length };
    }
    if (selfieFaces.length === 0) {
        return { status: 'no_face_selfie', similarity: null, selfieRealScore: null, selfieFaces: 0 };
    }
    // La persona de la selfie (cara más grande) contra la foto del documento.
    const similarity = human.match.similarity(docFaces[0].embedding!, selfieFaces[0].embedding!);
    const rounded = Math.round(similarity * 100) / 100;
    return {
        status: rounded >= SAME_PERSON_MIN ? 'same_person' : rounded >= UNSURE_MIN ? 'unsure' : 'different',
        similarity: rounded,
        selfieRealScore: realScore === null ? null : Math.round(realScore * 100) / 100,
        selfieFaces: selfieFaces.length,
    };
}

// ─── Huella de imagen ──────────────────────────────────────────────────────

/** dHash de 64 bits en hexadecimal: imágenes casi iguales dan huellas casi iguales. */
export async function imageFingerprint(image: Buffer): Promise<string> {
    const { data } = await sharp(image).rotate().grayscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
    let bits = '';
    for (let y = 0; y < 8; y += 1) {
        for (let x = 0; x < 8; x += 1) {
            bits += data[y * 9 + x] > data[y * 9 + x + 1] ? '1' : '0';
        }
    }
    return BigInt(`0b${bits}`).toString(16).padStart(16, '0');
}

export function fingerprintDistance(a: string, b: string): number {
    let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
    let count = 0;
    while (x > 0n) {
        count += Number(x & 1n);
        x >>= 1n;
    }
    return count;
}

const NEAR_DUPLICATE_MAX_DISTANCE = 6;

export function isNearDuplicate(a: string | null, b: string | null): boolean {
    if (!a || !b) return false;
    return fingerprintDistance(a, b) <= NEAR_DUPLICATE_MAX_DISTANCE;
}

// ─── Orquestación ──────────────────────────────────────────────────────────

export function summarizeChecks(input: Pick<KycAutoChecks, 'date' | 'face' | 'duplicates'>): KycAutoChecks['overall'] {
    const { date, face, duplicates } = input;
    if (
        date.declaredIsMinor
        || face.status === 'different'
        || duplicates.sameImageForBoth
        || duplicates.reusedInOtherProfiles > 0
    ) {
        return 'alert';
    }
    if (date.status === 'match' && face.status === 'same_person' && (face.selfieRealScore ?? 1) >= 0.5) {
        return 'ok';
    }
    return 'review';
}

export async function runKycAutoChecks(input: {
    declaredBirthDate: string;
    documentImage: Buffer;
    selfieImage: Buffer;
    /** Huellas de verificaciones de OTROS perfiles, para detectar fotos reutilizadas. */
    otherProfileHashes: string[];
}): Promise<KycAutoChecks> {
    const [docHash, selfieHash] = await Promise.all([
        imageFingerprint(input.documentImage).catch(() => null),
        imageFingerprint(input.selfieImage).catch(() => null),
    ]);

    const date = await readDocumentText(input.documentImage)
        .then((text) => evaluateDeclaredBirthDate(input.declaredBirthDate, text))
        .catch((err): KycDateCheck => {
            logger.error('[kyc-auto] OCR falló', err);
            return { status: 'error', declared: input.declaredBirthDate, foundDates: [], declaredIsMinor: false };
        });

    const face = await compareFaces(input.documentImage, input.selfieImage).catch((err): KycFaceCheck => {
        logger.error('[kyc-auto] comparación de caras falló', err);
        return { status: 'error', similarity: null, selfieRealScore: null, selfieFaces: 0 };
    });

    const duplicates: KycDuplicateCheck = {
        sameImageForBoth: isNearDuplicate(docHash, selfieHash),
        reusedInOtherProfiles: input.otherProfileHashes.filter((h) => isNearDuplicate(h, docHash) || isNearDuplicate(h, selfieHash)).length,
    };

    return {
        version: 1,
        ranAt: new Date().toISOString(),
        date,
        face,
        duplicates,
        hashes: { document: docHash, selfie: selfieHash },
        overall: summarizeChecks({ date, face, duplicates }),
    };
}
