import Image from 'next/image';
import Link from 'next/link';
import {
    IconArrowRight,
    IconBell,
    IconBrandWhatsapp,
    IconCheck,
    IconChevronDown,
} from '@tabler/icons-react';
import { AGENDA_PLAN_CATALOG, AGENDA_PRICING, isPlatformLaunchActive } from '@simple/utils';
import { AgendaHomepageExperience } from '@/components/landing/agenda-homepage-experience';
import { PlanComparisonTable } from '@/components/landing/plan-comparison-table';
import { MobileStickyCTA } from '@/components/landing/mobile-sticky-cta';
import { AgendaCta } from '@/components/landing/agenda-cta';
import { AgendaPricingPlans } from '@/components/landing/agenda-pricing-plans';
import { AgendaAdsSection, AgendaFeaturesSection, AgendaReasonsSection } from '@/components/landing/agenda-value-sections';
import { TrackedLink } from '@/components/analytics/tracked-link';

export type AgendaLandingHero = {
    /** Línea corta sobre el titular; en las páginas por rubro nombra el rubro. */
    eyebrow?: string;
    lead: string;
    signal: string;
    description: string;
    image: { src: string; width: number; height: number; alt: string; position?: string };
    /** Varios rubros en vez de una sola foto (la portada general). */
    mosaic?: Array<{ id: string; src: string; alt: string; label: string; href: string }>;
    booking: { title: string; detail: string };
};

export type AgendaLandingProps = {
    hero: AgendaLandingHero;
    /** Rubro que muestra primero la reserva de prueba. */
    initialIndustry?: string;
    /** Preguntas propias del rubro, antes de las generales. */
    extraQuestions?: Array<[string, string]>;
};

const questions = [
    ['¿Cómo funciona la prueba Pro?', `Todas las cuentas empiezan en Gratis. Puedes activar una prueba Pro de ${AGENDA_PRICING.trialDays} días desde tu panel cuando quieras. Empieza al activarla, una vez por espacio de trabajo, sin tarjeta ni cobro automático. Al terminar, sigues en Gratis.`],
    ['¿Qué incluye el plan Gratis?', `Puedes recibir hasta ${AGENDA_PRICING.free.monthlyBookings} citas nuevas al mes. Las canceladas también cuentan. Tu perfil público y tus datos se mantienen sin límite de tiempo.`],
    ['¿Cómo reservan mis clientes?', 'Abren tu enlace, eligen un servicio y una hora disponible y completan sus datos. Tu agenda confirma automáticamente por defecto. Si pides un anticipo o prefieres aprobar a mano, verán el estado de su cita.'],
    ['¿Cómo puedo cobrar por una cita?', 'Con Pro o Negocios puedes conectar Mercado Pago. También puedes compartir instrucciones de transferencia o un enlace de pago desde tu agenda. SimpleAgenda no cobra comisión por cita. El proveedor de pago puede aplicar sus propias tarifas.'],
    ['¿La publicidad tiene un costo aparte?', 'Sí. Cada campaña se paga por separado y tú eliges cuánto invertir al día y por cuántos días. Antes de pagar ves el total con la tarifa de servicio e IVA. Con Pro o Negocios la tarifa de servicio es menor.'],
    ['¿Cómo se envían los recordatorios?', 'Los recordatorios automáticos llegan por correo cuando tu cliente deja su email y por WhatsApp automático según la cuota de tu plan. En Agenda también puedes abrir un mensaje listo en WhatsApp y enviarlo tú. Con Pro puedes además preparar mensajes para clientes que llevan 30, 60 o 90 días sin una atención.'],
];

const businessQuoteMessage = 'Hola, quiero cotizar un plan a medida de SimpleAgenda. Somos ___ profesionales y tenemos ___ sucursales.';
const salesWhatsAppHref = `https://wa.me/56978623828?text=${encodeURIComponent('Hola, tengo una duda sobre SimpleAgenda.')}`;
const businessWhatsAppHref = `https://wa.me/56978623828?text=${encodeURIComponent(businessQuoteMessage)}`;

/** Fotos de distintos rubros en tres columnas escalonadas; cada una lleva a su página. */
function HeroMosaic({ tiles }: { tiles: NonNullable<AgendaLandingHero['mosaic']> }) {
    return (
        <div className="agenda-hero-mosaic">
            {[0, 1, 2].map((column) => (
                <div key={column} className="agenda-hero-mosaic__column">
                    {tiles.slice(column * 2, column * 2 + 2).map((tile) => (
                        <Link key={tile.label} href={tile.href} className={`agenda-hero-mosaic__tile agenda-hero-mosaic__tile--${tile.id}`}>
                            <Image src={tile.src} alt={tile.alt} fill sizes="(min-width: 1120px) 190px, (min-width: 800px) 15vw, 31vw" priority />
                            <span className="agenda-hero-mosaic__label">{tile.label}</span>
                        </Link>
                    ))}
                </div>
            ))}
        </div>
    );
}

/** Página de marketing: la portada (/) y cada página por rubro (/para/...). */
export function AgendaLandingPage({ hero, initialIndustry, extraQuestions = [] }: AgendaLandingProps) {
    const showPlans = !isPlatformLaunchActive('agenda');
    const allQuestions = [...extraQuestions, ...questions];
    const wide = hero.image.width > hero.image.height;

    return (
        <div>
            <section id="portada" className="agenda-hero-band agenda-hero-band--light">
                <div className="container-app agenda-hero agenda-hero--illustrated">
                    <div className="agenda-hero__copy min-w-0">
                        {hero.eyebrow ? <p className="agenda-eyebrow agenda-hero__eyebrow">{hero.eyebrow}</p> : null}
                        <h1 className="agenda-display">
                            <span className="agenda-display__lead">{hero.lead}</span>
                            <span className="agenda-display__signal">{hero.signal}</span>
                        </h1>
                        <p className="agenda-hero__description">{hero.description}</p>
                        <div id="prueba" className="agenda-hero__actions mt-6 scroll-mt-24">
                            <AgendaCta location="hero" className="agenda-button agenda-button--signal" />
                            <a href="#demo-interactiva" className="agenda-button agenda-button--outline">
                                Ver una página de ejemplo <IconArrowRight size={16} aria-hidden="true" />
                            </a>
                        </div>
                        <p className="agenda-hero__terms mt-4 max-w-sm text-sm">
                            {showPlans
                                ? `Gratis: hasta ${AGENDA_PRICING.free.monthlyBookings} citas nuevas al mes · Prueba Pro de ${AGENDA_PRICING.trialDays} días cuando quieras.`
                                : 'Empieza gratis y configura tu agenda sin tarjeta durante el lanzamiento.'}
                        </p>
                    </div>
                    {/* Foto real + el producto encima: el mismo lenguaje que usará la publicidad. */}
                    <div className="agenda-hero__visual">
                        <figure className={`agenda-hero-photo${hero.mosaic ? ' agenda-hero-photo--mosaic' : wide ? ' agenda-hero-photo--wide' : ''}`}>
                            {hero.mosaic ? <HeroMosaic tiles={hero.mosaic} /> : (
                            <Image
                                src={hero.image.src}
                                alt={hero.image.alt}
                                width={hero.image.width}
                                height={hero.image.height}
                                sizes={wide ? '(min-width: 1120px) 560px, (min-width: 800px) 46vw, 92vw' : '(min-width: 1120px) 440px, (min-width: 800px) 40vw, 92vw'}
                                className="agenda-hero-photo__image"
                                style={hero.image.position ? { objectPosition: hero.image.position } : undefined}
                                priority
                            />
                            )}
                            <div className="agenda-hero-card agenda-hero-card--booking" aria-hidden="true">
                                <span className="agenda-hero-card__check"><IconCheck size={14} stroke={2.6} /></span>
                                <div className="min-w-0">
                                    <p className="agenda-hero-card__title">{hero.booking.title}</p>
                                    <p className="agenda-hero-card__detail">{hero.booking.detail}</p>
                                </div>
                            </div>
                            <div className="agenda-hero-card agenda-hero-card--reminder" aria-hidden="true">
                                <IconBell size={15} stroke={2} />
                                <p className="agenda-hero-card__detail">Recordatorio enviado por WhatsApp</p>
                            </div>
                        </figure>
                    </div>
                </div>
            </section>

            <AgendaHomepageExperience initialIndustry={initialIndustry} />

            <AgendaAdsSection />

            <AgendaFeaturesSection />

            <AgendaReasonsSection />

            {showPlans && (
                <section id="planes" className="agenda-content-band agenda-content-band--pricing scroll-mt-24">
                    <div className="container-app">
                        <p className="agenda-eyebrow mb-3">Planes</p>
                        <h2 className="agenda-heading">Parte con tu enlace. Crece con tu marca.</h2>
                        <p className="agenda-section-description">
                            {`Empieza en Gratis. Activa ${AGENDA_PRICING.trialDays} días de Pro cuando quieras o contrata un plan cuando lo necesites.`}
                        </p>
                        <AgendaPricingPlans />
                        <details id="plan-comparison" className="agenda-panel group mt-5 min-w-0 p-4 sm:mt-4 sm:p-4">
                            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-1 font-semibold marker:content-none">
                                Comparar todas las funciones
                                <span className="agenda-accordion-icon group-open:rotate-180"><IconChevronDown size={17} aria-hidden="true" /></span>
                            </summary>
                            <div className="mt-4"><PlanComparisonTable /></div>
                        </details>
                        <section className="agenda-company mt-6">
                            <div className="grid gap-5 md:grid-cols-[1fr_auto] md:items-center">
                                <div>
                                    <p className="agenda-eyebrow mb-2">¿Más de {AGENDA_PRICING.teamsMaxProfessionals} profesionales o multi-sucursal?</p>
                                    <h3 className="text-xl font-bold">Plan a medida para clínicas grandes</h3>
                                    <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--fg-secondary)]">
                                        Si tu organización supera los {AGENDA_PRICING.teamsMaxProfessionals} profesionales o necesita flujos y sucursales a medida, te armamos una propuesta directa.
                                    </p>
                                </div>
                                <div className="flex flex-col gap-2">
                                    <TrackedLink event="contact_whatsapp" eventProps={{ source: 'plan_a_medida' }} href={businessWhatsAppHref} target="_blank" rel="noopener noreferrer" className="agenda-button agenda-button--secondary inline-flex min-h-11 items-center justify-center gap-2 px-5">
                                        <IconBrandWhatsapp size={17} aria-hidden="true" />
                                        Cotizar por WhatsApp
                                    </TrackedLink>
                                </div>
                            </div>
                        </section>
                    </div>
                </section>
            )}

            <section className="agenda-content-band agenda-content-band--tint">
                <div className="container-app grid gap-6 sm:gap-8 md:grid-cols-[1fr_1.35fr] md:gap-10">
                    <div>
                        <h2 className="agenda-heading">Preguntas frecuentes</h2>
                        <p className="mt-4 max-w-sm text-[var(--fg-secondary)]">¿Te quedó alguna duda? Te respondemos personas, no un bot.</p>
                        <TrackedLink
                            event="contact_whatsapp"
                            eventProps={{ source: 'preguntas' }}
                            href={salesWhatsAppHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="agenda-button agenda-button--outline mt-5 inline-flex min-h-11 items-center justify-center gap-2 px-5"
                        >
                            <IconBrandWhatsapp size={17} aria-hidden="true" />
                            Escríbenos por WhatsApp
                        </TrackedLink>
                    </div>
                    <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
                        {allQuestions.map(([question, answer]) => (
                            <details key={question} className="group">
                                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-3 font-semibold marker:content-none">
                                    {question}
                                    <span className="agenda-accordion-icon group-open:rotate-180"><IconChevronDown size={17} aria-hidden="true" /></span>
                                </summary>
                                <p className="pb-4 text-[var(--fg-secondary)]">{answer}</p>
                            </details>
                        ))}
                    </div>
                </div>
            </section>

            <section id="empezar" className="container-app agenda-content-band scroll-mt-24">
                <div className="agenda-closing">
                    <div>
                        <h2 className="agenda-heading">Comparte tu enlace y recibe tu próxima cita.</h2>
                    </div>
                    <div className="agenda-closing__action">
                        <AgendaCta location="cierre" className="agenda-button agenda-button--signal" />
                    </div>
                </div>
            </section>
            <MobileStickyCTA />
            {/* Preguntas frecuentes para Google (resultado enriquecido). */}
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{
                    __html: JSON.stringify({
                        '@context': 'https://schema.org',
                        '@type': 'FAQPage',
                        mainEntity: allQuestions.map(([question, answer]) => ({
                            '@type': 'Question',
                            name: question,
                            acceptedAnswer: { '@type': 'Answer', text: answer },
                        })),
                    }).replace(/</g, '\\u003c'),
                }}
            />
        </div>
    );
}
