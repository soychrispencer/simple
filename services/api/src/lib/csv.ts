/**
 * Escapa una celda y evita que una planilla ejecute como fórmula lo que escribió otra persona
 * (=, +, -, @, tabulación o retorno al comienzo), según la guía de OWASP.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
    if (value == null) return '';
    let text = String(value);
    if (/^[=+\-@\t\r]/.test(text)) {
        text = `'${text}`;
    }
    if (/[",\n\r]/.test(text) || text.startsWith("'")) {
        return `"${text.replace(/"/g, '""')}"`;
    }
    return text;
}

export function buildCsvDocument(
    headers: string[],
    rows: Array<Array<string | number | null | undefined>>,
): string {
    const lines = [headers.map((h) => escapeCsvCell(h)).join(',')];
    for (const row of rows) {
        lines.push(row.map((cell) => escapeCsvCell(cell)).join(','));
    }
    return `\uFEFF${lines.join('\r\n')}`;
}
