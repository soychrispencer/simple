import { formatMoney, type CurrencyCode } from '@simple/utils';
import { courseLabel, orderPlace } from '@/components/orders/order-place';
import { pickupLabel } from '@/components/orders/use-now';
import { percentOf } from './account';
import type { RestoLocation, RestoOrder } from './resto-api';

/**
 * Tickets para impresora térmica de 80 mm desde el navegador. Se arman en un marco
 * aparte, con su propia hoja, para no depender del tema ni de lo que haya en pantalla.
 */
const TICKET_CSS = `
* { box-sizing: border-box; margin: 0; }
body { width: 72mm; margin: 0 auto; padding: 4mm 0 8mm; color: #000; font: 13px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif; overflow-wrap: anywhere; }
h1 { font-size: 26px; line-height: 1.1; }
h2 { font-size: 16px; }
.center { text-align: center; }
.rule { border-top: 1px dashed #000; margin: 3mm 0; }
.row { display: flex; justify-content: space-between; gap: 4mm; }
.row > :last-child { white-space: nowrap; font-variant-numeric: tabular-nums; }
.item { margin-top: 2mm; }
.big { font-size: 18px; font-weight: 700; }
.kitchen { font-size: 19px; font-weight: 700; }
.kitchen-detail { padding-left: 9mm; font-size: 16px; }
.note { padding-left: 9mm; font-size: 16px; font-weight: 700; }
.note::before { content: "» "; }
.muted { font-size: 12px; }
`;

const escape = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

function printDocument(title: string, body: string): Promise<boolean> {
    return new Promise((resolve) => {
        const frame = document.createElement('iframe');
        frame.setAttribute('aria-hidden', 'true');
        frame.className = 'ro-print-frame';
        frame.addEventListener('load', () => {
            const view = frame.contentWindow;
            const page = frame.contentDocument;
            if (!view || !page) {
                frame.remove();
                resolve(false);
                return;
            }
            // El largo del papel es el del contenido: así no salen hojas en blanco.
            const height = Math.ceil((page.documentElement.scrollHeight * 25.4) / 96) + 4;
            const size = page.createElement('style');
            size.textContent = `@page { size: 80mm ${Math.max(60, height)}mm; margin: 0; }`;
            page.head.append(size);
            // Safari no avisa siempre que terminó: se limpia también con un tope de tiempo.
            const cleanup = () => frame.remove();
            view.addEventListener('afterprint', () => window.setTimeout(cleanup, 500));
            window.setTimeout(cleanup, 5 * 60_000);
            view.focus();
            view.print();
            resolve(true);
        }, { once: true });
        frame.srcdoc = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escape(title)}</title><style>${TICKET_CSS}</style></head><body>${body}</body></html>`;
        document.body.append(frame);
    });
}

function when(iso: string, timezone: string): string {
    return new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: timezone }).format(new Date(iso));
}

/** Comanda: qué preparar y para dónde. Sin precios. */
export function printKitchenTicket(location: RestoLocation, order: RestoOrder, station?: { name: string; items: RestoOrder['items'] }): Promise<boolean> {
    const items = (station?.items ?? order.items).map((item) => `
        <div class="item">
            <p class="kitchen">${item.quantity} × ${escape(item.name)}</p>
            ${item.modifiers.map((modifier) => `<p class="kitchen-detail">${escape(modifier.option)}</p>`).join('')}
            ${item.note ? `<p class="note">${escape(item.note)}</p>` : ''}
        </div>`).join('');
    return printDocument(`Comanda ${order.number}`, `
        <h1>${escape(orderPlace(order))}</h1>
        <p class="big">Pedido #${order.number}${station ? ` · ${escape(station.name)}` : ''}</p>
        ${order.course > 1 || order.held ? `<p class="big">${courseLabel(order.course)}</p>` : ''}
        ${order.scheduledFor ? `<p class="big">Retira ${escape(pickupLabel(order.scheduledFor, location.timezone, Date.now()))}</p>` : ''}
        <p>${when(order.placedAt, location.timezone)}${order.takenBy ? ` · ${escape(order.takenBy)}` : ''}${order.customerName ? ` · ${escape(order.customerName)}` : ''}</p>
        <div class="rule"></div>${items}
        ${order.note ? `<div class="rule"></div><p class="big">${escape(order.note)}</p>` : ''}`);
}

/** Comanda de una venta sin internet: aún no tiene número. */
export function printOfflineTicket(location: RestoLocation, sale: { title: string; createdAt: string; lines: string[]; note: string | null }): Promise<boolean> {
    return printDocument('Comanda', `
        <h1>${escape(sale.title)}</h1>
        <p class="big">Sin internet · sin número</p>
        <p>${when(sale.createdAt, location.timezone)}</p>
        <div class="rule"></div>${sale.lines.map((line) => `<div class="item"><p class="kitchen">${escape(line)}</p></div>`).join('')}
        ${sale.note ? `<div class="rule"></div><p class="big">${escape(sale.note)}</p>` : ''}`);
}

/** Precuenta: lo que debe la mesa, con la propina sugerida. No es una boleta. */
export function printBill(location: RestoLocation, title: string, orders: RestoOrder[]): Promise<boolean> {
    const money = (amountMinor: number) => escape(formatMoney({ amountMinor, currency: location.currency as CurrencyCode }));
    const row = (label: string, value: string, className = '') => `<div class="row ${className}"><span>${label}</span><span>${value}</span></div>`;
    const sum = (pick: (order: RestoOrder) => number) => orders.reduce((total, order) => total + pick(order), 0);
    const discount = sum((order) => order.discountMinor);
    const fee = sum((order) => order.deliveryFeeMinor);
    const total = sum((order) => order.totalMinor);
    const due = sum((order) => order.dueMinor);
    const addedTax = sum((order) => (order.pricesIncludeTax ? 0 : order.taxMinor));
    const percent = location.settings.tipSuggestionPercent;
    const tip = percentOf(due, percent);
    const items = orders.flatMap((order) => order.items).map((item) => `
        <div class="item">
            ${row(`${item.quantity} × ${escape(item.name)}`, money(item.lineTotalMinor))}
            ${item.modifiers.length > 0 ? `<p class="muted">${escape(item.modifiers.map((modifier) => modifier.option).join(', '))}</p>` : ''}
        </div>`).join('');
    return printDocument(`Precuenta ${title}`, `
        <div class="center"><h2>${escape(location.name)}</h2>${location.addressLine ? `<p class="muted">${escape(location.addressLine)}</p>` : ''}</div>
        <div class="rule"></div>
        ${row(`<strong>${escape(title)}</strong>`, when(new Date().toISOString(), location.timezone))}
        <p class="muted">Pedidos ${orders.map((order) => `#${order.number}`).join(', ')}</p>
        <div class="rule"></div>${items}
        <div class="rule"></div>
        ${discount > 0 ? row('Descuento', `−${money(discount)}`) : ''}
        ${addedTax > 0 ? row('Impuestos', money(addedTax)) : ''}
        ${fee > 0 ? row('Despacho', money(fee)) : ''}
        ${due < total ? row('Total', money(total)) + row('Ya pagado', `−${money(total - due)}`) : ''}
        ${row('Total a pagar', money(due), 'big')}
        ${tip > 0 ? `<div class="rule"></div>${row(`Propina sugerida ${percent}%`, money(tip))}${row('Total con propina', money(due + tip), 'big')}<p class="muted">La propina es voluntaria.</p>` : ''}
        <div class="rule"></div>
        <p class="center muted">Precuenta. No es una boleta ni un comprobante de pago.</p>`);
}
