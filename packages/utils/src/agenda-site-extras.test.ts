import { describe, expect, it } from 'vitest';
import { describeAgendaHealthCoverage, normalizeAgendaSiteExtras } from './agenda-site-extras';

describe('normalizeAgendaSiteExtras', () => {
    it('devuelve valores vacíos con datos inválidos', () => {
        expect(normalizeAgendaSiteExtras(null)).toEqual({
            education: [],
            registryNumber: '',
            yearsExperience: null,
            coverage: { fonasa: false, isapre: false, isapres: [], reimbursement: false, note: '' },
            gallery: [],
        });
    });

    it('limpia formación, galería y convenios', () => {
        const result = normalizeAgendaSiteExtras({
            education: [
                { title: '  Psicóloga   clínica ', institution: 'U. de Chile', year: 2015 },
                { title: '', institution: 'Sin título' },
            ],
            registryNumber: '123456<script>',
            yearsExperience: '12',
            coverage: { fonasa: true, isapre: false, isapres: ['Colmena'], reimbursement: true },
            gallery: [
                { url: 'https://cdn.example.com/a.webp', caption: 'Consulta' },
                { url: 'https://cdn.example.com/a.webp', caption: 'Repetida' },
                { url: 'javascript:alert(1)', caption: 'Mala' },
                { url: '/uploads/x/b.webp' },
            ],
        });
        expect(result.education).toEqual([{ title: 'Psicóloga clínica', institution: 'U. de Chile', year: '' }]);
        expect(result.registryNumber).toBe('123456script');
        expect(result.yearsExperience).toBe(12);
        expect(result.coverage.isapres).toEqual([]);
        expect(result.gallery.map((item) => item.url)).toEqual(['https://cdn.example.com/a.webp', '/uploads/x/b.webp']);
    });

    it('describe los convenios en una frase', () => {
        expect(describeAgendaHealthCoverage({ fonasa: true, isapre: true, isapres: ['Colmena', 'Consalud'], reimbursement: true, note: '' }))
            .toBe('Fonasa, Isapres (Colmena, Consalud) y boleta para reembolso');
        expect(describeAgendaHealthCoverage({ fonasa: false, isapre: true, isapres: [], reimbursement: false, note: '' })).toBe('Isapres');
    });
});
