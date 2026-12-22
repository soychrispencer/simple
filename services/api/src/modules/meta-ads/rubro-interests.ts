/**
 * Intereses de Meta según la profesión que el profesional tiene en su página.
 * Los IDs se verificaron con la búsqueda de intereses de Meta (Chile, 2026-12-15).
 * Son amplios a propósito: con presupuestos chicos, un público muy estrecho no se entrega.
 */
export type MetaInterest = { id: string; name: string };

type Rule = { label: string; match: RegExp; interests: MetaInterest[] };

const I = {
    psicologia: { id: '6003224104145', name: 'Psicología' },
    dieta: { id: '6003382102565', name: 'Dieta saludable' },
    nutricion: { id: '6002933862573', name: 'Nutrición humana' },
    saludBienestar: { id: '6003140254361', name: 'Salud, nutrición y bienestar' },
    fitnessBienestar: { id: '6003384248805', name: 'Fitness y bienestar' },
    ejercicio: { id: '6004115167424', name: 'Ejercicio físico' },
    spas: { id: '6003254590688', name: 'Spas' },
    gimnasio: { id: '6003420915231', name: 'Gimnasio' },
    entrenador: { id: '6002972415574', name: 'Entrenador personal' },
    pilates: { id: '6003159020675', name: 'Pilates' },
    yoga: { id: '6003306084421', name: 'Yoga' },
    cabello: { id: '6003423248519', name: 'Cuidado del cabello' },
    salonBelleza: { id: '6003088846792', name: 'Salones de belleza' },
    barberia: { id: '6003068081244', name: 'Barbería' },
    esmaltes: { id: '6003854127052', name: 'Esmaltes de uñas' },
    profUnas: { id: '6003280472925', name: 'Profesionales de las uñas' },
    cosmetologia: { id: '6003062618007', name: 'Cosmetología' },
    belleza: { id: '6002867432822', name: 'Belleza' },
    derecho: { id: '6003703762913', name: 'Derecho' },
    abogado: { id: '6003392101554', name: 'Abogado' },
    veterinaria: { id: '6003286955541', name: 'Veterinaria' },
    mascotas: { id: '6004037726009', name: 'Mascotas' },
    fotografia: { id: '6003231864010', name: 'Fotografía' },
    tatuajes: { id: '6003025268985', name: 'Tatuajes' },
    coaching: { id: '6003051822645', name: 'Coaching' },
    saludOral: { id: '6004175997295', name: 'Salud oral' },
} satisfies Record<string, MetaInterest>;

// El orden importa: la primera regla que calce gana.
const RULES: Rule[] = [
    { label: 'Psicología', match: /psicolog|psiquiatr|terapeuta|salud mental|consejer/, interests: [I.psicologia] },
    { label: 'Nutrición', match: /nutri|dietet/, interests: [I.dieta, I.nutricion, I.saludBienestar] },
    { label: 'Masajes y bienestar', match: /masaj|\bspa\b/, interests: [I.spas, I.fitnessBienestar] },
    { label: 'Kinesiología y rehabilitación', match: /kinesi|fisio|quiropr|osteopat|rehabilit/, interests: [I.fitnessBienestar, I.ejercicio] },
    { label: 'Yoga y pilates', match: /yoga|pilates/, interests: [I.yoga, I.pilates, I.ejercicio] },
    { label: 'Entrenamiento', match: /entrenador|personal trainer|preparador fisico|crossfit|funcional|deporte|gimnasio/, interests: [I.entrenador, I.gimnasio, I.ejercicio] },
    { label: 'Barbería', match: /barber/, interests: [I.barberia, I.cabello] },
    { label: 'Peluquería', match: /peluquer|estilista|colorista|cabello/, interests: [I.cabello, I.salonBelleza] },
    { label: 'Uñas', match: /\bunas\b|manicur|pedicur/, interests: [I.esmaltes, I.profUnas] },
    { label: 'Estética y belleza', match: /estetic|cosmet|maquill|depil|facial|belleza|lash|ceja|dermat/, interests: [I.cosmetologia, I.salonBelleza, I.belleza] },
    { label: 'Derecho', match: /abogad|juridic|notari|legal/, interests: [I.derecho, I.abogado] },
    { label: 'Veterinaria', match: /veterinar/, interests: [I.veterinaria, I.mascotas] },
    { label: 'Fotografía', match: /fotograf/, interests: [I.fotografia] },
    { label: 'Tatuajes', match: /tatua/, interests: [I.tatuajes] },
    { label: 'Coaching', match: /coach|mentor/, interests: [I.coaching] },
    { label: 'Salud dental', match: /dentist|odontolog|ortodon/, interests: [I.saludOral] },
];

function normalize(value: string): string {
    return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** Intereses afines a la profesión, o null si no hay una regla segura (entonces solo se usa comuna y edad). */
export function metaInterestsForProfession(profession: string | null | undefined): { label: string; interests: MetaInterest[] } | null {
    if (!profession) return null;
    const text = normalize(profession);
    const rule = RULES.find((item) => item.match.test(text));
    return rule ? { label: rule.label, interests: rule.interests } : null;
}
