export const ALLERGEN_LABEL: Record<string, string> = {
    gluten: 'Gluten', crustaceans: 'Crustáceos', egg: 'Huevo', fish: 'Pescado', peanut: 'Maní', soy: 'Soya', milk: 'Leche',
    nuts: 'Frutos secos', celery: 'Apio', mustard: 'Mostaza', sesame: 'Sésamo', sulphites: 'Sulfitos', lupin: 'Altramuz', molluscs: 'Moluscos',
};
export const DIET_LABEL: Record<string, string> = { vegetarian: 'Vegetariano', vegan: 'Vegano', spicy: 'Picante' };

/** Lo vegano también es vegetariano. */
export const matchesDiet = (diets: string[], wanted: string) => diets.includes(wanted) || (wanted === 'vegetarian' && diets.includes('vegan'));
