import type { PaymentMethodFee } from '@/lib/payment-method-fees';

/** Etiqueta de comisión de un medio de pago: verde si el creador recibe todo, neutra si el medio cobra la suya. */
export function PaymentFeeBadge({ fee, showDetail = true }: { fee: PaymentMethodFee; showDetail?: boolean }) {
    const pillClass = fee.tone === 'free'
        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
        : 'bg-(--bg-subtle) text-(--fg-secondary)';
    return (
        <span className="inline-flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className={`rounded-full px-2 py-0.5 font-bold ${pillClass}`}>
                {fee.badge}
            </span>
            {showDetail ? <span style={{ color: 'var(--fg-muted)' }}>{fee.detail}</span> : null}
        </span>
    );
}
