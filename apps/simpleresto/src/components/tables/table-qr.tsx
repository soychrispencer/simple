'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

const QR_OPTIONS = { errorCorrectionLevel: 'M' as const, margin: 1, color: { dark: '#111111', light: '#FFFFFF' } };

/** URL pública de la mesa; la arma el navegador con el dominio en que corre el panel. */
export function tableOrderUrl(origin: string, slug: string, token: string): string {
    return `${origin}/${slug}/mesa/${token}`;
}

/** QR en SVG (nítido al imprimir). Siempre negro sobre blanco: así lo leen todas las cámaras. */
export function TableQr({ value, className, label }: { value: string; className?: string; label: string }) {
    const [svg, setSvg] = useState<string | null>(null);
    useEffect(() => {
        let cancelled = false;
        void QRCode.toString(value, { ...QR_OPTIONS, type: 'svg' }).then((markup) => {
            if (!cancelled) setSvg(markup);
        });
        return () => {
            cancelled = true;
        };
    }, [value]);
    return (
        <div
            role="img"
            aria-label={label}
            className={`ro-qr ${className ?? ''}`}
            // El SVG lo genera la librería a partir de nuestra propia URL.
            dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
        />
    );
}

export async function downloadTableQrPng(value: string, fileName: string): Promise<void> {
    const dataUrl = await QRCode.toDataURL(value, { ...QR_OPTIONS, width: 1024, margin: 2 });
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = fileName;
    link.click();
}
