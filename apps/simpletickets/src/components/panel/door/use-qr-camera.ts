'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';

type Detector = { detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> };

async function nativeDetector(): Promise<Detector | null> {
    const Ctor = (window as unknown as { BarcodeDetector?: { new (options: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector;
    try {
        return Ctor && (await Ctor.getSupportedFormats?.())?.includes('qr_code') ? new Ctor({ formats: ['qr_code'] }) : null;
    } catch {
        return null;
    }
}

export function useQrCamera(onRead: (value: string) => void) {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const stream = useRef<MediaStream | null>(null);
    const request = useRef(0);
    const handler = useRef(onRead);
    handler.current = onRead;
    const [active, setActive] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [facing, setFacing] = useState<'environment' | 'user'>('environment');
    const [torch, setTorch] = useState<boolean | null>(null);

    const stop = useCallback(() => {
        request.current += 1;
        stream.current?.getTracks().forEach((t) => t.stop());
        stream.current = null;
        setTorch(null);
        setActive(false);
    }, []);
    useEffect(() => stop, [stop]);

    const start = useCallback(async (mode: 'environment' | 'user') => {
        stop();
        const mine = request.current;
        setError(null);
        setFacing(mode);
        try {
            const next = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: mode }, width: { ideal: 1280 } }, audio: false });
            if (mine !== request.current) return next.getTracks().forEach((t) => t.stop());
            stream.current = next;
            const caps = next.getVideoTracks()[0]?.getCapabilities?.() as { torch?: boolean } | undefined;
            setTorch(caps?.torch ? false : null);
            setActive(true);
        } catch {
            setError('No pudimos usar la cámara. Revisa el permiso en tu navegador o escribe el código.');
        }
    }, [stop]);

    const toggleTorch = useCallback(async () => {
        const next = !torch;
        await stream.current?.getVideoTracks()[0]?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] }).then(() => setTorch(next)).catch(() => setTorch(null));
    }, [torch]);

    useEffect(() => {
        const video = videoRef.current;
        if (!active || !video) return;
        video.srcObject = stream.current;
        void video.play().catch(() => {});
        let cancelled = false;
        let timer = 0;
        let wake: { release: () => Promise<void> } | null = null;
        let last = { value: '', at: 0 };
        const canvas = document.createElement('canvas');
        // La pantalla no se apaga mientras se escanea.
        void (navigator as unknown as { wakeLock?: { request: (kind: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen').then((lock) => { if (cancelled) void lock.release(); else wake = lock; }).catch(() => {});

        void nativeDetector().then((found) => {
            let detector = found;
            const scan = async () => {
                if (cancelled) return;
                if (video.readyState >= 2 && video.videoWidth) {
                    let value: string;
                    if (detector) {
                        value = await detector.detect(video).then((codes) => codes[0]?.rawValue ?? '').catch(() => { detector = null; return ''; });
                    } else {
                        const scale = Math.min(1, 640 / video.videoWidth);
                        canvas.width = Math.round(video.videoWidth * scale);
                        canvas.height = Math.round(video.videoHeight * scale);
                        const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
                        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                        value = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' })?.data ?? '';
                    }
                    const now = Date.now();
                    if (value && !cancelled) {
                        // El mismo código frente a la cámara se lee una sola vez.
                        if (value !== last.value || now - last.at > 3000) handler.current(value);
                        last = { value, at: now };
                    }
                }
                if (!cancelled) timer = window.setTimeout(() => void scan(), 120);
            };
            void scan();
        });
        return () => { cancelled = true; window.clearTimeout(timer); void wake?.release().catch(() => {}); };
    }, [active]);

    return { videoRef, active, error, facing, torch, start, stop, toggleTorch };
}
