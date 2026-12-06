'use client';

import Link from 'next/link';
import { IconChefHat, IconReceipt, IconToolsKitchen2 } from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { BrandLogo } from '@simple/ui/brand';
import { PanelButton } from '@simple/ui/panel';

/**
 * Landing mínima de T0. Solo describe lo que existe o está en construcción;
 * no promete integraciones (pagos, SII, delivery) que aún no están.
 */
const PILLARS = [
    { icon: IconReceipt, title: 'Vende rápido', description: 'Un punto de venta pensado para la hora punta, en tablet o computador.' },
    { icon: IconToolsKitchen2, title: 'Cocina coordinada', description: 'Cada pedido llega a cocina en orden y sin papelitos.' },
    { icon: IconChefHat, title: 'Tu carta, tu negocio', description: 'Productos, precios y variantes en un solo lugar.' },
];

export default function HomePage() {
    const { isLoggedIn, authLoading, openAuth } = useAuth();

    return (
        <main className="flex min-h-screen flex-col">
            <header className="container-app flex items-center justify-between py-5">
                <BrandLogo appId="simpleresto" size="md" />
                {!authLoading && isLoggedIn ? (
                    <Link href="/panel" className="text-sm font-medium" style={{ color: 'var(--accent-ink)' }}>Ir a mi panel</Link>
                ) : (
                    <button type="button" onClick={() => openAuth('login')} className="text-sm font-medium" style={{ color: 'var(--fg-secondary, var(--fg))' }}>
                        Iniciar sesión
                    </button>
                )}
            </header>

            <section className="container-app flex flex-1 flex-col justify-center py-12 md:py-20">
                <p className="mb-4 inline-flex w-fit items-center gap-2 rounded-full px-3 py-1 text-xs font-medium" style={{ background: 'var(--accent-soft)', color: 'var(--accent-ink)' }}>
                    En construcción · acceso anticipado
                </p>
                <h1 className="max-w-3xl text-4xl font-semibold tracking-tight md:text-6xl" style={{ fontFamily: 'var(--font-display, inherit)' }}>
                    El sistema operativo de tu negocio gastronómico
                </h1>
                <p className="mt-5 max-w-2xl text-base md:text-lg" style={{ color: 'var(--fg-secondary, var(--fg-muted))' }}>
                    SimpleResto conecta la venta, la caja, la cocina y los resultados de restaurantes, cafeterías y food trucks en una sola app.
                </p>
                <div className="mt-8 flex flex-wrap gap-3">
                    {!authLoading && isLoggedIn ? (
                        <Link href="/panel" className="inline-flex h-12 items-center rounded-xl px-6 text-sm font-semibold" style={{ background: 'var(--button-primary-bg)', color: 'var(--button-primary-color)' }}>
                            Configurar mi local
                        </Link>
                    ) : (
                        <>
                            <PanelButton variant="primary" className="h-12 px-6" onClick={() => openAuth('register')}>Crear cuenta</PanelButton>
                            <PanelButton variant="secondary" className="h-12 px-6" onClick={() => openAuth('login')}>Ya tengo cuenta</PanelButton>
                        </>
                    )}
                </div>

                <ul className="mt-16 grid gap-4 md:grid-cols-3">
                    {PILLARS.map(({ icon: Icon, title, description }) => (
                        <li key={title} className="rounded-2xl border p-5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                            <span className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl" style={{ background: 'var(--accent-soft)', color: 'var(--accent-ink)' }}>
                                <Icon size={20} stroke={1.8} />
                            </span>
                            <p className="font-semibold">{title}</p>
                            <p className="mt-1 text-sm" style={{ color: 'var(--fg-muted)' }}>{description}</p>
                        </li>
                    ))}
                </ul>
            </section>
        </main>
    );
}
