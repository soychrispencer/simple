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
};

export default function HomePage() {
    return <AgendaLandingPage hero={HOME_HERO} />;
}
