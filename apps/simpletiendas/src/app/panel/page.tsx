'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { IconCreditCard, IconMessageQuestion, IconPackage, IconPhoto } from '@tabler/icons-react';
import type { TiendaProductCardView } from '@simple/types';
import { SimpleTaskList, type SimpleTask } from '@simple/ui/layout';
import { PanelFiguresCard, PanelHome, PanelHomeMain, PanelHomeShelf, PanelHomeSide, PanelMonthCard, PanelSignalCard, PanelStart, PanelPageLoading, type PanelShelfItem } from '@simple/ui/panel';
import { fmtTodayLabel, normalizeTimezone } from '@simple/utils';
import { formatClp } from '@/lib/format';
import { tiendasFetch, type SellerOverviewResponse, type TiendasHomeResponse } from '@/lib/tiendas-api';

const toShelf = (products: TiendaProductCardView[]): PanelShelfItem[] => products.map((product) => ({
    id: product.id,
    href: `/producto/${product.slug}`,
    title: product.title,
    detail: product.store.displayName,
    price: formatClp(product.priceClp),
    image: product.primaryImageUrl,
}));

/** Mientras la tienda está vacía, el inicio también sirve para comprar: lo guardado o lo recién llegado. */
function BuyerShelf({ ownStoreId }: { ownStoreId: string }) {
    const [shelf, setShelf] = useState<{ title: string; seeAll: { href: string; label: string }; items: PanelShelfItem[] } | null>(null);

    useEffect(() => {
        let active = true;
        void (async () => {
            const saved = await tiendasFetch<{ items: TiendaProductCardView[] }>('/api/tiendas/favorites');
            if (saved.data?.items.length) {
                if (active) setShelf({ title: 'Tus guardados', seeAll: { href: '/panel/guardados', label: 'Ver todos' }, items: toShelf(saved.data.items) });
                return;
            }
            const home = await tiendasFetch<TiendasHomeResponse>('/api/public/tiendas/home');
            const latest = home.data?.latestProducts.filter((product) => product.store.id !== ownStoreId) ?? [];
            if (active) setShelf({ title: 'Recién llegados', seeAll: { href: '/explorar', label: 'Ver más' }, items: toShelf(latest) });
        })();
        return () => { active = false; };
    }, [ownStoreId]);

    return shelf ? <PanelHomeShelf {...shelf} /> : null;
}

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

    if (loading) return <PanelPageLoading />;
    if (!data) return <p className="simple-notice simple-notice--error">No pudimos cargar tu tienda. Recarga la página en un momento.</p>;

    const { store, metrics, lowStockProducts, month } = data;
    const pageLinks = [{ href: `/tienda/${store.slug}`, title: 'Ver mi tienda', detail: store.displayName }];
    const hasPayments = store.mpConnected || store.acceptsBankTransfer || store.acceptsCashOnPickup;
    const hasProducts = metrics.activeProducts > 0;
    const questions = metrics.unansweredQuestionsCount;
    const orders = metrics.pendingActionCount;

    const steps: SimpleTask[] = [
        { icon: IconPhoto, title: 'Ponle cara a tu tienda', detail: 'Logo, portada y envíos', href: '/panel/mi-tienda', action: 'Completar mi tienda', done: Boolean(store.logoUrl) },
        { icon: IconCreditCard, title: 'Elige cómo cobras', detail: 'Mercado Pago, transferencia o al retirar', href: '/panel/mi-tienda?s=pagos', action: 'Elegir cómo cobro', done: hasPayments },
        { icon: IconPackage, title: 'Sube tu primer producto', detail: 'Con una foto y el precio basta', href: '/panel/publicar', action: 'Subir un producto', done: hasProducts },
    ];
    const pending = ([
        questions > 0 ? { icon: IconMessageQuestion, title: questions === 1 ? '1 pregunta sin responder' : `${questions} preguntas sin responder`, detail: 'Responder rápido ayuda a vender', href: '/panel/preguntas', action: 'Responder' } : null,
        ...lowStockProducts.slice(0, 3).map((product) => ({ icon: IconPackage, title: product.title, detail: product.stock === 0 ? 'Sin stock' : product.stock === 1 ? 'Queda 1' : `Quedan ${product.stock}`, href: '/panel/productos', action: 'Reponer' })),
    ] as Array<SimpleTask | null>).filter((task): task is SimpleTask => task !== null);
    const hasActivity = hasProducts || metrics.totalViews > 0;
    const settingUp = !hasPayments || !hasProducts;
    const headline = settingUp
        ? 'Deja lista tu tienda'
        : orders > 0 ? (orders === 1 ? 'Tienes 1 pedido por atender' : `Tienes ${orders} pedidos por atender`) : 'Todo al día';

    return (
        <PanelHome title={headline} description={fmtTodayLabel(normalizeTimezone(null))}>

            <PanelHomeMain>
                {settingUp ? (
                    <PanelStart title="Para empezar a vender" steps={steps} />
                ) : orders > 0 ? (
                    <PanelSignalCard
                        title="Por atender"
                        value={orders === 1 ? '1 pedido' : `${orders} pedidos`}
                        detail="Confirma el pago y prepara el envío"
                        action={{ href: '/panel/pedidos', label: orders === 1 ? 'Atender el pedido' : 'Atender los pedidos' }}
                    />
                ) : metrics.paidOrdersCount > 0 ? (
                    <PanelSignalCard
                        title="Has vendido"
                        value={formatClp(metrics.revenueClp)}
                        detail={metrics.paidOrdersCount === 1 ? 'En 1 pedido pagado' : `En ${metrics.paidOrdersCount} pedidos pagados`}
                        action={{ href: '/panel/estadisticas', label: 'Ver estadísticas' }}
                    />
                ) : (
                    <PanelSignalCard text title="Tu tienda está abierta" value="Consigue tu primera venta" detail="Comparte el enlace por WhatsApp e Instagram" action={{ href: '/panel/difusion', label: 'Compartir mi tienda' }} />
                )}
                <SimpleTaskList LinkComponent={Link} title="Pendientes" tasks={pending} />
            </PanelHomeMain>

            <PanelHomeSide>
                {hasActivity ? (
                    <PanelMonthCard
                        month={month}
                        statsHref="/panel/estadisticas"
                        metrics={[
                            { key: 'revenue', label: 'Vendido', money: formatClp, lead: true, href: '/panel/finanzas' },
                            { key: 'orders', label: 'Pedidos pagados', unit: ['pedido', 'pedidos'], href: '/panel/pedidos' },
                            { key: 'visits', label: 'Visitas', unit: ['visita', 'visitas'], lead: true },
                            { key: 'averageOrder', label: 'Compra promedio', money: formatClp, dashAtZero: true },
                            { key: 'newBuyers', label: 'Clientes nuevos', href: '/panel/clientes' },
                        ]}
                        links={pageLinks}
                    />
                ) : <PanelFiguresCard title="Tu tienda" figures={[]} links={pageLinks} />}
                {settingUp ? (
                    <PanelFiguresCard
                        title="Comprar"
                        figures={[]}
                        links={[
                            { href: '/explorar', title: 'Ver productos', detail: 'De todas las tiendas' },
                            { href: '/panel/compras', title: 'Mis compras', detail: 'En qué va cada pedido' },
                        ]}
                    />
                ) : null}
            </PanelHomeSide>
            {hasProducts ? null : <BuyerShelf ownStoreId={store.id} />}
        </PanelHome>
    );
}
