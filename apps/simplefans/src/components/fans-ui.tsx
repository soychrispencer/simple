'use client';

import { Children, isValidElement, type ReactNode, type SelectHTMLAttributes } from 'react';
import { IconChevronDown } from '@tabler/icons-react';
import { MediaImage } from '@simple/ui/content';
import { SimpleAction } from '@simple/ui/layout';
import { FANS_CURRENCY_RATES, type FansCurrencyCode } from '@/lib/fans-api';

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
    xs: 'size-6 text-xs',
    sm: 'size-9 text-xs',
    md: 'size-11 text-sm',
    lg: 'size-16 text-xl',
    xl: 'size-24 text-2xl',
} as const;

export function CreatorAvatar({
    src,
    name,
    size = 'md',
    isLive = false,
    className = '',
}: {
    src?: string | null;
    name?: string | null;
    size?: keyof typeof AVATAR_SIZE_CLASSES;
    isLive?: boolean;
    className?: string;
}) {
    const initials = getInitials(name);
    const letters = <span aria-label={name || 'Avatar'}>{initials}</span>;
    const ringClass = isLive ? 'outline-2 outline-offset-2 outline-(--app-color)' : '';

    return (
        <div
            className={`rounded-full overflow-hidden shrink-0 flex items-center justify-center font-semibold select-none bg-(--bg-muted) text-(--fg) ${AVATAR_SIZE_CLASSES[size]} ${ringClass} ${className}`}
        >
            {src ? <MediaImage src={src} alt="" aria-label={name || 'Avatar'} className="h-full w-full object-cover" fallback={letters} /> : letters}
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
            className={`simple-chip simple-chip--soft relative justify-between ${wrapperClassName || 'inline-flex'} ${className}`}
        >
            <span className="truncate pointer-events-none select-none leading-none">{label}</span>
            <IconChevronDown
                size={13}
                className="shrink-0 pointer-events-none text-(--fg-muted)"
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

/** Mientras carga, cada pantalla reserva el lugar de sus bloques. */
export function FeedSkeleton({ count = 2 }: { count?: number }) {
    return <Blocks label="Cargando publicaciones" className="grid gap-4" block="aspect-[4/5]" count={count} />;
}

export function ExploreSkeleton({ count = 4 }: { count?: number }) {
    return <Blocks label="Cargando creadores" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" block="aspect-[3/4]" count={count} />;
}

export function ActivitySkeleton() {
    return <Blocks label="Cargando tu actividad" className="grid gap-4" block="h-32" count={3} />;
}

export function StudioSkeleton() {
    return <Blocks label="Cargando tu página" className="grid gap-4 sm:grid-cols-2" block="h-36" count={4} />;
}

export function CreatorProfileSkeleton() {
    return <Blocks label="Cargando el perfil" className="grid gap-4" block="h-72" count={2} />;
}

function Blocks({ label, className, block, count }: { label: string; className: string; block: string; count: number }) {
    return (
        <div className={className} role="status" aria-label={label}>
            {Array.from({ length: count }, (_, index) => <div key={index} className={`animate-pulse rounded-[2.25rem] bg-(--surface) ${block}`} />)}
        </div>
    );
}

/** Lo que ve una visita donde hace falta cuenta. */
export function GuestAccessCard({ title, description, ctaLabel = 'Entrar', onCtaClick }: { title: string; description: string; ctaLabel?: string; onCtaClick: () => void }) {
    return (
        <div className="simple-enter mx-auto grid w-full max-w-xl gap-6 pt-4">
            <div>
                <h1 className="type-page-title">{title}</h1>
                <p className="mt-2 text-(--fg-muted)">{description}</p>
            </div>
            <SimpleAction onClick={onCtaClick}>{ctaLabel}</SimpleAction>
        </div>
    );
}

/** Moneda en que se ven los precios: va junto a ellos y en el menú de la cuenta. */
export function CurrencySelect({ value, onChange, className }: { value: FansCurrencyCode; onChange: (next: FansCurrencyCode) => void; className?: string }) {
    return (
        <HeaderSelect className={className} aria-label="Moneda en que ves los precios" value={value} onChange={(event) => onChange(event.target.value as FansCurrencyCode)}>
            {Object.values(FANS_CURRENCY_RATES).map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
        </HeaderSelect>
    );
}
