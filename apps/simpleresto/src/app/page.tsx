'use client';

import Link from 'next/link';
import { IconArrowRight, IconChevronDown, IconHome, IconListDetails, IconMessageQuestion, IconMoped, IconPhoto, IconQrcode, IconReceipt, IconUsers } from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { MarketplaceHeader } from '@simple/marketplace-header';
import { BrandLogo } from '@simple/ui/brand';
import { MarketplaceFooter, SimpleAction, SimpleBar, SimplePage } from '@simple/ui/layout';
import { RestoBell } from '@/components/resto-bell';
import { restoPanelLinks } from '@/lib/panel-links';
import { OrderJourney } from '@/components/landing/order-journey';

/** Solo describe lo que la app hace hoy; lo que depende de una cuenta externa lo dice. */
const FEATURES = [
    { icon: IconPhoto, title: 'Tu carta en un enlace', description: 'Fotos, precios, opciones y agotados al día. Para compartir en redes o imprimir en un QR.' },
    { icon: IconQrcode, title: 'Un QR por mesa', description: 'Cada pedido llega con el nombre de su mesa. Descarga los códigos listos para imprimir.' },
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

const LINKS = [
    { href: '/#funciones', label: 'Qué incluye' },
    { href: '/#empezar', label: 'Cómo empezar' },
    { href: '/#preguntas', label: 'Preguntas' },
];

export default function HomePage() {
    const { isLoggedIn, authLoading, openAuth } = useAuth();
    const inside = !authLoading && isLoggedIn;
    const start = inside
        ? <SimpleAction href="/panel" LinkComponent={Link}>Ir a mi panel</SimpleAction>
        : <SimpleAction onClick={() => openAuth('register')}>Crear mi local gratis</SimpleAction>;

    return (
        <SimplePage
            header={(
                <MarketplaceHeader
                    brandAppId="simpleresto"
                    appSwitcher
                    desktopNavigationAt="lg"
                    publicLinks={LINKS}
                    getPanelNavItems={restoPanelLinks}
                    isPanelNavActive={() => false}
                    fetchPanelNotifications={async () => []}
                    notificationSlot={<RestoBell />}
                    primaryActionLabel="Ir a mi panel"
                    primaryActionHref="/panel"
                    primaryActionIcon={IconArrowRight}
                />
            )}
            footer={(
                <MarketplaceFooter
                    logo={<BrandLogo appId="simpleresto" size="sm" />}
                    description="Carta, mesas, cocina y caja para locales de comida."
                    copyrightName="SimpleResto"
                    legalLinks={[
                        { label: 'Términos y condiciones', href: 'https://simpleplataforma.app/terminos' },
                        { label: 'Privacidad', href: 'https://simpleplataforma.app/privacidad' },
                    ]}
                />
            )}
            bar={(
                <SimpleBar
                    LinkComponent={Link}
                    ariaLabel="Navegación principal"
                    items={[
                        { href: '/', label: 'Inicio', icon: IconHome, active: true },
                        { href: '/#funciones', label: 'Incluye', icon: IconListDetails, active: false },
                        { href: '/#preguntas', label: 'Preguntas', icon: IconMessageQuestion, active: false },
                    ]}
                />
            )}
        >
            <div className="container-app simple-enter grid grid-cols-[minmax(0,1fr)] gap-4 pt-3 pb-12 lg:gap-6 lg:pt-8 lg:pb-16">
                <header className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-end lg:gap-10">
                    <div>
                        <h1 className="type-hero-title max-w-[13ch]">De la mesa a la cocina, al tiro</h1>
                        <p className="mt-4 max-w-[44ch] text-lg text-(--fg-muted)">Carta con QR, cocina, caja y delivery en una sola app para restaurantes, cafeterías y food trucks.</p>
                    </div>
                    {start}
                </header>

                <OrderJourney />

                <section id="funciones" className="mt-6 grid scroll-mt-24 gap-4">
                    <h2 className="type-section-title">Todo el turno, sin papelitos</h2>
                    <ul className="grid gap-3 md:grid-cols-6 lg:gap-4">
                        {FEATURES.map(({ icon: Icon, title, description }, index) => (
                            <li key={title} className={`simple-card flex gap-4 p-6 ${index < 2 ? 'md:col-span-3' : 'md:col-span-2'}`}>
                                <span className="simple-row__icon"><Icon size={22} aria-hidden /></span>
                                <div>
                                    <h3 className="text-xl font-semibold tracking-tight">{title}</h3>
                                    <p className="mt-1 text-(--fg-muted)">{description}</p>
                                </div>
                            </li>
                        ))}
                    </ul>
                </section>

                <section id="empezar" className="simple-card simple-card--ink mt-6 grid scroll-mt-24 gap-8 p-6 lg:grid-cols-2 lg:gap-16 lg:p-10">
                    <div>
                        <h2 className="type-section-title">Abre hoy, sin instalar nada</h2>
                        <p className="mt-3 max-w-md opacity-80">Gratis durante el lanzamiento. Lo configuras tú, desde el teléfono o el computador.</p>
                    </div>
                    <ol className="grid gap-5">
                        {STEPS.map((step, index) => (
                            <li key={step.title} className="flex gap-4">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-(--app-color) font-semibold text-(--app-color-contrast)" aria-hidden>{index + 1}</span>
                                <span><span className="block text-lg font-semibold">{step.title}</span><span className="block opacity-80">{step.detail}</span></span>
                            </li>
                        ))}
                    </ol>
                </section>

                <section id="preguntas" className="mt-6 grid scroll-mt-24 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                    <div>
                        <h2 className="type-section-title">Preguntas</h2>
                        <p className="mt-3 text-(--fg-muted)">¿Te queda otra? Escríbenos a <a href="mailto:hola@simpleplataforma.app" className="simple-link">hola@simpleplataforma.app</a></p>
                    </div>
                    <div className="simple-card px-6 py-2">
                        {QUESTIONS.map(({ question, answer }) => (
                            <details key={question} className="simple-faq">
                                <summary>{question}<IconChevronDown size={20} aria-hidden /></summary>
                                <p className="max-w-prose pb-5 text-(--fg-muted)">{answer}</p>
                            </details>
                        ))}
                    </div>
                </section>
            </div>
        </SimplePage>
    );
}
