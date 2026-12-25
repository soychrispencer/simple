import Link from 'next/link';
import { PanelCard, PanelEmptyState, PanelPageHeader } from '@simple/ui/panel';

/** Una sección que necesita un evento, cuando todavía no hay ninguno. */
export function NoEvents({ title, detail }: { title: string; detail: string }) {
    return (
        <div className="simple-enter grid grid-cols-[minmax(0,1fr)] gap-5">
            <PanelPageHeader title={title} />
            <PanelCard>
                <PanelEmptyState title="Primero crea un evento" description={detail} action={<Link href="/panel/eventos/nuevo" className="simple-chip simple-chip--ink">Crear evento</Link>} />
            </PanelCard>
        </div>
    );
}
