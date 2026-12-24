'use client';

import { useState } from 'react';
import { IconBrandWhatsapp, IconCheck, IconCopy, IconExternalLink, IconPrinter, IconQrcode } from '@tabler/icons-react';
import { joinClasses } from '../shared/join-classes.js';
import { PanelButton } from './panel-button.js';
import { PanelCard } from './panel-card.js';

export type PanelQrShareCardProps = {
    publicUrl: string;
    displayName: string;
    subtitle?: string;
    badgeLabel?: string;
    printPillLabel?: string;
    printSubtitle?: string;
    whatsappMessage?: string;
    /** Color hexadecimal sin '#' para los módulos del QR (ej. '3B0764' o '111827'). */
    qrHexColor?: string;
    /** Color hexadecimal con '#' para el marco del cartel imprimible. */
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
    subtitle = 'Ideal para mostrador, tarjetas en envíos, ferias o acceso rápido desde celular.',
    badgeLabel = 'Código QR oficial',
    printPillLabel = 'SIMPLE · ENLACE DIRECTO',
    printSubtitle = 'Escanea con la cámara de tu celular para acceder directo sin comisiones.',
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
<title>Cartel QR · ${safeTitle}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background:#f3f4f6; margin:0; padding:32px; text-align:center; }
  .card { max-width:460px; margin:0 auto; background:#fff; border:3px solid ${accentHex}; border-radius:28px; padding:36px 28px; }
  .pill { display:inline-block; background:${accentHex}; color:#fff; font-weight:800; font-size:12px; padding:6px 14px; border-radius:999px; letter-spacing:0.05em; }
  h1 { font-size:28px; margin:16px 0 6px; color:#111827; }
  p { font-size:14px; color:#4b5563; margin:0 0 22px; }
  .qr { width:240px; height:240px; margin:0 auto 20px; padding:12px; border:2px dashed #d1d5db; border-radius:20px; }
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
        <PanelCard size="md" className={joinClasses('flex flex-col items-center justify-between text-center', className)}>
            <div>
                <span
                    className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold bg-(--accent-subtle)"
                    style={{ color: 'var(--accent-ink, var(--accent))' }}
                >
                    <IconQrcode size={13} /> {badgeLabel}
                </span>
                <h3 className="mt-2 text-base font-semibold text-(--fg)">
                    {displayName}
                </h3>
                {subtitle ? (
                    <p className="mt-0.5 text-xs text-(--fg-muted)">
                        {subtitle}
                    </p>
                ) : null}
            </div>

            <div className="my-4 rounded-2xl border bg-white p-3.5 shadow-xs" style={{ borderColor: 'var(--border)' }}>
                <img src={qrImageUrl} alt={`QR ${displayName}`} className="h-40 w-40 object-contain" />
            </div>

            <div className="w-full space-y-2">
                <a
                    href={publicUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex max-w-full items-center justify-center gap-1 truncate font-mono text-xs hover:underline"
                    style={{ color: 'var(--accent-ink, var(--accent))' }}
                >
                    <span className="truncate">{publicUrl}</span>
                    <IconExternalLink size={12} className="shrink-0" />
                </a>

                <div className="flex flex-wrap justify-center gap-2 pt-1">
                    <PanelButton type="button" variant="secondary" size="sm" onClick={() => void handleCopy()}>
                        {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
                        <span>{copied ? 'Enlace copiado' : 'Copiar enlace'}</span>
                    </PanelButton>
                    <a
                        href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border px-3 text-xs font-semibold transition-colors"
                        style={{
                            borderColor: 'rgba(16, 185, 129, 0.35)',
                            background: 'rgba(16, 185, 129, 0.1)',
                            color: '#047857',
                        }}
                    >
                        <IconBrandWhatsapp size={15} /> WhatsApp
                    </a>
                    <PanelButton type="button" variant="primary" size="sm" onClick={handlePrintPoster}>
                        <IconPrinter size={14} />
                        <span>Imprimir cartel QR</span>
                    </PanelButton>
                </div>
            </div>
        </PanelCard>
    );
}
