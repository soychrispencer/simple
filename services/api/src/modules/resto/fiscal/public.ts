import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { restoFiscalDocuments, restoLocations, restoPaymentOrders } from '../../../db/schema/resto.js';
import { ensureEmailLogoCache } from '../../../lib/email-brand-logo.js';
import { getEmailBrandProfile } from '../../../lib/email-brand.js';
import { buildActionEmailPackage, buildActionEmailText, escapeHtml } from '../../../lib/email-template.js';
import { getMercadoPagoOperatorAppOrigin } from '../../mercadopago/operator-oauth.js';
import type { OpenFacturaGateway } from '../../openfactura/client.js';
import { DomainError } from '../../platform/domain/errors.js';
import type { RestoLocationRow } from '../tenant/service.js';
import { getFiscalAccount } from './account.js';
import type { FiscalDocumentRow } from './documents.js';

export type PublicReceiptDto = {
    kind: 'receipt' | 'credit_note';
    folio: number;
    issuedOn: string;
    totalMinor: number;
    netMinor: number;
    taxMinor: number;
    exemptMinor: number;
    currency: string;
    /** Emitido en el ambiente de prueba: no tiene validez. */
    testMode: boolean;
    location: { name: string; slug: string };
};

async function loadPublic(db: any, token: string): Promise<{ document: FiscalDocumentRow; location: RestoLocationRow }> {
    const [row] = await db.select({ document: restoFiscalDocuments, location: restoLocations }).from(restoFiscalDocuments)
        .innerJoin(restoLocations, eq(restoLocations.id, restoFiscalDocuments.locationId))
        .where(and(eq(restoFiscalDocuments.publicToken, token), isNotNull(restoFiscalDocuments.folio))).limit(1);
    if (!row) throw new DomainError('not_found', 'No encontramos esta boleta.');
    return row;
}

export async function getPublicReceipt(db: any, token: string): Promise<PublicReceiptDto> {
    const { document, location } = await loadPublic(db, token);
    return {
        kind: document.kind,
        folio: document.folio as number,
        issuedOn: document.issuedOn,
        totalMinor: document.totalMinor,
        netMinor: document.netMinor,
        taxMinor: document.taxMinor,
        exemptMinor: document.exemptMinor,
        currency: location.currency,
        testMode: document.testMode,
        location: { name: location.name, slug: location.slug },
    };
}

export async function getReceiptPdf(db: any, gateway: OpenFacturaGateway, token: string): Promise<{ pdf: Buffer; folio: number }> {
    const { document } = await loadPublic(db, token);
    const account = await getFiscalAccount(db, document.accountId);
    if (!account || account.testMode !== document.testMode) throw new DomainError('precondition_failed', 'El PDF no está disponible. Pídelo en el local.');
    try {
        return { pdf: await gateway.getPdf(account, document.providerToken as string), folio: document.folio as number };
    } catch (error) {
        console.warn('[resto] no se pudo leer el PDF de una boleta', document.id, error);
        throw new DomainError('conflict', 'No pudimos traer el PDF. Inténtalo de nuevo en un momento.');
    }
}

/** Boletas de los cobros de un pedido, para que el cliente las vea en su seguimiento. */
export async function receiptsOfOrder(db: any, orderId: string): Promise<Array<{ token: string; folio: number; kind: 'receipt' | 'credit_note' }>> {
    const rows: FiscalDocumentRow[] = await db.select({ document: restoFiscalDocuments }).from(restoFiscalDocuments)
        .innerJoin(restoPaymentOrders, eq(restoPaymentOrders.paymentId, restoFiscalDocuments.paymentId))
        .where(and(eq(restoPaymentOrders.orderId, orderId), inArray(restoFiscalDocuments.status, ['issued', 'accepted'])))
        .then((found: Array<{ document: FiscalDocumentRow }>) => found.map(({ document }) => document));
    return rows.map((row) => ({ token: row.publicToken, folio: row.folio as number, kind: row.kind }));
}

/** `fromName`: el local firma el correo en vez de SimpleResto. */
export type SendReceiptMail = (mail: { fromName?: string; to: string; subject: string; text: string; html: string; attachments?: unknown[]; headers?: Record<string, string> }) => Promise<void>;

export async function emailReceipt(db: any, send: SendReceiptMail, location: RestoLocationRow, paymentId: string, email: string): Promise<void> {
    const [document]: FiscalDocumentRow[] = await db.select().from(restoFiscalDocuments)
        .where(and(eq(restoFiscalDocuments.paymentId, paymentId), eq(restoFiscalDocuments.locationId, location.id), eq(restoFiscalDocuments.kind, 'receipt'), isNotNull(restoFiscalDocuments.folio))).limit(1);
    if (!document) throw new DomainError('conflict', 'La boleta aún no está lista para enviarse.');
    const origin = getMercadoPagoOperatorAppOrigin('resto').replace(/\/$/, '');
    const brand = getEmailBrandProfile('https://simpleresto.app');
    await ensureEmailLogoCache();
    const headline = `Tu boleta de ${location.name}`;
    const body = `Boleta electrónica N.º ${document.folio} por $${document.totalMinor.toLocaleString('es-CL')}.${document.testMode ? ' Es un documento de prueba, sin validez tributaria.' : ''}`;
    const actionUrl = `${origin}/${location.slug}/boleta/${document.publicToken}`;
    const footnote = `La envió ${location.name} con SimpleResto.`;
    const mail = buildActionEmailPackage({
        brand, preheader: body, eyebrow: 'Boleta electrónica', headline, bodyHtml: `<p style="margin:0 0 12px 0;">${escapeHtml(body)}</p>`, buttonLabel: 'Ver boleta', actionUrl, footnote,
    });
    try {
        await send({
            to: email,
            subject: headline,
            html: mail.html,
            text: buildActionEmailText({ appName: brand.appName, headline, body, buttonLabel: 'Ver boleta', actionUrl, footnote, supportEmail: brand.supportEmail }),
            attachments: mail.attachments,
        });
    } catch (error) {
        console.error('[resto] no se pudo enviar una boleta por correo', error);
        throw new DomainError('conflict', 'No pudimos enviar el correo. Inténtalo de nuevo.');
    }
}
