'use client';

import { useLayoutEffect, useRef, type ReactNode, type Ref } from 'react';

/**
 * Botones de la página, al final de la fila del título. Avisos, modo y cuenta quedan justo antes,
 * en el mismo orden que en el encabezado del sitio: para eso el marco necesita saber cuánto ocupan.
 */
export function PanelTitleActions({ children, className = '', slotRef }: { children?: ReactNode; className?: string; slotRef?: Ref<HTMLDivElement> }) {
    const ref = useRef<HTMLDivElement>(null);

    useLayoutEffect(() => {
        const node = ref.current;
        const section = node?.closest<HTMLElement>('.simple-frame__page');
        if (!node || !section) return;
        const update = () => {
            const box = node.firstElementChild!.getBoundingClientRect();
            if (box.width > 0) section.style.setProperty('--title-actions', `${section.getBoundingClientRect().right - box.left}px`);
            else section.style.removeProperty('--title-actions');
        };
        update();
        const observer = new ResizeObserver(update);
        observer.observe(node);
        observer.observe(section);
        return () => {
            observer.disconnect();
            section.style.removeProperty('--title-actions');
        };
    }, []);

    return (
        <div ref={ref} className="panel-title-actions">
            <div ref={slotRef} className={className}>{children}</div>
        </div>
    );
}
