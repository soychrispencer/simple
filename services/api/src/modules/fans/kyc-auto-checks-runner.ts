import { and, eq, inArray, isNotNull, ne } from 'drizzle-orm';
import type { DrizzleDb } from '../../db/index.js';
import { fansCreatorVerifications, fansVaultItems } from '../../db/schema/fans.js';
import { resolveFansBlobStore } from './adapters/fans-blob-store.js';
import { runKycAutoChecks, type KycAutoChecks } from './kyc-auto-checks.js';
import { parseKycDocumentRefs } from './service.js';

// Un análisis a la vez: OCR y caras usan bastante CPU y no deben frenar la API.
let queue: Promise<unknown> = Promise.resolve();

export function enqueueKycAutoChecks(db: DrizzleDb, verificationId: string): Promise<KycAutoChecks | null> {
    const job = queue.then(() => runAndStoreKycAutoChecks(db, verificationId));
    queue = job.catch(() => undefined);
    return job;
}

export async function runAndStoreKycAutoChecks(db: DrizzleDb, verificationId: string): Promise<KycAutoChecks | null> {
    const [verification] = await db
        .select()
        .from(fansCreatorVerifications)
        .where(eq(fansCreatorVerifications.id, verificationId))
        .limit(1);
    if (!verification) return null;

    const refs = parseKycDocumentRefs(verification.documentHash);
    if (!refs.documentFrontVaultId || !refs.selfieVaultId) return null;

    const items = await db
        .select({ id: fansVaultItems.id, storageKey: fansVaultItems.storageKey })
        .from(fansVaultItems)
        .where(inArray(fansVaultItems.id, [refs.documentFrontVaultId, refs.selfieVaultId]));
    const keyFor = (id: string) => items.find((i) => i.id === id)?.storageKey ?? null;
    const docKey = keyFor(refs.documentFrontVaultId);
    const selfieKey = keyFor(refs.selfieVaultId);
    if (!docKey || !selfieKey) return null;

    const store = resolveFansBlobStore();
    const [documentImage, selfieImage] = await Promise.all([store.get(docKey), store.get(selfieKey)]);
    if (!documentImage || !selfieImage) return null;

    const others = await db
        .select({ autoChecksJson: fansCreatorVerifications.autoChecksJson })
        .from(fansCreatorVerifications)
        .where(and(
            ne(fansCreatorVerifications.profileId, verification.profileId),
            isNotNull(fansCreatorVerifications.autoChecksJson),
        ));
    const otherProfileHashes = others.flatMap((o) => {
        const hashes = (o.autoChecksJson as KycAutoChecks | null)?.hashes;
        return [hashes?.document, hashes?.selfie].filter((h): h is string => Boolean(h));
    });

    const result = await runKycAutoChecks({
        declaredBirthDate: verification.birthDate,
        documentImage,
        selfieImage,
        otherProfileHashes,
    });

    await db
        .update(fansCreatorVerifications)
        .set({ autoChecksJson: result })
        .where(eq(fansCreatorVerifications.id, verificationId));
    return result;
}
