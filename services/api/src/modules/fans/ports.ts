import type { FansContentLane, FansCreatorKind } from './pricing.js';

export interface FansMediaStoragePort {
    savePrivateAsset(input: {
        creatorProfileId: string;
        fileName: string;
        mimeType: string;
        mediaType: 'image' | 'video' | 'audio';
        purpose?: 'avatar' | 'cover' | 'default';
        buffer: Buffer;
        posterBuffer?: Buffer | null;
    }): Promise<{
        storageKey: string;
        previewKey: string | null;
        sizeBytes: number;
        mimeType?: string;
        durationSeconds: number | null;
        width: number | null;
        height: number | null;
    }>;
    readAssetStream(key: string): Promise<{ buffer: Buffer; sizeBytes: number } | null>;
    readAssetRange(key: string, range?: { start: number; end?: number }): Promise<{
        stream: ReadableStream<Uint8Array>;
        sizeBytes: number;
        start: number;
        end: number;
        chunkLength: number;
    } | null>;
    signMediaToken(input: {
        vaultItemId: string;
        viewerUserId: string | null;
        mode: 'full' | 'preview';
        ttlSeconds?: number;
    }): string;
    verifyMediaToken(token: string): {
        vaultItemId: string;
        viewerUserId: string | null;
        mode: 'full' | 'preview';
        exp: number;
    } | null;
}

export interface FansIdentityKycPort {
    validateProfileDisclosure(input: {
        creatorKind: FansCreatorKind;
        bio?: string | null;
        headline?: string | null;
        caption?: string | null;
    }): { ok: true } | { ok: false; reason: string };
    evaluateInitialModeration(input: {
        contentLane: FansContentLane;
        hasPendingCollaborators: boolean;
    }): 'published' | 'in_review' | 'pending_consent';
}
