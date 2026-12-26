import { isPlatformLaunchActive } from './marketplace-launch.js';

type OperatorLandingCopy = {
    sectionSubtitle: string;
    benefits: readonly { title: string; desc: string }[];
    sectionCta: string;
    sectionFootnote: string;
};

const SERENATAS_TRIAL: OperatorLandingCopy = {
    sectionSubtitle:
        'Publica tu grupo y recibe solicitudes gratis. Cuando quieras todas las herramientas, activa Pro por 14 días sin tarjeta.',
    benefits: [
        { title: 'Gratis para siempre', desc: 'Perfil público, solicitudes y hasta 10 serenatas nuevas al mes en tu agenda.' },
        { title: 'Prueba Pro de 14 días', desc: 'Actívala cuando quieras, sin tarjeta. Al terminar sigues en Gratis, sin cobro automático.' },
        { title: 'Cancela cuando quieras', desc: 'Sin permanencia. Tus datos y configuración se mantienen guardados.' },
    ],
    sectionCta: 'Empezar gratis',
    sectionFootnote: 'Sin comisión por serenata. Planes, precios y cobros los ves en Mi cuenta → Suscripción.',
};

const SERENATAS_LAUNCH: OperatorLandingCopy = {
    sectionSubtitle:
        'Publica tu grupo, recibe solicitudes y opera tu negocio con acceso completo. Sin tarjeta para empezar.',
    benefits: [
        { title: 'Todo incluido', desc: 'Configura tu grupo, servicios, agenda y solicitudes sin límites.' },
        { title: 'Sin tarjeta', desc: 'Crea tu cuenta gratis. Los planes de suscripción llegarán pronto.' },
        { title: 'Sin permanencia', desc: 'Usa la plataforma mientras dure el lanzamiento. Te avisamos antes de activar cobros.' },
    ],
    sectionCta: 'Empezar gratis',
    sectionFootnote: 'Sin comisión por serenata. Los planes pagos se activarán más adelante.',
};

/** Textos de «Publica tu grupo» en la portada de SimpleSerenatas, con o sin lanzamiento activo. */
export function resolveSerenatasLandingCopy(): OperatorLandingCopy {
    return isPlatformLaunchActive('serenatas') ? SERENATAS_LAUNCH : SERENATAS_TRIAL;
}
