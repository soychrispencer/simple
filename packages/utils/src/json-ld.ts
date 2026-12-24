/**
 * JSON para `<script type="application/ld+json">`. Escapa `<`: sin eso, un nombre o una descripción
 * con `</script>` cerraría la etiqueta y ejecutaría código en la página de otra persona.
 */
export function serializeJsonLd(data: unknown): string {
    return JSON.stringify(data).replace(/</g, '\\u003c');
}
