'use client';

import { MediaImage } from '@simple/ui/content';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { IconArrowRight, IconShieldCheck, IconShoppingBag, IconTrash } from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { useCart } from '@/context/cart-context';
import { formatClp } from '@/lib/format';

export default function CarritoPage() {
    const router = useRouter();
    const { isLoggedIn, openAuth } = useAuth();
    const { groupsByStore, updateQuantity, removeItem } = useCart();

    const handleProceedToCheckout = (storeId: string) => {
        const target = `/checkout/${storeId}`;
        if (!isLoggedIn) {
            openAuth('login', {
                returnTo: target,
                contextLabel: 'Por seguridad antifraude, inicia sesión con tu Cuenta Simple verificada antes de pagar.',
            });
            return;
        }
        router.push(target);
    };

    return (
        <>
            <Header />
            <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10">
                <div className="mb-6">
                    <h1 className="type-public-title">Tu bolsa de compra</h1>
                    <p className="mt-1 text-xs text-(--fg-muted) sm:text-sm">
                        Agrupamos tu bolsa por tienda porque pagas 100% directo a cada vendedor, sin comisiones de plataforma.
                    </p>
                </div>

                {groupsByStore.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-(--border) bg-(--surface) p-12 text-center">
                        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-(--accent-subtle) text-(--accent-ink)">
                            <IconShoppingBag size={26} />
                        </div>
                        <h2 className="mb-1 text-base font-semibold">Tu bolsa está vacía</h2>
                        <p className="mb-5 text-sm text-(--fg-muted)">Explora productos nuevos y usados de tiendas verificadas en Chile.</p>
                        <Link
                            href="/explorar"
                            className="inline-flex h-10 items-center gap-2 rounded-xl bg-(--button-primary-bg) px-5 text-sm font-semibold text-(--accent-contrast)"
                        >
                            Explorar productos <IconArrowRight size={16} />
                        </Link>
                    </div>
                ) : (
                    <div className="space-y-6">
                        {groupsByStore.map((group) => (
                            <section key={group.storeId} className="overflow-hidden rounded-2xl border border-(--border) bg-(--surface)">
                                <div className="flex items-center justify-between border-b border-(--border) bg-(--bg-subtle) px-5 py-3.5">
                                    <Link
                                        href={`/tienda/${group.storeSlug}`}
                                        className="inline-flex items-center gap-1.5 text-sm font-bold hover:text-(--accent-ink)"
                                    >
                                        <span>{group.storeName}</span>
                                        {group.storeIsVerified ? (
                                            <IconShieldCheck size={16} className="text-(--accent-ink)" />
                                        ) : null}
                                    </Link>
                                    <span className="text-xs text-(--fg-muted)">{group.totalUnits} artículo(s)</span>
                                </div>

                                <div className="divide-y divide-(--border) px-5">
                                    {group.items.map((item) => (
                                        <div key={item.key} className="flex items-center gap-4 py-4">
                                            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-(--border) bg-(--bg-subtle)">
                                                {item.imageUrl ? (
                                                    <MediaImage src={item.imageUrl} alt={item.title} className="h-full w-full object-cover" />
                                                ) : null}
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <Link href={`/producto/${item.productSlug}`} className="truncate text-sm font-semibold hover:text-(--accent-ink)">
                                                    {item.title}
                                                </Link>
                                                {item.variantTitle ? (
                                                    <p className="text-xs text-(--fg-muted)">Opción: {item.variantTitle}</p>
                                                ) : null}
                                                <p className="mt-0.5 text-sm font-bold">{formatClp(item.unitPriceClp)}</p>
                                            </div>

                                            <div className="inline-flex items-center rounded-xl border border-(--border)">
                                                <button aria-label="Quitar una unidad"
                                                    type="button"
                                                    onClick={() => updateQuantity(item.key, item.quantity - 1)}
                                                    className="h-8 w-8 text-sm font-bold"
                                                >
                                                    -
                                                </button>
                                                <span className="px-2.5 text-xs font-semibold">{item.quantity}</span>
                                                <button aria-label="Agregar una unidad"
                                                    type="button"
                                                    onClick={() => updateQuantity(item.key, item.quantity + 1)}
                                                    className="h-8 w-8 text-sm font-bold"
                                                >
                                                    +
                                                </button>
                                            </div>

                                            <button
                                                type="button"
                                                onClick={() => removeItem(item.key)}
                                                title="Quitar"
                                                className="p-1.5 text-(--fg-muted) hover:text-error"
                                            >
                                                <IconTrash size={16} />
                                            </button>
                                        </div>
                                    ))}
                                </div>

                                <div className="flex flex-col items-stretch justify-between gap-3 border-t border-(--border) bg-(--bg-subtle)/50 px-5 py-4 sm:flex-row sm:items-center">
                                    <div>
                                        <p className="text-xs text-(--fg-muted)">Subtotal productos (0% comisión Simple):</p>
                                        <p className="text-lg font-bold">{formatClp(group.subtotalClp)}</p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => handleProceedToCheckout(group.storeId)}
                                        className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-(--button-primary-bg) px-6 text-sm font-semibold text-(--accent-contrast) hover:opacity-95"
                                    >
                                        <span>Continuar compra en {group.storeName}</span>
                                        <IconArrowRight size={16} />
                                    </button>
                                </div>
                            </section>
                        ))}
                    </div>
                )}
            </main>
            <Footer />
        </>
    );
}
