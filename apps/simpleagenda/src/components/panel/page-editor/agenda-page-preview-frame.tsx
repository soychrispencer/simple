'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { IconDeviceDesktop, IconDeviceMobile, IconExternalLink, IconLoader2 } from '@tabler/icons-react';

const DEVICES = {
    mobile: { width: 390, height: 760, label: 'Celular', icon: IconDeviceMobile },
    desktop: { width: 1280, height: 860, label: 'Computador', icon: IconDeviceDesktop },
} as const;

type Device = keyof typeof DEVICES;

/** La página real, en vivo y a escala, dentro del editor. */
export function AgendaPagePreviewFrame({ src, frameRef, onOpenFull, openingFull }: {
    src: string;
    frameRef: RefObject<HTMLIFrameElement | null>;
    onOpenFull: () => void;
    openingFull?: boolean;
}) {
    const [device, setDevice] = useState<Device>('mobile');
    const boxRef = useRef<HTMLDivElement>(null);
    const [boxWidth, setBoxWidth] = useState(390);

    useEffect(() => {
        const node = boxRef.current;
        if (!node) return;
        const observer = new ResizeObserver(([entry]) => setBoxWidth(entry.contentRect.width));
        observer.observe(node);
        return () => observer.disconnect();
    }, []);

    const { width, height } = DEVICES[device];
    const scale = Math.min(1, boxWidth / width);

    return (
        <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
                <div className="inline-flex gap-1 rounded-xl border border-(--border) bg-(--bg-subtle) p-1" role="group" aria-label="Ver como">
                    {(Object.keys(DEVICES) as Device[]).map((key) => {
                        const { label, icon: Icon } = DEVICES[key];
                        return (
                            <button
                                key={key}
                                type="button"
                                aria-pressed={device === key}
                                onClick={() => setDevice(key)}
                                className={`inline-flex h-8 items-center gap-1.5 rounded-button px-2.5 text-xs font-semibold transition ${device === key ? 'bg-(--surface) text-fg shadow-xs' : 'text-fg-muted hover:text-fg'}`}
                            >
                                <Icon size={14} aria-hidden /> {label}
                            </button>
                        );
                    })}
                </div>
                <button
                    type="button"
                    onClick={onOpenFull}
                    disabled={openingFull}
                    className="inline-flex h-8 items-center gap-1.5 rounded-button px-2 text-xs font-semibold text-fg-secondary hover:text-fg disabled:opacity-50"
                >
                    {openingFull ? <IconLoader2 size={13} className="animate-spin" aria-hidden /> : <IconExternalLink size={13} aria-hidden />}
                    Pantalla completa
                </button>
            </div>
            <div ref={boxRef} className="w-full">
                <div
                    className="relative mx-auto overflow-hidden rounded-2xl border border-(--border) bg-(--surface) shadow-sm"
                    style={{ width: width * scale, height: height * scale }}
                >
                    <iframe
                        ref={frameRef}
                        src={src}
                        title="Vista previa de tu página"
                        className="absolute left-0 top-0 border-0"
                        style={{ width, height, transform: `scale(${scale})`, transformOrigin: 'top left' }}
                    />
                </div>
            </div>
            <p className="text-center text-[11px] text-fg-muted">Vista previa: así se verá al publicar. No se pueden hacer reservas aquí.</p>
        </div>
    );
}
