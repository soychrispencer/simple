import { z } from 'zod';

/** Los 14 alérgenos de declaración habitual. `null` en el producto = el local no lo ha informado. */
export const ALLERGENS = ['gluten', 'crustaceans', 'egg', 'fish', 'peanut', 'soy', 'milk', 'nuts', 'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs'] as const;
export type Allergen = (typeof ALLERGENS)[number];

export const DIETS = ['vegetarian', 'vegan', 'spicy'] as const;
export type Diet = (typeof DIETS)[number];

/** Idiomas de la carta, además del español. */
export const MENU_LANGUAGES = ['en', 'pt'] as const;
export type MenuLanguage = (typeof MENU_LANGUAGES)[number];

const text = (max: number) => z.string().trim().max(max).nullable().optional().transform((value) => (value ? value : null));
const names = z.record(z.string().uuid(), z.string().trim().max(80)).default({});

export const productTranslationSchema = z.object({
    name: text(120),
    description: text(500),
    /** Nombre traducido de cada grupo y opción, por id. */
    groups: names,
    options: names,
});
export type ProductTranslation = z.infer<typeof productTranslationSchema>;
export type ProductTranslations = Partial<Record<MenuLanguage, ProductTranslation>>;
export type CategoryTranslations = Partial<Record<MenuLanguage, string>>;

export const productTranslationsSchema = z.partialRecord(z.enum(MENU_LANGUAGES), productTranslationSchema);
export const categoryTranslationsSchema = z.partialRecord(z.enum(MENU_LANGUAGES), z.string().trim().max(80));
const unique = <T>(values: T[]) => [...new Set(values)];
export const allergensSchema = z.array(z.enum(ALLERGENS)).max(ALLERGENS.length).transform(unique).nullable();
export const dietsSchema = z.array(z.enum(DIETS)).max(DIETS.length).transform(unique);

/** Solo los idiomas que el local ofrece. */
export function pickLanguages<T>(translations: Partial<Record<MenuLanguage, T>> | null | undefined, languages: readonly MenuLanguage[]): Partial<Record<MenuLanguage, T>> {
    return Object.fromEntries(languages.flatMap((language) => (translations?.[language] ? [[language, translations[language]]] : []))) as Partial<Record<MenuLanguage, T>>;
}
