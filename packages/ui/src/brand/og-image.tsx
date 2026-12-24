import { ImageResponse } from 'next/og';
import { getSimpleAppBrand, getSimpleBrandIconSvg, type SimpleAppId } from '@simple/config';

export const OG_IMAGE_SIZE = { width: 1200, height: 630 };

/** Imagen que se ve al compartir una app en redes y chats. ImageResponse solo admite estilos inline. */
export function createAppOgImage(appId: SimpleAppId, copy: { headline: string; detail: string }) {
    const brand = getSimpleAppBrand(appId);
    const icon = `data:image/svg+xml;base64,${Buffer.from(getSimpleBrandIconSvg(appId)).toString('base64')}`;
    const name = appId === 'simpleplataforma' ? 'Simple' : brand.name;

    return new ImageResponse(
        (
            <div
                style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    padding: '80px 88px',
                    background: '#111111',
                    color: '#ffffff',
                    borderBottom: `16px solid ${brand.accentLight === '#111111' ? '#ffffff' : brand.accentLight}`,
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
                    <img src={icon} width={88} height={88} alt="" />
                    <div style={{ display: 'flex', fontSize: 50, letterSpacing: '-0.03em' }}>{name}</div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
                    <div style={{ display: 'flex', textWrap: 'balance', fontSize: 84, lineHeight: 1.04, letterSpacing: '-0.04em', maxWidth: 1000 }}>
                        {copy.headline}
                    </div>
                    <div style={{ display: 'flex', textWrap: 'balance', fontSize: 34, lineHeight: 1.35, color: 'rgba(255,255,255,0.72)', maxWidth: 940 }}>
                        {copy.detail}
                    </div>
                </div>
            </div>
        ),
        OG_IMAGE_SIZE,
    );
}
