import type { ReactNode, Ref } from 'react';
import { joinClasses } from '../shared/join-classes.js';

/** Fila propia de la sección, bajo el título: a la izquierda los filtros o pestañas; a la derecha, sus botones. Vacía no ocupa espacio. */
export function PanelSectionBar({ children, actions, actionsRef, className }: { children?: ReactNode; actions?: ReactNode; actionsRef?: Ref<HTMLDivElement>; className?: string }) {
    return (
        <div className={joinClasses('panel-section-bar', className)}>
            <div className="panel-section-bar__main">{children}</div>
            <div ref={actionsRef} className="panel-section-bar__actions">{actions}</div>
        </div>
    );
}
