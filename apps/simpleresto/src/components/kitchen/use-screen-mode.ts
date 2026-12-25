'use client';

import { useCallback, useEffect, useState } from 'react';

/** Evita que la tablet se apague mientras la pantalla de cocina está abierta. */
export function useKeepAwake() {
    useEffect(() => {
        let lock: WakeLockSentinel | null = null;
        let closed = false;
        const request = async () => {
            if (closed || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
            try {
                lock = await navigator.wakeLock.request('screen');
                if (closed) void lock.release();
            } catch {
                // batería baja o sin permiso: la pantalla sigue su configuración normal
            }
        };
        void request();
        document.addEventListener('visibilitychange', request);
        return () => {
            closed = true;
            document.removeEventListener('visibilitychange', request);
            void lock?.release().catch(() => undefined);
        };
    }, []);
}

/**
 * Pantalla completa. La vista tapa el panel por CSS, así que también sirve donde
 * el navegador no ofrece pantalla completa (iPhone).
 */
export function useImmersive() {
    const [immersive, setImmersive] = useState(false);

    useEffect(() => {
        const onChange = () => {
            if (!document.fullscreenElement) setImmersive(false);
        };
        document.addEventListener('fullscreenchange', onChange);
        return () => {
            document.removeEventListener('fullscreenchange', onChange);
            if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
        };
    }, []);

    const toggle = useCallback(() => {
        const next = !immersive;
        setImmersive(next);
        if (next) void document.documentElement.requestFullscreen?.().catch(() => undefined);
        else if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    }, [immersive]);

    return { immersive, toggle };
}
