'use client';

import { useState } from 'react';
import { IconBrandWhatsapp, IconCheck, IconCopy, IconPrinter } from '@tabler/icons-react';
import { joinClasses } from '../shared/join-classes.js';

export type PanelQrShareCardProps = {
    publicUrl: string;
    displayName: string;
    subtitle?: string;
    printPillLabel?: string;
    printSubtitle?: string;
    whatsappMessage?: string;
    /** Color hexadecimal sin '#' para los módulos del QR (ej. '3B0764' o '111827'). */
    qrHexColor?: string;
    /** Color de la app que lo usa, para la tarjeta imprimible. */
    accentHex: string;
    className?: string;
};

/**
 * Tarjeta compartida del ecosistema Simple para difusión en 1 clic:
 * muestra enlace público, código QR escaneable, compartir por WhatsApp
 * e impresión directa de cartel QR para mostrador, eventos o empaques.
 */
export function PanelQrShareCard({
    publicUrl,
    displayName,
    subtitle = 'Para tu mostrador, tus envíos o una feria.',
    printPillLabel = 'Simple',
    printSubtitle = 'Escanea con la cámara de tu celular.',
    whatsappMessage,
    qrHexColor = '1F2937',
    accentHex,
    className,
}: PanelQrShareCardProps) {
    const [copied, setCopied] = useState(false);
    const cleanHex = qrHexColor.replace(/^#/, '');
    const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=280x280&color=${encodeURIComponent(cleanHex)}&data=${encodeURIComponent(publicUrl)}`;
    const shareText = whatsappMessage || `Mira ${displayName} aquí: ${publicUrl}`;

    const handleCopy = async () => {
        try {
            await navigator.clipboard.writeText(publicUrl);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1800);
        } catch {
            // ignore clipboard errors
        }
    };

    const handlePrintPoster = () => {
        if (typeof window === 'undefined') return;
        const win = window.open('', '_blank', 'width=680,height=840');
        if (!win) return;
        const safeTitle = displayName.replace(/[<>&"]/g, '');
        const safeSub = printSubtitle.replace(/[<>&"]/g, '');
        const safePill = printPillLabel.replace(/[<>&"]/g, '');
        win.document.open();
        win.document.write(`<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>${safeTitle}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background:#f3f4f6; margin:0; padding:32px; text-align:center; }
  .card { max-width:460px; margin:0 auto; background:#fff; border:3px solid ${accentHex}; border-radius:28px; padding:36px 28px; }
  .pill { display:inline-block; background:${accentHex}; color:#fff; font-weight:800; font-size:12px; padding:6px 14px; border-radius:999px; }
  h1 { font-size:28px; margin:16px 0 6px; color:#111827; }
  p { font-size:14px; color:#4b5563; margin:0 0 22px; }
  .qr { width:240px; height:240px; margin:0 auto 20px; padding:12px; border-radius:20px; }
  .url { font-family:monospace; font-size:13px; font-weight:700; color:${accentHex}; word-break:break-all; }
  @media print { body { background:#fff; padding:0; } }
</style>
</head>
<body>
  <div class="card">
    <span class="pill">${safePill}</span>
    <h1>${safeTitle}</h1>
    <p>${safeSub}</p>
    <div class="qr"><img src="${qrImageUrl}" alt="QR" style="width:100%;height:100%;" onload="setTimeout(()=>window.print(),250)" /></div>
    <div class="url">${publicUrl}</div>
  </div>
</body>
</html>`);
        win.document.close();
    };

    return (
        <section className={joinClasses('simple-card flex flex-col items-center gap-4 p-5 text-center', className)}>
            <div>
                <h2 className="text-xl font-semibold tracking-tight">{displayName}</h2>
                {subtitle ? <p className="mt-1 text-(--fg-muted)">{subtitle}</p> : null}
            </div>
            <a href={publicUrl} target="_blank" rel="noreferrer" className="rounded-[1.25rem] bg-white p-4" aria-label={`Abrir ${displayName}`}>
                <img src={qrImageUrl} alt={`QR de ${displayName}`} className="size-44 object-contain" />
            </a>
            <div className="flex flex-wrap justify-center gap-2">
                <button type="button" className="simple-chip simple-chip--ink" onClick={handlePrintPoster}><IconPrinter size={18} aria-hidden /> Imprimir cartel</button>
                <button type="button" className="simple-round simple-round--muted" onClick={() => void handleCopy()} aria-label={copied ? 'Enlace copiado' : 'Copiar enlace'}>{copied ? <IconCheck size={20} /> : <IconCopy size={20} />}</button>
                <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer" className="simple-round simple-round--muted" aria-label="Compartir por WhatsApp"><IconBrandWhatsapp size={20} /></a>
            </div>
        </section>
    );
}
