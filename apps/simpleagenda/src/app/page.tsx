import { AgendaLandingPage, type AgendaLandingHero } from '@/components/landing/agenda-landing-page';

const HOME_HERO: AgendaLandingHero = {
    lead: 'Tus clientes reservan.',
    signal: 'Tú sigues atendiendo.',
    description: 'Comparte tu enlace, muestra tus horarios y recibe citas con confirmación automática.',
    image: {
        src: '/hero/mobile-agenda-professional.webp',
        width: 1024,
        height: 1536,
        alt: 'Una profesional revisa en su celular las citas del día en su salón',
    },
    booking: { title: 'Nueva cita confirmada', detail: 'Limpieza facial · mañana, 11:00' },
    mosaic: [
        { label: 'Psicología', href: '/para/psicologos', src: '/hero/psychology-session.webp', alt: 'Psicóloga conversando con una paciente' },
        { label: 'Barbería', href: '/para/barberias', src: '/hero/barber-session.webp', alt: 'Barbero atendiendo a un cliente' },
        { label: 'Estética', href: '/para/estetica', src: '/hero/aesthetics-consultation.webp', alt: 'Cosmetóloga atendiendo a una clienta' },
        { label: 'Kinesiología', href: '/para/kinesiologos', src: '/hero/kinesiology-session.webp', alt: 'Kinesiólogo guiando un ejercicio' },
        { label: 'Nutrición', href: '/para/nutricionistas', src: '/hero/nutrition-consultation.webp', alt: 'Nutricionista revisando un plan con una paciente' },
        { label: 'Terapia', href: '/para/terapeutas', src: '/hero/therapy-family-session.webp', alt: 'Terapeuta en una sesión familiar' },
    ],
};

export default function HomePage() {
    return <AgendaLandingPage hero={HOME_HERO} />;
}
