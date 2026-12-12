import { ImageResponse } from 'next/og';
import { getCreatorShareData } from '@/lib/creator-share';

export const alt = 'Perfil de creador en SimpleFans';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const revalidate = 300;

async function loadImageDataUrl(url: string | null): Promise<string | null> {
    if (!url) return null;
    try {
        const res = await fetch(url, { next: { revalidate: 300 } });
        if (!res.ok) return null;
        const type = res.headers.get('content-type') || 'image/jpeg';
        if (!/^image\/(png|jpe?g|webp|gif)/i.test(type)) return null;
        const buf = Buffer.from(await res.arrayBuffer());
        return `data:${type};base64,${buf.toString('base64')}`;
    } catch {
        return null;
    }
}

export default async function CreatorOgImage({ params }: { params: Promise<{ handle: string }> }) {
    const { handle } = await params;
    const creator = await getCreatorShareData(handle);
    const name = creator?.displayName ?? `@${handle}`;
    // En perfiles +18 nunca usamos la portada en la vista previa (se comparte en chats y redes).
    const [cover, avatar] = await Promise.all([
        creator && !creator.isAdult ? loadImageDataUrl(creator.coverUrl) : Promise.resolve(null),
        loadImageDataUrl(creator?.avatarUrl ?? null),
    ]);

    return new ImageResponse(
        (
            <div
                style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    position: 'relative',
                    background: creator?.isAdult
                        ? 'linear-gradient(135deg, #881337 0%, #111111 70%)'
                        : creator?.isAi
                            ? 'linear-gradient(135deg, #5B21B6 0%, #0F172A 70%)'
                            : 'linear-gradient(135deg, #0284C7 0%, #111111 70%)',
                    fontFamily: 'sans-serif',
                    color: '#ffffff',
                }}
            >
                {cover ? (
                    <img src={cover} alt="" width={1200} height={630} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : null}
                <div
                    style={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        background: 'linear-gradient(90deg, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.55) 55%, rgba(0,0,0,0.15) 100%)',
                    }}
                />
                <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 80px', gap: 28, width: '100%' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 32 }}>
                        {avatar ? (
                            <img src={avatar} alt="" width={180} height={180} style={{ width: 180, height: 180, borderRadius: 999, border: '6px solid rgba(255,255,255,0.9)', objectFit: 'cover' }} />
                        ) : (
                            <div style={{ width: 180, height: 180, borderRadius: 999, background: '#27272A', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 72, fontWeight: 800 }}>
                                {name.slice(0, 2).toUpperCase()}
                            </div>
                        )}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 760 }}>
                            <div style={{ display: 'flex', fontSize: 68, fontWeight: 800, lineHeight: 1.05 }}>{name}</div>
                            <div style={{ display: 'flex', fontSize: 32, color: 'rgba(255,255,255,0.75)' }}>@{creator?.handle ?? handle}</div>
                            <div style={{ display: 'flex', gap: 12, marginTop: 6 }}>
                                {creator?.isAdult ? (
                                    <div style={{ display: 'flex', fontSize: 24, fontWeight: 800, padding: '6px 14px', borderRadius: 10, background: 'rgba(244,63,94,0.25)', color: '#FDA4AF' }}>+18</div>
                                ) : null}
                                {creator?.isAi ? (
                                    <div style={{ display: 'flex', fontSize: 24, fontWeight: 800, padding: '6px 14px', borderRadius: 10, background: 'rgba(139,92,246,0.3)', color: '#DDD6FE' }}>Perfil IA</div>
                                ) : null}
                            </div>
                        </div>
                    </div>
                    {creator?.headline ? (
                        <div style={{ display: 'flex', fontSize: 30, color: 'rgba(255,255,255,0.88)', maxWidth: 950, lineHeight: 1.3 }}>
                            {creator.headline.length > 110 ? `${creator.headline.slice(0, 107)}…` : creator.headline}
                        </div>
                    ) : null}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
                        <div style={{ display: 'flex', fontSize: 32, fontWeight: 800, padding: '16px 32px', borderRadius: 999, background: '#38BDF8', color: '#06131E' }}>
                            {creator?.priceLabel ? `Suscríbete ${creator.priceLabel}` : 'Ver perfil'}
                        </div>
                        <div style={{ display: 'flex', fontSize: 30, fontWeight: 800 }}>SimpleFans</div>
                    </div>
                </div>
            </div>
        ),
        size,
    );
}
