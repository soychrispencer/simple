export default function TableNotFound() {
    return (
        <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
            <h1 className="font-display text-2xl font-semibold tracking-tight">Este QR no está activo</h1>
            <p className="mt-2 max-w-sm text-[15px] text-fg-secondary">Pide ayuda al personal: puede que el local lo haya renovado o que ahora no reciba pedidos desde la mesa.</p>
        </main>
    );
}
