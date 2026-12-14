/** Rubros de la cuenta demo. Personas y datos inventados; las fotos son las de la portada de SimpleAgenda. */

export type DemoService = { name: string; description: string; minutes: number; price: number; online: boolean };

export type DemoIndustry = {
    id: string;
    label: string;
    displayName: string;
    profession: string;
    headline: string;
    bio: string;
    city: string;
    address: string;
    accent: string;
    avatar: string;
    cover: string;
    services: DemoService[];
    days: number[];
    hours: { start: string; end: string };
    highlights: { title: string; description: string }[];
    faqs: { question: string; answer: string }[];
    adHeadline: string;
    adText: string;
};

const service = (name: string, description: string, minutes: number, price: number, online = false): DemoService => ({ name, description, minutes, price, online });
const faq = (question: string, answer: string) => ({ question, answer });
const point = (title: string, description: string) => ({ title, description });
const CHANGE = faq('¿Cómo cambio o cancelo mi hora?', 'Desde el enlace del correo de confirmación, o escribiéndome con anticipación.');

export const DEMO_INDUSTRIES: DemoIndustry[] = [
    {
        id: 'psicologia', label: 'Psicología',
        displayName: 'Valentina Muñoz', profession: 'Psicóloga clínica',
        headline: 'Un espacio tranquilo para cuidar tu bienestar emocional.',
        bio: 'Acompaño a adultos en procesos de ansiedad, estrés laboral y duelo, con un enfoque cognitivo conductual y objetivos definidos en conjunto. Atiendo en Providencia y online.',
        city: 'Providencia', address: 'Av. de Ejemplo 1234, oficina 52', accent: '#557B72',
        avatar: 'psychologist-profile', cover: 'psychology-session',
        services: [
            service('Sesión de psicoterapia', 'Sesión individual para trabajar tus objetivos.', 50, 35000, true),
            service('Primera consulta', 'Conversamos sobre tu motivo de consulta y cómo trabajar.', 60, 40000, true),
            service('Sesión de seguimiento', 'Continuidad y revisión de avances.', 45, 30000, true),
        ],
        days: [1, 2, 3, 4, 5], hours: { start: '09:00', end: '19:00' },
        highlights: [point('Un espacio confidencial', 'Lo que conversamos queda entre nosotros. Avanzamos a tu ritmo.'), point('Online o presencial', 'Elige la modalidad que te acomode al reservar.'), point('Objetivos claros', 'Definimos qué quieres trabajar y revisamos cómo vas.')],
        faqs: [faq('¿Cómo es la primera sesión?', 'Conversamos sobre lo que te trae a consulta y al final te propongo cómo podríamos trabajar.'), faq('¿Cada cuánto son las sesiones?', 'Lo definimos según tu situación. Al comienzo suele ser una vez por semana.'), CHANGE],
        adHeadline: 'Terapia para adultos en Providencia', adText: 'Reserva tu primera sesión, presencial u online.',
    },
    {
        id: 'barberia', label: 'Barbería',
        displayName: 'Matías Rojas', profession: 'Barbero',
        headline: 'Cortes y barba con hora, sin esperar.',
        bio: 'Barbero hace 7 años. Cortes clásicos y degradados, arreglo de barba con toalla caliente. Trabajo solo con reserva para atenderte a la hora.',
        city: 'Ñuñoa', address: 'Calle de Ejemplo 456, local 3', accent: '#AE754B',
        avatar: 'barber-portrait', cover: 'barber-session',
        services: [
            service('Corte de cabello', 'Corte con lavado y peinado.', 40, 15000),
            service('Corte y barba', 'El combo completo.', 60, 22000),
            service('Arreglo de barba', 'Perfilado con toalla caliente.', 30, 10000),
        ],
        days: [2, 3, 4, 5, 6], hours: { start: '10:00', end: '20:00' },
        highlights: [point('A la hora', 'Trabajo con reserva: no haces fila.'), point('Detalle', 'Terminaciones con navaja y toalla caliente.'), point('Recordatorio', 'Te llega un aviso antes de tu hora.')],
        faqs: [faq('¿Puedo llegar sin hora?', 'Si hay un espacio libre te atiendo, pero con reserva lo aseguras.'), faq('¿Cómo puedo pagar?', 'En efectivo o transferencia al terminar.'), CHANGE],
        adHeadline: 'Tu corte con hora en Ñuñoa', adText: 'Reserva en un minuto y llega justo a tu atención.',
    },
    {
        id: 'estetica', label: 'Estética',
        displayName: 'Camila Soto', profession: 'Cosmetóloga',
        headline: 'Cuidado de la piel pensado para ti.',
        bio: 'Cosmetóloga. Limpiezas faciales, hidratación y tratamientos según tu tipo de piel, siempre con una evaluación previa.',
        city: 'Las Condes', address: 'Pasaje de Ejemplo 789, piso 2', accent: '#A95477',
        avatar: 'esthetician-profile', cover: 'aesthetics-consultation',
        services: [
            service('Limpieza facial profunda', 'Limpieza, extracción y mascarilla.', 75, 32000),
            service('Evaluación de piel', 'Revisamos tu piel y armamos un plan.', 30, 15000),
            service('Hidratación facial', 'Tratamiento hidratante con masaje.', 60, 28000),
        ],
        days: [1, 2, 3, 4, 5, 6], hours: { start: '10:00', end: '19:00' },
        highlights: [point('Evaluación primero', 'Cada tratamiento parte de tu tipo de piel.'), point('Productos profesionales', 'Te explico qué uso y por qué.'), point('Cuidado en casa', 'Te dejo una rutina simple para seguir.')],
        faqs: [faq('¿Debo venir sin maquillaje?', 'No es necesario: partimos retirándolo.'), faq('¿Cada cuánto conviene una limpieza?', 'En general cada 4 a 6 semanas, según tu piel.'), CHANGE],
        adHeadline: 'Limpieza facial en Las Condes', adText: 'Agenda tu hora y cuida tu piel con una profesional.',
    },
    {
        id: 'kinesiologia', label: 'Kinesiología',
        displayName: 'Diego Araya', profession: 'Kinesiólogo',
        headline: 'Vuelve a moverte sin dolor.',
        bio: 'Kinesiólogo enfocado en dolor de espalda y lesiones deportivas. Sesiones uno a uno, con pauta de ejercicios para la casa.',
        city: 'La Reina', address: 'Av. de Ejemplo 2500, box 4', accent: '#397A91',
        avatar: 'kinesiologist-profile', cover: 'kinesiology-session',
        services: [
            service('Evaluación kinésica', 'Evaluación inicial y plan de trabajo.', 45, 25000),
            service('Sesión de kinesiología', 'Terapia manual y ejercicios guiados.', 45, 20000),
            service('Reintegro deportivo', 'Trabajo de fuerza y técnica para volver a entrenar.', 60, 28000),
        ],
        days: [1, 2, 3, 4, 5], hours: { start: '08:00', end: '19:00' },
        highlights: [point('Uno a uno', 'La sesión completa es para ti.'), point('Ejercicios para la casa', 'Avanzas también entre sesiones.'), point('Avance medible', 'Revisamos tu progreso y ajustamos el plan.')],
        faqs: [faq('¿Necesito una orden médica?', 'No siempre. Si tienes exámenes, tráelos.'), faq('¿Qué ropa debo usar?', 'Ropa cómoda que permita moverte.'), CHANGE],
        adHeadline: 'Kinesiología en La Reina', adText: 'Dolor de espalda o lesión deportiva: reserva tu evaluación.',
    },
    {
        id: 'nutricion', label: 'Nutrición',
        displayName: 'Fernanda Lillo', profession: 'Nutricionista',
        headline: 'Comer bien sin dietas imposibles.',
        bio: 'Nutricionista. Armo planes a partir de tus hábitos y gustos, con controles para ajustar sobre la marcha. Atención online y presencial.',
        city: 'Providencia', address: 'Calle de Ejemplo 321, oficina 14', accent: '#72823A',
        avatar: 'nutritionist-profile', cover: 'nutrition-consultation',
        services: [
            service('Primera consulta nutricional', 'Historia, hábitos y tu primer plan.', 60, 35000, true),
            service('Control nutricional', 'Revisión y ajustes del plan.', 30, 22000, true),
            service('Evaluación de composición corporal', 'Medición e informe.', 30, 18000),
        ],
        days: [1, 2, 3, 4, 5], hours: { start: '09:00', end: '18:00' },
        highlights: [point('Plan a tu medida', 'Sin dietas imposibles de seguir.'), point('Seguimiento', 'Ajustamos el plan en cada control.'), point('Online o presencial', 'Elige la modalidad al reservar.')],
        faqs: [faq('¿Cómo es la primera consulta?', 'Conversamos sobre tus hábitos y objetivos, y con eso armo tu plan.'), faq('¿Cada cuánto son los controles?', 'Lo habitual es cada 3 o 4 semanas.'), CHANGE],
        adHeadline: 'Nutricionista en Providencia y online', adText: 'Reserva tu primera consulta y parte con un plan realista.',
    },
    {
        id: 'terapia', label: 'Terapia',
        displayName: 'Paula Herrera', profession: 'Terapeuta familiar',
        headline: 'Conversaciones que acercan a la familia.',
        bio: 'Terapeuta familiar y de pareja. Acompaño momentos de cambio con un espacio donde cada persona pueda hablar y ser escuchada.',
        city: 'Ñuñoa', address: 'Av. de Ejemplo 987, casa B', accent: '#746992',
        avatar: 'therapist-profile', cover: 'therapy-family-session',
        services: [
            service('Terapia de pareja', 'Espacio para conversar y acordar.', 60, 45000, true),
            service('Terapia familiar', 'Sesión con quienes participen.', 75, 55000),
            service('Orientación individual', 'Sesión personal.', 50, 35000, true),
        ],
        days: [1, 2, 3, 4, 6], hours: { start: '10:00', end: '20:00' },
        highlights: [point('Todos tienen voz', 'Cuidamos que cada persona pueda hablar.'), point('Horario de tarde', 'Para venir después del trabajo.'), point('Acuerdos concretos', 'Cada sesión cierra con un paso a probar.')],
        faqs: [faq('¿Tienen que venir todos?', 'No. Partimos con quienes quieran participar.'), faq('¿Cuánto dura una sesión familiar?', 'Cerca de 75 minutos.'), CHANGE],
        adHeadline: 'Terapia de pareja y familia en Ñuñoa', adText: 'Un espacio para conversar con calma. Reserva tu hora.',
    },
];
