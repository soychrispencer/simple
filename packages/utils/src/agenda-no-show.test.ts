import { describe, expect, it } from 'vitest';
import {
    agendaNoShowPolicySentence,
    agendaNoShowSettlement,
    parseAgendaNoShowPolicy,
    validateAgendaNoShowPolicy,
} from './agenda-no-show';
import { mercadoPagoFeeEstimate } from './mercadopago-fees';

describe('regla de inasistencia', () => {
    it('lee los valores guardados y usa «no se devuelve» por defecto', () => {
        expect(parseAgendaNoShowPolicy('keep:50')).toEqual({ kind: 'keep', keepPercent: 50 });
        expect(parseAgendaNoShowPolicy('refund').kind).toBe('refund');
        expect(parseAgendaNoShowPolicy(null).kind).toBe('forfeit');
        expect(parseAgendaNoShowPolicy('keep:0').kind).toBe('forfeit');
    });

    it('valida el porcentaje entre 1 y 99', () => {
        expect(validateAgendaNoShowPolicy('keep:50')).toEqual({ ok: true, value: 'keep:50' });
        expect(validateAgendaNoShowPolicy('keep:100').ok).toBe(false);
        expect(validateAgendaNoShowPolicy('otro').ok).toBe(false);
        expect(validateAgendaNoShowPolicy('credit')).toEqual({ ok: true, value: 'credit' });
    });

    it('calcula cuánto devolver', () => {
        expect(agendaNoShowSettlement('keep:50', 30000)).toEqual({ refund: 15000, kept: 15000, credit: 0 });
        expect(agendaNoShowSettlement('refund', 30000)).toEqual({ refund: 30000, kept: 0, credit: 0 });
        expect(agendaNoShowSettlement('forfeit', 30000)).toEqual({ refund: 0, kept: 30000, credit: 0 });
        expect(agendaNoShowSettlement('credit', 30000)).toEqual({ refund: 0, kept: 0, credit: 30000 });
    });

    it('arma la frase para quien reserva', () => {
        expect(agendaNoShowPolicySentence('keep:30', 24)).toBe('Si no llegas o cancelas con menos de 24 h de aviso, se te devuelve el 70% de lo pagado.');
    });
});

describe('comisión de Mercado Pago', () => {
    it('estima comisión con IVA y neto', () => {
        expect(mercadoPagoFeeEstimate(30000)).toEqual({ gross: 30000, fee: 1139, net: 28861 });
        expect(mercadoPagoFeeEstimate(30000, 'days10').fee).toBe(1032);
    });
});
