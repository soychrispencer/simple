'use client';

import { MediaImage } from '@simple/ui/content';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import {
    IconArrowRight,
    IconBuildingStore,
    IconMinus,
    IconPlus,
    IconShieldCheck,
    IconShoppingBag,
    IconTicket,
    IconTrash,
    IconTruck,
    IconX,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { useCart } from '@/context/cart-context';
import { formatClp } from '@/lib/format';

export function CartDrawer() {
    const router = useRouter();
    const { isLoggedIn, openAuth } = useAuth();
    const {
        drawerOpen,
        closeDrawer,
        groupsByStore,
        totalCount,
        totalSubtotalClp,
        updateQuantity,
        removeItem,
        deliveryLocation,
        savedCouponsByStore,
    } = useCart();

    useEffect(() => {
        if (!drawerOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') closeDrawer();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [closeDrawer, drawerOpen]);

    if (!drawerOpen) return null;

    const handleCheckoutStore = (storeId: string) => {
        closeDrawer();
        const target = `/checkout/${storeId}`;
        if (!isLoggedIn) {
            openAuth('login', {
                returnTo: target,
                contextLabel: 'Inicia sesión con tu Cuenta Simple verificada para comprar con protección antifraude.',
            });
            return;
        }
        router.push(target);
    };

    return (
        <div className="fixed inset-0 z-[80] flex justify-end" role="dialog" aria-modal="true" aria-label="Mi Bolsa Simple">
            <button
                type="button"
                aria-label="Cerrar bolsa"
                onClick={closeDrawer}
                className="fixed inset-0 bg-black/50 backdrop-blur-[2px] transition-opacity"
            />

            <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-(--border) bg-(--surface) shadow-2xl">
                <div className="flex items-center justify-between border-b border-(--border) px-5 py-4">
                    <div className="flex items-center gap-2.5">
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-(--button-primary-bg) text-(--accent-contrast)">
                            <IconShoppingBag size={19} />
                        </span>
                        <div>
                            <h2 className="text-base font-bold leading-tight text-(--fg)">Mi Bolsa Simple</h2>
                            <p className="text-xs text-(--fg-muted)">
                                {totalCount} {totalCount === 1 ? 'artículo' : 'artículos'} · Destino: {deliveryLocation.communeName}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={closeDrawer}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-(--border) text-(--fg-muted) hover:border-(--accent) hover:text-(--fg)"
                        aria-label="Cerrar"
                    >
                        <IconX size={17} />
                    </button>
                </div>

                {groupsByStore.length === 0 ? (
                    <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
                        <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-(--accent-subtle) text-(--accent-ink)">
                            <IconShoppingBag size={32} stroke={1.6} />
                        </div>
                        <h3 className="text-base font-bold text-(--fg)">Tu bolsa está vacía</h3>
                        <p className="mt-1 max-w-xs text-xs leading-5 text-(--fg-muted)">
                            Agrega productos directo de vitrinas chilenas verificadas. El 100% de tu compra va a la tienda, sin comisiones ocultas.
                        </p>
                        <Link
                            href="/explorar"
                            onClick={closeDrawer}
                            className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-(--button-primary-bg) px-5 text-xs font-semibold text-(--accent-contrast) hover:opacity-95"
                        >
                            Explorar vitrinas <IconArrowRight size={15} />
                        </Link>
                    </div>
                ) : (
                    <>
                        <div className="flex-1 space-y-4 overflow-y-auto p-4">
                            {groupsByStore.map((group) => {
                                const freeOver = group.freeShippingOverClp;
                                const isSameRegion = !group.storeRegionId || group.storeRegionId === deliveryLocation.regionId;
                                const baseShipRate = isSameRegion ? group.localRateClp : group.nationalRateClp;
                                const remainingForFree =
                                    freeOver != null ? Math.max(0, freeOver - group.subtotalClp) : null;
                                const freePct =
                                    freeOver != null && freeOver > 0
                                        ? Math.min(100, Math.round((group.subtotalClp / freeOver) * 100))
                                        : 0;
                                const savedCoupon = savedCouponsByStore[group.storeId];

                                return (
                                    <div
                                        key={group.storeId}
                                        className="overflow-hidden rounded-2xl border border-(--border) bg-(--bg)"
                                    >
                                        <div className="flex items-center justify-between border-b border-(--border) bg-(--bg-subtle)/70 px-3.5 py-2.5">
                                            <Link
                                                href={`/tienda/${group.storeSlug}`}
                                                onClick={closeDrawer}
                                                className="inline-flex min-w-0 items-center gap-1.5 text-xs font-bold text-(--fg) hover:text-(--accent-ink)"
                                            >
                                                <IconBuildingStore size={15} className="shrink-0 text-(--accent-ink)" />
                                                <span className="truncate">{group.storeName}</span>
                                                {group.storeIsVerified ? (
                                                    <IconShieldCheck size={14} className="shrink-0 text-(--accent-ink)" title="Vitrina Verificada" />
                                                ) : null}
                                            </Link>
                                            <span className="shrink-0 text-2xs font-medium text-(--fg-muted)">
                                                Trato directo · 0% comisión
                                            </span>
                                        </div>

                                        {/* Cálculo real de despacho a la comuna elegida */}
                                        {freeOver != null ? (
                                            <div className="border-b border-(--border) bg-(--surface) px-3.5 py-2">
                                                <div className="mb-1 flex items-center justify-between text-2xs">
                                                    {remainingForFree === 0 ? (
                                                        <span className="inline-flex items-center gap-1 font-semibold text-success">
                                                            <IconTruck size={13} /> Despacho gratis a {deliveryLocation.communeName}
                                                        </span>
                                                    ) : (
                                                        <span className="text-(--fg-muted)">
                                                            Despacho a {deliveryLocation.communeName}:{' '}
                                                            <strong className="text-(--fg)">{formatClp(baseShipRate)}</strong> · Gratis sumando{' '}
                                                            <strong className="text-(--accent-ink)">{formatClp(remainingForFree)}</strong>
                                                        </span>
                                                    )}
                                                    <span className="font-semibold text-(--fg-muted)">{freePct}%</span>
                                                </div>
                                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-(--bg-subtle)">
                                                    <div
                                                        className={`h-full rounded-full transition-all ${
                                                            remainingForFree === 0 ? 'bg-success-solid' : 'bg-(--accent)'
                                                        }`}
                                                        style={{ width: `${freePct}%` }}
                                                    />
                                                </div>
                                            </div>
                                        ) : null}

                                        {savedCoupon ? (
                                            <div className="flex items-center justify-between border-b border-(--border) bg-(--accent-soft) px-3.5 py-1.5 text-2xs text-(--accent-ink)">
                                                <span className="inline-flex items-center gap-1 font-semibold">
                                                    <IconTicket size={13} /> Cupón <strong>{savedCoupon}</strong> listo para aplicar al pagar
                                                </span>
                                            </div>
                                        ) : null}

                                        <div className="divide-y divide-(--border) bg-(--surface)">
                                            {group.items.map((item) => (
                                                <div key={item.key} className="flex gap-3 p-3.5">
                                                    <Link
                                                        href={`/producto/${item.productSlug}`}
                                                        onClick={closeDrawer}
                                                        className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-(--border) bg-(--bg-subtle)"
                                                    >
                                                        {item.imageUrl ? (
                                                            <MediaImage src={item.imageUrl} alt={item.title} className="h-full w-full object-cover" />
                                                        ) : (
                                                            <div className="flex h-full w-full items-center justify-center text-(--fg-muted)">
                                                                <IconShoppingBag size={20} />
                                                            </div>
                                                        )}
                                                    </Link>
                                                    <div className="min-w-0 flex-1">
                                                        <Link
                                                            href={`/producto/${item.productSlug}`}
                                                            onClick={closeDrawer}
                                                            className="line-clamp-2 text-xs font-semibold text-(--fg) hover:text-(--accent-ink)"
                                                        >
                                                            {item.title}
                                                        </Link>
                                                        {item.variantTitle ? (
                                                            <p className="mt-0.5 text-2xs text-(--fg-muted)">{item.variantTitle}</p>
                                                        ) : null}
                                                        <div className="mt-2 flex items-center justify-between gap-2">
                                                            <div className="inline-flex items-center rounded-lg border border-(--border)">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => updateQuantity(item.key, item.quantity - 1)}
                                                                    className="flex h-6 w-6 items-center justify-center text-(--fg-muted) hover:text-(--fg)"
                                                                    aria-label="Restar unidad"
                                                                >
                                                                    <IconMinus size={12} />
                                                                </button>
                                                                <span className="px-2 text-xs font-semibold">{item.quantity}</span>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => updateQuantity(item.key, item.quantity + 1)}
                                                                    className="flex h-6 w-6 items-center justify-center text-(--fg-muted) hover:text-(--fg)"
                                                                    aria-label="Sumar unidad"
                                                                >
                                                                    <IconPlus size={12} />
                                                                </button>
                                                            </div>

                                                            <div className="flex items-center gap-2">
                                                                <span className="text-sm font-bold text-(--fg)">
                                                                    {formatClp(item.unitPriceClp * item.quantity)}
                                                                </span>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => removeItem(item.key)}
                                                                    className="text-(--fg-muted) hover:text-error"
                                                                    aria-label="Quitar producto"
                                                                >
                                                                    <IconTrash size={14} />
                                                                </button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>

                                        <div className="flex items-center justify-between border-t border-(--border) bg-(--bg-subtle)/50 px-3.5 py-2.5">
                                            <div>
                                                <p className="text-2xs text-(--fg-muted)">Subtotal directo</p>
                                                <p className="text-sm font-bold text-(--fg)">{formatClp(group.subtotalClp)}</p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => handleCheckoutStore(group.storeId)}
                                                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-(--button-primary-bg) px-4 text-xs font-semibold text-(--accent-contrast) transition-opacity hover:opacity-95"
                                            >
                                                Pagar a esta vitrina <IconArrowRight size={14} />
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        <div className="border-t border-(--border) bg-(--surface) p-4">
                            <div className="mb-3 flex items-center justify-between">
                                <span className="text-xs text-(--fg-muted)">Total productos ({totalCount})</span>
                                <span className="text-lg font-bold text-(--fg)">{formatClp(totalSubtotalClp)}</span>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <Link
                                    href="/carrito"
                                    onClick={closeDrawer}
                                    className="inline-flex h-10 items-center justify-center rounded-xl border border-(--border) bg-(--bg-subtle) text-xs font-semibold text-(--fg) hover:border-(--accent)"
                                >
                                    Revisar mi bolsa
                                </Link>
                                <button
                                    type="button"
                                    onClick={() => handleCheckoutStore(groupsByStore[0]!.storeId)}
                                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-(--button-primary-bg) text-xs font-semibold text-(--accent-contrast) hover:opacity-95"
                                >
                                    Continuar pago <IconArrowRight size={14} />
                                </button>
                            </div>
                            <p className="mt-2.5 flex items-center justify-center gap-1 text-2xs text-(--fg-muted)">
                                <IconShieldCheck size={13} className="text-(--accent-ink)" />
                                Sesión verificada obligatoria · 100% directo a cada tienda
                            </p>
                        </div>
                    </>
                )}
            </aside>
        </div>
    );
}
