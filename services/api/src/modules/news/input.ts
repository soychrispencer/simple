import { z } from 'zod';

/** Apps que muestran novedades. Se suman aquí a medida que cada una tenga su sección. */
export const NEWS_APPS = ['agenda'] as const;
export type NewsApp = (typeof NEWS_APPS)[number];

const optionalText = (max: number) => z.string().trim().max(max).optional().transform((value) => value || null);

const newsSchema = z.object({
    app: z.enum(NEWS_APPS).default('agenda'),
    title: z.string().trim().min(3, 'Escribe un título.').max(120, 'El título admite hasta 120 caracteres.'),
    body: z.string().trim().min(3, 'Escribe el texto de la novedad.').max(600, 'El texto admite hasta 600 caracteres.'),
    // Solo rutas internas o https: el enlace se muestra como botón a los usuarios.
    linkHref: optionalText(300).refine((value) => !value || /^\/(?![\/\\])|^https:\/\//.test(value), 'El enlace debe empezar con / o https://'),
    linkLabel: optionalText(40),
    published: z.boolean().default(false),
});

export type NewsInput = z.infer<typeof newsSchema>;

export function parseNewsInput(raw: unknown): { ok: true; value: NewsInput } | { ok: false; error: string } {
    const parsed = newsSchema.safeParse(raw);
    if (parsed.success) return { ok: true, value: parsed.data };
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Revisa los datos.' };
}

export function parseNewsApp(raw: string | undefined): NewsApp {
    return NEWS_APPS.find((app) => app === raw) ?? 'agenda';
}
