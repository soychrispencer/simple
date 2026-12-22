import type { TiendaOrderView } from '@simple/types';
import { formatClp } from '@/lib/format';

function esc(value?: string | null): string {
    return (value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

/**
 * Genera y lanza la ventana de impresión / "Guardar como PDF" con la etiqueta y guía de despacho
 * oficial de SimpleTiendas para pegar en la encomienda o entregar en retiro presencial.
 */
export function openPrintableOrderDispatchLabel(order: TiendaOrderView) {
    if (typeof window === 'undefined') return;
    const win = window.open('', '_blank', 'width=840,height=920');
    if (!win) return;

    const isShipping = order.deliveryMethod === 'shipping';
    const addr = order.shippingAddress;
    const itemsRows = order.items
        .map(
            (it) => `
            <tr>
                <td style="padding:8px 10px;border-bottom:1px solid #e5e7eb;font-weight:700;text-align:center;">${it.quantity}</td>
                <td style="padding:8px 10px;border-bottom:1px solid #e5e7eb;">
                    <strong>${esc(it.titleSnapshot)}</strong>
                    ${it.variantSnapshot ? `<br/><span style="color:#6b7280;font-size:11px;">Opción: ${esc(it.variantSnapshot)}</span>` : ''}
                </td>
                <td style="padding:8px 10px;border-bottom:1px solid #e5e7eb;text-align:right;">${esc(formatClp(it.lineTotalClp))}</td>
            </tr>`,
        )
        .join('');

    const html = `<!doctype html>
<html lang="es">
<head>
    <meta charset="utf-8" />
    <title>Etiqueta ${esc(order.orderNumber)} · ${esc(order.storeName)}</title>
    <style>
        * { box-sizing: border-box; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
            margin: 0;
            padding: 24px;
            color: #111827;
            background: #f3f4f6;
        }
        .sheet {
            max-width: 720px;
            margin: 0 auto;
            background: #ffffff;
            border: 2px solid #111827;
            border-radius: 16px;
            overflow: hidden;
        }
        .top {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 18px 22px;
            background: #111827;
            color: #ffffff;
        }
        .brand {
            display: flex;
            align-items: center;
            gap: 10px;
            font-size: 18px;
            font-weight: 800;
        }
        .badge-bag {
            width: 32px;
            height: 32px;
            border-radius: 9px;
            background: #7C3AED;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-weight: 900;
            color: #fff;
        }
        .section { padding: 18px 22px; border-bottom: 1.5px dashed #d1d5db; }
        .label { font-size: 10px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: #6b7280; margin-bottom: 4px; }
        .dest-commune {
            display: inline-block;
            background: #7C3AED;
            color: #ffffff;
            padding: 4px 12px;
            border-radius: 999px;
            font-size: 14px;
            font-weight: 800;
            margin-bottom: 8px;
        }
        .dest-name { font-size: 22px; font-weight: 800; margin: 0 0 4px 0; }
        .dest-addr { font-size: 16px; font-weight: 600; margin: 0 0 4px 0; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; }
        .actions { text-align: center; margin-bottom: 16px; }
        .btn {
            background: #7C3AED; color: #fff; border: 0; border-radius: 10px;
            padding: 10px 20px; font-weight: 700; cursor: pointer; font-size: 13px;
        }
        @media print {
            body { background: #fff; padding: 0; }
            .actions { display: none; }
            .sheet { border-width: 2px; max-width: 100%; }
        }
    </style>
</head>
<body>
    <div class="actions">
        <button class="btn" onclick="window.print()">Imprimir o Guardar como PDF</button>
    </div>
    <div class="sheet">
        <div class="top">
            <div class="brand">
                <span class="badge-bag">S</span>
                <span>SimpleTiendas · Guía de Entrega</span>
            </div>
            <div style="text-align:right;">
                <div style="font-size:18px;font-weight:800;">${esc(order.orderNumber)}</div>
                <div style="font-size:11px;opacity:0.8;">${new Date(order.createdAt).toLocaleDateString('es-CL')}</div>
            </div>
        </div>

        <div class="section">
            <div class="label">Remitente (Vitrina Directa)</div>
            <div style="font-size:15px;font-weight:800;">${esc(order.storeName)} ${order.storeIsVerified ? '· Vitrina Verificada' : ''}</div>
        </div>

        <div class="section">
            <div class="label">${isShipping ? 'Destinatario de Despacho' : 'Retiro Presencial en Tienda'}</div>
            ${
                isShipping && addr
                    ? `
                    <div class="dest-commune">${esc(addr.communeName)} · ${esc(addr.regionName)}</div>
                    <p class="dest-name">${esc(addr.recipientName)}</p>
                    <p class="dest-addr">${esc(addr.addressLine1)} ${addr.addressLine2 ? `(${esc(addr.addressLine2)})` : ''}</p>
                    <div style="font-size:13px;color:#374151;margin-top:6px;">
                        Teléfono contacto: <strong>${esc(addr.recipientPhone)}</strong> · Email: ${esc(order.buyerEmail)}
                    </div>
                    `
                    : `
                    <div class="dest-commune">RETIRO EN TIENDA</div>
                    <p class="dest-name">${esc(order.buyerName)}</p>
                    <div style="font-size:13px;color:#374151;">
                        Email verificado: <strong>${esc(order.buyerEmail)}</strong>
                        ${order.buyerPhone ? ` · Teléfono: <strong>${esc(order.buyerPhone)}</strong>` : ''}
                    </div>
                    `
            }
            ${
                order.trackingCode
                    ? `<div style="margin-top:12px;padding:8px 12px;background:#f3f4f6;border-radius:8px;font-size:13px;">
                        Courier: <strong>${esc(order.courierName || 'Despacho')}</strong> · Seguimiento: <strong style="font-family:monospace;font-size:15px;">${esc(order.trackingCode)}</strong>
                       </div>`
                    : ''
            }
            ${order.buyerNotes ? `<div style="margin-top:8px;font-size:12px;color:#4b5563;">Nota comprador: "${esc(order.buyerNotes)}"</div>` : ''}
        </div>

        <div style="padding: 18px 22px;">
            <div class="label" style="margin-bottom:8px;">Detalle de Productos (${order.items.length})</div>
            <table>
                <thead>
                    <tr style="background:#f9fafb;text-align:left;">
                        <th style="padding:8px 10px;width:60px;text-align:center;">Cant.</th>
                        <th style="padding:8px 10px;">Producto</th>
                        <th style="padding:8px 10px;text-align:right;width:120px;">Subtotal</th>
                    </tr>
                </thead>
                <tbody>${itemsRows}</tbody>
            </table>
            <div style="margin-top:14px;display:flex;justify-content:space-between;font-size:13px;border-top:1px solid #e5e7eb;padding-top:10px;">
                <span>Comisión SimpleTiendas: <strong>$0 (0%)</strong></span>
                <span style="font-size:15px;font-weight:800;">Total orden: ${esc(formatClp(order.totalClp))}</span>
            </div>
        </div>
    </div>
    <script>window.onload = function() { setTimeout(function() { window.print(); }, 250); };</script>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
}
