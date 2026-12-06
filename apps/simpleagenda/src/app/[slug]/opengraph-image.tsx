import { ImageResponse } from 'next/og';
import { parseOperatorSiteAccent } from '@simple/utils';
import { API_BASE, APP_URL, getProfessionalProfile } from './profile-data';

export const alt = 'Reserva tu hora online';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const revalidate = 600;

const FALLBACK_ACCENT = '#B8DB3A';

function absoluteImageUrl(raw: string | null | undefined): string | null {
    const value = raw?.trim();
    if (!value) return null;
    if (/^https?:\/\//i.test(value)) return value;
    if (value.startsWith('/uploads/')) return `${API_BASE.replace(/\/$/, '')}${value}`;
    return `${APP_URL}${value.startsWith('/') ? '' : '/'}${value}`;
}

/**
 * Descarga la imagen y la deja como JPEG reducido en data URL.
 * El generador no dibuja WebP (el formato de las fotos subidas), así que se convierte con sharp.
 */
async function loadImage(raw: string | null | undefined, width: number, height: number): Promise<string | null> {
    const url = absoluteImageUrl(raw);
    if (!url) return null;
    try {
        const res = await fetch(url, { next: { revalidate: 600 } });
        if (!res.ok) return null;
        const type = (res.headers.get('content-type') || '').split(';')[0]!.trim().toLowerCase();
        if (!type.startsWith('image/')) return null;
        const input = Buffer.from(await res.arrayBuffer());
        const { default: sharp } = await import('sharp');
        const output = await sharp(input)
            .rotate()
            .resize(width, height, { fit: 'cover', position: 'attention' })
            .jpeg({ quality: 82 })
            .toBuffer();
        return `data:image/jpeg;base64,${output.toString('base64')}`;
    } catch {
        return null;
    }
}

function initialsOf(name: string): string {
    return name
        .split(/\s+/)
        .filter((part) => /^[\p{L}]/u.test(part) && !/^(dr|dra|ps|sr|sra)\.?$/i.test(part))
        .slice(0, 2)
        .map((part) => part.charAt(0).toUpperCase())
        .join('') || name.charAt(0).toUpperCase();
}

/** Texto negro o blanco según la luminancia del acento. */
function contrastOn(hex: string): string {
    const clean = hex.replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#0B1410' : '#FFFFFF';
}

export default async function ProfileOgImage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    const result = await getProfessionalProfile(slug);
    const profile = result.status === 'found' ? result.profile : null;

    const name = profile?.displayName ?? 'SimpleAgenda';
    const accentRaw = profile?.appearance?.accentColor;
    const accent = accentRaw && accentRaw !== 'teal' && accentRaw !== 'auto'
        ? parseOperatorSiteAccent(accentRaw).customHex || FALLBACK_ACCENT
        : FALLBACK_ACCENT;
    const accentInk = contrastOn(accent);

    // Imagen propia elegida en Mi página › Compartir: se usa tal cual.
    const custom = await loadImage(profile?.landingPage?.shareImageUrl, 1200, 630);
    if (custom) {
        return new ImageResponse(
            <div style={{ width: '100%', height: '100%', display: 'flex' }}><img src={custom} alt="" width={1200} height={630} style={{ width: 1200, height: 630, objectFit: 'cover' }} /></div>,
            size,
        );
    }

    const [cover, avatar] = await Promise.all([
        loadImage(profile?.coverUrl, 500, 630),
        loadImage(profile?.avatarUrl, 500, 630),
    ]);
    const hero = cover ?? avatar;

    const services = profile?.services ?? [];
    const online = Boolean(profile?.servesOnline || services.some((service) => service.isOnline));
    const inPerson = Boolean(profile?.servesPresential === true || services.some((service) => service.isPresential));
    const modality = online && inPerson ? 'Online y presencial' : online ? 'Atención online' : inPerson ? 'Atención presencial' : null;
    const meta = [profile?.profession, profile?.city].filter(Boolean).join(' · ');
    const headline = profile?.landingPage?.heroHeadline || profile?.headline || null;
    const domain = profile?.customDomain || `${APP_URL.replace(/^https?:\/\//, '')}/${slug}`;

    return new ImageResponse(
        (
            <div style={{ width: '100%', height: '100%', display: 'flex', background: '#0E1311', color: '#FFFFFF', fontFamily: 'sans-serif' }}>
                <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: hero ? 700 : 1200, padding: '64px 64px 56px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
                        {avatar && cover ? (
                            <img src={avatar} alt="" width={84} height={84} style={{ width: 84, height: 84, borderRadius: 999, objectFit: 'cover', border: `3px solid ${accent}` }} />
                        ) : !hero ? (
                            <div style={{ width: 84, height: 84, borderRadius: 999, background: accent, color: accentInk, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 34, fontWeight: 700 }}>
                                {initialsOf(name)}
                            </div>
                        ) : null}
                        {meta ? <div style={{ display: 'flex', fontSize: 26, color: 'rgba(255,255,255,0.72)' }}>{meta}</div> : null}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                        <div style={{ display: 'flex', fontSize: name.length > 24 ? 58 : 70, fontWeight: 700, lineHeight: 1.02, letterSpacing: -2 }}>{name}</div>
                        {headline ? (
                            <div style={{ display: 'flex', fontSize: 30, lineHeight: 1.3, color: 'rgba(255,255,255,0.8)', maxWidth: 600 }}>
                                {headline.length > 110 ? `${headline.slice(0, 107)}…` : headline}
                            </div>
                        ) : null}
                        <div style={{ display: 'flex', gap: 12, marginTop: 6 }}>
                            {modality ? (
                                <div style={{ display: 'flex', fontSize: 24, fontWeight: 600, padding: '10px 20px', borderRadius: 999, background: accent, color: accentInk }}>{modality}</div>
                            ) : null}
                            <div style={{ display: 'flex', fontSize: 24, fontWeight: 600, padding: '10px 20px', borderRadius: 999, border: '2px solid rgba(255,255,255,0.25)' }}>Reserva online</div>
                        </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 22, color: 'rgba(255,255,255,0.6)' }}>
                        <div style={{ display: 'flex' }}>{domain}</div>
                    </div>
                </div>
                {hero ? (
                    <div style={{ display: 'flex', position: 'relative', width: 500, height: '100%' }}>
                        <img src={hero} alt="" width={500} height={630} style={{ width: 500, height: 630, objectFit: 'cover' }} />
                        <div style={{ position: 'absolute', inset: 0, display: 'flex', background: 'linear-gradient(90deg, #0E1311 0%, rgba(14,19,17,0) 28%)' }} />
                    </div>
                ) : null}
            </div>
        ),
        size,
    );
}
