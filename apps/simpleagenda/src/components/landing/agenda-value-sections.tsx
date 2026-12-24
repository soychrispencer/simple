import {
    IconBell,
    IconCash,
    IconChartBar,
    IconFileText,
    IconLock,
    IconUsers,
    IconWorldWww,
    IconDownload,
    IconUserX,
} from '@tabler/icons-react';
import { AGENDA_PRICING } from '@simple/utils';
import { AgendaCta } from './agenda-cta';
import { AgendaAdsExample } from './agenda-ads-example';

/*
 * Secciones de valor de la página principal (2026-12-07).
 * Solo describen funciones que ya existen en el panel: si algo cambia, se ajusta aquí.
 */

const FEATURES = [
    {
        icon: IconWorldWww,
        title: 'Tu página de reservas',
        text: 'Tu foto, tus servicios y tus horarios en un enlace propio. Con Pro, también en tu dominio.',
    },
    {
        icon: IconBell,
        title: 'Recordatorios automáticos',
        text: 'Por correo y por WhatsApp antes de cada cita, para que menos clientes falten.',
    },
    {
        icon: IconCash,
        title: 'Cobros sin comisión',
        text: 'Mercado Pago, transferencia o enlace de pago. Pide un anticipo si lo necesitas.',
    },
    {
        icon: IconFileText,
        title: 'Ficha de cada cliente',
        text: 'Historial de citas, notas privadas y consentimientos firmados en un solo lugar.',
    },
    {
        icon: IconChartBar,
        title: 'Finanzas y estadísticas',
        text: 'Cuánto ganaste, qué servicios se reservan más y qué clientes conviene volver a llamar.',
    },
    {
        icon: IconUsers,
        title: 'Equipo y recepción',
        text: 'Varios profesionales bajo una misma página, con roles para quien agenda por ellos.',
    },
] as const;

const REASONS = [
    {
        title: 'Gratis para siempre',
        text: `Hasta ${AGENDA_PRICING.free.monthlyBookings} citas nuevas al mes sin tarjeta y sin fecha de término.`,
    },
    {
        title: 'Sin comisión por cita',
        text: 'Lo que cobras es tuyo. Solo el medio de pago aplica su propia tarifa.',
    },
    {
        title: 'Todo incluido en Pro',
        text: 'Página propia, cobros, recordatorios por WhatsApp y estadísticas en un solo precio.',
    },
    {
        title: 'Pensado para Chile',
        text: 'Precios en pesos, boleta de honorarios, Fonasa e Isapres, y soporte por WhatsApp.',
    },
] as const;

const TRUST = [
    { icon: IconLock, text: 'No vendemos tus datos ni los de tus clientes.' },
    { icon: IconDownload, text: 'Exporta tu información cuando quieras.' },
    { icon: IconUserX, text: 'Elimina los datos de un cliente si te lo pide.' },
] as const;

const AD_STEPS = ['Elige Meta, Google o ambos', 'Escribimos el anuncio por ti', 'Decides cuánto invertir'] as const;

/** Publicidad desde el panel: la misma pregunta y los mismos pasos que ve el profesional al crear su anuncio. */
export function AgendaAdsSection() {
    return (
        <section id="publicidad" className="agenda-content-band scroll-mt-24">
            <div className="container-app grid grid-cols-1 items-center gap-10 md:grid-cols-[1.25fr_1fr]">
                <div>
                    <p className="agenda-eyebrow mb-3">Publicidad</p>
                    <h2 className="agenda-heading">
                        ¿Te gustaría que tu agenda se{' '}
                        <span className="box-decoration-clone rounded-lg bg-(--agenda-lime) px-2 text-(--agenda-ink)">llene sola?</span>
                    </h2>
                    <p className="agenda-section-description">
                        Publica en Instagram, Facebook y Google desde SimpleAgenda. Las reservas llegan a tu agenda.
                    </p>
                    <ol className="mt-8 space-y-4">
                        {AD_STEPS.map((step, index) => (
                            <li key={step} className="flex items-center gap-3 font-semibold text-fg">
                                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-fg text-sm font-bold text-(--bg)">{index + 1}</span>
                                {step}
                            </li>
                        ))}
                    </ol>
                    <div className="mt-8">
                        <AgendaCta location="publicidad" className="agenda-button agenda-button--signal" />
                        <p className="mt-3 text-sm text-fg-muted">Incluida en Pro y Negocios. Los anuncios se pagan aparte, desde $3.000 al día.</p>
                    </div>
                </div>
                <AgendaAdsExample />
            </div>
        </section>
    );
}

export function AgendaFeaturesSection() {
    return (
        <section id="funciones" className="agenda-content-band agenda-content-band--tint scroll-mt-24">
            <div className="container-app">
                <p className="agenda-eyebrow mb-3">Funciones</p>
                <h2 className="agenda-heading">Todo lo que pasa entre la reserva y el pago.</h2>
                <p className="agenda-section-description">
                    Una sola herramienta para recibir citas, recordar, cobrar y conocer a tus clientes.
                </p>
                <ul className="agenda-feature-grid mt-8">
                    {FEATURES.map(({ icon: Icon, title, text }) => (
                        <li key={title} className="agenda-feature-card">
                            <span className="agenda-feature-card__icon" aria-hidden="true">
                                <Icon size={20} stroke={1.75} />
                            </span>
                            <h3 className="agenda-feature-card__title">{title}</h3>
                            <p className="agenda-feature-card__text">{text}</p>
                        </li>
                    ))}
                </ul>
            </div>
        </section>
    );
}

export function AgendaReasonsSection() {
    return (
        <section id="por-que" className="agenda-content-band scroll-mt-24">
            <div className="container-app agenda-reasons">
                <div>
                    <p className="agenda-eyebrow mb-3">Por qué SimpleAgenda</p>
                    <h2 className="agenda-heading">Sin módulos aparte. Sin comisiones. Sin sorpresas.</h2>
                    <ul className="agenda-trust-list mt-8" aria-label="Tus datos">
                        {TRUST.map(({ icon: Icon, text }) => (
                            <li key={text}>
                                <Icon size={18} stroke={1.75} aria-hidden="true" />
                                <span>{text}</span>
                            </li>
                        ))}
                    </ul>
                </div>
                <dl className="agenda-reason-list">
                    {REASONS.map(({ title, text }) => (
                        <div key={title} className="agenda-reason">
                            <dt className="agenda-reason__title">{title}</dt>
                            <dd className="agenda-reason__text">{text}</dd>
                        </div>
                    ))}
                </dl>
            </div>
        </section>
    );
}
