import { ImageResponse } from 'next/og';

export const alt = 'SimpleTiendas · Compra directo a tiendas chilenas con 0% comisión';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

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
                    padding: '0 88px',
                    gap: 28,
                    background: 'linear-gradient(135deg, #7C3AED 0%, #2E1065 58%, #0E0E11 100%)',
                    color: '#ffffff',
                    fontFamily: 'sans-serif',
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
                    <div
                        style={{
                            width: 84,
                            height: 84,
                            borderRadius: 22,
                            background: '#7C3AED',
                            border: '3px solid rgba(255,255,255,0.28)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                        }}
                    >
                        <svg width="48" height="48" viewBox="0 0 64 64" fill="none">
                            <path
                                d="M23 25V20C23 15.0294 27.0294 11 32 11C36.9706 11 41 15.0294 41 20V25"
                                stroke="#FFFFFF"
                                strokeWidth="5.4"
                                strokeLinecap="round"
                            />
                            <rect
                                x="13"
                                y="24"
                                width="38"
                                height="29"
                                rx="12"
                                stroke="#FFFFFF"
                                strokeWidth="5.4"
                            />
                        </svg>
                    </div>
                    <div style={{ display: 'flex', fontSize: 54, fontWeight: 800 }}>
                        Simple<span style={{ color: '#C4B5FD' }}>Tiendas</span>
                    </div>
                </div>

                <div style={{ display: 'flex', fontSize: 68, fontWeight: 800, lineHeight: 1.06, maxWidth: 1020 }}>
                    Compra directo a tiendas chilenas. 0% comisión.
                </div>

                <div style={{ display: 'flex', fontSize: 30, color: 'rgba(255,255,255,0.84)', maxWidth: 960, lineHeight: 1.35 }}>
                    Vitrinas verificadas con RUT, despacho calculado a tu comuna y pago 100% directo al vendedor.
                </div>
            </div>
        ),
        size,
    );
}
