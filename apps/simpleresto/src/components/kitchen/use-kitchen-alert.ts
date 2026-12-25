'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const STORAGE_KEY = 'simpleresto:kitchen-sound';
const REPEAT_MS = 30_000;

/** Dos notas ascendentes, audibles sobre el ruido de una cocina. */
function chime(context: AudioContext) {
    for (const [offset, frequency] of [[0, 784], [0.18, 1175], [0.5, 784], [0.68, 1175]] as const) {
        const start = context.currentTime + offset;
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = 'triangle';
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.5, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.5);
    }
}

/**
 * Suena al llegar un pedido y cada 30 s mientras quede alguno sin empezar.
 * Los navegadores bloquean el audio hasta que alguien toca la pantalla:
 * `blocked` avisa de ese caso para no dar por hecho que va a sonar.
 */
export function useKitchenAlert(pendingIds: string[]) {
    const [enabled, setEnabled] = useState(true);
    const [blocked, setBlocked] = useState(false);
    const context = useRef<AudioContext | null>(null);
    const seen = useRef<Set<string> | null>(null);

    useEffect(() => {
        try {
            setEnabled(window.localStorage.getItem(STORAGE_KEY) !== 'off');
        } catch {
            // sin preferencia guardada: suena
        }
        if (typeof AudioContext === 'undefined') return;
        const audio = new AudioContext();
        context.current = audio;
        const sync = () => setBlocked(audio.state !== 'running');
        const unlock = () => void audio.resume().catch(() => undefined);
        sync();
        audio.addEventListener('statechange', sync);
        document.addEventListener('pointerdown', unlock);
        document.addEventListener('keydown', unlock);
        return () => {
            audio.removeEventListener('statechange', sync);
            document.removeEventListener('pointerdown', unlock);
            document.removeEventListener('keydown', unlock);
            context.current = null;
            void audio.close().catch(() => undefined);
        };
    }, []);

    const play = useCallback(() => {
        if (context.current?.state === 'running') chime(context.current);
    }, []);

    const key = pendingIds.join(',');
    useEffect(() => {
        const ids = key ? key.split(',') : [];
        const hasNew = seen.current !== null && ids.some((id) => !seen.current?.has(id));
        seen.current = new Set([...(seen.current ?? []), ...ids]);
        if (!enabled || ids.length === 0) return;
        if (hasNew) play();
        const timer = setInterval(play, REPEAT_MS);
        return () => clearInterval(timer);
    }, [enabled, key, play]);

    const toggle = useCallback(() => {
        const next = !enabled;
        setEnabled(next);
        try {
            window.localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off');
        } catch {
            // sin persistencia
        }
        // Al encender, suena una vez para comprobar el volumen.
        if (next && context.current) void context.current.resume().then(play).catch(() => undefined);
    }, [enabled, play]);

    return { enabled, blocked: enabled && blocked, toggle };
}
