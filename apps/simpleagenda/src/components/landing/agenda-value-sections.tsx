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
