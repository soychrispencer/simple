/**
 * Lee la primera hoja de un .xlsx (o un .csv) en el navegador, sin librerías externas.
 * Pensado para importar pacientes desde el Excel que exporta Encuadrado.
 */

export type SheetCell = string | number | null;

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
    const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Extrae los archivos de un zip (un .xlsx es un zip) leyendo su directorio central. */
async function readZip(buffer: ArrayBuffer, wanted: (name: string) => boolean): Promise<Map<string, string>> {
    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
        if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('not_zip');
    const count = view.getUint16(eocd + 10, true);
    let offset = view.getUint32(eocd + 16, true);
    const decoder = new TextDecoder();
    const files = new Map<string, string>();
    for (let n = 0; n < count; n++) {
        if (view.getUint32(offset, true) !== 0x02014b50) throw new Error('bad_zip');
        const method = view.getUint16(offset + 10, true);
        const compressedSize = view.getUint32(offset + 20, true);
        const nameLength = view.getUint16(offset + 28, true);
        const extraLength = view.getUint16(offset + 30, true);
        const commentLength = view.getUint16(offset + 32, true);
        const localOffset = view.getUint32(offset + 42, true);
        const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
        offset += 46 + nameLength + extraLength + commentLength;
        if (!wanted(name)) continue;
        const localNameLength = view.getUint16(localOffset + 26, true);
        const localExtraLength = view.getUint16(localOffset + 28, true);
        const start = localOffset + 30 + localNameLength + localExtraLength;
        const raw = bytes.subarray(start, start + compressedSize);
        const content = method === 0 ? raw : method === 8 ? await inflateRaw(raw) : null;
        if (content) files.set(name, decoder.decode(content));
    }
    return files;
}

function columnIndex(ref: string): number {
    const letters = ref.replace(/\d+/g, '');
    let index = 0;
    for (const ch of letters) index = index * 26 + (ch.charCodeAt(0) - 64);
    return index - 1;
}

async function readXlsx(buffer: ArrayBuffer): Promise<SheetCell[][]> {
    const files = await readZip(buffer, (name) => name === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(name));
    const sheetName = [...files.keys()].filter((name) => name.startsWith('xl/worksheets/')).sort()[0];
    if (!sheetName) throw new Error('no_sheet');
    const parser = new DOMParser();
    const shared: string[] = [];
    const sharedXml = files.get('xl/sharedStrings.xml');
    if (sharedXml) {
        const doc = parser.parseFromString(sharedXml, 'application/xml');
        for (const si of Array.from(doc.getElementsByTagName('si'))) {
            shared.push(Array.from(si.getElementsByTagName('t')).map((t) => t.textContent ?? '').join(''));
        }
    }
    const doc = parser.parseFromString(files.get(sheetName)!, 'application/xml');
    const rows: SheetCell[][] = [];
    for (const row of Array.from(doc.getElementsByTagName('row'))) {
        const cells: SheetCell[] = [];
        for (const cell of Array.from(row.getElementsByTagName('c'))) {
            const type = cell.getAttribute('t');
            const value = cell.getElementsByTagName('v')[0]?.textContent ?? null;
            let parsed: SheetCell = null;
            if (type === 's') parsed = value === null ? null : shared[Number(value)] ?? null;
            else if (type === 'inlineStr') parsed = Array.from(cell.getElementsByTagName('t')).map((t) => t.textContent ?? '').join('');
            else if (type === 'str' || type === 'b' || type === 'e') parsed = value;
            else parsed = value === null || value === '' ? null : Number(value);
            cells[columnIndex(cell.getAttribute('r') ?? 'A')] = parsed;
        }
        rows.push(Array.from(cells, (cell) => cell ?? null));
    }
    return rows;
}

function readCsv(textValue: string): SheetCell[][] {
    const content = textValue.replace(/^﻿/, '');
    const firstLine = content.split(/\r?\n/, 1)[0] ?? '';
    const separator = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
    const rows: SheetCell[][] = [];
    let row: SheetCell[] = [];
    let field = '';
    let quoted = false;
    for (let i = 0; i < content.length; i++) {
        const ch = content[i];
        if (quoted) {
            if (ch === '"' && content[i + 1] === '"') { field += '"'; i++; }
            else if (ch === '"') quoted = false;
            else field += ch;
        } else if (ch === '"') quoted = true;
        else if (ch === separator) { row.push(field); field = ''; }
        else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && content[i + 1] === '\n') i++;
            row.push(field); rows.push(row); row = []; field = '';
        } else field += ch;
    }
    if (field || row.length) { row.push(field); rows.push(row); }
    return rows;
}

export async function readSpreadsheetFile(file: File): Promise<SheetCell[][]> {
    if (/\.csv$/i.test(file.name) || file.type === 'text/csv') return readCsv(await file.text());
    return readXlsx(await file.arrayBuffer());
}

export type PatientImportRow = {
    name: SheetCell;
    lastName: SheetCell;
    rut: SheetCell;
    email: SheetCell;
    phone: SheetCell;
    birthDate: SheetCell;
    address: SheetCell;
    city: SheetCell;
    debt: SheetCell;
};

/**
 * Títulos de columna que reconocemos (sin tildes, en minúsculas). Cubre Encuadrado, AgendaPro,
 * Doctoralia, Reservo y planillas propias, en español o inglés. Para otra plataforma, suma aquí sus títulos.
 */
const HEADER_MATCHERS: Record<keyof PatientImportRow | 'secondLastName', RegExp> = {
    name: /^(nombres?|nombre del (paciente|cliente)|nombre completo|primer nombre|paciente|cliente|first ?name|given name|full ?name|name)$/,
    lastName: /^(apellidos?|apellido paterno|primer apellido|last ?name|surname|family name)$/,
    secondLastName: /^(apellido materno|segundo apellido|second last ?name)$/,
    rut: /^(rut|run|rut paciente|rut cliente|documento|n(ro|umero|o)? ?(de )?documento|dni|cedula|identificacion|document( number)?|id number|national id)$/,
    email: /^(correo|email|e ?mail|mail|correo electronico|email address)$/,
    phone: /^(celular|telefono|telefono (movil|celular)|movil|whatsapp|fono|phone|mobile|mobile phone|cell ?phone|phone number)$/,
    birthDate: /^(f ?nacimiento|fecha (de )?nacimiento|fecha nac|nacimiento|birth ?date|date of birth|dob|birthday)/,
    address: /^(direccion|domicilio|address|street|direccion particular)$/,
    city: /^(comuna|ciudad|city|localidad|municipio)$/,
    debt: /^(deuda|saldo|saldo pendiente|monto adeudado|balance|debt)$/,
};

function normalizeHeader(value: SheetCell): string {
    return String(value ?? '')
        .normalize('NFD').replace(/[̀-ͯ]/g, '')
        .toLowerCase().replace(/\(.*?\)/g, '').replace(/[._:°º#/\\-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Reconoce las columnas por su nombre (Nombre, Apellido, Rut, Correo, Celular, F. Nacimiento, Dirección, Deuda). */
export function mapPatientRows(table: SheetCell[][]): { rows: PatientImportRow[]; missingName: boolean } {
    const [header = [], ...body] = table;
    const columns: Partial<Record<keyof PatientImportRow | 'secondLastName', number>> = {};
    header.forEach((cell, index) => {
        const key = normalizeHeader(cell);
        for (const [field, matcher] of Object.entries(HEADER_MATCHERS) as Array<[keyof PatientImportRow | 'secondLastName', RegExp]>) {
            if (columns[field] === undefined && matcher.test(key)) columns[field] = index;
        }
    });
    if (columns.name === undefined) return { rows: [], missingName: true };
    const pick = (row: SheetCell[], field: keyof PatientImportRow | 'secondLastName') => {
        const index = columns[field];
        return index === undefined ? null : row[index] ?? null;
    };
    const rows = body
        .filter((row) => row.some((cell) => cell !== null && String(cell).trim() !== ''))
        .map((row) => ({
            name: pick(row, 'name'),
            lastName: [pick(row, 'lastName'), pick(row, 'secondLastName')]
                .map((part) => String(part ?? '').trim()).filter(Boolean).join(' ') || null,
            rut: pick(row, 'rut'),
            email: pick(row, 'email'),
            phone: pick(row, 'phone'),
            birthDate: pick(row, 'birthDate'),
            address: pick(row, 'address'),
            city: pick(row, 'city'),
            debt: pick(row, 'debt'),
        }));
    return { rows, missingName: false };
}

/** Plantilla para quien arma su propia planilla: los mismos títulos que reconocemos. */
export function downloadPatientImportTemplate(): void {
    const header = ['Nombre', 'Apellido', 'RUT', 'Correo', 'Celular', 'Fecha de nacimiento (D-M-A)', 'Dirección', 'Deuda'];
    const blob = new Blob(['\uFEFF' + header.join(';') + '\r\n'], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'plantilla-pacientes-simpleagenda.csv';
    link.click();
    URL.revokeObjectURL(url);
}
