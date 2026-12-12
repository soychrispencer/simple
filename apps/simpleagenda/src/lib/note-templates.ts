/**
 * Plantillas de notas de sesión por rubro. Se insertan como texto con títulos
 * para que el profesional complete cada parte; no cambian cómo se guarda la nota.
 */

export type NoteTemplateGroupId = 'psicologia' | 'salud' | 'rehabilitacion' | 'nutricion' | 'belleza' | 'educacion' | 'asesoria';

export type BuiltInNoteTemplate = {
    id: string;
    group: NoteTemplateGroupId;
    name: string;
    body: string;
};

export const NOTE_TEMPLATE_GROUP_LABELS: Record<NoteTemplateGroupId, string> = {
    psicologia: 'Psicología y terapias',
    salud: 'Salud',
    rehabilitacion: 'Rehabilitación',
    nutricion: 'Nutrición',
    belleza: 'Estética y belleza',
    educacion: 'Clases y entrenamiento',
    asesoria: 'Asesoría y coaching',
};

function sections(titles: string[]): string {
    return titles.map((title) => `${title}:\n`).join('\n');
}

export const BUILT_IN_NOTE_TEMPLATES: BuiltInNoteTemplate[] = [
    {
        id: 'psicologia-sesion',
        group: 'psicologia',
        name: 'Sesión de terapia',
        body: sections(['Motivo / tema de la sesión', 'Estado actual', 'Temas tratados', 'Intervenciones', 'Tareas acordadas', 'Próxima sesión']),
    },
    {
        id: 'psicologia-primera',
        group: 'psicologia',
        name: 'Primera entrevista',
        body: sections(['Motivo de consulta', 'Antecedentes relevantes', 'Red de apoyo', 'Hipótesis inicial', 'Objetivos terapéuticos', 'Encuadre acordado']),
    },
    {
        id: 'salud-soap',
        group: 'salud',
        name: 'Nota SOAP',
        body: sections(['S — Lo que relata', 'O — Examen y hallazgos', 'A — Evaluación / diagnóstico', 'P — Plan e indicaciones']),
    },
    {
        id: 'salud-control',
        group: 'salud',
        name: 'Control',
        body: sections(['Evolución desde el último control', 'Signos y mediciones', 'Ajustes al tratamiento', 'Indicaciones', 'Próximo control']),
    },
    {
        id: 'rehabilitacion-sesion',
        group: 'rehabilitacion',
        name: 'Sesión de tratamiento',
        body: sections(['Evaluación inicial de la sesión', 'Tratamiento realizado', 'Respuesta', 'Ejercicios para la casa', 'Próxima sesión']),
    },
    {
        id: 'nutricion-control',
        group: 'nutricion',
        name: 'Control nutricional',
        body: sections(['Peso / talla / IMC', 'Medidas', 'Hábitos y adherencia', 'Plan alimentario', 'Metas para el próximo control']),
    },
    {
        id: 'belleza-servicio',
        group: 'belleza',
        name: 'Ficha de servicio',
        body: sections(['Servicio realizado', 'Productos y técnica', 'Observaciones (piel / cabello)', 'Recomendaciones de cuidado', 'Próxima visita sugerida']),
    },
    {
        id: 'educacion-clase',
        group: 'educacion',
        name: 'Registro de clase',
        body: sections(['Contenidos vistos', 'Avances', 'Dificultades', 'Tareas / práctica', 'Próxima clase']),
    },
    {
        id: 'asesoria-sesion',
        group: 'asesoria',
        name: 'Sesión de asesoría',
        body: sections(['Objetivo de la sesión', 'Temas tratados', 'Acuerdos', 'Próximos pasos', 'Pendientes del cliente']),
    },
];

/** Grupo que se muestra primero según el rubro del negocio. */
const SUBTYPE_GROUP: Record<string, NoteTemplateGroupId> = {
    psicologo_a_clinico_a: 'psicologia',
    centro_de_psicologia: 'psicologia',
    musicoterapeuta: 'psicologia',
    terapeuta_holistico_a: 'psicologia',
    medico_a: 'salud',
    dentista: 'salud',
    enfermero_a: 'salud',
    matrona: 'salud',
    podologo_a: 'salud',
    veterinario_a: 'salud',
    clinica: 'salud',
    centro_medico: 'salud',
    kinesiologo_a: 'rehabilitacion',
    fonoaudiologo_a: 'rehabilitacion',
    terapeuta_ocupacional: 'rehabilitacion',
    centro_de_kinesiologia: 'rehabilitacion',
    masajista: 'rehabilitacion',
    nutricionista: 'nutricion',
    estilista_peluqueria: 'belleza',
    spa_estetica: 'belleza',
    profesor_a_particular: 'educacion',
    academia_instituto: 'educacion',
    entrenador_a_personal: 'educacion',
    coach: 'asesoria',
    consultor_a_independiente: 'asesoria',
    profesional_independiente: 'asesoria',
    abogado_a: 'asesoria',
    contador_a: 'asesoria',
    arquitecto_a: 'asesoria',
    disenador_a: 'asesoria',
    estudio_agencia: 'asesoria',
    taller_servicio_tecnico: 'asesoria',
};

export function noteTemplateGroupForSubtype(subtype?: string | null): NoteTemplateGroupId | null {
    return subtype ? SUBTYPE_GROUP[subtype] ?? null : null;
}

/** Plantillas ordenadas: primero las del rubro, después el resto. */
export function sortedBuiltInNoteTemplates(subtype?: string | null): BuiltInNoteTemplate[] {
    const first = noteTemplateGroupForSubtype(subtype);
    if (!first) return BUILT_IN_NOTE_TEMPLATES;
    return [
        ...BUILT_IN_NOTE_TEMPLATES.filter((item) => item.group === first),
        ...BUILT_IN_NOTE_TEMPLATES.filter((item) => item.group !== first),
    ];
}

/** Inserta la plantilla: si ya hay texto, la agrega al final separada por una línea. */
export function applyNoteTemplate(current: string, templateBody: string): string {
    const trimmed = current.trimEnd();
    return trimmed ? `${trimmed}\n\n${templateBody}` : templateBody;
}

/** Texto sugerido para un consentimiento informado; el profesional lo adapta. */
export function suggestedConsentText(input: { professionalName: string; serviceName: string; isHealth: boolean; isOnline?: boolean }): string {
    const who = input.professionalName.trim() || 'el profesional';
    const service = input.serviceName.trim() ? `la atención «${input.serviceName.trim()}»` : 'la atención';
    const lines = [
        `Declaro que ${who} me explicó en qué consiste ${service}, sus objetivos, beneficios esperados y posibles molestias o riesgos.`,
        '',
        'Entiendo que:',
        '• Puedo hacer todas las preguntas que necesite antes y durante la atención.',
        '• Puedo retirar este consentimiento en cualquier momento, sin dar explicaciones.',
        input.isHealth
            ? '• La información de mi ficha es confidencial y se maneja según la Ley 20.584 de derechos y deberes de los pacientes.'
            : '• La información que entregue es confidencial y solo se usará para esta atención.',
        ...(input.isHealth
            ? [
                '• Esta confidencialidad tiene excepciones legales: si existe un riesgo grave para mi vida o la de otras personas (por ejemplo, riesgo o intento suicida), el profesional puede informar a quien corresponda para protegerme; y si un tribunal lo ordena, deberá entregar mi ficha clínica.',
            ]
            : []),
        '• Debo informar cualquier condición, tratamiento o medicamento que pueda ser relevante.',
        '',
        ...(input.isOnline
            ? [
                'Si la atención es online (teleconsulta):',
                '• Entiendo que no hay contacto físico y que eso tiene límites; por eso el profesional puede pedirme una atención presencial u otros exámenes si lo considera necesario.',
                '• Me comprometo a compartir toda la información que se me pida y a conectarme desde un lugar privado.',
                '• Mis datos se guardan de forma segura y confidencial, según la legislación vigente.',
                '',
            ]
            : []),
        'Con esta información, acepto recibir la atención de forma libre y voluntaria.',
    ];
    return lines.join('\n');
}
