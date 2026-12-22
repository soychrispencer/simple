// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mapPatientRows, readSpreadsheetFile } from './spreadsheet-import';

describe('reconocer columnas de otras plataformas', () => {
    it('Encuadrado', () => {
        const { rows } = mapPatientRows([
            ['Nombre', 'Rut', 'Correo', 'Celular', 'F. Nacimiento (D-M-A)', 'Dirección', 'Deuda'],
            ['Ana Pérez', '12345678-5', 'ana@x.cl', '912345678', '01-02-1990', 'Ñuñoa, Chile', 5000],
        ]);
        expect(rows[0]).toMatchObject({ name: 'Ana Pérez', rut: '12345678-5', birthDate: '01-02-1990', address: 'Ñuñoa, Chile', debt: 5000 });
    });

    it('títulos en inglés y apellidos separados', () => {
        const { rows, missingName } = mapPatientRows([
            ['First name', 'Last name', 'Second last name', 'E-mail', 'Mobile phone', 'Date of birth', 'City', 'Document number'],
            ['Ana', 'Pérez', 'Soto', 'ana@x.cl', '+56 9 1234 5678', '1990-02-01', 'Ñuñoa', '12.345.678-5'],
        ]);
        expect(missingName).toBe(false);
        expect(rows[0]).toEqual({
            name: 'Ana', lastName: 'Pérez Soto', rut: '12.345.678-5', email: 'ana@x.cl', phone: '+56 9 1234 5678',
            birthDate: '1990-02-01', address: null, city: 'Ñuñoa', debt: null,
        });
    });

    it('títulos en español con Nº y apellido materno', () => {
        const { rows } = mapPatientRows([
            ['Nombres', 'Apellido paterno', 'Apellido materno', 'Nº Documento', 'Teléfono móvil', 'Fecha nacimiento', 'Comuna', 'Saldo'],
            ['Juan', 'Rojas', '', '11111111-1', '911111111', '05/06/1980', 'Maipú', '0'],
        ]);
        expect(rows[0]).toMatchObject({ name: 'Juan', lastName: 'Rojas', rut: '11111111-1', phone: '911111111', birthDate: '05/06/1980', city: 'Maipú' });
    });

    it('sin columna de nombre avisa', () => {
        expect(mapPatientRows([['Correo'], ['a@b.cl']]).missingName).toBe(true);
    });

    it('lee un CSV con punto y coma', async () => {
        const csv = '\uFEFFNombres;Apellidos;E-mail\r\nAna;Pérez;ana@x.cl\r\n';
        const table = await readSpreadsheetFile(new File([csv], 'otra.csv', { type: 'text/csv' }));
        expect(mapPatientRows(table).rows[0]).toMatchObject({ name: 'Ana', lastName: 'Pérez', email: 'ana@x.cl' });
    });
});
