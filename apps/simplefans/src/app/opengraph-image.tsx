import { ImageResponse } from 'next/og';

export const alt = 'SimpleFans: tus fans, tu contenido, 0% de comisión';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** Imagen que se ve al compartir simplefans.app en redes y chats. */
export default function HomeOgImage() {
    return new ImageResponse(
        (
            <div
                style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    padding: '0 90px',
                    gap: 30,
                    background: 'linear-gradient(135deg, #0284C7 0%, #0B1220 62%, #111111 100%)',
                    color: '#ffffff',
                    fontFamily: 'sans-serif',
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
                    <div style={{ width: 84, height: 84, borderRadius: 24, background: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <div style={{ width: 40, height: 40, borderRadius: 999, border: '12px solid #0284C7', display: 'flex' }} />
                    </div>
                    <div style={{ display: 'flex', fontSize: 56, fontWeight: 800 }}>
                        Simple<span style={{ color: '#38BDF8' }}>Fans</span>
                    </div>
                </div>
                <div style={{ display: 'flex', fontSize: 74, fontWeight: 800, lineHeight: 1.05, maxWidth: 1000 }}>
                    Tus fans, tu contenido. Te quedas con el 100%.
                </div>
                <div style={{ display: 'flex', fontSize: 32, color: 'rgba(255,255,255,0.8)', maxWidth: 980, lineHeight: 1.3 }}>
                    0% de comisión. Cobras directo a tu cuenta y pagas un plan fijo desde US$9 al mes.
                </div>
            </div>
        ),
        size,
    );
}
