import {
    IconBellRinging,
    IconBuildingBank,
    IconHeartFilled,
    IconLock,
    IconMessageCircle,
    IconPercentage,
    IconRosetteDiscountCheckFilled,
} from '@tabler/icons-react';

/**
 * Visual del hero cuando todavía no hay creadores con foto para mostrar: una vista del producto
 * (página de creador en un teléfono) con avisos flotantes de lo que vive un creador en SimpleFans.
 * Todo es ilustración con CSS; no usa fotos de personas para no inventar perfiles.
 */
export function FansHeroMockup() {
    return (
        <div className="relative mx-auto w-full max-w-[440px] py-6 sm:py-8" aria-hidden="true">
            {/* Halo de color detrás del teléfono */}
            <div
                className="absolute inset-x-6 top-10 bottom-6 rounded-[48px] blur-3xl opacity-70"
                style={{
                    background:
                        'radial-gradient(circle at 30% 30%, color-mix(in srgb, var(--accent) 45%, transparent), transparent 60%), radial-gradient(circle at 75% 70%, rgba(124,58,237,0.35), transparent 60%)',
                }}
            />

            {/* Teléfono */}
            <div
                className="relative mx-auto w-[250px] sm:w-[270px] rounded-[38px] border-[6px] p-2 shadow-2xl fans-pop-in"
                style={{ borderColor: '#18181b', background: '#18181b', boxShadow: '0 0 0 1px rgba(255,255,255,0.08), 0 25px 50px -12px rgba(0,0,0,0.35)' }}
            >
                <div className="overflow-hidden rounded-[30px]" style={{ background: 'var(--surface)' }}>
                    {/* Portada ilustrada */}
                    <div
                        className="relative h-24"
                        style={{
                            background:
                                'linear-gradient(135deg, #f97316 0%, #ec4899 45%, #7c3aed 100%)',
                        }}
                    >
                        <div className="absolute left-1/2 top-2 h-1.5 w-14 -translate-x-1/2 rounded-full bg-black/25" />
                        <svg viewBox="0 0 200 60" className="absolute inset-x-0 bottom-0 w-full opacity-35" preserveAspectRatio="none">
                            <path d="M0 40 Q 50 10 100 35 T 200 25 V60 H0 Z" fill="white" />
                        </svg>
                    </div>

                    {/* Cabecera del perfil */}
                    <div className="px-3.5 pb-3">
                        <div className="relative -mt-7 flex items-end justify-between">
                            <div
                                className="h-14 w-14 rounded-full border-4 flex items-center justify-center text-base font-black text-white"
                                style={{ borderColor: 'var(--surface)', background: 'linear-gradient(135deg, #0ea5e9, #6366f1)' }}
                            >
                                LS
                            </div>
                            <span
                                className="mb-1 rounded-full px-2.5 py-1 text-[10px] font-bold"
                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                            >
                                Suscribirme · US$9/mes
                            </span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-1 text-[13px] font-extrabold" style={{ color: 'var(--fg)' }}>
                            Luna Studio
                            <IconRosetteDiscountCheckFilled size={14} style={{ color: 'var(--accent)' }} />
                        </div>
                        <div className="text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                            @luna_studio · Fotografía y viajes
                        </div>

                        {/* Pestañas */}
                        <div className="mt-2.5 grid grid-cols-3 rounded-full p-0.5 text-[9px] font-bold" style={{ background: 'var(--bg-subtle)' }}>
                            <span className="rounded-full py-1 text-center" style={{ background: 'var(--fans-ink)', color: 'var(--fans-ink-contrast)' }}>Posts</span>
                            <span className="py-1 text-center" style={{ color: 'var(--fg-muted)' }}>Planes</span>
                            <span className="py-1 text-center" style={{ color: 'var(--fg-muted)' }}>Pedidos</span>
                        </div>

                        {/* Grilla de publicaciones */}
                        <div className="mt-2.5 grid grid-cols-3 gap-1">
                            {[
                                'linear-gradient(160deg, #fde68a, #f59e0b)',
                                'linear-gradient(160deg, #a5f3fc, #0284c7)',
                                'linear-gradient(160deg, #fbcfe8, #db2777)',
                                'linear-gradient(160deg, #c4b5fd, #6d28d9)',
                                'linear-gradient(160deg, #bbf7d0, #16a34a)',
                                'linear-gradient(160deg, #fed7aa, #ea580c)',
                            ].map((bg, idx) => (
                                <div key={bg} className="relative aspect-square overflow-hidden rounded-lg" style={{ background: bg }}>
                                    {idx === 2 || idx === 4 ? (
                                        <div className="absolute inset-0 flex items-center justify-center bg-black/30 backdrop-blur-[2px]">
                                            <IconLock size={13} className="text-white" />
                                        </div>
                                    ) : (
                                        <svg viewBox="0 0 40 40" className="absolute inset-0 h-full w-full opacity-40">
                                            <circle cx="28" cy="12" r="5" fill="white" />
                                            <path d="M0 40 L14 22 L22 30 L30 20 L40 32 V40 Z" fill="white" />
                                        </svg>
                                    )}
                                </div>
                            ))}
                        </div>

                        {/* Barra de interacción */}
                        <div className="mt-2.5 flex items-center justify-between text-[10px] font-semibold" style={{ color: 'var(--fg-muted)' }}>
                            <span className="inline-flex items-center gap-1">
                                <IconHeartFilled size={12} className="text-rose-500" /> 1,2 mil
                            </span>
                            <span className="inline-flex items-center gap-1">
                                <IconMessageCircle size={12} /> 86
                            </span>
                            <span className="rounded-full px-2 py-0.5" style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}>
                                Desbloquear US$5
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Avisos flotantes */}
            <FloatingCard className="left-0 top-4 sm:-left-4" delay={180}>
                <span className="h-8 w-8 shrink-0 rounded-xl inline-flex items-center justify-center bg-emerald-500/15 text-emerald-600">
                    <IconBellRinging size={16} />
                </span>
                <span>
                    <span className="block text-[11px] font-extrabold" style={{ color: 'var(--fg)' }}>Nuevo suscriptor</span>
                    <span className="block text-[10px]" style={{ color: 'var(--fg-muted)' }}>+US$9 · hace 2 min</span>
                </span>
            </FloatingCard>

            <FloatingCard className="right-0 top-1/2 sm:-right-6" delay={320}>
                <span className="h-8 w-8 shrink-0 rounded-xl inline-flex items-center justify-center" style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}>
                    <IconBuildingBank size={16} />
                </span>
                <span>
                    <span className="block text-[11px] font-extrabold" style={{ color: 'var(--fg)' }}>Pago recibido</span>
                    <span className="block text-[10px]" style={{ color: 'var(--fg-muted)' }}>Directo a tu cuenta</span>
                </span>
            </FloatingCard>

            <FloatingCard className="-bottom-1 left-0 sm:-left-8" delay={460}>
                <span className="h-8 w-8 shrink-0 rounded-xl inline-flex items-center justify-center" style={{ background: 'var(--fans-ai-subtle)', color: 'var(--fans-ai)' }}>
                    <IconPercentage size={16} />
                </span>
                <span>
                    <span className="block text-[11px] font-extrabold" style={{ color: 'var(--fg)' }}>0% de comisión</span>
                    <span className="block text-[10px]" style={{ color: 'var(--fg-muted)' }}>Lo que vendes es tuyo</span>
                </span>
            </FloatingCard>
        </div>
    );
}

function FloatingCard({ className, delay, children }: { className: string; delay: number; children: React.ReactNode }) {
    return (
        <div
            className={`absolute z-10 flex items-center gap-2.5 rounded-2xl border px-3 py-2.5 shadow-xl backdrop-blur-md fans-float ${className}`}
            style={{
                borderColor: 'var(--border)',
                background: 'color-mix(in srgb, var(--surface) 92%, transparent)',
                animationDelay: `${delay}ms, ${delay + 300}ms`,
            }}
        >
            {children}
        </div>
    );
}
