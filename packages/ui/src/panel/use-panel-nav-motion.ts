'use client';

import { useEffect, useRef } from 'react';

/**
 * Lista del menú lateral: lleva la cápsula hasta la sección abierta y avisa,
 * con `data-more-*`, si quedan opciones arriba o abajo. Los estilos viven en theme-simple.css.
 */
export function usePanelNavMotion(activeHref: string | null, itemsKey: string) {
    const ref = useRef<HTMLElement>(null);
    const lastHref = useRef<string | null>(null);

    useEffect(() => {
        const nav = ref.current;
        if (!nav) return;

        const update = () => {
            const active = nav.querySelector<HTMLElement>('[aria-current="page"]');
            if (active) {
                nav.style.setProperty('--pill-y', `${active.offsetTop}px`);
                nav.style.setProperty('--pill-h', `${active.offsetHeight}px`);
            }
            // La primera vez aparece en su lugar; después se desliza.
            const settled = nav.dataset.pill === 'still' || nav.dataset.pill === 'slide';
            nav.dataset.pill = active ? (settled ? 'slide' : 'still') : 'none';
            nav.toggleAttribute('data-more-top', nav.scrollTop > 2);
            nav.toggleAttribute('data-more-bottom', nav.scrollTop + nav.clientHeight < nav.scrollHeight - 2);
        };

        // En pantallas bajas la lista se desplaza: la sección abierta siempre queda a la vista.
        if (lastHref.current !== activeHref) {
            lastHref.current = activeHref;
            nav.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' });
        }

        update();
        const observer = new ResizeObserver(update);
        observer.observe(nav);
        for (const child of nav.children) observer.observe(child);
        nav.addEventListener('scroll', update, { passive: true });
        return () => {
            observer.disconnect();
            nav.removeEventListener('scroll', update);
        };
    }, [activeHref, itemsKey]);

    return ref;
}
