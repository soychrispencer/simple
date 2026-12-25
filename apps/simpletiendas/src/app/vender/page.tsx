'use client';

import Link from 'next/link';
import { useState } from 'react';
import { IconCheck } from '@tabler/icons-react';
import { SimpleAction } from '@simple/ui/layout';
import { StoreFrame } from '@/components/layout/store-frame';
import { trackSellerLead } from '@/lib/analytics';
import { formatClp } from '@/lib/format';

const PRO_PRICE = 19990;
/** Comisión de ejemplo para comparar; cada portal cobra la suya. */
const SAMPLE_COMMISSION = 0.16;

const PLANS = [
    { id: 'free', name: 'Gratis', price: 0, features: ['Hasta 10 productos', '5 fotos por producto', 'Mercado Pago o transferencia'] },
    { id: 'pro', name: 'Pro', price: PRO_PRICE, recommended: true, features: ['Hasta 150 productos', '12 fotos, tallas y colores', 'Cupones y carga desde planilla', 'Estadísticas y 2 destacados al mes', 'Puedes verificar tu RUT'] },
    { id: 'enterprise', name: 'Negocios', price: 49990, features: ['Productos sin límite', '20 fotos y video por producto', 'Varias personas en la tienda', '10 destacados al mes', 'Soporte prioritario'] },
];

export default function VenderPage() {
    const [sales, setSales] = useState(3_500_000);
    const commission = Math.round(sales * SAMPLE_COMMISSION);
    const savings = Math.max(0, commission - PRO_PRICE);

    return (
        <StoreFrame>
            <div className="container-app simple-enter grid grid-cols-[minmax(0,1fr)] gap-4 pt-3 pb-12 lg:gap-6 lg:pt-8 lg:pb-16">
                <header className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-end lg:gap-10">
                    <div>
                        <h1 className="type-hero-title max-w-[14ch]">Vende y recibe todo lo que cobras</h1>
                        <p className="mt-4 max-w-[46ch] text-lg text-(--fg-muted)">Sin comisión por venta. El pago entra directo a tu Mercado Pago o a tu cuenta.</p>
                    </div>
                    <div onClickCapture={() => trackSellerLead('vender_hero')}><SimpleAction href="/panel/publicar" LinkComponent={Link}>Abrir mi tienda</SimpleAction></div>
                </header>

                <section className="simple-card simple-card--signal mt-4 grid gap-6 p-6 lg:p-10" aria-labelledby="ahorro">
                    <div>
                        <h2 id="ahorro" className="font-semibold">Lo que te quedaría de más cada mes</h2>
                        <p className="mt-2 text-[2.75rem] leading-none font-semibold tracking-tighter tabular-nums lg:text-[4.5rem]" aria-live="polite">{formatClp(savings)}</p>
                    </div>
                    <label className="grid gap-3">
                        <span className="flex justify-between gap-3"><span>Si vendes al mes</span><span className="font-semibold tabular-nums">{formatClp(sales)}</span></span>
                        <input type="range" min={300000} max={15000000} step={100000} value={sales} onChange={(event) => setSales(Number(event.target.value))} className="h-11 w-full accent-black" />
                    </label>
                    <p className="text-sm">Ejemplo: un portal con 16% de comisión te cobraría {formatClp(commission)}. El plan Pro cuesta {formatClp(PRO_PRICE)}.</p>
                </section>

                <section className="mt-6 grid gap-4">
                    <h2 className="type-section-title">Planes</h2>
                    <div className="grid gap-4 md:grid-cols-3">
                        {PLANS.map((plan) => (
                            <article key={plan.id} className={`simple-card flex flex-col gap-5 p-6 ${plan.recommended ? 'simple-card--ink' : ''}`}>
                                <div>
                                    <h3 className="text-xl font-semibold tracking-tight">{plan.name}</h3>
                                    <p className="mt-3 text-[2.25rem] leading-none font-semibold tracking-tight">{formatClp(plan.price)}</p>
                                    <p className="mt-1.5 text-sm opacity-70">{plan.price === 0 ? 'Para siempre' : 'al mes'}</p>
                                </div>
                                <ul className="grid flex-1 content-start gap-2.5">
                                    {plan.features.map((feature) => <li key={feature} className="flex gap-2.5"><IconCheck size={20} className="mt-0.5 shrink-0" aria-hidden />{feature}</li>)}
                                </ul>
                                <Link href={plan.id === 'free' ? '/panel/publicar' : '/panel/planes'} className={`simple-chip w-full justify-center ${plan.recommended ? 'bg-(--app-color)! text-black!' : 'simple-chip--soft'}`}>
                                    {plan.id === 'free' ? 'Empezar gratis' : `Elegir ${plan.name}`}
                                </Link>
                            </article>
                        ))}
                    </div>
                </section>
            </div>
        </StoreFrame>
    );
}
