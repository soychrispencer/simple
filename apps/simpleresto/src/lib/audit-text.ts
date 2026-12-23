import { EXPENSE_SOURCE, type AuditEntry, type ExpenseSource } from './finance-api';

export type AuditText = { title: string; detail: string | null; amount: string | null; tone: 'danger' | 'info' | null };

const CHANGED: Record<string, string> = {
    name: 'nombre', phone: 'teléfono', addressLine: 'dirección', openingHours: 'horario', taxRateBasisPoints: 'impuesto', pricesIncludeTax: 'impuesto en los precios', tipSuggestionPercent: 'propina sugerida',
    publicMenu: 'menú público', loyalty: 'fidelidad', reservations: 'reservas', feedback: 'opiniones', whatsapp: 'WhatsApp', autoSoldOut: 'agotado automático', slug: 'enlace del menú',
};

/** Un evento guardado → una frase que cualquiera entiende. */
export function auditText({ type, subject, details }: AuditEntry, money: (amountMinor: number) => string): AuditText {
    const num = (key: string) => (typeof details[key] === 'number' ? (details[key] as number) : null);
    const cash = (key: string) => (num(key) === null ? null : money(num(key)!));
    const text = (key: string) => (typeof details[key] === 'string' && details[key] ? (details[key] as string) : null);
    const line = (title: string, detail: string | null = null, amount: string | null = null, tone: AuditText['tone'] = null): AuditText => ({ title, detail, amount, tone });
    const what = subject ?? '';
    switch (type) {
        case 'order.cancelled': return line(`Anuló el pedido ${what}`, text('reason'), null, 'danger');
        case 'order.discounted': return num('discountMinor') === 0 ? line(`Quitó el descuento del pedido ${what}`) : line(`Hizo un descuento en el pedido ${what}`, text('reason'), `−${cash('discountMinor')}`, 'info');
        case 'payment.refunded': return line(`Anuló el cobro${what ? ` del pedido ${what}` : ''}`, text('reason'), `−${cash('amountMinor')}`, 'danger');
        case 'shift.closed': {
            const difference = num('differenceMinor') ?? 0;
            return line('Cerró la caja', difference === 0 ? 'Cuadró exacta' : difference < 0 ? `Faltaron ${money(-difference)}` : `Sobraron ${money(difference)}`, cash('countedCashMinor'), difference < 0 ? 'danger' : null);
        }
        case 'cash_movement.recorded': return details.kind === 'out' ? line('Retiró efectivo de la caja', subject, `−${cash('amountMinor')}`) : line('Puso efectivo en la caja', subject, cash('amountMinor'));
        case 'gift_card.voided': return line('Anuló una tarjeta de regalo', null, cash('balanceMinor'), 'danger');
        case 'expense.recorded': return line(`Registró un gasto: ${what}`, details.paid ? 'Pagado' : 'Por pagar', cash('amountMinor'));
        case 'expense.updated': return line(`Editó un gasto: ${what}`, num('previousAmountMinor') === num('amountMinor') ? null : `Antes ${cash('previousAmountMinor')}`, cash('amountMinor'));
        case 'expense.paid': return line(`Pagó ${what}`, EXPENSE_SOURCE[details.from as ExpenseSource] ?? null, `−${cash('amountMinor')}`);
        case 'expense.reopened': return line(`Deshizo el pago de ${what}`, null, cash('amountMinor'));
        case 'expense.deleted': return line(`Borró un gasto: ${what}`, null, cash('amountMinor'), 'danger');
        case 'credit.limit_changed': return details.to === null ? line(`Cerró la cuenta de ${subject ?? 'un cliente'}`) : line(`${details.from === null ? 'Abrió' : 'Cambió el tope de'} la cuenta de ${subject ?? 'un cliente'}`, null, cash('to'));
        case 'credit.paid': return line(`Recibió un abono de ${subject ?? 'un cliente'}`, null, cash('amountMinor'));
        case 'credit.payment_voided': return line(`Anuló un abono de ${subject ?? 'un cliente'}`, null, `−${cash('amountMinor')}`, 'danger');
        case 'offer.changed': return line(num('from') === null ? `Puso precio a ${what}` : `Cambió el precio de ${what}`, num('from') === null ? null : `Antes ${cash('from')}`, cash('to'), 'info');
        case 'price_rule.changed': return line(`${details.action === 'deleted' ? 'Borró' : 'Guardó'} el precio por horario ${what}`);
        case 'product.archived': return line(`Archivó el producto ${what}`, null, null, 'danger');
        case 'ingredient.wasted': return line(`Registró merma de ${what}`, text('reason'));
        case 'ingredient.counted': return line(`Contó ${what}`, `Había ${num('from')} y contó ${num('to')}`);
        case 'stock_transfer.sent': return line(`Envió ingredientes a ${what}`);
        case 'stock_transfer.received': return line(`Recibió ingredientes de ${what}`, num('missing') ? (num('missing') === 1 ? 'Faltó parte de 1 ingrediente' : `Faltó parte de ${num('missing')} ingredientes`) : 'Llegó completo', null, num('missing') ? 'danger' : null);
        case 'stock_transfer.cancelled': return line(`Canceló el envío a ${what}`);
        case 'location.settings_updated': {
            const names = Object.keys((details.changes ?? {}) as object).map((key) => CHANGED[key]).filter(Boolean);
            return line('Cambió los ajustes del local', names.length ? names.join(', ') : null);
        }
        case 'location.capability_changed': return line(`${details.enabled ? 'Activó' : 'Desactivó'} una forma de operar`, ({ hasTables: 'Atención en mesa', hasDelivery: 'Delivery', hasInventory: 'Inventario', hasKitchen: 'Cocina con pantalla' } as Record<string, string>)[String(details.capability)] ?? null);
        case 'customer.points_adjusted': return line(`Ajustó los puntos de ${subject ?? 'un cliente'}`, [`${(num('points') ?? 0) > 0 ? '+' : ''}${num('points')}`, text('reason')].filter(Boolean).join(' · '));
        case 'campaign.created': return line(`Creó la campaña “${what}”`, num('recipients') === 1 ? 'Para 1 persona' : `Para ${num('recipients')} personas`);
        case 'campaign.cancelled': return line(`Canceló la campaña “${what}”`);
        case 'customer.deleted': return line('Borró los datos de un cliente', null, null, 'danger');
        default: return line('Hizo un cambio', subject);
    }
}
