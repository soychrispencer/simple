'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getSimpleBrandArtwork, type SimpleAppId } from '@simple/config';
import { PanelButton } from '@simple/ui/panel';
import { ThemeToggleButton } from '@simple/ui/theme';
import { useAuth } from '@simple/auth';
import { IconArrowRight, IconMoon, IconSun } from '@tabler/icons-react';

type AppInfo = {
    id: SimpleAppId;
    key: 'agenda' | 'autos' | 'propiedades' | 'serenatas' | 'fans' | 'tiendas';
    name: string;
    /** Completa la frase «Quiero …». */
    wish: string;
    chip: string;
    headline: string;
    description: string;
    action: string;
    summary: string;
    url: string;
    /** Ejemplo ilustrativo de lo que se ve en la app. */
    preview: Array<{ title: string; detail: string; tag: string }>;
};

const APPS: AppInfo[] = [
    {
        id: 'simpleagenda',
        key: 'agenda',
        name: 'SimpleAgenda',
        wish: 'agendar una hora',
        chip: 'Agendar',
        headline: 'Tus clientes reservan. Tú sigues atendiendo.',
        description: 'Comparte tu enlace, muestra tus horarios y recibe citas con confirmación automática.',
        action: 'Crear mi agenda gratis',
        summary: 'Reservas online para profesionales y negocios.',
        url: 'https://simpleagenda.app',
        preview: [
            { title: 'Limpieza facial', detail: 'Mañana, 11:00 · Camila R.', tag: 'Confirmada' },
            { title: 'Corte y barba', detail: 'Mañana, 12:30 · Matías P.', tag: 'Nueva' },
            { title: 'Recordatorio de cita', detail: 'WhatsApp · 24 horas antes', tag: 'Enviado' },
        ],
    },
    {
        id: 'simpleautos',
        key: 'autos',
        name: 'SimpleAutos',
        wish: 'vender mi auto',
        chip: 'Autos',
        headline: 'Compra, vende o arrienda tu auto.',
        description: 'Publicaciones en venta, arriendo y subasta, además de servicios para tu vehículo.',
        action: 'Ver autos',
        summary: 'Venta, arriendo y subastas de vehículos.',
        url: 'https://simpleautos.app',
        preview: [
            { title: 'SUV 2022 · 34.000 km', detail: 'Santiago · Automático', tag: 'Venta' },
            { title: 'City car 2020', detail: 'Valparaíso · Mecánico', tag: 'Arriendo' },
            { title: 'Camioneta 4x4 2019', detail: 'Termina en 2 días', tag: 'Subasta' },
        ],
    },
    {
        id: 'simplepropiedades',
        key: 'propiedades',
        name: 'SimplePropiedades',
        wish: 'encontrar casa',
        chip: 'Propiedades',
        headline: 'Tu próximo hogar, sin dar mil vueltas.',
        description: 'Casas, departamentos y proyectos nuevos para comprar o arrendar.',
        action: 'Ver propiedades',
        summary: 'Compra, arriendo y proyectos nuevos.',
        url: 'https://simplepropiedades.app',
        preview: [
            { title: 'Depto 2D 2B · 62 m²', detail: 'Ñuñoa · cerca del metro', tag: 'Arriendo' },
            { title: 'Casa 4D 3B · 140 m²', detail: 'La Reina · con patio', tag: 'Venta' },
            { title: 'Edificio en verde', detail: 'Entrega el próximo año', tag: 'Proyecto' },
        ],
    },
    {
        id: 'simpleserenatas',
        key: 'serenatas',
        name: 'SimpleSerenatas',
        wish: 'regalar una serenata',
        chip: 'Serenatas',
        headline: 'Música en vivo para sorprender.',
        description: 'Pide una serenata de mariachis. Si tienes un grupo, ordena tus eventos y tus rutas.',
        action: 'Pedir una serenata',
        summary: 'Mariachis para tus momentos, y gestión para grupos.',
        url: 'https://simpleserenatas.app',
        preview: [
            { title: 'Cumpleaños de mamá', detail: 'Sábado, 20:00 · Maipú', tag: 'Reservada' },
            { title: 'Aniversario', detail: 'Domingo, 13:00 · Providencia', tag: 'Por confirmar' },
            { title: 'Ruta del sábado', detail: '3 presentaciones', tag: 'Ordenada' },
        ],
    },
    {
        id: 'simplefans',
        key: 'fans',
        name: 'SimpleFans',
        wish: 'seguir a un creador',
        chip: 'Fans',
        headline: 'Más cerca de quienes sigues.',
        description: 'Comunidades con creadores verificados, contenido privado y sesiones en vivo.',
        action: 'Explorar creadores',
        summary: 'Contenido privado y en vivo de creadores verificados.',
        url: 'https://simplefans.app',
        preview: [
            { title: 'Clase en vivo', detail: 'Hoy, 21:00', tag: 'En vivo' },
            { title: 'Publicación exclusiva', detail: 'Solo para suscriptores', tag: 'Nueva' },
            { title: 'Tu suscripción', detail: 'Se renueva el día 5', tag: 'Activa' },
        ],
    },
    {
        id: 'simpletiendas',
        key: 'tiendas',
        name: 'SimpleTiendas',
        wish: 'vender sin comisiones',
        chip: 'Tiendas',
        headline: 'Compra y vende directo, 0% comisión.',
        description: 'Vitrinas verificadas con pago directo a tu cuenta y suscripción fija mensual.',
        action: 'Explorar tiendas',
        summary: 'Marketplace con cobro directo y 0% comisión por venta.',
        url: 'https://simpletiendas.app',
        preview: [
            { title: 'Andes Café & Hogar', detail: 'Tienda verificada · Providencia', tag: '0% com.' },
            { title: 'Pedido ST-2026-1042', detail: 'Despacho confirmado', tag: 'En camino' },
            { title: 'Transferencia directa', detail: '100% para el vendedor', tag: 'Aprobada' },
        ],
    },
];

const STEPS = [
    { title: 'Crea tu cuenta gratis', detail: 'Con tu correo o con Google.' },
    { title: 'Elige lo que necesitas', detail: 'Entra a la app que te sirva hoy.' },
    { title: 'Usa la misma cuenta', detail: 'La que creaste sirve en todas las apps de Simple.' },
];

const WHATSAPP_URL = 'https://wa.me/56978623828';
const EMAIL = 'hola@simpleplataforma.app';

function AppGlyph({ appId, className }: { appId: SimpleAppId; className: string }) {
    return (
        <svg
            aria-hidden="true"
            viewBox="0 0 64 64"
            className={className}
            dangerouslySetInnerHTML={{ __html: getSimpleBrandArtwork(appId).full }}
        />
    );
}

function HomeLogo() {
    return (
        <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label="Simple, ir al inicio">
            <span className="home-mark flex h-9 w-9 items-center justify-center rounded-[10px]">
                <AppGlyph appId="simpleplataforma" className="h-7 w-7" />
            </span>
            <span className="font-display text-xl font-bold tracking-tight text-fg">Simple</span>
        </Link>
    );
}

function getAdminUrl() {
    const configured = process.env.NEXT_PUBLIC_ADMIN_URL?.trim();
    if (configured) return configured;
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
        return 'http://localhost:3000';
    }
    return 'https://admin.simpleplataforma.app';
}

export default function LandingPage() {
    const [activeKey, setActiveKey] = useState<AppInfo['key']>('agenda');
    const { openAuth, user, isLoggedIn } = useAuth();
    const active = APPS.find((app) => app.key === activeKey) ?? APPS[0];

    useEffect(() => {
        if (isLoggedIn && user && (user.role === 'admin' || user.role === 'superadmin')) {
            window.location.href = getAdminUrl();
        }
    }, [isLoggedIn, user]);

    return (
        <div className="flex min-h-screen flex-col bg-[var(--bg)] text-fg">
            <header className="sticky top-0 z-40 border-b border-border bg-[var(--bg)]">
                <div className="home-wrap flex h-16 items-center justify-between gap-4">
                    <HomeLogo />
                    <nav className="hidden items-center gap-7 text-sm text-fg-muted md:flex">
                        <a href="#apps" className="transition-colors hover:text-fg">Apps</a>
                        <a href="#cuenta" className="transition-colors hover:text-fg">Tu cuenta</a>
                        <a href="#ayuda" className="transition-colors hover:text-fg">Ayuda</a>
                    </nav>
                    <div className="flex items-center gap-2">
                        <ThemeToggleButton variant="header-chip" SunIcon={IconSun} MoonIcon={IconMoon} />
                        <PanelButton type="button" variant="accent" className="h-9 px-4" onClick={() => openAuth('login')}>
                            Entrar
                        </PanelButton>
                    </div>
                </div>
            </header>

            <main className="flex-1">
                <section className={`home-wrap app-${active.key} pt-12 md:pt-20`}>
                    <h1 className="home-hero-title text-fg">
                        Quiero
                        <br />
                        <span key={active.key} className="home-ink home-enter inline-block">{active.wish}.</span>
                    </h1>
                    <p className="mt-6 max-w-xl text-lg text-fg-muted md:text-xl">
                        Apps hechas en Chile para resolver cosas de todos los días, sin vueltas y con una sola cuenta.
                    </p>

                    <div role="group" aria-label="¿Qué quieres hacer?" className="mt-8 flex flex-wrap gap-2.5">
                        {APPS.map((app) => (
                            <button
                                key={app.key}
                                type="button"
                                aria-pressed={app.key === active.key}
                                onClick={() => setActiveKey(app.key)}
                                className={`home-chip app-${app.key} flex items-center gap-2.5 rounded-full py-2 pl-2 pr-4 text-sm font-semibold text-fg`}
                            >
                                <span className="home-app-icon flex h-7 w-7 items-center justify-center rounded-full">
                                    <AppGlyph appId={app.id} className="h-5 w-5" />
                                </span>
                                {app.chip}
                            </button>
                        ))}
                    </div>

                    <div className="home-stage mt-7 grid items-center gap-8 overflow-hidden rounded-[28px] p-6 md:p-12 lg:grid-cols-[1fr_1.1fr]">
                        <div key={active.key} className="home-enter">
                            <p className="text-sm font-bold opacity-80">{active.name}</p>
                            <h2 className="home-title mt-3">{active.headline}</h2>
                            <p className="mt-4 max-w-md opacity-85">{active.description}</p>
                            <a
                                href={active.url}
                                className="home-stage-cta mt-7 inline-flex h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold transition-opacity hover:opacity-90"
                            >
                                {active.action}
                                <IconArrowRight size={16} />
                            </a>
                        </div>
                        <ul key={`${active.key}-preview`} aria-label={`Ejemplo de ${active.name}`} className="home-preview home-enter grid gap-3 rounded-[18px] p-4 md:p-5">
                            {active.preview.map((row) => (
                                <li key={row.title} className="flex items-center gap-3.5 rounded-xl border border-border p-3">
                                    <span className="home-preview-icon hidden h-12 w-12 shrink-0 items-center justify-center rounded-[10px] sm:flex">
                                        <AppGlyph appId={active.id} className="h-8 w-8" />
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-sm font-semibold">{row.title}</span>
                                        <span className="block text-[13px] text-fg-muted">{row.detail}</span>
                                    </span>
                                    <span className="home-preview-tag shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold">{row.tag}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                </section>

                <section id="apps" className="home-wrap scroll-mt-20 pt-20 md:pt-28">
                    <h2 className="home-title max-w-xl text-fg">Cada app hace una cosa, y la hace bien.</h2>
                    <div className="mt-10 grid gap-4 md:grid-cols-6">
                        {APPS.map((app, index) => (
                            <a
                                key={app.key}
                                href={app.url}
                                className={`home-card app-${app.key} flex flex-col rounded-[22px] p-7 ${index < 2 ? 'md:col-span-3' : 'md:col-span-2'}`}
                            >
                                <span className="home-app-icon flex h-12 w-12 items-center justify-center rounded-[13px]">
                                    <AppGlyph appId={app.id} className="h-8 w-8" />
                                </span>
                                <span className="mt-12 block text-[22px] font-bold tracking-tight text-fg">{app.name}</span>
                                <span className="mt-1.5 block flex-1 text-[15px] text-fg-muted">{app.summary}</span>
                                <span className="home-ink mt-5 inline-flex items-center gap-1.5 text-sm font-bold">
                                    {app.action}
                                    <IconArrowRight size={15} />
                                </span>
                            </a>
                        ))}
                    </div>
                </section>

                <section id="cuenta" className="home-wrap scroll-mt-20 pt-20 md:pt-28">
                    <div className="home-account grid items-center gap-10 rounded-[28px] p-7 md:p-14 lg:grid-cols-[1.1fr_1fr]">
                        <div>
                            <h2 className="home-title">Una cuenta para todo Simple.</h2>
                            <p className="mt-4 max-w-md opacity-75">
                                Regístrate una sola vez y entra a cada app con el mismo correo. Sin contraseñas distintas que recordar.
                            </p>
                            <button
                                type="button"
                                onClick={() => openAuth('register')}
                                className="mt-7 inline-flex h-11 items-center gap-2 rounded-full bg-[var(--bg)] px-5 text-sm font-semibold text-fg transition-opacity hover:opacity-90"
                            >
                                Crear cuenta gratis
                                <IconArrowRight size={16} />
                            </button>
                        </div>
                        <ol>
                            {STEPS.map((step, index) => (
                                <li key={step.title} className="home-account-step flex gap-5 py-5">
                                    <span className="w-4 text-sm font-bold opacity-55">{index + 1}</span>
                                    <span>
                                        <span className="block font-semibold">{step.title}</span>
                                        <span className="block text-sm opacity-70">{step.detail}</span>
                                    </span>
                                </li>
                            ))}
                        </ol>
                    </div>
                </section>

                <section id="ayuda" className="home-wrap scroll-mt-20 py-20 text-center md:py-28">
                    <h2 className="home-title mx-auto max-w-2xl text-fg">¿Dudas? Escríbenos, respondemos personas.</h2>
                    <div className="mt-8 flex flex-wrap justify-center gap-3">
                        <a
                            href={WHATSAPP_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="home-mark inline-flex h-11 items-center rounded-full px-6 text-sm font-semibold transition-opacity hover:opacity-90"
                        >
                            WhatsApp
                        </a>
                        <a href={`mailto:${EMAIL}`} className="home-chip inline-flex h-11 items-center rounded-full px-6 text-sm font-semibold text-fg">
                            {EMAIL}
                        </a>
                    </div>
                </section>
            </main>

            <footer className="border-t border-border">
                <div className="home-wrap flex flex-col gap-4 py-8 text-sm text-fg-muted md:flex-row md:items-center md:justify-between">
                    <span>
                        © {new Date().getFullYear()} SimplePlataforma ·{' '}
                        <a href="https://www.artestudio.cl" target="_blank" rel="noopener noreferrer" className="hover:text-fg">
                            Desarrollado por Artestudio
                        </a>
                    </span>
                    <nav className="flex flex-wrap gap-x-5 gap-y-2">
                        <Link href="/terminos" className="hover:text-fg">Términos</Link>
                        <Link href="/privacidad" className="hover:text-fg">Privacidad</Link>
                        <Link href="/eliminacion-de-datos" className="hover:text-fg">Eliminación de datos</Link>
                    </nav>
                </div>
            </footer>
        </div>
    );
}
