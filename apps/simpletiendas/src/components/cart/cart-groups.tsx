'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { IconMinus, IconPlus, IconTrash } from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { BrandIcon } from '@simple/ui/brand';
import { MediaImage } from '@simple/ui/content';
import { SimpleAction } from '@simple/ui/layout';
import { useCart } from '@/context/cart-context';
import { formatClp } from '@/lib/format';

/** El carro, separado por tienda: cada una se paga por su cuenta. */
export function CartGroups({ onLeave }: {
    /** Al salir hacia otra página (cierra el carro lateral). */
    onLeave?: () => void;
}) {
    const router = useRouter();
    const { isLoggedIn, openAuth } = useAuth();
    const { groupsByStore, updateQuantity, removeItem, deliveryLocation, savedCouponsByStore } = useCart();

    const pay = (storeId: string) => {
        onLeave?.();
        const returnTo = `/checkout/${storeId}`;
        if (isLoggedIn) router.push(returnTo);
        else openAuth('login', { returnTo, contextLabel: 'Inicia sesión para pagar tu compra.' });
    };

    if (groupsByStore.length === 0) {
        return (
            <div className="simple-card grid justify-items-center gap-3 px-6 py-12 text-center">
                <BrandIcon appId="simpletiendas" size="xl" />
                <p className="text-xl font-semibold tracking-tight">Tu carro está vacío</p>
                <Link href="/explorar" onClick={onLeave} className="simple-chip simple-chip--ink">Ver productos</Link>
            </div>
        );
    }

    return (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
            {groupsByStore.length > 1 ? <p className="text-(--fg-muted)">Compras en {groupsByStore.length} tiendas: cada una se paga por separado.</p> : null}
            {groupsByStore.map((group) => {
                const freeOver = group.freeShippingOverClp;
                const sameRegion = !group.storeRegionId || group.storeRegionId === deliveryLocation.regionId;
                const missing = freeOver != null ? Math.max(0, freeOver - group.subtotalClp) : null;
                const coupon = savedCouponsByStore[group.storeId];
                return (
                    <section key={group.storeId} className="simple-card grid grid-cols-[minmax(0,1fr)] gap-4 p-5">
                        <h2 className="truncate text-xl font-semibold tracking-tight">
                            <Link href={`/tienda/${group.storeSlug}`} onClick={onLeave}>{group.storeName}</Link>
                        </h2>
                        <ul>
                            {group.items.map((item) => (
                                <li key={item.key} className="simple-row items-start!">
                                    <Link href={`/producto/${item.productSlug}`} onClick={onLeave} className="size-20 shrink-0 overflow-hidden rounded-[1.25rem] bg-(--bg-muted)" tabIndex={-1} aria-hidden>
                                        {item.imageUrl ? <MediaImage src={item.imageUrl} alt="" className="size-full object-cover" /> : null}
                                    </Link>
                                    <div className="min-w-0 flex-1">
                                        <Link href={`/producto/${item.productSlug}`} onClick={onLeave} className="line-clamp-2 font-semibold">{item.title}</Link>
                                        {item.variantTitle ? <p className="text-sm text-(--fg-muted)">{item.variantTitle}</p> : null}
                                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex items-center rounded-full bg-(--bg-subtle)" role="group" aria-label={`Cantidad de ${item.title}`}>
                                                <button type="button" className="flex size-11 items-center justify-center" onClick={() => updateQuantity(item.key, item.quantity - 1)} aria-label={item.quantity > 1 ? 'Quitar uno' : 'Sacar del carro'}>
                                                    {item.quantity > 1 ? <IconMinus size={18} /> : <IconTrash size={18} />}
                                                </button>
                                                <span className="min-w-6 text-center font-semibold tabular-nums">{item.quantity}</span>
                                                <button type="button" className="flex size-11 items-center justify-center" onClick={() => updateQuantity(item.key, item.quantity + 1)} disabled={item.quantity >= (item.maxStock || 99)} aria-label="Agregar uno"><IconPlus size={18} /></button>
                                            </div>
                                            <span className="font-semibold">{formatClp(item.unitPriceClp * item.quantity)}</span>
                                        </div>
                                        {item.quantity > 1 ? <button type="button" className="simple-link text-sm text-(--fg-muted)" onClick={() => removeItem(item.key)}>Sacar del carro</button> : null}
                                    </div>
                                </li>
                            ))}
                        </ul>
                        {missing != null ? (
                            <div className="grid gap-2">
                                <p className="text-sm text-(--fg-muted)">{missing === 0 ? 'Tu envío es gratis' : `Te faltan ${formatClp(missing)} para el envío gratis`}</p>
                                <progress className="simple-progress" max={freeOver || 1} value={Math.min(group.subtotalClp, freeOver || 1)} aria-label="Avance hacia el envío gratis" />
                            </div>
                        ) : null}
                        <dl className="grid gap-1 text-(--fg-muted)">
                            <div className="flex justify-between gap-3"><dt>Envío a {deliveryLocation.communeName}</dt><dd>{missing === 0 ? 'Gratis' : formatClp(sameRegion ? group.localRateClp : group.nationalRateClp)}</dd></div>
                            {coupon ? <div className="flex justify-between gap-3"><dt>Cupón</dt><dd>{coupon}</dd></div> : null}
                        </dl>
                        <SimpleAction onClick={() => pay(group.storeId)} detail={`${formatClp(group.subtotalClp)} en productos`}>Ir a pagar</SimpleAction>
                    </section>
                );
            })}
        </div>
    );
}
