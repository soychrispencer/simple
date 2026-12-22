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
        { id: 'psicologia', label: 'Psicología', href: '/para/psicologos', src: '/hero/mosaico-psicologia.jpg', alt: 'Psicóloga escuchando a una paciente' },
        { id: 'barberia', label: 'Barbería', href: '/para/barberias', src: '/hero/mosaico-barberia.jpg', alt: 'Barbero riendo mientras atiende a un cliente' },
        { id: 'estetica', label: 'Estética', href: '/para/estetica', src: '/hero/mosaico-estetica.jpg', alt: 'Esteticista sonriendo mientras maquilla las cejas de una clienta' },
        { id: 'kinesiologia', label: 'Kinesiología', href: '/para/kinesiologos', src: '/hero/mosaico-kinesiologia.jpg', alt: 'Kinesiólogo tratando la espalda de una paciente' },
        { id: 'nutricion', label: 'Nutrición', href: '/para/nutricionistas', src: '/hero/mosaico-nutricion.jpg', alt: 'Nutricionista sonriendo junto a frutas y verduras' },
        { id: 'terapia', label: 'Terapia', href: '/para/terapeutas', src: '/hero/mosaico-terapia.jpg', alt: 'Terapeuta compartiendo una actividad con un niño' },
    ],
};

export default function HomePage() {
    return <AgendaLandingPage hero={HOME_HERO} />;
}
