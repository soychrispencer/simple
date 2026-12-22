'use client';

import Link from 'next/link';
import { IconArrowRight, IconChevronDown, IconMoped, IconPhoto, IconQrcode, IconReceipt, IconUsers } from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { BrandLogo } from '@simple/ui/brand';
import { OrderJourney } from '@/components/landing/order-journey';
import { ThemeToggle } from '@/components/theme-toggle';

/** Solo describe lo que la app hace hoy; lo que depende de una cuenta externa lo dice. */
const FEATURES = [
    { icon: IconPhoto, title: 'Tu carta en un enlace', description: 'Fotos, precios, opciones y agotados al día. Para compartir en redes o imprimir en un QR.', wide: true },
    { icon: IconQrcode, title: 'Un QR por mesa', description: 'Cada pedido llega con el nombre de su mesa. Descarga los códigos listos para imprimir.', wide: true },
    { icon: IconMoped, title: 'Delivery con Uber Direct', description: 'Recibe pedidos a domicilio desde tu carta y envíalos con tu propia cuenta de Uber Direct.' },
    { icon: IconReceipt, title: 'Caja por turno', description: 'Aperturas, retiros y cierre con diferencia. Cada cobro queda con su responsable.' },
    { icon: IconUsers, title: 'Salón a la vista', description: 'Qué mesa espera, cuál está lista y cuál falta cobrar, en vivo.' },
];

const STEPS = [
    { title: 'Crea tu local', detail: 'Nombre, tipo de negocio y horario.' },
    { title: 'Arma tu carta', detail: 'Productos con foto, precio y opciones.' },
    { title: 'Imprime los QR', detail: 'Ponlos en las mesas y recibe el primer pedido.' },
];

const QUESTIONS = [
    { question: '¿Cuánto cuesta?', answer: 'Es gratis durante el lanzamiento. No te pedimos un medio de pago para empezar.' },
    { question: '¿Tengo que comprar equipos?', answer: 'No. Funciona en el navegador del teléfono, la tablet o el computador que ya tienes.' },
    { question: '¿Quién recibe el dinero de mis ventas?', answer: 'Tú. Los pagos en línea van directo a tu cuenta de Mercado Pago. El efectivo y la tarjeta los cobras como siempre y quedan registrados en la caja.' },
    { question: '¿Emite boletas?', answer: 'Todavía no. SimpleResto registra tus ventas, pero las boletas las sigues emitiendo con tu sistema actual.' },
    { question: '¿Qué necesito para el delivery?', answer: 'Una cuenta de empresa en Uber Direct con acceso a su integración. Uber cobra cada envío directamente a tu cuenta.' },
];

export default function HomePage() {
    const { isLoggedIn, authLoading, openAuth } = useAuth();
    const inside = !authLoading && isLoggedIn;

    const start = (className: string) => inside ? (
        <Link href="/panel" className={className}>Ir a mi panel <IconArrowRight size={17} stroke={2} aria-hidden /></Link>
    ) : (
        <button type="button" onClick={() => openAuth('register')} className={className}>Crear mi local gratis <IconArrowRight size={17} stroke={2} aria-hidden /></button>
    );

    return (
        <div className="flex min-h-screen flex-col">
            <header className="rl-header">
                <div className="rl-wrap flex h-16 items-center justify-between gap-4">
                    <Link href="/" aria-label="SimpleResto, ir al inicio"><BrandLogo appId="simpleresto" size="md" /></Link>
                    <nav aria-label="Secciones" className="hidden items-center gap-7 text-sm text-fg-secondary md:flex">
                        <a href="#funciones" className="hover:text-fg">Qué incluye</a>
                        <a href="#empezar" className="hover:text-fg">Cómo empezar</a>
                        <a href="#preguntas" className="hover:text-fg">Preguntas</a>
                    </nav>
                    <div className="flex items-center gap-2">
                        <ThemeToggle />
                        {inside ? <Link href="/panel" className="rl-button rl-button-small">Mi panel</Link> : (
                            <button type="button" onClick={() => openAuth('login')} className="rl-button rl-button-small">Entrar</button>
                        )}
                    </div>
                </div>
            </header>

            <main className="flex-1">
                <section className="rl-wrap pt-12 md:pt-20">
                    <h1 className="rl-hero-title">De la mesa{' '}<br />a la cocina, <span className="text-accent-ink">al tiro.</span></h1>
                    <p className="mt-6 max-w-xl text-lg text-fg-secondary md:text-xl">
                        Carta con QR, cocina, caja y delivery en una sola app para restaurantes, cafeterías y food trucks.
                    </p>
                    <OrderJourney>{start('rl-stage-cta')}</OrderJourney>
                </section>

                <section id="funciones" className="rl-wrap scroll-mt-20 pt-20 md:pt-28">
                    <h2 className="rl-title max-w-xl">Todo el turno, sin papelitos.</h2>
                    <ul className="mt-10 grid gap-4 md:grid-cols-6">
                        {FEATURES.map(({ icon: Icon, title, description, wide }) => (
                            <li key={title} className={`rl-card ${wide ? 'md:col-span-3' : 'md:col-span-2'}`}>
                                <span className="rl-card-icon"><Icon size={24} stroke={1.8} aria-hidden /></span>
                                <h3 className="mt-10 text-[21px] font-semibold tracking-tight font-display">{title}</h3>
                                <p className="mt-2 text-[15px] leading-relaxed text-fg-secondary">{description}</p>
                            </li>
                        ))}
                    </ul>
                </section>

                <section id="empezar" className="rl-wrap scroll-mt-20 pt-20 md:pt-28">
                    <div className="rl-start">
                        <div>
                            <h2 className="rl-title">Abre hoy, sin instalar nada.</h2>
                            <p className="mt-4 max-w-md">Gratis durante el lanzamiento. Lo configuras tú, desde el teléfono o el computador.</p>
                            <div className="mt-7">{start('rl-start-cta')}</div>
                        </div>
                        <ol>
                            {STEPS.map((step, index) => (
                                <li key={step.title} className="rl-start-step">
                                    <span className="w-4 font-bold tabular-nums">{index + 1}</span>
                                    <span><span className="block font-semibold">{step.title}</span><span className="block text-sm">{step.detail}</span></span>
                                </li>
                            ))}
                        </ol>
                    </div>
                </section>

                <section id="preguntas" className="rl-wrap scroll-mt-20 py-20 md:py-28">
                    <div className="grid gap-10 lg:grid-cols-[1fr_1.5fr]">
                        <div>
                            <h2 className="rl-title">Preguntas frecuentes</h2>
                            <p className="mt-4 text-fg-secondary">¿Te queda otra? Escríbenos a <a href="mailto:hola@simpleplataforma.app" className="font-medium text-fg underline underline-offset-4">hola@simpleplataforma.app</a>.</p>
                        </div>
                        <div>
                            {QUESTIONS.map(({ question, answer }) => (
                                <details key={question} className="rl-question">
                                    <summary>{question}<IconChevronDown size={18} stroke={2} aria-hidden /></summary>
                                    <p className="max-w-xl pb-5 leading-relaxed text-fg-secondary">{answer}</p>
                                </details>
                            ))}
                        </div>
                    </div>
                </section>
            </main>

            <footer className="border-t border-border">
                <div className="rl-wrap flex flex-col gap-4 py-8 text-sm text-fg-muted md:flex-row md:items-center md:justify-between">
                    <span>© {new Date().getFullYear()} SimpleResto, una app de <a href="https://simpleplataforma.app" className="hover:text-fg">Simple</a></span>
                    <nav aria-label="Legal" className="flex gap-5">
                        <a href="https://simpleplataforma.app/terminos" className="hover:text-fg">Términos</a>
                        <a href="https://simpleplataforma.app/privacidad" className="hover:text-fg">Privacidad</a>
                    </nav>
                </div>
            </footer>
        </div>
    );
}
