import { serializeJsonLd } from '@simple/utils';

/** Datos estructurados para buscadores. Usar siempre este componente: escapa el contenido. */
export function JsonLd({ data }: { data: object }) {
    return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}
