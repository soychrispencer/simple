import { describe, expect, it } from 'vitest';
import { describeAgendaHealthCoverage, normalizeAgendaSiteExtras, normalizeGoogleReviewUrl } from './agenda-site-extras';

describe('normalizeAgendaSiteExtras', () => {
    it('devuelve valores vacíos con datos inválidos', () => {
        expect(normalizeAgendaSiteExtras(null)).toEqual({
            education: [],
            registryNumber: '',
            yearsExperience: null,
            coverage: { fonasa: false, isapre: false, isapres: [], reimbursement: false, note: '' },
            gallery: [],
            googleReviewUrl: '',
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

describe('normalizeGoogleReviewUrl', () => {
    it('acepta solo links https de Google', () => {
        expect(normalizeGoogleReviewUrl(' https://g.page/r/abc123/review ')).toBe('https://g.page/r/abc123/review');
        expect(normalizeGoogleReviewUrl('https://maps.app.goo.gl/xyz')).toBe('https://maps.app.goo.gl/xyz');
        expect(normalizeGoogleReviewUrl('https://search.google.com/local/writereview?placeid=1')).toBe('https://search.google.com/local/writereview?placeid=1');
        expect(normalizeGoogleReviewUrl('http://g.page/r/abc')).toBe('');
        expect(normalizeGoogleReviewUrl('https://google.com.evil.example/x')).toBe('');
        expect(normalizeGoogleReviewUrl('https://www.google.cl/maps/place/x')).toBe('https://www.google.cl/maps/place/x');
        expect(normalizeGoogleReviewUrl('https://google.co.uk/x')).toBe('https://google.co.uk/x');
        expect(normalizeGoogleReviewUrl('https://google.evil.example/x')).toBe('');
        expect(normalizeGoogleReviewUrl('javascript:alert(1)')).toBe('');
    });
});
