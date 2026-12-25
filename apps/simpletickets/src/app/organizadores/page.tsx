'use client';

import Link from 'next/link';
import { useState } from 'react';
import { IconCheck, IconChevronDown } from '@tabler/icons-react';
import { SimpleAction, SimpleTabs } from '@simple/ui/layout';
import { TicketsPage } from '@/components/layout/tickets-page';
import { formatClp } from '@/lib/format';

const PLANS = [
    { id: 'free', name: 'Gratis', price: 0, cadence: 'Tu primer evento', features: ['1 evento publicado', 'Entradas con código QR', 'Lista de asistentes y puerta'] },
    { id: 'event', name: 'Evento', price: 9990, cadence: 'por evento', features: ['Cupones y cortesías', 'Reportes y planillas'] },
    { id: 'pro', name: 'Pro', price: 19990, cadence: 'al mes', recommended: true, features: ['Varios eventos a la vez', 'Butacas y lista de espera', 'Tu equipo, con permisos'] },
    { id: 'producer', name: 'Productora', price: 39990, cadence: 'al mes', features: ['Varias marcas', 'Promotores con enlace propio', 'Conexión con otros sistemas'] },
];

const STEPS = [
    { title: 'Publica', text: 'Escribe lo que tienes o sube el afiche. Define entradas, cupos y precios.' },
    { title: 'Cobra', text: 'Con Mercado Pago o transferencia. El dinero entra directo a tu cuenta.' },
    { title: 'Abre la puerta', text: 'Tu equipo escanea con el celular. Funciona incluso si se corta internet.' },
];

const FEATURES = [
    { id: 'venta', label: 'Vender', items: ['Precios por etapas que cambian solos', 'Mapa de butacas y mesas', 'Packs, abonos y precio libre', 'Adicionales antes y después de comprar', 'Venta dentro de tu propio sitio'] },
    { id: 'difusion', label: 'Difundir', items: ['Enlaces y comisiones para promotores', 'Premios por invitar amigos', 'Mensajes a asistentes y seguidores', 'Recordatorio de compras sin terminar', 'De dónde llega cada compra'] },
    { id: 'puerta', label: 'Controlar la puerta', items: ['QR que cambia solo cada 20 segundos', 'Escáner que sigue sin conexión', 'Salir y volver a entrar', 'Taquilla con efectivo o tarjeta', 'Saldo para consumir con la misma entrada'] },
    { id: 'confianza', label: 'Dar confianza', items: ['Reventa oficial, nunca más cara', 'Devoluciones en línea', 'Fila virtual para lanzamientos', 'Lista de espera automática', 'Opiniones solo de quienes compraron'] },
];

const FAQS = [
    { q: '¿De verdad no cobran comisión por entrada?', a: 'Así es. Pagas un plan o un monto por evento, nunca un porcentaje de lo que vendes. Quien compra paga el precio publicado.' },
    { q: '¿Mercado Pago cobra algo?', a: 'Sí. Mercado Pago aplica su propia tarifa y sus plazos en tu cuenta. También puedes recibir transferencias.' },
    { q: '¿Quién recibe el dinero?', a: 'Tú, directo. Conectas tu Mercado Pago y cada venta entra ahí.' },
    { q: '¿Qué pasa si alguien repite el código?', a: 'Cada código sirve una sola vez y todas las puertas comparten la información. También puedes activar el QR que cambia solo. Si se corta internet, usa un solo equipo por puerta.' },
];

export default function OrganizersPage() {
    const [tickets, setTickets] = useState(500);
    const [price, setPrice] = useState(15000);
    const [fee, setFee] = useState('10');
    const [feature, setFeature] = useState(FEATURES[0].id);
    const saved = Math.round((tickets * price * Number(fee)) / 100);

    return (
        <TicketsPage>
            <div className="container-app simple-enter grid grid-cols-[minmax(0,1fr)] gap-4 pt-3 pb-12 lg:gap-6 lg:pt-8 lg:pb-16">
                <header className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-end lg:gap-10">
                    <div>
                        <h1 className="type-hero-title max-w-[13ch]">Tu evento, tu dinero</h1>
                        <p className="mt-4 max-w-[44ch] text-lg text-(--fg-muted)">Vende entradas sin comisión, cobra en tu cuenta y controla la puerta desde el celular.</p>
                    </div>
                    <SimpleAction href="/panel/eventos/nuevo" LinkComponent={Link}>Crear un evento</SimpleAction>
                </header>

                <section className="simple-card simple-card--signal mt-4 grid gap-6 p-6 lg:grid-cols-2 lg:gap-16 lg:p-6" aria-labelledby="ahorro">
                    <div>
                        <h2 id="ahorro" className="text-xl font-semibold tracking-tight">Lo que no pagarías en comisión</h2>
                        <p className="mt-2 text-[2.75rem] leading-none font-semibold tracking-tighter tabular-nums lg:text-[4.5rem]" aria-live="polite">{formatClp(saved)}</p>
                        <p className="mt-4 text-sm">Es un ejemplo: cada ticketera cobra la suya. No incluye la tarifa de Mercado Pago.</p>
                    </div>
                    <div className="grid gap-5">
                        <label className="grid gap-2">
                            <span className="flex justify-between gap-3"><span>Entradas</span><span className="font-semibold tabular-nums">{tickets.toLocaleString('es-CL')}</span></span>
                            <input type="range" min={50} max={3000} step={50} value={tickets} onChange={(event) => setTickets(Number(event.target.value))} className="h-11 w-full accent-black" />
                        </label>
                        <label className="grid gap-2">
                            <span className="flex justify-between gap-3"><span>Precio de cada una</span><span className="font-semibold tabular-nums">{formatClp(price)}</span></span>
                            <input type="range" min={3000} max={60000} step={1000} value={price} onChange={(event) => setPrice(Number(event.target.value))} className="h-11 w-full accent-black" />
                        </label>
                        <div className="flex items-center justify-between gap-3">
                            <span>Con una comisión de</span>
                            <div className="flex gap-1">
                                {['8', '10', '12'].map((value) => (
                                    <button key={value} type="button" aria-pressed={fee === value} onClick={() => setFee(value)} className={`h-11 rounded-button px-4 font-semibold ${fee === value ? 'bg-black text-white' : ''}`}>{value}%</button>
                                ))}
                            </div>
                        </div>
                    </div>
                </section>

                <ol className="grid gap-3 lg:grid-cols-3 lg:gap-4">
                    {STEPS.map((step, index) => (
                        <li key={step.title} className="simple-card flex gap-4 p-6">
                            <span className="simple-row__icon" aria-hidden>{index + 1}</span>
                            <div>
                                <h2 className="text-xl font-semibold tracking-tight">{step.title}</h2>
                                <p className="mt-1 text-(--fg-muted)">{step.text}</p>
                            </div>
                        </li>
                    ))}
                </ol>

                <section className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-4">
                    <h2 className="type-section-title">Todo incluido</h2>
                    <SimpleTabs label="Qué quieres hacer" items={FEATURES} value={feature} onChange={setFeature} />
                    <ul className="simple-card grid gap-x-10 px-6 py-3 sm:grid-cols-2">
                        {FEATURES.find((group) => group.id === feature)?.items.map((item) => <li key={item} className="flex min-h-12 items-center gap-3"><IconCheck size={20} className="shrink-0" aria-hidden />{item}</li>)}
                    </ul>
                </section>

                <section id="planes" className="mt-6 grid scroll-mt-24 gap-4">
                    <h2 className="type-section-title">Planes</h2>
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        {PLANS.map((plan) => (
                            <article key={plan.id} className={`simple-card flex flex-col gap-5 p-6 ${plan.recommended ? 'simple-card--ink' : ''}`}>
                                <div>
                                    <h3 className="text-xl font-semibold tracking-tight">{plan.name}</h3>
                                    <p className="mt-3 text-[2.25rem] leading-none font-semibold tracking-tight">{formatClp(plan.price)}</p>
                                    <p className="mt-1.5 text-sm opacity-70">{plan.cadence}</p>
                                </div>
                                <ul className="grid flex-1 content-start gap-2.5">
                                    {plan.features.map((item) => <li key={item} className="flex gap-2.5"><IconCheck size={20} className="mt-0.5 shrink-0" aria-hidden />{item}</li>)}
                                </ul>
                                <Link href={plan.id === 'free' ? '/panel/eventos/nuevo' : '/panel/planes'} className={`simple-chip w-full ${plan.recommended ? 'bg-(--app-color)! text-black!' : 'simple-chip--soft'}`}>
                                    {plan.id === 'free' ? 'Empezar gratis' : `Elegir ${plan.name}`}
                                </Link>
                            </article>
                        ))}
                    </div>
                    <p className="text-sm text-(--fg-muted)">Precios de lanzamiento: pueden cambiar antes de la apertura oficial.</p>
                </section>

                <section className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                    <h2 className="type-section-title">Preguntas</h2>
                    <div className="simple-card px-6 py-2">
                        {FAQS.map((item) => (
                            <details key={item.q} className="simple-faq">
                                <summary>{item.q}<IconChevronDown size={20} aria-hidden /></summary>
                                <p className="max-w-prose pb-5 text-(--fg-muted)">{item.a}</p>
                            </details>
                        ))}
                    </div>
                </section>
            </div>
        </TicketsPage>
    );
}
