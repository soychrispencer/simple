import type { FansContentLane, FansCreatorKind } from '../pricing.js';
import type { FansIdentityKycPort } from '../ports.js';

const DECEPTIVE_AI_PATTERNS = [
    /\b100%\s*real\b/i,
    /\bno\s+soy\s+(una\s+)?ia\b/i,
    /\bpersona\s+real\b/i,
    /\bde\s+carne\s+y\s+hueso\b/i,
    /\bencuentros?\s+presenciales?\b/i,
    /\bcitas?\s+en\s+persona\b/i,
    /\benv[ií]o\s+de\s+ropa\s+usada\b/i,
];

export class LocalMockKycAdapter implements FansIdentityKycPort {
    validateProfileDisclosure(input: {
        creatorKind: FansCreatorKind;
        bio?: string | null;
        headline?: string | null;
        caption?: string | null;
    }): { ok: true } | { ok: false; reason: string } {
        if (input.creatorKind === 'human_verified') {
            return { ok: true };
        }
        const combined = [input.bio ?? '', input.headline ?? '', input.caption ?? ''].join(' ').trim();
        for (const pattern of DECEPTIVE_AI_PATTERNS) {
            if (pattern.test(combined)) {
                return {
                    ok: false,
                    reason: 'Regla antifraude: un Perfil IA no puede afirmar ser una persona física ni ofrecer encuentros presenciales.',
                };
            }
        }
        return { ok: true };
    }

    evaluateInitialModeration(input: {
        contentLane: FansContentLane;
        hasPendingCollaborators: boolean;
    }): 'published' | 'in_review' | 'pending_consent' {
        if (input.hasPendingCollaborators) return 'pending_consent';
        if (input.contentLane === 'adult_verified') return 'in_review';
        return 'published';
    }
}
