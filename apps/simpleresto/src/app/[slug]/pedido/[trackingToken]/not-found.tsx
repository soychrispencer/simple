export default function OrderNotFound() {
    return (
        <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
            <h1 className="font-display text-2xl font-semibold tracking-tight">No encontramos este pedido</h1>
            <p className="mt-2 max-w-sm text-[15px] text-fg-secondary">Revisa el enlace o vuelve a escanear el QR de tu mesa.</p>
        </main>
    );
}
