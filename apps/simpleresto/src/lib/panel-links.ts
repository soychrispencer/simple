import { buildPanelNav } from '@simple/ui/panel';

/** Lo que el menú de la cuenta necesita del panel, también desde la portada. */
const LINKS = buildPanelNav([
    { id: 'inicio', href: '/panel' },
    { id: 'configuracion', href: '/panel/mi-cuenta' },
]);

export const restoPanelLinks = () => LINKS;
