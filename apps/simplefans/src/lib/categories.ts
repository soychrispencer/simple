/** Temas para explorar creadores. El id es el que guarda el perfil. */
export const CATEGORIES = [
    { id: 'all', label: 'Todos' },
    { id: 'fitness', label: 'Deporte' },
    { id: 'beauty', label: 'Belleza' },
    { id: 'music', label: 'Música' },
    { id: 'cooking', label: 'Cocina' },
    { id: 'education', label: 'Clases' },
    { id: 'photography', label: 'Fotografía' },
    { id: 'ai_virtual', label: 'Hecho con IA' },
    { id: 'glamour', label: 'Editorial +18' },
] as const;

export type FansCategory = (typeof CATEGORIES)[number]['id'];
