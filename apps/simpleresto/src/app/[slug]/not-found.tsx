import Link from 'next/link';

export default function PublicMenuNotFound() {
    return (
        <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
            <p className="text-sm font-semibold" style={{ color: 'var(--accent-ink)' }}>Menú no disponible</p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight">No encontramos este menú</h1>
            <p className="mt-2 max-w-sm text-sm" style={{ color: 'var(--fg-muted)' }}>
                Puede que la dirección esté mal escrita o que el local aún no haya publicado su menú.
            </p>
            <Link href="/" className="mt-6 text-sm font-semibold" style={{ color: 'var(--accent-ink)' }}>Ir a SimpleResto</Link>
        </main>
    );
}
