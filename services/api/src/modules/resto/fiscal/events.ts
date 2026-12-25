import { z } from 'zod';
import { defineEvent } from '../../platform/domain/events.js';

/** Ver docs/SIMPLERESTO_DOMAIN.md §4. El agregado es el documento; `paymentId`, el cobro que respalda. */
const base = { paymentId: z.string(), kind: z.enum(['receipt', 'credit_note']) };

export const fiscalDocumentIssuedV1 = defineEvent('fiscal_document.issued', 1, 'fiscal_document', z.object({
    ...base,
    dteType: z.number().int(),
    folio: z.number().int().positive(),
    totalMinor: z.number().int().positive(),
    testMode: z.boolean(),
}));

/** No se pudo emitir o el SII lo rechazó: alguien tiene que mirarlo. */
export const fiscalDocumentFailedV1 = defineEvent('fiscal_document.failed', 1, 'fiscal_document', z.object({ ...base, reason: z.string() }));
