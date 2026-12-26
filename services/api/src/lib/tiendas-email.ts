import { logger } from '@simple/logger';
import { formatClp } from '@simple/utils';
import { isProduction } from '../env.js';
import { getEmailBrandProfile } from './email-brand.js';
import { ensureEmailLogoCache } from './email-brand-logo.js';
import { buildActionEmailPackage, buildActionEmailText, emailHighlightText, emailParagraphs, type EmailHighlight } from './email-template.js';
import { formatAuthFromAddress, getAuthMailerTransporter } from './auth-email.js';
import { resolveTiendasAppOrigin } from '../modules/tiendas/utils.js';

async function dispatchTiendasEmail(input: {
    to: string | null | undefined;
    subject: string;
    preheader: string;
    eyebrow: string;
    headline: string;
    bodyLines: string[];
    buttonLabel: string;
    actionPath: string;
    footnote?: string;
    highlight?: EmailHighlight;
}): Promise<'sent' | 'skipped'> {
    const recipient = (input.to ?? '').trim();
    if (!recipient || !recipient.includes('@')) return 'skipped';

    const origin = resolveTiendasAppOrigin();
    const actionUrl = `${origin}${input.actionPath.startsWith('/') ? '' : '/'}${input.actionPath}`;
    const transporter = getAuthMailerTransporter();

    if (!transporter) {
        logger.info(`[tiendas-email] (${isProduction ? 'sin-smtp' : 'dev'}) ${input.subject} -> ${recipient} (${actionUrl})`);
        return 'skipped';
    }

    try {
        const brand = getEmailBrandProfile('https://simpletiendas.app');
        await ensureEmailLogoCache();
        const bodyPlain = [...input.bodyLines, ...(input.highlight ? [emailHighlightText(input.highlight)] : [])].join('\n\n');
        const footnote = input.footnote ?? 'Comercio directo 0% comisión con identidad verificada en SimpleTiendas.';

        const mail = buildActionEmailPackage({
            brand,
            preheader: input.preheader,
            eyebrow: input.eyebrow,
            headline: input.headline,
            bodyHtml: emailParagraphs(input.bodyLines),
            highlight: input.highlight,
            buttonLabel: input.buttonLabel,
            actionUrl,
            footnote,
        });

        await transporter.sendMail({
            from: formatAuthFromAddress(brand),
            to: recipient,
            subject: input.subject,
            text: buildActionEmailText({
                appName: brand.appName,
                headline: input.headline,
                body: bodyPlain,
                buttonLabel: input.buttonLabel,
                actionUrl,
                footnote,
                supportEmail: brand.supportEmail,
            }),
            html: mail.html,
            attachments: mail.attachments,
        });
        return 'sent';
    } catch (error) {
        logger.error('[tiendas-email] Error enviando correo transaccional:', error);
        return 'skipped';
    }
}

export async function sendTiendaOrderCreatedEmails(input: {
    orderId: string;
    orderNumber: string;
    storeName: string;
    sellerEmail?: string | null;
    buyerName: string;
    buyerEmail: string;
    totalClp: number;
    paymentMethod: string;
    deliveryMethod: string;
}) {
    const paymentText =
        input.paymentMethod === 'mercadopago'
            ? 'Mercado Pago directo'
            : input.paymentMethod === 'bank_transfer'
                ? 'Transferencia bancaria directa'
                : 'Pago presencial al retirar';
    const deliveryText = input.deliveryMethod === 'pickup' ? 'Retiro presencial en tienda' : 'Despacho a domicilio';

    await Promise.allSettled([
        dispatchTiendasEmail({
            to: input.buyerEmail,
            subject: `SimpleTiendas: pedido ${input.orderNumber} en ${input.storeName}`,
            preheader: `Tu pedido por ${formatClp(input.totalClp)} quedó registrado.`,
            eyebrow: 'Compra directa registrada',
            headline: `Pedido ${input.orderNumber} creado`,
            highlight: { label: input.storeName, value: formatClp(input.totalClp), detail: `${deliveryText} · ${paymentText}` },
            bodyLines: [
                `Hola ${input.buyerName}, registramos tu pedido en ${input.storeName}.`,
                input.paymentMethod === 'bank_transfer'
                    ? 'Tienes 48 horas para transferir e informar el número o captura desde el detalle de tu compra. Después, el pedido vence y se liberan los productos.'
                    : input.paymentMethod === 'mercadopago' && input.totalClp > 0
                        ? 'Tienes 1 hora para completar el pago. Después, el pedido vence y se liberan los productos.'
                    : 'Puedes revisar el avance y conversar directamente con la tienda desde tu panel de compras.',
            ],
            buttonLabel: 'Ver estado de mi pedido',
            actionPath: `/panel/compras/${input.orderId}`,
        }),
        dispatchTiendasEmail({
            to: input.sellerEmail,
            subject: `Nueva venta directa ${input.orderNumber} (${formatClp(input.totalClp)})`,
            preheader: `${input.buyerName} realizó un pedido en tu vitrina.`,
            eyebrow: 'Nueva orden en tu vitrina',
            headline: `Recibiste el pedido ${input.orderNumber}`,
            highlight: { label: input.buyerName, value: formatClp(input.totalClp), detail: `${deliveryText} · ${paymentText}` },
            bodyLines: [
                `${input.buyerName} (${input.buyerEmail}) hizo una compra directa: recibes el 100%, sin comisión de Simple.`,
            ],
            buttonLabel: 'Gestionar pedido en mi panel',
            actionPath: '/panel/pedidos',
        }),
    ]);
}

export async function sendTiendaTransferProofEmail(input: {
    orderNumber: string;
    storeName: string;
    sellerEmail?: string | null;
    buyerName: string;
    transferReference: string;
    totalClp: number;
}) {
    await dispatchTiendasEmail({
        to: input.sellerEmail,
        subject: `Comprobante informado en pedido ${input.orderNumber}`,
        preheader: `${input.buyerName} informó la transferencia ${input.transferReference}.`,
        eyebrow: 'Transferencia por confirmar',
        headline: `Revisa la transferencia de ${input.orderNumber}`,
        highlight: { label: `Comprobante ${input.transferReference}`, value: formatClp(input.totalClp), detail: input.buyerName },
        bodyLines: [
            `${input.buyerName} informó una transferencia para ${input.storeName}.`,
            'Verifica el abono en tu cuenta bancaria y apruébalo en 1 clic desde Pedidos, en tu panel.',
        ],
        buttonLabel: 'Confirmar pago en Pedidos',
        actionPath: '/panel/pedidos',
    });
}

export async function sendTiendaOrderStatusEmailToBuyer(input: {
    orderId: string;
    orderNumber: string;
    storeName: string;
    buyerName: string;
    buyerEmail: string;
    newStatus: string;
    courierName?: string | null;
    trackingCode?: string | null;
    pickupAddress?: string | null;
}) {
    let eyebrow: string;
    let headline: string;
    const lines: string[] = [];
    let buttonLabel = 'Ver mi pedido';
    let highlight: EmailHighlight | undefined;

    if (input.newStatus === 'paid' || input.newStatus === 'preparing') {
        eyebrow = 'Pago confirmado';
        headline = `${input.storeName} confirmó tu pago`;
        lines.push(`Hola ${input.buyerName}, tu pago del pedido ${input.orderNumber} ya está confirmado y la tienda comenzó a preparar tus productos.`);
    } else if (input.newStatus === 'shipped') {
        eyebrow = 'Pedido en camino';
        headline = `Tu pedido ${input.orderNumber} fue despachado`;
        lines.push(
            `Hola ${input.buyerName}, ${input.storeName} despachó tu compra${input.courierName ? ` vía ${input.courierName}` : ''}.`,
        );
        if (input.trackingCode) {
            highlight = { label: 'Código de seguimiento', value: input.trackingCode, detail: input.courierName };
        }
    } else if (input.newStatus === 'ready_for_pickup') {
        eyebrow = 'Listo para retiro';
        headline = `Ya puedes retirar tu pedido ${input.orderNumber}`;
        lines.push(`Hola ${input.buyerName}, ${input.storeName} marcó tu compra como lista para retiro presencial.`);
        if (input.pickupAddress) {
            lines.push(`Ubicación / indicaciones: ${input.pickupAddress}`);
        }
    } else if (input.newStatus === 'delivered') {
        eyebrow = 'Pedido entregado';
        headline = `Entrega completada en ${input.storeName}`;
        lines.push(
            `Hola ${input.buyerName}, el pedido ${input.orderNumber} quedó marcado como entregado. Ya puedes dejar tu calificación verificada para ayudar a otros compradores.`,
        );
        buttonLabel = 'Calificar mi compra';
    } else if (input.newStatus === 'cancelled') {
        eyebrow = 'Pedido cancelado';
        headline = `El pedido ${input.orderNumber} fue cancelado`;
        lines.push(`Hola ${input.buyerName}, el pedido ${input.orderNumber} en ${input.storeName} fue cancelado.`);
    } else {
        return;
    }

    await dispatchTiendasEmail({
        to: input.buyerEmail,
        subject: `SimpleTiendas: ${headline}`,
        preheader: lines[0] ?? headline,
        eyebrow,
        headline,
        bodyLines: lines,
        highlight,
        buttonLabel,
        actionPath: `/panel/compras/${input.orderId}`,
    });
}

export async function sendTiendaOrderChatEmail(input: {
    recipientEmail?: string | null;
    orderId: string;
    orderNumber: string;
    senderName: string;
    senderRole: 'buyer' | 'seller';
    messageBody: string;
}) {
    await dispatchTiendasEmail({
        to: input.recipientEmail,
        subject: `Nuevo mensaje en pedido ${input.orderNumber}`,
        preheader: `${input.senderName}: ${input.messageBody.slice(0, 80)}`,
        eyebrow: 'Mensaje directo del pedido',
        headline: `${input.senderName} te escribió por el pedido ${input.orderNumber}`,
        bodyLines: [`"${input.messageBody}"`],
        buttonLabel: 'Responder mensaje',
        actionPath: input.senderRole === 'seller' ? `/panel/compras/${input.orderId}` : '/panel/pedidos',
    });
}

export async function sendTiendaFavoriteAlertEmail(input: {
    recipientEmail?: string | null;
    productTitle: string;
    productSlug: string;
    storeName: string;
    alertType: 'price_drop' | 'back_in_stock';
    oldPriceClp?: number | null;
    newPriceClp: number;
}) {
    const isDrop = input.alertType === 'price_drop';
    const headline = isDrop
        ? `Bajó de precio: ${input.productTitle}`
        : `Volvió el stock: ${input.productTitle}`;
    const line = isDrop
        ? `El producto que guardaste en ${input.storeName} bajó${
            input.oldPriceClp ? ` de ${formatClp(input.oldPriceClp)}` : ''
        } a ${formatClp(input.newPriceClp)} a precio directo (0% comisión).`
        : `El producto "${input.productTitle}" de ${input.storeName} volvió a tener unidades disponibles a ${formatClp(input.newPriceClp)}.`;

    await dispatchTiendasEmail({
        to: input.recipientEmail,
        subject: `SimpleTiendas: ${headline}`,
        preheader: line,
        eyebrow: isDrop ? 'Alerta de baja de precio' : 'Stock disponible nuevamente',
        headline,
        highlight: { label: input.storeName, value: formatClp(input.newPriceClp), detail: isDrop && input.oldPriceClp ? `Antes ${formatClp(input.oldPriceClp)}` : null },
        bodyLines: [line],
        buttonLabel: 'Ver producto ahora',
        actionPath: `/producto/${input.productSlug}`,
    });
}

type OrderContact = {
    orderId: string;
    orderNumber: string;
    storeName: string;
    buyerName: string;
    buyerEmail: string;
};

export async function sendTiendaOrderExpiredEmailToBuyer(input: OrderContact) {
    await dispatchTiendasEmail({
        to: input.buyerEmail,
        subject: `SimpleTiendas: venció el plazo de pago de ${input.orderNumber}`,
        preheader: 'No recibimos el pago a tiempo y liberamos los productos.',
        eyebrow: 'Pedido vencido',
        headline: `El pedido ${input.orderNumber} venció`,
        bodyLines: [
            `Hola ${input.buyerName}, no recibimos el pago de tu pedido en ${input.storeName} dentro del plazo, así que liberamos los productos.`,
            'Si todavía los quieres, puedes volver a comprarlos. Si ya pagaste, escríbele a la tienda desde el detalle del pedido.',
        ],
        buttonLabel: 'Ver mi pedido',
        actionPath: `/panel/compras/${input.orderId}`,
    });
}

export async function sendTiendaReactivatedOrderEmailToSeller(
    input: OrderContact & { sellerEmail?: string | null; totalClp: number },
) {
    await dispatchTiendasEmail({
        to: input.sellerEmail,
        subject: `Pago recibido: el pedido ${input.orderNumber} vuelve a estar activo`,
        preheader: `${input.buyerName} pagó después del plazo y había stock.`,
        eyebrow: 'Pedido reactivado',
        headline: `Prepara el pedido ${input.orderNumber}`,
        bodyLines: [
            `${input.buyerName} pagó ${formatClp(input.totalClp)} después de que el pedido venciera. Como todavía había stock, lo reactivamos y reservamos los productos.`,
        ],
        buttonLabel: 'Ver pedido',
        actionPath: '/panel/pedidos',
    });
}

export async function sendTiendaRefundRequiredEmails(
    input: OrderContact & { sellerEmail?: string | null; totalClp: number },
) {
    await Promise.allSettled([
        dispatchTiendasEmail({
            to: input.sellerEmail,
            subject: `Debes devolver el pago del pedido ${input.orderNumber}`,
            preheader: `Hay un pago de ${formatClp(input.totalClp)} en un pedido cancelado.`,
            eyebrow: 'Devolución pendiente',
            headline: `Devuelve ${formatClp(input.totalClp)} a ${input.buyerName}`,
            bodyLines: [
                `El pedido ${input.orderNumber} está cancelado, pero su pago fue aprobado y el dinero está en tu cuenta de Mercado Pago.`,
                'Busca el pago en tu cuenta de Mercado Pago y devuélvelo completo desde ahí. No despaches este pedido.',
            ],
            buttonLabel: 'Ver pedido',
            actionPath: '/panel/pedidos',
        }),
        dispatchTiendasEmail({
            to: input.buyerEmail,
            subject: `SimpleTiendas: devolución pendiente del pedido ${input.orderNumber}`,
            preheader: `${input.storeName} debe devolverte ${formatClp(input.totalClp)}.`,
            eyebrow: 'Devolución pendiente',
            headline: `${input.storeName} debe devolverte tu pago`,
            bodyLines: [
                `Hola ${input.buyerName}, el pedido ${input.orderNumber} está cancelado, pero tu pago de ${formatClp(input.totalClp)} fue aprobado.`,
                'Ya le avisamos a la tienda que debe devolverte el dinero. Puedes escribirle desde el detalle del pedido.',
            ],
            buttonLabel: 'Ver mi pedido',
            actionPath: `/panel/compras/${input.orderId}`,
        }),
    ]);
}

export async function sendTiendaMercadoPagoReconnectEmail(input: {
    sellerEmail?: string | null;
    storeName: string;
    daysLeft: number;
}) {
    const when = input.daysLeft === 1 ? 'mañana' : `en ${input.daysLeft} días`;
    await dispatchTiendasEmail({
        to: input.sellerEmail,
        subject: `Vuelve a conectar Mercado Pago: tu conexión vence ${when}`,
        preheader: 'Sin la conexión no podrás recibir pagos con tarjeta.',
        eyebrow: 'Conexión por vencer',
        headline: `Tu conexión con Mercado Pago vence ${when}`,
        bodyLines: [
            `No pudimos renovar automáticamente la conexión de ${input.storeName} con Mercado Pago.`,
            'Vuelve a conectarla desde Mi tienda para seguir recibiendo pagos con tarjeta.',
        ],
        buttonLabel: 'Conectar Mercado Pago',
        actionPath: '/panel/mi-tienda',
    });
}
