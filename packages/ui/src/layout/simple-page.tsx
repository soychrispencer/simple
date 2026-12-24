import type { ReactNode } from 'react';

/** Marco de las páginas públicas: encabezado, contenido, pie y barra de abajo. */
export function SimplePage({ header, footer, bar, dock = false, children }: {
    header: ReactNode;
    footer: ReactNode;
    bar?: ReactNode;
    /** La página tiene su propia acción fija abajo, en vez de la barra. */
    dock?: boolean;
    children: ReactNode;
}) {
    return (
        <div className={`flex min-h-dvh min-w-0 flex-col overflow-x-clip ${dock ? 'pb-24 lg:pb-0' : 'simple-bar-space'}`}>
            {header}
            <main className="flex-1">{children}</main>
            {footer}
            {dock ? null : bar}
        </div>
    );
}
