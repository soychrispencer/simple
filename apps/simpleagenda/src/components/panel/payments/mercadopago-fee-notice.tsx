import { MERCADO_PAGO_FEE_LABELS, mercadoPagoFeeEstimate } from '@simple/utils';
import { fmtCLPExact as fmtCLP } from '@/lib/format';

/** Cuánto cobra Mercado Pago por cada pago online y cuánto recibe el profesional. */
export function MercadoPagoFeeNotice({ clientLabel }: { clientLabel: string }) {
    const example = mercadoPagoFeeEstimate(30000, 'instant');
    return (
        <div className="mt-3 rounded-xl border px-3 py-2.5 text-xs leading-relaxed" style={{ borderColor: 'var(--border)', background: 'var(--bg-subtle)', color: 'var(--fg-secondary)' }}>
            <p className="font-semibold" style={{ color: 'var(--fg)' }}>Comisión de Mercado Pago</p>
            <p className="mt-0.5">
                Mercado Pago cobra {MERCADO_PAGO_FEE_LABELS.instant}, o {MERCADO_PAGO_FEE_LABELS.days10}.
                El plazo lo eliges en tu cuenta de Mercado Pago. Simple no cobra comisión.
            </p>
            <p className="mt-1">
                <span className="font-semibold" style={{ color: 'var(--fg)' }}>Incluida en el precio:</span>{' '}
                tu {clientLabel} paga el precio publicado y la comisión se descuenta de lo que recibes.
                Si quieres cubrirla, súbela al precio de tu servicio.
            </p>
            <p className="mt-1" style={{ color: 'var(--fg-muted)' }}>
                Ejemplo: cobro de {fmtCLP(example.gross)} → comisión aprox. {fmtCLP(example.fee)} → recibes {fmtCLP(example.net)}.
            </p>
        </div>
    );
}
