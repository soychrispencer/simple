import type { EmailBrandProfile } from './email-brand.js';
import {
    getEmailLogoInlineAttachment,
    type EmailLogoInlineAttachment,
} from './email-brand-logo.js';

/*
 * Plantilla única de los correos: mismos colores y curvas que `theme-simple.css`.
 * Los correos no admiten hojas de estilo, así que los estilos en línea viven solo en este archivo:
 * quien envía arma el contenido con estas piezas y no escribe `style=` por su cuenta.
 */
const INK = '#0b0b0c';
const SECONDARY = '#45454b';
const MUTED = '#5f5f66';
const LINE = '#e6e6e9';
const FIELD = '#f2f2f3';
const FONT = "font-family:'Instrument Sans','Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
const TABLE = 'role="presentation" cellspacing="0" cellpadding="0" border="0"';

export function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/** «jueves 31…» → «Jueves 31…», para abrir un bloque con una fecha. */
export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export type EmailLink = { label: string; url: string };

/** Lo más útil del correo, en un bloque del color de la app: la fecha de la cita, el monto… Uno por correo. */
export type EmailHighlight = { label?: string; value: string; detail?: string | null };

type ActionEmailInput = {
    brand: EmailBrandProfile;
    /** Content-ID del PNG inline (nodemailer); Gmail no carga data: en img. */
    logoCid?: string;
    preheader?: string;
    /** Tema o estado, en gris sobre el título. Se omite si repite el nombre de la app. */
    eyebrow?: string;
    headline: string;
    bodyHtml: string;
    highlight?: EmailHighlight | null;
    /** Tablas y recuadros, antes del botón. */
    detailsHtml?: string;
    /** Acción principal: una sola por correo. */
    buttonLabel: string;
    actionUrl: string;
    /** Otras acciones, como enlaces bajo el botón. */
    links?: EmailLink[];
    footnote?: string;
    /** Muestra la dirección completa del botón: solo para accesos (confirmar correo, contraseña…). */
    showActionUrl?: boolean;
    /** Cuando firma un negocio en vez de la app: su nombre reemplaza al logo y trae su propio pie. */
    sender?: { name: string; footerHtml: string };
};

export type ActionEmailPackage = {
    html: string;
    attachments: EmailLogoInlineAttachment[];
};

function buildHeaderHtml({ brand, logoCid, sender }: ActionEmailInput): string {
    const wordmark = `${FONT}font-size:19px;line-height:1.2;letter-spacing:-0.035em;`;
    if (sender) return `<span style="${wordmark}font-weight:600;color:${INK};">${escapeHtml(sender.name)}</span>`;

    const icon = logoCid
        ? `<img src="cid:${logoCid}" width="36" height="36" alt="" style="display:block;width:36px;height:36px;border:0;" />`
        : `<table ${TABLE}><tr><td width="36" height="36" align="center" valign="middle" bgcolor="${brand.color}" style="width:36px;height:36px;background:${brand.color};border-radius:11px;${FONT}font-size:18px;font-weight:600;line-height:36px;color:${brand.contrast};">S</td></tr></table>`;
    const name = brand.wordmark
        ? `<span style="font-weight:500;color:${MUTED};">Simple</span><span style="font-weight:600;color:${INK};">${escapeHtml(brand.wordmark)}</span>`
        : `<span style="font-weight:600;color:${INK};">Simple</span>`;
    return `<a href="${escapeHtml(brand.siteUrl)}" style="text-decoration:none;"><table ${TABLE}><tr>
              <td valign="middle" style="padding-right:10px;">${icon}</td>
              <td valign="middle" style="${wordmark}">${name}</td>
            </tr></table></a>`;
}

function buildHighlightHtml(brand: EmailBrandProfile, highlight: EmailHighlight): string {
    const line = (text: string, style: string) => `<p style="margin:0;color:${brand.contrast};${style}">${escapeHtml(text)}</p>`;
    return `<table ${TABLE} width="100%" style="margin:0 0 20px;"><tr><td bgcolor="${brand.color}" style="padding:20px 22px;background:${brand.color};border-radius:20px;${FONT}">
      ${highlight.label ? line(highlight.label, 'padding-bottom:6px;font-size:13px;line-height:1.4;font-weight:500;') : ''}
      ${line(highlight.value, 'font-size:24px;line-height:1.2;font-weight:600;letter-spacing:-0.03em;')}
      ${highlight.detail ? line(highlight.detail, 'padding-top:6px;font-size:15px;line-height:1.45;') : ''}
    </td></tr></table>`;
}

/** HTML + adjunto inline del logo (usar en sendMail). */
export function buildActionEmailPackage(input: ActionEmailInput): ActionEmailPackage {
    const attachment = input.sender ? null : getEmailLogoInlineAttachment(input.brand.appId);
    return {
        html: buildActionEmailHtml({
            ...input,
            logoCid: attachment?.cid ?? input.logoCid,
        }),
        attachments: attachment ? [attachment] : [],
    };
}

/** El correo completo: logo, título, lo importante, un botón negro y el pie. */
export function buildActionEmailHtml(input: ActionEmailInput): string {
    const { brand } = input;
    const actionUrl = escapeHtml(input.actionUrl);
    const eyebrow = input.eyebrow && input.eyebrow !== brand.appName ? escapeHtml(input.eyebrow) : '';
    const links = (input.links ?? [])
        .map((link) => `<a href="${escapeHtml(link.url)}" target="_blank" style="display:inline-block;margin:0 18px 8px 0;color:${INK};font-weight:500;text-decoration:underline;">${escapeHtml(link.label)}</a>`)
        .join(' ');
    const small = `margin:0;font-size:13px;line-height:1.6;color:${MUTED};`;
    const closing = [
        input.footnote ? `<p style="${small}">${escapeHtml(input.footnote)}</p>` : '',
        input.showActionUrl ? `<p style="${small}${input.footnote ? 'padding-top:10px;' : ''}">Si el botón no funciona, copia este enlace en tu navegador:<br /><a href="${actionUrl}" style="color:${MUTED};word-break:break-all;text-decoration:underline;">${actionUrl}</a></p>` : '',
    ].join('');
    const footer = input.sender?.footerHtml
        ?? `¿Necesitas ayuda? Escríbenos a ${emailLinkHtml(brand.supportEmail, `mailto:${brand.supportEmail}`)}${brand.wordmark ? `<br />${escapeHtml(brand.appName)} es parte de Simple` : ''}`;

    return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>${escapeHtml(input.headline)}</title>
  <style>
    @media (max-width: 520px) {
      .page { padding: 24px 12px 32px !important; }
      .card { padding: 28px 22px !important; }
      .title { font-size: 25px !important; }
      .button, .button a { width: 100% !important; box-sizing: border-box; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:${FIELD};-webkit-text-size-adjust:100%;">
  <div style="display:none!important;visibility:hidden;opacity:0;color:transparent;height:0;width:0;overflow:hidden;mso-hide:all;">${escapeHtml(input.preheader ?? input.headline)}</div>
  <table ${TABLE} width="100%" bgcolor="${FIELD}" style="background:${FIELD};">
    <tr>
      <td align="center" class="page" style="padding:40px 16px 48px;">
        <table ${TABLE} width="100%" style="max-width:560px;">
          <tr>
            <td align="left" style="padding:0 8px 20px;">${buildHeaderHtml(input)}</td>
          </tr>
          <tr>
            <td align="left" class="card" bgcolor="#ffffff" style="padding:36px;background:#ffffff;border-radius:28px;${FONT}">
              ${eyebrow ? `<p style="margin:0 0 8px;font-size:14px;line-height:1.4;font-weight:500;color:${MUTED};">${eyebrow}</p>` : ''}
              <h1 class="title" style="margin:0 0 16px;font-size:29px;line-height:1.15;font-weight:600;letter-spacing:-0.035em;color:${INK};">${escapeHtml(input.headline)}</h1>
              <div style="padding:0 0 8px;font-size:16px;line-height:1.6;color:${SECONDARY};">${input.bodyHtml}</div>
              ${input.highlight ? buildHighlightHtml(brand, input.highlight) : ''}
              ${input.detailsHtml ?? ''}
              <table ${TABLE} class="button" style="margin:8px 0 0;">
                <tr>
                  <td align="center" bgcolor="${INK}" style="background:${INK};border-radius:16px;">
                    <a href="${actionUrl}" target="_blank" style="display:inline-block;padding:15px 24px;${FONT}font-size:16px;line-height:1.25;font-weight:600;color:#ffffff;text-decoration:none;border-radius:16px;">${escapeHtml(input.buttonLabel)}</a>
                  </td>
                </tr>
              </table>
              ${links ? `<div style="padding:20px 0 0;font-size:14px;line-height:1.5;">${links}</div>` : ''}
              ${closing ? `<div style="margin:24px 0 0;padding:20px 0 0;border-top:1px solid ${LINE};">${closing}</div>` : ''}
            </td>
          </tr>
          <tr>
            <td align="left" style="padding:20px 8px 0;${FONT}font-size:13px;line-height:1.6;color:${MUTED};">${footer}</td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildActionEmailText(input: {
    headline: string;
    body: string;
    buttonLabel: string;
    actionUrl: string;
    footnote: string;
    supportEmail: string;
    appName: string;
}): string {
    return [
        input.appName,
        input.headline,
        '',
        input.body,
        '',
        `${input.buttonLabel}: ${input.actionUrl}`,
        '',
        input.footnote,
        '',
        `Soporte: ${input.supportEmail}`,
    ].join('\n');
}

/** El bloque destacado, para la versión en texto plano. */
export function emailHighlightText({ label, value, detail }: EmailHighlight): string {
    return `${label ? `${label}: ` : ''}${value}${detail ? ` (${detail})` : ''}`;
}

/** Texto plano a párrafos: una línea en blanco separa párrafos. Escapa el contenido. */
export function emailParagraphs(text: string | string[]): string {
    const parts = Array.isArray(text) ? text : text.trim().split(/\n{2,}/);
    return parts.map((part) => emailParagraphHtml(escapeHtml(part).replace(/\n/g, '<br />'))).join('');
}

/** Un párrafo con HTML propio (negritas): quien llama escapa los datos. */
export function emailParagraphHtml(html: string): string {
    return `<p style="margin:0 0 12px;">${html}</p>`;
}

/** Aclaración en gris y más chica: plazos, condiciones. */
export function emailNote(text: string): string {
    return `<p style="margin:0 0 12px;font-size:14px;line-height:1.55;color:${MUTED};">${escapeHtml(text)}</p>`;
}

export function emailLinkHtml(label: string, url: string): string {
    return `<a href="${escapeHtml(url)}" style="color:${INK};font-weight:500;text-decoration:underline;word-break:break-word;">${escapeHtml(label)}</a>`;
}

export function emailListHtml(itemsHtml: string[]): string {
    return `<ul style="margin:0;padding:0 0 0 18px;">${itemsHtml.map((item) => `<li style="margin:0 0 6px;">${item}</li>`).join('')}</ul>`;
}

/** Filas de detalle separadas por líneas. `align: 'right'` para cifras. */
export function buildDetailTableHtml(
    rows: Array<{ label: string; value: string }>,
    options: { title?: string; align?: 'left' | 'right' } = {},
): string {
    const right = options.align === 'right';
    const cells = rows.map((row, index) => {
        const border = index > 0 ? `border-top:1px solid ${LINE};` : '';
        return `<tr>
          <td valign="top" ${right ? '' : 'width="112"'} style="padding:12px 12px 12px 0;${border}${FONT}font-size:14px;line-height:1.45;color:${MUTED};">${escapeHtml(row.label)}</td>
          <td valign="top" align="${right ? 'right' : 'left'}" style="padding:12px 0;${border}${FONT}font-size:15px;line-height:1.45;font-weight:500;color:${INK};word-break:break-word;">${escapeHtml(row.value)}</td>
        </tr>`;
    }).join('');
    const title = options.title ? `<p style="margin:0 0 4px;font-size:15px;font-weight:600;color:${INK};">${escapeHtml(options.title)}</p>` : '';
    return `${title}<table ${TABLE} width="100%" style="margin:0 0 20px;">${cells}</table>`;
}

/** Recuadro gris para lo que acompaña: datos de pago, condiciones, sesiones. */
export function buildInfoBoxHtml(input: { title?: string; bodyHtml: string; align?: 'left' | 'center' }): string {
    const align = input.align ?? 'left';
    return `<table ${TABLE} width="100%" style="margin:0 0 20px;"><tr><td align="${align}" bgcolor="${FIELD}" style="padding:18px 20px;background:${FIELD};border-radius:20px;${FONT}font-size:14px;line-height:1.6;color:${SECONDARY};text-align:${align};">
      ${input.title ? `<p style="margin:0 0 6px;font-size:15px;font-weight:600;color:${INK};">${escapeHtml(input.title)}</p>` : ''}${input.bodyHtml}
    </td></tr></table>`;
}

/** Imagen adjunta al correo (código QR). */
export function emailImageHtml(input: { cid: string; alt: string; size: number }): string {
    return `<p style="margin:12px 0 0;"><img src="cid:${input.cid}" alt="${escapeHtml(input.alt)}" width="${input.size}" height="${input.size}" style="display:inline-block;padding:10px;background:#ffffff;border-radius:16px;" /></p>`;
}
