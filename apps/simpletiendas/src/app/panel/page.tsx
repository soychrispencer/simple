'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { IconArrowRight, IconCheck, IconCreditCard, IconMessageQuestion, IconPackage, IconPhoto, IconReceipt2, type Icon } from '@tabler/icons-react';
import { SimpleAction, SimpleLoading } from '@simple/ui/layout';
import { fmtTodayLabel, normalizeTimezone } from '@simple/utils';
import { formatClp } from '@/lib/format';
import { tiendasFetch, type SellerOverviewResponse } from '@/lib/tiendas-api';

/** Inicio del panel: qué hay que atender, cuánto se ha vendido y qué falta para vender. */
export default function SellerHomePage() {
    const [data, setData] = useState<SellerOverviewResponse | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        void tiendasFetch<SellerOverviewResponse>('/api/tiendas/panel/overview').then((res) => {
            if (res.ok && res.data) setData(res.data);
            setLoading(false);
        });
    }, []);

    if (loading) return <SimpleLoading />;
    if (!data) return <p className="simple-notice simple-notice--error">No pudimos cargar tu tienda. Recarga la página en un momento.</p>;

    const { store, metrics, lowStockProducts } = data;
    const hasPayments = store.mpConnected || store.acceptsBankTransfer || store.acceptsCashOnPickup;
    const hasProducts = metrics.activeProducts > 0;
    const questions = metrics.unansweredQuestionsCount;
    const orders = metrics.pendingActionCount;

    const steps: Task[] = [
        { icon: IconPhoto, title: 'Ponle cara a tu tienda', detail: 'Logo, portada y envíos', href: '/panel/mi-tienda', done: Boolean(store.logoUrl) },
        { icon: IconCreditCard, title: 'Elige cómo cobras', detail: 'Mercado Pago, transferencia o al retirar', href: '/panel/mi-tienda', done: hasPayments },
        { icon: IconPackage, title: 'Sube tu primer producto', detail: 'Con una foto y el precio basta', href: '/panel/publicar', done: hasProducts },
    ];
    const pending = ([
        orders > 0 ? { icon: IconReceipt2, title: orders === 1 ? '1 pedido por atender' : `${orders} pedidos por atender`, detail: 'Confirma, prepara o despacha', href: '/panel/pedidos' } : null,
        questions > 0 ? { icon: IconMessageQuestion, title: questions === 1 ? '1 pregunta sin responder' : `${questions} preguntas sin responder`, detail: 'Responder rápido ayuda a vender', href: '/panel/preguntas' } : null,
        ...lowStockProducts.slice(0, 3).map((product) => ({ icon: IconPackage, title: product.title, detail: product.stock === 0 ? 'Sin stock' : product.stock === 1 ? 'Queda 1' : `Quedan ${product.stock}`, href: '/panel/productos' })),
    ] as Array<Task | null>).filter((task): task is Task => task !== null);
    const settingUp = !hasPayments || !hasProducts;
    const headline = settingUp
        ? 'Deja lista tu tienda'
        : orders > 0 ? (orders === 1 ? 'Tienes 1 pedido por atender' : `Tienes ${orders} pedidos por atender`) : 'Todo al día';

    return (
        <div className="simple-enter grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-3 lg:items-start">
            <header className="mb-2 lg:col-span-3">
                <h1 className="type-page-title">{headline}</h1>
                <p className="mt-2 text-(--fg-muted) first-letter:uppercase">{fmtTodayLabel(normalizeTimezone(null))}</p>
            </header>

            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:col-span-2">
                {settingUp ? (
                    <TaskList title="Para empezar a vender" tasks={steps} />
                ) : (
                    <Link href="/panel/estadisticas" className="simple-card simple-card--signal block p-6">
                        <span className="font-semibold">Has vendido</span>
                        <span className="mt-2 block text-[2.75rem] leading-none font-semibold tracking-tighter tabular-nums lg:text-[3.5rem]">{formatClp(metrics.revenueClp)}</span>
                        <span className="mt-3 block text-sm">{metrics.paidOrdersCount === 1 ? 'En 1 pedido pagado' : `En ${metrics.paidOrdersCount} pedidos pagados`}</span>
                    </Link>
                )}
                {pending.length > 0 ? <TaskList title="Pendientes" tasks={pending} /> : null}
                <SimpleAction href="/panel/publicar" LinkComponent={Link}>Publicar un producto</SimpleAction>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
                <Stat href="/panel/productos" value={metrics.activeProducts.toLocaleString('es-CL')} label={metrics.maxActiveProducts != null ? `de ${metrics.maxActiveProducts} productos` : 'Productos'} />
                <Stat href="/panel/estadisticas" value={metrics.totalViews.toLocaleString('es-CL')} label="Visitas" />
                <Link href={`/tienda/${store.slug}`} className="simple-card simple-card--small col-span-2 flex items-center justify-between gap-3 p-5 lg:col-span-1">
                    <span className="min-w-0"><span className="block font-semibold">Ver mi tienda</span><span className="block truncate text-sm text-(--fg-muted)">{store.displayName}</span></span>
                    <IconArrowRight size={20} className="shrink-0" aria-hidden />
                </Link>
            </div>
        </div>
    );
}

type Task = { icon: Icon; title: string; detail: string; href: string; done?: boolean };

function TaskList({ title, tasks }: { title: string; tasks: Task[] }) {
    return (
        <section className="simple-card px-5 pt-5 pb-2">
            <h2 className="mb-1 text-xl font-semibold tracking-tight">{title}</h2>
            <ul>
                {tasks.map((task) => (
                    <li key={task.title}>
                        <Link href={task.href} className="simple-row">
                            <span className="simple-row__icon">{task.done ? <IconCheck size={20} aria-hidden /> : <task.icon size={20} aria-hidden />}</span>
                            <span className="min-w-0 flex-1">
                                <span className={`simple-row__title simple-row__title--wrap ${task.done ? 'text-(--fg-muted)' : ''}`}>{task.title}</span>
                                <span className="simple-row__detail whitespace-normal!">{task.done ? 'Listo' : task.detail}</span>
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
}

function Stat({ href, value, label }: { href: string; value: ReactNode; label: string }) {
    return (
        <Link href={href} className="simple-stat">
            <span className="simple-stat__value">{value}</span>
            <span className="simple-stat__label">{label}</span>
        </Link>
    );
}
