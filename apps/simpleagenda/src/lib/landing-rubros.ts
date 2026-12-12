import type { AgendaLandingHero } from '@/components/landing/agenda-landing-page';

/*
 * Páginas por rubro (/para/{slug}), pensadas como destino de la publicidad
 * segmentada y para buscadores. Cada una reutiliza la portada y cambia la foto,
 * los textos, el rubro inicial de la reserva de prueba y alguna pregunta propia.
 * Solo prometen funciones que ya existen.
 */
export type LandingRubro = {
    slug: string;
    /** Id del rubro en la reserva de prueba (lib/industry-site-demos). */
    industry: string;
    /** Nombre en plural para menús y títulos: "Psicólogos". */
    label: string;
    title: string;
    description: string;
    hero: AgendaLandingHero;
    questions: Array<[string, string]>;
};

export const LANDING_RUBROS: LandingRubro[] = [
    {
        slug: 'psicologos',
        industry: 'psychology',
        label: 'Psicólogos',
        title: 'Agenda online para psicólogos en Chile',
        description: 'Tus pacientes agendan sus sesiones presenciales u online desde tu enlace. Recordatorios automáticos, ficha con notas privadas y cobros sin comisión. Gratis para empezar.',
        hero: {
            eyebrow: 'Agenda online para psicólogos',
            lead: 'Tus pacientes agendan solos.',
            signal: 'Tú te enfocas en la sesión.',
            description: 'Sesiones presenciales u online, recordatorios automáticos y la ficha de cada paciente con notas privadas y consentimientos.',
            image: { src: '/hero/psychology-session.webp', width: 1672, height: 941, alt: 'Una psicóloga conversa con un paciente en su consulta', position: '30% 40%' },
            booking: { title: 'Sesión online confirmada', detail: 'Psicoterapia individual · jueves, 18:00' },
        },
        questions: [
            ['¿Puedo atender online y presencial?', 'Sí. Cada servicio puede ser presencial, online o ambos, y tu paciente elige la modalidad al reservar.'],
            ['¿Dónde guardo las notas de cada paciente?', 'En la ficha de cada paciente: historial de sesiones, notas privadas que solo ves tú y consentimientos firmados.'],
        ],
    },
    {
        slug: 'barberias',
        industry: 'barber',
        label: 'Barberías',
        title: 'Agenda online para barberías y barberos en Chile',
        description: 'Tus clientes reservan su corte a cualquier hora desde tu enlace. Recordatorios automáticos para que no falten, cobros sin comisión y tu página con servicios y precios. Gratis para empezar.',
        hero: {
            eyebrow: 'Agenda online para barberías',
            lead: 'Tus clientes reservan su corte.',
            signal: 'Tú sigues en la silla.',
            description: 'Tu página con servicios y precios, horas disponibles las 24 horas y recordatorios para que no se pierdan cortes.',
            image: { src: '/hero/barber-session.webp', width: 1672, height: 941, alt: 'Un barbero hace un corte de cabello a un cliente', position: '35% 30%' },
            booking: { title: 'Nueva reserva', detail: 'Corte + barba · hoy, 17:00' },
        },
        questions: [
            ['¿Pueden reservar varios barberos en la misma página?', 'Sí, con el plan Negocios: una sola página con selector de barbero y la opción de tomar el primero disponible.'],
        ],
    },
    {
        slug: 'estetica',
        industry: 'aesthetics',
        label: 'Centros de estética',
        title: 'Agenda online para centros de estética en Chile',
        description: 'Tus clientes reservan tratamientos desde tu enlace. Anticipos con Mercado Pago, recordatorios automáticos y packs de sesiones. Gratis para empezar.',
        hero: {
            eyebrow: 'Agenda online para estética',
            lead: 'Tus clientes reservan su tratamiento.',
            signal: 'Tú sigues atendiendo.',
            description: 'Tratamientos con duración y precio, anticipos con Mercado Pago, packs de sesiones y recordatorios antes de cada cita.',
            image: { src: '/hero/aesthetics-consultation.webp', width: 1672, height: 941, alt: 'Una esteticista atiende a una clienta en su centro', position: '40% 35%' },
            booking: { title: 'Anticipo recibido', detail: 'Limpieza facial profunda · mañana, 11:00' },
        },
        questions: [
            ['¿Puedo pedir un anticipo para reservar?', 'Sí. Con Pro o Negocios puedes pedir un anticipo con Mercado Pago o por transferencia antes de confirmar la cita.'],
        ],
    },
    {
        slug: 'kinesiologos',
        industry: 'kinesiology',
        label: 'Kinesiólogos',
        title: 'Agenda online para kinesiólogos en Chile',
        description: 'Tus pacientes agendan sus sesiones de rehabilitación desde tu enlace. Packs de sesiones, boleta de honorarios, Fonasa e Isapres y recordatorios automáticos. Gratis para empezar.',
        hero: {
            eyebrow: 'Agenda online para kinesiólogos',
            lead: 'Tus pacientes agendan sus sesiones.',
            signal: 'Tú sigues con la rehabilitación.',
            description: 'Packs de sesiones, boleta de honorarios, Fonasa e Isapres en tu página y recordatorios para que nadie falte.',
            image: { src: '/hero/kinesiology-session.webp', width: 1672, height: 941, alt: 'Una kinesióloga guía un ejercicio con banda elástica', position: '55% 30%' },
            booking: { title: 'Sesión agendada', detail: 'Rehabilitación de hombro · lunes, 9:30' },
        },
        questions: [
            ['¿Puedo mostrar que atiendo con Fonasa o Isapres?', 'Sí. En tu página indicas si atiendes con Fonasa, con qué Isapres y si entregas boleta para reembolso.'],
        ],
    },
    {
        slug: 'nutricionistas',
        industry: 'nutrition',
        label: 'Nutricionistas',
        title: 'Agenda online para nutricionistas en Chile',
        description: 'Tus pacientes agendan su primera consulta y sus controles desde tu enlace, presenciales u online. Recordatorios automáticos y cobros sin comisión. Gratis para empezar.',
        hero: {
            eyebrow: 'Agenda online para nutricionistas',
            lead: 'Tus pacientes agendan su control.',
            signal: 'Tú sigues acompañándolos.',
            description: 'Primeras consultas y controles, presenciales u online, con recordatorios automáticos y cobros sin comisión.',
            image: { src: '/hero/nutrition-consultation.webp', width: 1672, height: 941, alt: 'Una nutricionista conversa con una paciente en su consulta', position: '30% 35%' },
            booking: { title: 'Control confirmado', detail: 'Control nutricional · viernes, 10:00' },
        },
        questions: [
            ['¿Puedo ofrecer controles a precio distinto de la primera consulta?', 'Sí. Cada servicio tiene su propia duración y precio, y también puedes armar packs de controles.'],
        ],
    },
    {
        slug: 'terapeutas',
        industry: 'therapy',
        label: 'Terapeutas',
        title: 'Agenda online para terapeutas en Chile',
        description: 'Tus consultantes reservan sus sesiones desde tu enlace. Recordatorios automáticos, ficha con notas privadas y cobros sin comisión. Gratis para empezar.',
        hero: {
            eyebrow: 'Agenda online para terapeutas',
            lead: 'Tus consultantes reservan solos.',
            signal: 'Tú sigues acompañando.',
            description: 'Sesiones individuales, de pareja o familiares, presenciales u online, con recordatorios y la ficha de cada consultante.',
            image: { src: '/hero/therapy-session.webp', width: 1672, height: 941, alt: 'Una terapeuta escucha a una consultante en su consulta', position: '45% 35%' },
            booking: { title: 'Sesión confirmada', detail: 'Terapia de pareja · miércoles, 19:00' },
        },
        questions: [
            ['¿Mis consultantes pueden elegir sesión online?', 'Sí. Cada servicio puede ser presencial, online o ambos, y la modalidad se elige al reservar.'],
        ],
    },
];

export function getLandingRubro(slug: string): LandingRubro | undefined {
    return LANDING_RUBROS.find((rubro) => rubro.slug === slug);
}
