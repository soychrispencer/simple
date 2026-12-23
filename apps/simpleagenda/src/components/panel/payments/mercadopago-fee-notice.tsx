/** Aviso corto de la comisión que cobra Mercado Pago por cada pago online. */
export function MercadoPagoFeeNotice(_props: { clientLabel?: string } = {}) {
    return (
        <p className="mt-3 rounded-xl border px-3 py-2 text-xs leading-relaxed bg-(--bg-subtle) text-(--fg-secondary)" style={{ borderColor: 'var(--border)' }}>
            Mercado Pago cobra una comisión de 3,19% + IVA por cada pago (2,89% + IVA si recibes el dinero a los 10 días). Se descuenta de lo que recibes.
        </p>
    );
}
