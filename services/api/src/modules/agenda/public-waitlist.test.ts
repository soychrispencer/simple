import { describe, expect, it } from 'vitest';
import { publicWaitlistSchema, samePhone } from './public-waitlist.js';

describe('lista de espera pública', () => {
    it('pide nombre y un teléfono con al menos 8 dígitos', () => {
        expect(publicWaitlistSchema.safeParse({ clientName: 'Ana Pérez', clientPhone: '+56 9 1234 5678' }).success).toBe(true);
        expect(publicWaitlistSchema.safeParse({ clientName: 'Ana', clientPhone: '1234' }).success).toBe(false);
        expect(publicWaitlistSchema.safeParse({ clientName: ' ', clientPhone: '912345678' }).success).toBe(false);
    });
    it('reconoce el mismo número escrito de otra forma', () => {
        expect(samePhone('+56 9 1234 5678', '912345678')).toBe(true);
        expect(samePhone('912345679', '912345678')).toBe(false);
    });
});
