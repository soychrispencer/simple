import { describe, expect, it } from 'vitest';
import {
    AUTO_MESSAGE_DEFAULT_TEXTS,
    buildAutoMessageUnsubscribeToken,
    fillAutoMessageText,
    normalizeAutoMessages,
    parseAutoNoticesPatch,
    verifyAutoMessageUnsubscribeToken,
} from './auto-notices.js';

const CLIENT_ID = '3bf6c32c-b60f-4b42-becf-b2fe35d613b9';

describe('auto-notices', () => {
    it('usa los textos sugeridos y 60 días por defecto', () => {
        const config = normalizeAutoMessages({});
        expect(config.birthday).toEqual({ enabled: false, text: AUTO_MESSAGE_DEFAULT_TEXTS.birthday });
        expect(config.winback.days).toBe(60);
        expect(normalizeAutoMessages({ winback: { days: 7 } }).winback.days).toBe(60);
    });

    it('valida los ajustes y conserva lo que no viene', () => {
        const { updates, error } = parseAutoNoticesPatch(
            { surveyDelayHours: 4, reminder30minEnabled: false, autoMessages: { winback: { enabled: true, days: 90 } } },
            { birthday: { enabled: true, text: 'Hola {nombre}' } },
        );
        expect(error).toBeUndefined();
        expect(updates.surveyDelayHours).toBe(4);
        expect(updates.reminder30minEnabled).toBe(false);
        const messages = updates.autoMessages as ReturnType<typeof normalizeAutoMessages>;
        expect(messages.birthday).toEqual({ enabled: true, text: 'Hola {nombre}' });
        expect(messages.winback).toMatchObject({ enabled: true, days: 90 });
    });

    it('rechaza valores fuera de las opciones', () => {
        expect(parseAutoNoticesPatch({ surveyDelayHours: 3 }, {}).error).toBeTruthy();
        expect(parseAutoNoticesPatch({ reminder24hEnabled: 'si' }, {}).error).toBeTruthy();
        expect(parseAutoNoticesPatch({ autoMessages: { birthday: { text: '   ' } } }, {}).error).toBeTruthy();
        expect(parseAutoNoticesPatch({ autoMessages: { winback: { days: 15 } } }, {}).error).toBeTruthy();
    });

    it('firma el enlace de baja y rechaza uno alterado', () => {
        const token = buildAutoMessageUnsubscribeToken(CLIENT_ID);
        expect(verifyAutoMessageUnsubscribeToken(token)).toBe(CLIENT_ID);
        const [encoded, signature] = token.split('.');
        expect(verifyAutoMessageUnsubscribeToken(`${encoded}.${signature.slice(1)}x`)).toBeNull();
        expect(verifyAutoMessageUnsubscribeToken('basura')).toBeNull();
    });

    it('reemplaza solo los campos conocidos', () => {
        expect(fillAutoMessageText('Hola {nombre}, {otro}', { nombre: 'Ana' })).toBe('Hola Ana, {otro}');
    });
});
