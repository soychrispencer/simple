'use client';

import { Children, isValidElement, useState, type ReactNode, type SelectHTMLAttributes } from 'react';
import { IconChevronDown, IconSparkles } from '@tabler/icons-react';

function getInitials(name?: string | null): string {
    const cleaned = (name ?? '').trim();
    if (!cleaned) return 'SF';
    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
        return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
    }
    return cleaned.slice(0, 2).toUpperCase();
}

const AVATAR_SIZE_CLASSES = {
    xs: 'h-5 w-5 text-[9px]',
    sm: 'h-8 w-8 text-[11px]',
    md: 'h-10 w-10 text-xs',
    lg: 'h-16 w-16 text-base',
    xl: 'h-20 w-20 text-lg',
} as const;

export function CreatorAvatar({
    src,
    name,
    size = 'md',
    isLive = false,
    isAi = false,
    className = '',
}: {
    src?: string | null;
    name?: string | null;
    size?: keyof typeof AVATAR_SIZE_CLASSES;
    isLive?: boolean;
    isAi?: boolean;
    className?: string;
}) {
    const initials = getInitials(name);
    // Si la foto no carga, mostramos las iniciales en vez del texto alternativo del navegador.
    const [failedSrc, setFailedSrc] = useState<string | null>(null);
    const showImage = Boolean(src) && failedSrc !== src;
    const ringClass = isLive
        ? 'ring-2 ring-rose-500'
        : isAi
            ? 'ring-1 ring-violet-500/45'
            : '';

    return (
        <div
            className={`rounded-full overflow-hidden shrink-0 flex items-center justify-center font-bold text-white select-none ${AVATAR_SIZE_CLASSES[size]} ${ringClass} ${className}`}
            style={{
                background: isAi
                    ? 'linear-gradient(135deg, #6D28D9, #0284C7)'
                    : 'linear-gradient(135deg, #18181B, #3F3F46)',
            }}
        >
            {showImage ? (
                <img
                    src={src!}
                    alt=""
                    aria-label={name || 'Avatar'}
                    className="h-full w-full object-cover"
                    onError={() => setFailedSrc(src ?? null)}
                />
            ) : (
                <span aria-label={name || 'Avatar'}>{initials}</span>
            )}
        </div>
    );
}

function resolveSelectedLabel(children: ReactNode, value: SelectHTMLAttributes<HTMLSelectElement>['value']): string {
    let fallback = '';
    let matched = '';
    Children.forEach(children, (child) => {
        if (!isValidElement<{ value?: string; children?: ReactNode }>(child)) return;
        const text = typeof child.props.children === 'string'
            ? child.props.children
            : Array.isArray(child.props.children)
                ? child.props.children.join('')
                : String(child.props.children ?? '');
        if (!fallback) fallback = text;
        if (String(child.props.value ?? '') === String(value ?? '')) {
            matched = text;
        }
    });
    return matched || fallback;
}

export function HeaderSelect({
    wrapperClassName = '',
    className = '',
    children,
    value,
    ...props
}: SelectHTMLAttributes<HTMLSelectElement> & {
    wrapperClassName?: string;
}) {
    const label = resolveSelectedLabel(children, value);
    return (
        <div
            className={`relative h-9 items-center gap-1.5 shrink-0 rounded-[10px] border border-(--border) bg-transparent px-3 text-sm font-medium transition-colors hover:bg-(--bg-subtle) ${wrapperClassName || 'inline-flex'} ${className}`}
            style={{ color: 'var(--fg)', ...props.style }}
        >
            <span className="truncate pointer-events-none select-none leading-none">{label}</span>
            <IconChevronDown
                size={13}
                className="shrink-0 pointer-events-none"
                style={{ color: 'var(--fg-muted)' }}
                aria-hidden="true"
            />
            <select
                {...props}
                value={value}
                className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
            >
                {children}
            </select>
        </div>
    );
}

export function FeedSkeleton({ count = 2 }: { count?: number }) {
    return (
        <div className="space-y-4" aria-label="Cargando publicaciones">
            {Array.from({ length: count }).map((_, idx) => (
                <div
                    key={idx}
                    className="rounded-3xl border border-(--border) bg-(--surface) p-4 space-y-3 animate-pulse"
                >
                    <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                            <div className="h-10 w-10 rounded-full bg-(--bg-subtle)" />
                            <div className="space-y-1.5">
                                <div className="h-3 w-28 rounded-full bg-(--bg-subtle)" />
                                <div className="h-2.5 w-20 rounded-full bg-(--bg-subtle)" />
                            </div>
                        </div>
                        <div className="h-7 w-16 rounded-full bg-(--bg-subtle)" />
                    </div>
                    <div className="space-y-1.5">
                        <div className="h-3 w-5/6 rounded-full bg-(--bg-subtle)" />
                        <div className="h-3 w-3/5 rounded-full bg-(--bg-subtle)" />
                    </div>
                    <div className="h-64 rounded-2xl bg-(--bg-subtle)" />
                </div>
            ))}
        </div>
    );
}

export function ExploreSkeleton({ count = 4 }: { count?: number }) {
    return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4" aria-label="Cargando creadores">
            {Array.from({ length: count }).map((_, idx) => (
                <div
                    key={idx}
                    className="rounded-3xl border border-(--border) bg-(--surface) overflow-hidden animate-pulse"
                >
                    <div className="h-24 bg-(--bg-subtle)" />
                    <div className="px-4 pb-4 -mt-8 space-y-3">
                        <div className="flex items-end justify-between">
                            <div className="h-16 w-16 rounded-full border-4 border-(--surface) bg-(--bg-muted)" />
                            <div className="h-8 w-20 rounded-full bg-(--bg-subtle)" />
                        </div>
                        <div className="space-y-1.5">
                            <div className="h-4 w-36 rounded-full bg-(--bg-subtle)" />
                            <div className="h-3 w-48 rounded-full bg-(--bg-subtle)" />
                        </div>
                        <div className="h-3 w-full rounded-full bg-(--bg-subtle)" />
                    </div>
                </div>
            ))}
        </div>
    );
}

export function ActivitySkeleton() {
    return (
        <div className="space-y-4 animate-pulse" aria-label="Cargando actividad">
            <div className="flex gap-2">
                {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-8 w-24 rounded-full bg-(--surface) border border-(--border)" />
                ))}
            </div>
            {[1, 2].map((i) => (
                <div key={i} className="rounded-3xl border border-(--border) bg-(--surface) p-4 space-y-3">
                    <div className="h-4 w-40 rounded-full bg-(--bg-subtle)" />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="h-16 rounded-2xl bg-(--bg-subtle)" />
                        <div className="h-16 rounded-2xl bg-(--bg-subtle)" />
                    </div>
                </div>
            ))}
        </div>
    );
}

export function StudioSkeleton() {
    return (
        <div className="space-y-4 animate-pulse" aria-label="Cargando estudio">
            <div className="rounded-3xl border border-(--border) bg-(--surface) p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-(--bg-subtle)" />
                    <div className="space-y-1.5">
                        <div className="h-3.5 w-32 rounded-full bg-(--bg-subtle)" />
                        <div className="h-2.5 w-20 rounded-full bg-(--bg-subtle)" />
                    </div>
                </div>
                <div className="flex gap-2">
                    <div className="h-9 w-24 rounded-full bg-(--bg-subtle)" />
                    <div className="h-9 w-24 rounded-full bg-(--bg-subtle)" />
                </div>
            </div>
            <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((i) => (
                    <div key={i} className="h-9 w-24 rounded-full bg-(--surface) border border-(--border)" />
                ))}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-24 rounded-2xl border border-(--border) bg-(--surface)" />
                ))}
            </div>
            <div className="h-56 rounded-3xl border border-(--border) bg-(--surface)" />
        </div>
    );
}

export function GuestAccessCard({
    badge,
    title,
    description,
    ctaLabel = 'Entrar a SimpleFans',
    onCtaClick,
}: {
    badge: string;
    title: string;
    description: string;
    ctaLabel?: string;
    onCtaClick: () => void;
}) {
    return (
        <div
            className="rounded-3xl border p-7 sm:p-8 text-center space-y-3.5"
            style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
        >
            <span
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold"
                style={{ background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}
            >
                <IconSparkles size={13} /> {badge}
            </span>
            <h2 className="text-lg sm:text-xl font-extrabold tracking-tight">{title}</h2>
            <p className="text-xs sm:text-sm max-w-md mx-auto leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                {description}
            </p>
            <div className="pt-1">
                <button
                    type="button"
                    onClick={onCtaClick}
                    className="h-10 rounded-full px-6 text-xs font-bold transition hover:opacity-90 cursor-pointer"
                    style={{ background: 'var(--fans-ink)', color: 'var(--fans-ink-contrast)' }}
                >
                    {ctaLabel}
                </button>
            </div>
        </div>
    );
}

export function CreatorProfileSkeleton() {
    return (
        <div className="space-y-4 animate-pulse" aria-label="Cargando perfil">
            <div className="rounded-3xl border border-(--border) bg-(--surface) overflow-hidden">
                <div className="h-32 sm:h-44 bg-(--bg-subtle)" />
                <div className="px-4 pb-4 -mt-10 space-y-3">
                    <div className="flex items-end justify-between gap-3">
                        <div className="h-20 w-20 rounded-full border-4 border-(--surface) bg-(--bg-muted)" />
                        <div className="flex gap-1.5">
                            <div className="h-10 w-20 rounded-full bg-(--bg-subtle)" />
                            <div className="h-10 w-10 rounded-full bg-(--bg-subtle)" />
                            <div className="h-10 w-10 rounded-full bg-(--bg-subtle)" />
                        </div>
                    </div>
                    <div className="space-y-2">
                        <div className="h-5 w-44 rounded-full bg-(--bg-subtle)" />
                        <div className="h-3 w-56 rounded-full bg-(--bg-subtle)" />
                        <div className="h-3 w-full rounded-full bg-(--bg-subtle)" />
                        <div className="h-3 w-4/5 rounded-full bg-(--bg-subtle)" />
                    </div>
                    <div className="h-11 w-full rounded-full bg-(--bg-subtle)" />
                </div>
            </div>
            <div className="h-11 rounded-2xl border border-(--border) bg-(--surface)" />
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                {Array.from({ length: 6 }).map((_, idx) => (
                    <div key={idx} className="aspect-square rounded-xl bg-(--bg-subtle)" />
                ))}
            </div>
        </div>
    );
}
