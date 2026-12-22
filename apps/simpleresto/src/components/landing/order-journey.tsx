'use client';

import { useState, type ReactNode } from 'react';
import { IconCash, IconChartBar, IconCheck, IconChefHat, IconClock, IconCreditCard, IconQrcode, IconUser } from '@tabler/icons-react';

type StepKey = 'pide' | 'cocina' | 'caja' | 'ventas';

/** El mismo pedido de ejemplo en las cuatro pantallas. */
const ITEMS = [
    { quantity: 2, name: 'Latte', detail: 'Leche de avena', price: '$7.000' },
    { quantity: 1, name: 'Croissant', detail: 'De mantequilla', price: '$2.500' },
];

const STEPS: Array<{ key: StepKey; chip: string; icon: typeof IconUser; headline: string; description: string }> = [
    { key: 'pide', chip: 'La mesa pide', icon: IconQrcode, headline: 'Escanean el QR y piden.', description: 'Tu carta con fotos, opciones y lo que queda hoy. Sin descargar nada ni crear una cuenta.' },
    { key: 'cocina', chip: 'La cocina prepara', icon: IconChefHat, headline: 'La comanda llega sola a la cocina.', description: 'Suena, muestra las notas y marca cuánto lleva esperando cada mesa. Funciona en la tablet que ya tienes.' },
    { key: 'caja', chip: 'La caja cobra', icon: IconCash, headline: 'Cobras y la caja cuadra.', description: 'Efectivo con vuelto, tarjeta o Mercado Pago con tu propia cuenta. Al cerrar, sabes si falta o sobra.' },
    { key: 'ventas', chip: 'Tú revisas', icon: IconChartBar, headline: 'Sabes cómo va el día.', description: 'Ventas por hora, lo más pedido y cuánto demora tu cocina, desde tu teléfono.' },
];

/** Recorrido de un pedido por el local: cada paso muestra la pantalla que lo recibe. */
export function OrderJourney({ children }: { children: ReactNode }) {
    const [activeKey, setActiveKey] = useState<StepKey>('pide');
    const active = STEPS.find((step) => step.key === activeKey) ?? STEPS[0];
    return (
        <>
            <div role="group" aria-label="Recorrido de un pedido" className="rl-chips mt-9">
                {STEPS.map(({ key, chip, icon: Icon }) => (
                    <button key={key} type="button" aria-pressed={key === activeKey} onClick={() => setActiveKey(key)} className="rl-chip">
                        <span className="rl-chip-icon"><Icon size={17} stroke={2} aria-hidden /></span>
                        {chip}
                    </button>
                ))}
            </div>
            <div className="rl-stage mt-6">
                <div key={active.key} className="rl-enter">
                    <h2 className="rl-title">{active.headline}</h2>
                    <p className="mt-4 max-w-md text-[17px] leading-relaxed">{active.description}</p>
                    <div className="mt-7">{children}</div>
                </div>
                <figure key={`${active.key}-pantalla`} className="rl-enter min-w-0">
                    <div className="rl-screen">
                        {active.key === 'pide' ? <OrderScreen /> : active.key === 'cocina' ? <KitchenScreen /> : active.key === 'caja' ? <TillScreen /> : <SalesScreen />}
                    </div>
                    <figcaption className="mt-3 text-center text-xs font-medium">Ejemplo ilustrativo</figcaption>
                </figure>
            </div>
        </>
    );
}

function ScreenHeader({ title, hint, aside }: { title: string; hint: string; aside: ReactNode }) {
    return (
        <div className="flex items-start justify-between gap-3">
            <div>
                <p className="font-display text-xl font-semibold tracking-tight">{title}</p>
                <p className="mt-0.5 text-[13px] text-fg-muted">{hint}</p>
            </div>
            {aside}
        </div>
    );
}

function OrderScreen() {
    return (
        <>
            <ScreenHeader title="Tu pedido" hint="Café Central" aside={<span className="rl-tag">Mesa 4</span>} />
            <ul className="mt-5 grid gap-2.5">
                {ITEMS.map((item) => (
                    <li key={item.name} className="flex items-center gap-3 rounded-xl border p-3 border-border">
                        <span className="ro-qty">{item.quantity}</span>
                        <span className="min-w-0 flex-1">
                            <span className="block text-sm font-semibold">{item.name}</span>
                            <span className="block text-[13px] text-fg-muted">{item.detail}</span>
                        </span>
                        <span className="text-sm font-semibold tabular-nums">{item.price}</span>
                    </li>
                ))}
            </ul>
            <p className="rl-action mt-5 justify-between"><span>Enviar pedido</span><span className="tabular-nums">$9.500</span></p>
        </>
    );
}

function KitchenScreen() {
    return (
        <>
            <ScreenHeader title="Mesa 4" hint="Pedido #27 · Camila" aside={<span className="rl-tag"><IconClock size={14} stroke={2.2} aria-hidden /> 3 min</span>} />
            <ul className="mt-6 grid gap-4">
                {ITEMS.map((item) => (
                    <li key={item.name} className="flex gap-3.5">
                        <span className="rl-count">{item.quantity}</span>
                        <span>
                            <span className="block text-xl font-semibold tracking-tight">{item.name}</span>
                            <span className="block text-sm text-fg-secondary">{item.detail}</span>
                        </span>
                    </li>
                ))}
            </ul>
            <p className="rl-action rl-action-ready mt-6 justify-center"><IconCheck size={18} stroke={2.4} aria-hidden /> Listo para llevar</p>
        </>
    );
}

function TillScreen() {
    return (
        <>
            <ScreenHeader title="$9.500" hint="Mesa 4 · Pedido #27" aside={<span className="rl-tag">Por cobrar</span>} />
            <div className="mt-5 grid grid-cols-3 gap-2 text-center text-[13px] font-semibold">
                <span className="rl-method" data-active="true"><IconCash size={20} stroke={1.8} aria-hidden /> Efectivo</span>
                <span className="rl-method"><IconCreditCard size={20} stroke={1.8} aria-hidden /> Tarjeta</span>
                <span className="rl-method"><IconQrcode size={20} stroke={1.8} aria-hidden /> Mercado Pago</span>
            </div>
            <dl className="mt-5 grid gap-3 text-sm">
                <div className="flex justify-between"><dt className="text-fg-muted">Recibido</dt><dd className="font-semibold tabular-nums">$10.000</dd></div>
                <div className="flex justify-between border-t pt-3 border-border"><dt className="text-fg-muted">Vuelto</dt><dd className="font-display text-xl font-semibold tabular-nums">$500</dd></div>
            </dl>
            <p className="rl-action mt-5 justify-center">Cobrar</p>
        </>
    );
}

const HOURS = [18, 34, 52, 40, 66, 92, 74, 38, 30, 48, 70, 58];

function SalesScreen() {
    return (
        <>
            <ScreenHeader title="$386.400" hint="Ventas de hoy" aside={<span className="rl-tag">42 pedidos</span>} />
            <div className="rl-bars mt-6" aria-hidden>
                {HOURS.map((height, index) => (
                    <svg key={index} className="rr-bar"><rect width="100%" y={`${100 - height}%`} height="110%" rx="4" /></svg>
                ))}
            </div>
            <div className="mt-2 flex justify-between text-xs text-fg-muted" aria-hidden><span>09 h</span><span>14 h</span><span>20 h</span></div>
            <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl border p-3 border-border"><dt className="text-[13px] text-fg-muted">Lo más pedido</dt><dd className="mt-0.5 font-semibold">Latte · 31</dd></div>
                <div className="rounded-xl border p-3 border-border"><dt className="text-[13px] text-fg-muted">Preparación</dt><dd className="mt-0.5 font-semibold">8 min</dd></div>
            </dl>
        </>
    );
}
