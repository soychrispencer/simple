'use client';

import Link from 'next/link';
import { useState } from 'react';
import { IconArrowRight, IconBuildingStore, IconCheck, IconShieldCheck, IconSparkles } from '@tabler/icons-react';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { trackSellerLead } from '@/lib/analytics';
import { formatClp } from '@/lib/format';

const PLANS = [
    {
        id: 'free',
        name: 'Gratis',
        price: 0,
        subtitle: 'Para publicar tus primeros productos y validar tu vitrina oficial',
        features: [
            'Hasta 10 productos activos',
            '5 fotos por producto',
            '0% comisión por venta',
            'Cobro directo a tu Mercado Pago o transferencia',
        ],
    },
    {
        id: 'pro',
        name: 'Pro',
        price: 19990,
        recommended: true,
        subtitle: 'Para emprendedores, marcas y pymes con ventas semanales',
        features: [
            'Hasta 150 productos activos',
            '12 fotos por producto + variantes (talla, color)',
            'Cupones de descuento e importación CSV',
            'Estadísticas y 2 impulsos destacados al mes',
            'Elegible para sello Tienda Oficial Verificada (RUT)',
        ],
    },
    {
        id: 'enterprise',
        name: 'Negocios',
        price: 49990,
        subtitle: 'Para tiendas consolidadas con catálogo grande y equipo',
        features: [
            'Productos activos ilimitados',
            '20 fotos + video por producto',
            'Equipo multiusuario y colecciones ilimitadas',
            '10 impulsos gratis al mes + prioridad de soporte',
        ],
    },
];

export default function VenderEnSimpleTiendasPage() {
    const [monthlySalesClp, setMonthlySalesClp] = useState(3_500_000);
    const traditionalCommission = Math.round(monthlySalesClp * 0.16);
    const netSavingsVsPro = Math.max(0, traditionalCommission - 19990);

    return (
        <>
            <Header />
            <main className="flex-1 bg-(--bg-canvas) py-12">
                <section className="container-app">
                    <div className="mx-auto max-w-3xl text-center">
                        <span className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-(--accent-border) bg-(--accent-subtle) px-3.5 py-1 text-xs font-bold text-(--accent-ink)">
                            <IconSparkles size={14} /> Para tiendas, marcas y emprendedores en Chile
                        </span>
                        <h1 className="type-hero-title text-(--fg)">
                            Vende en un marketplace real con{' '}
                            <span className="text-(--accent-ink)">0% comisión por venta</span>
                        </h1>
                        <p className="mx-auto mt-3 max-w-2xl text-sm leading-6 text-(--fg-muted) sm:text-base">
                            En otros portales entregas entre el 13% y el 19% de cada producto vendido y esperan semanas para liberar tu dinero. En SimpleTiendas el pago entra directo a tu Mercado Pago o cuenta bancaria.
                        </p>
                        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                            <Link
                                href="/panel/publicar"
                                onClick={() => trackSellerLead('vender_hero')}
                                className="inline-flex h-11 items-center gap-2 rounded-button bg-(--button-primary-bg) px-6 text-sm font-bold text-(--accent-contrast) hover:opacity-95"
                            >
                                <IconBuildingStore size={18} /> Crear mi tienda gratis
                            </Link>
                            <Link
                                href="/tiendas"
                                className="inline-flex h-11 items-center gap-2 rounded-button border border-(--border) bg-(--surface) px-5 text-sm font-semibold text-(--fg) hover:border-(--accent)"
                            >
                                Ver tiendas oficiales activas <IconArrowRight size={16} />
                            </Link>
                        </div>
                    </div>

                    {/* Calculadora de ahorro */}
                    <div className="mx-auto mt-10 max-w-3xl rounded-2xl border border-(--accent-border) bg-(--surface) p-6 shadow-sm">
                        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                            <div>
                                <label htmlFor="sales-slider" className="text-xs font-bold tracking-wider text-(--fg-muted) uppercase">
                                    Ventas mensuales estimadas:
                                </label>
                                <p className="text-3xl font-bold text-(--fg)">{formatClp(monthlySalesClp)}</p>
                            </div>
                            <div className="rounded-xl bg-(--accent-subtle) px-5 py-3 text-right">
                                <p className="text-xs font-semibold text-(--accent-ink)">Ahorro neto frente a 16% de comisión:</p>
                                <p className="text-2xl font-bold text-(--accent-ink)">{formatClp(netSavingsVsPro)} / mes</p>
                            </div>
                        </div>
                        <input
                            id="sales-slider"
                            type="range"
                            min={300000}
                            max={15000000}
                            step={100000}
                            value={monthlySalesClp}
                            onChange={(e) => setMonthlySalesClp(Number(e.target.value))}
                            className="mt-5 w-full accent-(--accent)"
                        />
                        <div className="mt-1.5 flex justify-between text-xs text-(--fg-muted)">
                            <span>$300.000</span>
                            <span>Comisión tradicional (~16%): {formatClp(traditionalCommission)} vs Plan Pro $19.990</span>
                            <span>$15.000.000</span>
                        </div>
                    </div>

                    {/* Planes */}
                    <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
                        {PLANS.map((plan) => (
                            <div
                                key={plan.id}
                                className={`flex flex-col rounded-2xl border bg-(--surface) p-6 ${
                                    plan.recommended
                                        ? 'border-(--accent) ring-2 ring-(--accent)/20'
                                        : 'border-(--border)'
                                }`}
                            >
                                <div className="mb-2 flex items-center justify-between">
                                    <h2 className="text-lg font-bold">{plan.name}</h2>
                                    {plan.recommended ? (
                                        <span className="rounded-full bg-(--button-primary-bg) px-2.5 py-0.5 text-2xs font-bold text-(--accent-contrast)">
                                            Más elegido
                                        </span>
                                    ) : null}
                                </div>
                                <p className="mb-4 text-xs text-(--fg-muted)">{plan.subtitle}</p>
                                <div className="mb-5 flex items-baseline gap-1">
                                    <span className="text-3xl font-bold">{formatClp(plan.price)}</span>
                                    <span className="text-xs text-(--fg-muted)">/ mes · 0% comisión</span>
                                </div>
                                <ul className="mb-6 flex-1 space-y-2.5 text-xs text-(--fg)">
                                    {plan.features.map((feat) => (
                                        <li key={feat} className="flex items-start gap-2">
                                            <IconCheck size={15} className="mt-0.5 shrink-0 text-(--accent-ink)" />
                                            <span>{feat}</span>
                                        </li>
                                    ))}
                                </ul>
                                <Link
                                    href={plan.id === 'free' ? '/panel/publicar' : '/panel/planes'}
                                    className={`inline-flex h-10 items-center justify-center rounded-xl text-sm font-bold transition-colors ${
                                        plan.recommended
                                            ? 'bg-(--button-primary-bg) text-(--accent-contrast) hover:opacity-95'
                                            : 'border border-(--border) bg-(--bg-subtle) text-(--fg) hover:border-(--accent)'
                                    }`}
                                >
                                    {plan.id === 'free' ? 'Empezar gratis' : `Activar Plan ${plan.name}`}
                                </Link>
                            </div>
                        ))}
                    </div>

                    <div className="mt-8 flex items-center justify-center gap-2 text-xs text-(--fg-muted)">
                        <IconShieldCheck size={16} className="text-(--accent-ink)" />
                        <span>Todos los compradores compran con Cuenta Simple verificada para proteger a tu tienda de fraude.</span>
                    </div>
                </section>
            </main>
            <Footer />
        </>
    );
}
