import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAlertSound } from './alert-sound';

function browserWith(saved: Record<string, string>) {
    const store = new Map(Object.entries(saved));
    const AudioContext = vi.fn(function () { throw new Error('sin audio'); });
    vi.stubGlobal('window', { localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) } });
    vi.stubGlobal('AudioContext', AudioContext);
    return { store, AudioContext };
}

describe('createAlertSound', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('respeta el silencio que la persona ya había elegido', () => {
        const { AudioContext } = browserWith({ 'simpleagenda:booking-sound-muted': '1' });
        const sound = createAlertSound('simpleagenda:booking-sound-muted');
        expect(sound.isMuted()).toBe(true);
        sound.play();
        expect(AudioContext).not.toHaveBeenCalled();
    });

    it('suena por defecto y guarda cada app por separado', () => {
        const { store, AudioContext } = browserWith({});
        const agenda = createAlertSound('a');
        const serenatas = createAlertSound('b');
        agenda.setMuted(true);
        expect(store.get('a')).toBe('1');
        expect(serenatas.isMuted()).toBe(false);
        expect(() => serenatas.play()).not.toThrow();
        expect(AudioContext).toHaveBeenCalledOnce();
    });

    it('en el servidor cuenta como silenciado', () => {
        expect(createAlertSound('a').isMuted()).toBe(true);
    });
});
