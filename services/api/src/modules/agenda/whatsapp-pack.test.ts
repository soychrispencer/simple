import { describe, expect, it, vi } from 'vitest';

vi.mock('../../db/index.js', () => ({ db: {} }));

import { createWhatsappPackReference, parseWhatsappPackReference } from './whatsapp-pack.js';

describe('referencia de la recarga de WhatsApp', () => {
    const profileId = '2957c884-da2b-4f7b-b5c3-fd8b30c61e8b';

    it('recupera el perfil que compró', () => {
        expect(parseWhatsappPackReference(createWhatsappPackReference(profileId))).toBe(profileId);
    });

    it('ignora las referencias de otras compras', () => {
        expect(parseWhatsappPackReference(profileId)).toBeNull();
        expect(parseWhatsappPackReference(`wa-pack:${profileId}`)).toBeNull();
        expect(parseWhatsappPackReference('wa-pack:x:y')).toBeNull();
        expect(parseWhatsappPackReference(null)).toBeNull();
    });
});
