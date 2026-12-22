import { describe, expect, it } from 'vitest';
import { mapClientImportRow, normalizeBirthDate, planClientImport } from './client-import.js';

describe('importar pacientes desde Encuadrado', () => {
    it('ordena nombre, RUT, celular, comuna y deuda', () => {
        const mapped = mapClientImportRow({
            name: 'ana maría pérez soto',
            rut: '12.345.678-5',
            email: ' Ana@Correo.CL ',
            phone: '912345678',
            birthDate: '05-03-1990',
            address: 'Ñuñoa, Chile',
            debt: 295000,
        }, 'Encuadrado');
        expect(mapped).toEqual({
            ok: true,
            values: {
                firstName: 'Ana',
                lastName: 'María Pérez Soto',
                email: 'ana@correo.cl',
                phone: '+56912345678',
                rut: '12345678-5',
                dateOfBirth: '1990-03-05',
                address: null,
                city: 'Ñuñoa',
                internalNotes: 'Importado desde Encuadrado con deuda pendiente de $295.000.',
            },
        });
    });

    it('descarta un RUT inválido sin perder la fila y respeta nombres ya escritos', () => {
        const mapped = mapClientImportRow({ name: 'José McDonald', rut: '1234', debt: 0, address: 'Av. Grecia 123, Ñuñoa' }, 'Encuadrado');
        expect(mapped.ok && mapped.values).toMatchObject({ firstName: 'José', lastName: 'McDonald', rut: null, internalNotes: null, address: 'Av. Grecia 123, Ñuñoa', city: null });
    });

    it('usa la columna Apellido cuando el archivo la trae aparte', () => {
        const mapped = mapClientImportRow({ name: 'maría josé', lastName: 'pérez soto' }, 'otra plataforma');
        expect(mapped.ok && mapped.values).toMatchObject({ firstName: 'María José', lastName: 'Pérez Soto' });
    });

    it('usa la columna Comuna cuando viene aparte', () => {
        const mapped = mapClientImportRow({ name: 'Ana Pérez', address: 'Av. Grecia 123', city: 'Ñuñoa' }, 'Doctoralia');
        expect(mapped.ok && mapped.values).toMatchObject({ address: 'Av. Grecia 123', city: 'Ñuñoa' });
    });

    it('lee fechas D-M-A, A-M-D y de Excel, y rechaza las imposibles', () => {
        expect(normalizeBirthDate('31-12-1985')).toBe('1985-12-31');
        expect(normalizeBirthDate('1985-12-31')).toBe('1985-12-31');
        expect(normalizeBirthDate(32874)).toBe('1990-01-01');
        expect(normalizeBirthDate('31-02-1990')).toBeNull();
        expect(normalizeBirthDate('')).toBeNull();
    });

    it('no duplica a quien ya está ni a quien se repite en el archivo', () => {
        const plan = planClientImport([
            { name: 'Ya Existe', rut: '12345678-5' },
            { name: 'Nuevo Uno', email: 'uno@correo.cl', phone: '911111111' },
            { name: 'nuevo uno', phone: '+56 9 1111 1111' },
            { name: '' },
            { name: 'Nuevo Dos' },
        ], [{ firstName: 'Ya', lastName: 'Existe', rut: '12345678-5', email: null, phone: null }], 'Encuadrado');
        expect(plan.toCreate.map((client) => client.firstName)).toEqual(['Nuevo', 'Nuevo']);
        expect(plan.duplicates).toBe(2);
        expect(plan.invalid).toEqual([{ row: 5, reason: 'Sin nombre' }]);
    });

    it('un correo o celular compartido no junta a dos personas distintas', () => {
        const plan = planClientImport([
            { name: 'Carla Rojas', email: 'familia@correo.cl', phone: '922222222' },
            { name: 'Tomás Rojas', email: 'familia@correo.cl', phone: '922222222' },
            { name: 'Carla Rojas', rut: '11111111-1', email: 'familia@correo.cl' },
            { name: 'Pedro Soto', rut: '12345678-5', phone: '933333333' },
            { name: 'Pedro Soto', rut: '22222222-2', phone: '933333333' },
        ], [], 'Encuadrado');
        expect(plan.toCreate.map((client) => client.firstName)).toEqual(['Carla', 'Tomás', 'Pedro', 'Pedro']);
        expect(plan.duplicates).toBe(1);
    });
});
