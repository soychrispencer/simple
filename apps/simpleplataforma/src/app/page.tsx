import Image from 'next/image';
import { IconArrowRight } from '@tabler/icons-react';
import { getSimpleAppBrand, type SimpleAppId } from '@simple/config';
import { BrandIcon } from '@simple/ui/brand';
import { SiteFrame } from '@/components/site-frame';

type AppTile = {
    id: SimpleAppId;
    detail: string;
    photo?: string;
    /** Todavía no está publicada: se muestra sin enlace y con un papel dibujado en vez de foto. */
    soon?: { title: string; left: string; right: string };
};

const SERENATAS_PHOTO = 'https://images.unsplash.com/photo-1769230367366-13ed92feb145?auto=format&fit=crop&w=1800&q=82';

const APPS: AppTile[] = [
    { id: 'simpleagenda', detail: 'Tus clientes reservan solos', photo: '/apps/agenda.webp' },
    { id: 'simpleautos', detail: 'Compra, vende y arrienda', photo: '/apps/autos.webp' },
    { id: 'simplepropiedades', detail: 'Encuentra tu lugar', photo: '/apps/propiedades.webp' },
    { id: 'simpletiendas', detail: 'Compra directo a la tienda', photo: '/apps/tiendas.webp' },
    { id: 'simpleserenatas', detail: 'Mariachis para tu fecha', photo: SERENATAS_PHOTO },
    { id: 'simplefans', detail: 'Vive de lo que creas', photo: '/apps/fans.webp' },
    { id: 'simpletickets', detail: 'Vende entradas sin comisión', soon: { title: 'Noche de bandas', left: '8 ene, 21:00', right: 'General' } },
    { id: 'simpleresto', detail: 'Pedidos, caja y cocina', soon: { title: 'Mesa 4', left: '3 platos', right: '$28.900' } },
    { id: 'simplecontable', detail: 'Boletas y cuentas al día', soon: { title: 'Boleta lista', left: 'IVA incluido', right: '$35.000' } },
];

const STEPS = [
    { title: 'Elige una app', detail: 'La que te sirva hoy.' },
    { title: 'Crea tu cuenta ahí', detail: 'Gratis, con tu correo o con Google.' },
    { title: 'Úsala en las demás', detail: 'Entras a todas con el mismo correo.' },
];

const WHATSAPP_URL = 'https://wa.me/56978623828';
const EMAIL = 'hola@simpleplataforma.app';

function Tile({ app, priority }: { app: AppTile; priority: boolean }) {
    const brand = getSimpleAppBrand(app.id);
    const content = (
        <>
            {app.photo ? (
                <Image src={app.photo} alt="" fill sizes="(min-width: 900px) 58vw, 100vw" priority={priority} className="app-tile__photo" />
            ) : app.soon ? (
                <span aria-hidden="true" className="app-tile__paper">
                    <span className="app-tile__paper-title">{app.soon.title}</span>
                    <span className="app-tile__paper-foot"><span>{app.soon.left}</span><span>{app.soon.right}</span></span>
                </span>
            ) : null}
            <BrandIcon appId={app.id} size="xl" className="app-tile__icon" />
            <span className="app-tile__foot">
                <span>
                    <span className="app-tile__name">{brand.name.replace(/^Simple/, '')}</span>
                    <span className="app-tile__detail">{app.detail}</span>
                </span>
                {app.soon ? (
                    <span className="app-tile__soon">Muy pronto</span>
                ) : (
                    <span className="app-tile__go"><IconArrowRight size={22} aria-hidden /></span>
                )}
            </span>
        </>
    );

    return app.soon
        ? <div className="app-tile" data-brand={app.id}>{content}</div>
        : <a className="app-tile" data-brand={app.id} href={brand.siteUrl}>{content}</a>;
}

export default function LandingPage() {
    return (
        <SiteFrame action={<a href="#apps" className="simple-chip simple-chip--ink">Ver las apps</a>}>
            <main className="home">
                <section className="home-hero">
                    <h1 className="home-hero__title">
                        Hazlo<br />Simple<span aria-hidden="true" className="home-dot" />
                    </h1>
                    <p className="home-hero__lead">Apps hechas en Chile para reservar, vender, comprar y arrendar.</p>
                </section>

                <section id="apps" aria-label="Las apps de Simple" className="home-apps">
                    {APPS.map((app, index) => <Tile key={app.id} app={app} priority={index < 2} />)}
                </section>

                <section className="simple-card simple-card--ink home-account">
                    <div>
                        <h2 className="type-page-title">Una cuenta para todo Simple</h2>
                        <p className="home-account__lead">La cuenta que creas en una app te sirve en todas. Un solo correo que recordar.</p>
                    </div>
                    <ol>
                        {STEPS.map((step, index) => (
                            <li key={step.title}>
                                <span className="home-account__number">{index + 1}</span>
                                <span>
                                    <strong>{step.title}</strong>
                                    <span className="home-account__detail">{step.detail}</span>
                                </span>
                            </li>
                        ))}
                    </ol>
                </section>

                <section className="home-help">
                    <h2 className="type-page-title">¿Dudas? Te responde una persona</h2>
                    <div>
                        <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="simple-chip simple-chip--ink">Escribir por WhatsApp</a>
                        <a href={`mailto:${EMAIL}`} className="simple-chip">{EMAIL}</a>
                    </div>
                </section>
            </main>
        </SiteFrame>
    );
}
