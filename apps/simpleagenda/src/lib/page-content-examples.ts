/*
 * Textos de ejemplo por rubro para «Mi página»: puntos destacados y preguntas
 * frecuentes. Son un punto de partida para no empezar en blanco, sin IA.
 * No prometen nada concreto (convenios, precios, plazos): cada profesional
 * los revisa y ajusta antes de publicar.
 */

import type {
    OperatorSiteLandingSection,
    OperatorSiteLandingTone,
    OperatorSiteLayout,
} from '@simple/utils';

export type PageExampleHighlight = { title: string; description: string };
export type PageExampleFaq = { question: string; answer: string };

export type PageContentExamples = {
    /** Para el botón: «Usar ejemplos de {label}». */
    label: string;
    wizard: PageWizardPreset;
    highlights: PageExampleHighlight[];
    faqs: PageExampleFaq[];
};

/** Servicio típico del rubro: lo propone el asistente si aún no hay ninguno (precio editable). */
export type PageSuggestedService = { name: string; durationMinutes: number; price: number };

/** Lo que el asistente «Haz mi página» decide solo según el rubro. */
export type PageWizardPreset = {
    layout: OperatorSiteLayout;
    /** Id de OPERATOR_SITE_ACCENT_COLORS. */
    accentColor: string;
    tone: OperatorSiteLandingTone;
    sectionOrder: OperatorSiteLandingSection[];
    services: PageSuggestedService[];
    audiencePlaceholder: string;
    differentiatorsPlaceholder: string;
};

const ORDER_TRUST: OperatorSiteLandingSection[] = ['about', 'highlights', 'reviews', 'location', 'faq', 'gallery', 'contact'];
const ORDER_VISUAL: OperatorSiteLandingSection[] = ['gallery', 'highlights', 'reviews', 'about', 'location', 'faq', 'contact'];
const ORDER_PRACTICAL: OperatorSiteLandingSection[] = ['highlights', 'about', 'location', 'reviews', 'faq', 'gallery', 'contact'];

const MENTAL_HEALTH_WIZARD: PageWizardPreset = {
    layout: 'studio', accentColor: 'teal', tone: 'sereno', sectionOrder: ORDER_TRUST,
    services: [
        { name: 'Sesión de psicoterapia', durationMinutes: 50, price: 35000 },
        { name: 'Primera sesión de evaluación', durationMinutes: 50, price: 30000 },
    ],
    audiencePlaceholder: 'Ej. Adultos con ansiedad, estrés laboral o duelos',
    differentiatorsPlaceholder: 'Ej. Enfoque cognitivo conductual, sesiones online, horario vespertino',
};

const MENTAL_HEALTH: PageContentExamples = {
    wizard: MENTAL_HEALTH_WIZARD,
    label: 'salud mental',
    highlights: [
        { title: 'Un espacio confidencial', description: 'Lo que conversamos queda entre nosotros. Avanzamos a tu ritmo, sin juicios.' },
        { title: 'Online o presencial', description: 'Elige la modalidad que te acomode al reservar. Puedes cambiarla entre sesiones.' },
        { title: 'Objetivos claros', description: 'Definimos juntos qué quieres trabajar y revisamos cómo vas avanzando.' },
    ],
    faqs: [
        { question: '¿Cómo es la primera sesión?', answer: 'Conversamos sobre lo que te trae a consulta y lo que esperas del proceso. Al final te propongo cómo podríamos trabajar.' },
        { question: '¿Cuánto dura cada sesión?', answer: 'La duración aparece en cada servicio antes de reservar.' },
        { question: '¿Cada cuánto son las sesiones?', answer: 'Lo definimos juntos según tu situación. Al comienzo suele ser una vez por semana.' },
        { question: '¿Puedo cambiar mi hora?', answer: 'Sí, desde el enlace del correo de confirmación o escribiéndome con anticipación.' },
    ],
};

const HEALTH_WIZARD: PageWizardPreset = {
    layout: 'studio', accentColor: 'sky', tone: 'profesional', sectionOrder: ORDER_TRUST,
    services: [
        { name: 'Consulta', durationMinutes: 30, price: 30000 },
        { name: 'Control', durationMinutes: 20, price: 20000 },
    ],
    audiencePlaceholder: 'Ej. Adultos y adultos mayores de la comuna',
    differentiatorsPlaceholder: 'Ej. Atención sin apuro, explico todo con calma',
};

const HEALTH: PageContentExamples = {
    wizard: HEALTH_WIZARD,
    label: 'salud',
    highlights: [
        { title: 'Atención personalizada', description: 'Te escucho con calma y te explico cada paso con palabras simples.' },
        { title: 'Reserva sin llamadas', description: 'Elige el día y la hora que te acomoden. Recibes la confirmación al instante.' },
        { title: 'Seguimiento', description: 'Después de la atención te indico qué hacer y cuándo volver, si hace falta.' },
    ],
    faqs: [
        { question: '¿Qué debo llevar a la consulta?', answer: 'Tu cédula de identidad y, si los tienes, exámenes o informes anteriores relacionados con tu consulta.' },
        { question: '¿Con cuánta anticipación debo llegar?', answer: 'Te recomiendo llegar 10 minutos antes de tu hora.' },
        { question: '¿Cómo cambio o cancelo mi hora?', answer: 'Desde el enlace del correo de confirmación, o escribiéndome con anticipación.' },
    ],
};

const REHAB_WIZARD: PageWizardPreset = {
    layout: 'studio', accentColor: 'emerald', tone: 'cercano', sectionOrder: ORDER_PRACTICAL,
    services: [
        { name: 'Evaluación kinésica', durationMinutes: 45, price: 25000 },
        { name: 'Sesión de kinesiología', durationMinutes: 45, price: 20000 },
    ],
    audiencePlaceholder: 'Ej. Deportistas, personas con dolor de espalda o en recuperación de una lesión',
    differentiatorsPlaceholder: 'Ej. Sesiones uno a uno, atención a domicilio',
};

const REHAB: PageContentExamples = {
    wizard: REHAB_WIZARD,
    label: 'kinesiología',
    highlights: [
        { title: 'Evaluación desde el inicio', description: 'La primera sesión incluye una evaluación para armar un plan según tu caso.' },
        { title: 'Ejercicios para la casa', description: 'Te dejo una pauta clara para avanzar también entre sesiones.' },
        { title: 'Avance medible', description: 'Revisamos tu progreso y ajustamos el plan cuando lo necesites.' },
    ],
    faqs: [
        { question: '¿Necesito una orden médica?', answer: 'No siempre. Si tienes una orden o exámenes, tráelos a la primera sesión.' },
        { question: '¿Qué ropa debo usar?', answer: 'Ropa cómoda que te permita moverte y dejar a la vista la zona a tratar.' },
        { question: '¿Cuántas sesiones voy a necesitar?', answer: 'Depende de tu caso. Después de la evaluación te propongo un número estimado de sesiones.' },
    ],
};

const NUTRITION_WIZARD: PageWizardPreset = {
    layout: 'booking', accentColor: 'lime', tone: 'cercano', sectionOrder: ORDER_PRACTICAL,
    services: [
        { name: 'Primera consulta nutricional', durationMinutes: 60, price: 30000 },
        { name: 'Control nutricional', durationMinutes: 30, price: 20000 },
    ],
    audiencePlaceholder: 'Ej. Personas que quieren comer mejor sin dietas extremas',
    differentiatorsPlaceholder: 'Ej. Planes flexibles, atención online, seguimiento por WhatsApp',
};

const NUTRITION: PageContentExamples = {
    wizard: NUTRITION_WIZARD,
    label: 'nutrición',
    highlights: [
        { title: 'Plan a tu medida', description: 'Partimos de tus hábitos y gustos, sin dietas imposibles de seguir.' },
        { title: 'Controles de seguimiento', description: 'Revisamos cómo vas y ajustamos el plan en cada control.' },
        { title: 'Online o presencial', description: 'Elige la modalidad al reservar.' },
    ],
    faqs: [
        { question: '¿Cómo es la primera consulta?', answer: 'Conversamos sobre tus hábitos, tus objetivos y tu historia. Con eso armo tu plan.' },
        { question: '¿Cada cuánto son los controles?', answer: 'Lo habitual es cada 3 o 4 semanas, según tus objetivos.' },
        { question: '¿Debo ir en ayunas?', answer: 'No es necesario. Si tienes exámenes de sangre recientes, tráelos.' },
    ],
};

const BEAUTY_WIZARD: PageWizardPreset = {
    layout: 'portfolio', accentColor: 'rose', tone: 'cercano', sectionOrder: ORDER_VISUAL,
    services: [
        { name: 'Corte de pelo', durationMinutes: 45, price: 15000 },
        { name: 'Manicure', durationMinutes: 60, price: 15000 },
        { name: 'Limpieza facial', durationMinutes: 60, price: 25000 },
    ],
    audiencePlaceholder: 'Ej. Mujeres y hombres que buscan un cambio de look',
    differentiatorsPlaceholder: 'Ej. Productos veganos, atención sin apuro, estacionamiento',
};

const BEAUTY: PageContentExamples = {
    wizard: BEAUTY_WIZARD,
    label: 'belleza y estética',
    highlights: [
        { title: 'Productos de calidad', description: 'Trabajo con productos que conozco y que cuidan tu piel y tu cabello.' },
        { title: 'Puntualidad', description: 'Tu hora es tuya: te atiendo a la hora que reservaste.' },
        { title: 'Asesoría honesta', description: 'Te recomiendo lo que de verdad te conviene, aunque sea menos.' },
    ],
    faqs: [
        { question: '¿Qué pasa si llego tarde?', answer: 'Te espero hasta 10 minutos. Después puede que tengamos que acortar o cambiar la atención.' },
        { question: '¿Cómo cambio o cancelo mi hora?', answer: 'Desde el enlace del correo de confirmación, o escribiéndome con anticipación.' },
        { question: '¿Necesito preparar algo antes?', answer: 'Si un servicio requiere preparación, lo verás en su descripción. Si tienes dudas, escríbeme.' },
    ],
};

const TRAINING_WIZARD: PageWizardPreset = {
    layout: 'booking', accentColor: 'orange', tone: 'dinamico', sectionOrder: ORDER_PRACTICAL,
    services: [
        { name: 'Sesión de entrenamiento', durationMinutes: 60, price: 20000 },
        { name: 'Clase particular', durationMinutes: 60, price: 18000 },
    ],
    audiencePlaceholder: 'Ej. Personas que parten de cero o quieren retomar',
    differentiatorsPlaceholder: 'Ej. Planes a tu medida, horarios temprano en la mañana',
};

const TRAINING: PageContentExamples = {
    wizard: TRAINING_WIZARD,
    label: 'clases y entrenamiento',
    highlights: [
        { title: 'A tu ritmo', description: 'Adapto cada sesión a tu nivel y a lo que quieres lograr.' },
        { title: 'Objetivos claros', description: 'Definimos metas concretas y revisamos tu avance.' },
        { title: 'Horarios flexibles', description: 'Reserva cuando te acomode, desde tu celular.' },
    ],
    faqs: [
        { question: '¿Necesito experiencia previa?', answer: 'No. La primera sesión me sirve para conocer tu nivel y armar el plan.' },
        { question: '¿Qué debo llevar?', answer: 'Si una clase necesita algo especial, lo verás en su descripción.' },
        { question: '¿Puedo cambiar mi hora?', answer: 'Sí, desde el enlace del correo de confirmación o escribiéndome con anticipación.' },
    ],
};

const PROFESSIONAL_SERVICES_WIZARD: PageWizardPreset = {
    layout: 'studio', accentColor: 'blue', tone: 'profesional', sectionOrder: ORDER_TRUST,
    services: [
        { name: 'Reunión de diagnóstico', durationMinutes: 45, price: 30000 },
        { name: 'Asesoría', durationMinutes: 60, price: 45000 },
    ],
    audiencePlaceholder: 'Ej. Pymes y personas que inician un negocio',
    differentiatorsPlaceholder: 'Ej. Respuesta en 24 horas, reuniones online',
};

const PROFESSIONAL_SERVICES: PageContentExamples = {
    wizard: PROFESSIONAL_SERVICES_WIZARD,
    label: 'servicios profesionales',
    highlights: [
        { title: 'Respuesta clara', description: 'Te explico tu situación y tus opciones sin tecnicismos.' },
        { title: 'Primera reunión enfocada', description: 'Llegamos al punto: qué necesitas y cómo puedo ayudarte.' },
        { title: 'Reunión online o presencial', description: 'Elige la modalidad que te acomode al reservar.' },
    ],
    faqs: [
        { question: '¿Qué debo preparar para la primera reunión?', answer: 'Un resumen de tu caso y los documentos que tengas relacionados.' },
        { question: '¿La reunión es online o presencial?', answer: 'Puedes elegir la modalidad al reservar, según lo que ofrezca cada servicio.' },
        { question: '¿Qué pasa después de la primera reunión?', answer: 'Te envío una propuesta con los pasos a seguir y su valor.' },
    ],
};

const PETS_WIZARD: PageWizardPreset = {
    layout: 'booking', accentColor: 'amber', tone: 'cercano', sectionOrder: ORDER_PRACTICAL,
    services: [
        { name: 'Consulta veterinaria', durationMinutes: 30, price: 20000 },
        { name: 'Vacunación', durationMinutes: 15, price: 15000 },
    ],
    audiencePlaceholder: 'Ej. Perros y gatos de la comuna',
    differentiatorsPlaceholder: 'Ej. Atención a domicilio, trato tranquilo para mascotas nerviosas',
};

const PETS: PageContentExamples = {
    wizard: PETS_WIZARD,
    label: 'veterinaria',
    highlights: [
        { title: 'Trato cuidadoso', description: 'Atendemos con calma para que tu mascota se sienta segura.' },
        { title: 'Explicaciones claras', description: 'Te contamos qué tiene y cómo cuidarla en casa.' },
        { title: 'Reserva en minutos', description: 'Elige el día y la hora sin llamar.' },
    ],
    faqs: [
        { question: '¿Qué debo llevar?', answer: 'El carnet de vacunas y, si los tienes, exámenes o informes anteriores.' },
        { question: '¿Mi mascota debe ir en ayunas?', answer: 'Solo para algunos exámenes o procedimientos. Si es tu caso, te lo indicamos al confirmar.' },
        { question: '¿Cómo la llevo a la consulta?', answer: 'Perros con correa y gatos en transportadora, por su seguridad.' },
    ],
};

const GENERAL_WIZARD: PageWizardPreset = {
    layout: 'booking', accentColor: 'teal', tone: 'profesional', sectionOrder: ORDER_PRACTICAL,
    services: [
        { name: 'Primera atención', durationMinutes: 60, price: 25000 },
        { name: 'Sesión', durationMinutes: 60, price: 25000 },
    ],
    audiencePlaceholder: 'Ej. Personas de la comuna que buscan…',
    differentiatorsPlaceholder: 'Ej. Atención puntual, online o presencial',
};

const GENERAL: PageContentExamples = {
    wizard: GENERAL_WIZARD,
    label: 'tu rubro',
    highlights: [
        { title: 'Atención personalizada', description: 'Cada atención se adapta a lo que necesitas.' },
        { title: 'Reserva sin llamadas', description: 'Elige el día y la hora que te acomoden y recibe la confirmación al instante.' },
        { title: 'Puntualidad', description: 'Respeto tu tiempo: te atiendo a la hora que reservaste.' },
    ],
    faqs: [
        { question: '¿Cómo cambio o cancelo mi hora?', answer: 'Desde el enlace del correo de confirmación, o escribiéndome con anticipación.' },
        { question: '¿Qué debo preparar antes?', answer: 'Si un servicio necesita algo especial, lo verás en su descripción. Si tienes dudas, escríbeme.' },
        { question: '¿Cómo puedo pagar?', answer: 'Las formas de pago aparecen al reservar.' },
    ],
};

/** Rubro (operatorSubtype) → ejemplos. */
const BY_SUBTYPE: Record<string, PageContentExamples> = {
    psicologo_a_clinico_a: MENTAL_HEALTH,
    centro_de_psicologia: MENTAL_HEALTH,
    terapeuta_holistico_a: MENTAL_HEALTH,
    musicoterapeuta: MENTAL_HEALTH,
    coach: MENTAL_HEALTH,
    medico_a: HEALTH,
    centro_medico: HEALTH,
    clinica: HEALTH,
    enfermero_a: HEALTH,
    matrona: HEALTH,
    dentista: HEALTH,
    podologo_a: HEALTH,
    fonoaudiologo_a: HEALTH,
    terapeuta_ocupacional: REHAB,
    kinesiologo_a: REHAB,
    centro_de_kinesiologia: REHAB,
    nutricionista: NUTRITION,
    estilista_peluqueria: BEAUTY,
    spa_estetica: BEAUTY,
    masajista: BEAUTY,
    entrenador_a_personal: TRAINING,
    profesor_a_particular: TRAINING,
    academia_instituto: TRAINING,
    abogado_a: PROFESSIONAL_SERVICES,
    contador_a: PROFESSIONAL_SERVICES,
    arquitecto_a: PROFESSIONAL_SERVICES,
    disenador_a: PROFESSIONAL_SERVICES,
    consultor_a_independiente: PROFESSIONAL_SERVICES,
    estudio_agencia: PROFESSIONAL_SERVICES,
    veterinario_a: PETS,
};

export function pageContentExamplesFor(subtype: string | null | undefined): PageContentExamples {
    return (subtype && BY_SUBTYPE[subtype.trim()]) || GENERAL;
}

/** Suma ejemplos a lo que ya hay, sin repetir títulos/preguntas y sin pasar el máximo. */
export function mergeExamples<T>(current: T[], examples: T[], key: (item: T) => string, max: number): T[] {
    const filled = current.filter((item) => key(item).trim());
    const seen = new Set(filled.map((item) => key(item).trim().toLowerCase()));
    const next = [...filled];
    for (const example of examples) {
        if (next.length >= max) break;
        if (seen.has(key(example).toLowerCase())) continue;
        next.push(example);
        seen.add(key(example).toLowerCase());
    }
    return next;
}
