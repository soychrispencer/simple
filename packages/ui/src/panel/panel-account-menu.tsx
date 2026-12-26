'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IconUser } from '@tabler/icons-react';
import { resolveAccountAvatarUrl } from '@simple/utils';
import { PanelAccountActions, type PanelAccountActionsProps } from './panel-account-actions';

/** La foto de la cuenta o, si no hay, el ícono de persona. */
export function PanelAccountAvatar({ src }: { src?: string | null }) {
    const avatarSrc = resolveAccountAvatarUrl(src);
    const [failedSrc, setFailedSrc] = useState<string | null>(null);

    if (avatarSrc && failedSrc !== avatarSrc) {
        return <img src={avatarSrc} alt="" className="size-full object-cover" onError={() => setFailedSrc(avatarSrc)} />;
    }
    return <IconUser size={20} stroke={1.8} aria-hidden />;
}

export type PanelAccountMenuProps = Omit<PanelAccountActionsProps, 'onNavigate' | 'theme'> & {
    /** Debajo del nombre va el correo. */
    user: { name: string; detail?: string | null; avatar?: string | null };
    /** Con qué perfil o espacio se trabaja. */
    context?: ReactNode;
    /** Controles propios de la app. */
    extra?: ReactNode;
    /** Visita sin cuenta: cómo entrar, en vez de sus datos. */
    guestSlot?: ReactNode;
};

/** El avatar de arriba a la derecha y su menú: el mismo en el sitio y en el panel. */
export function PanelAccountMenu({ user, context, extra, guestSlot, ...actions }: PanelAccountMenuProps) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const onPointerDown = (event: PointerEvent) => {
            if (!ref.current?.contains(event.target as Node)) setOpen(false);
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            setOpen(false);
            ref.current?.querySelector('button')?.focus();
        };
        document.addEventListener('pointerdown', onPointerDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [open]);

    return (
        <div className="relative" ref={ref}>
            <button
                type="button"
                onClick={() => setOpen((current) => !current)}
                className="header-icon-chip overflow-hidden"
                aria-label={guestSlot ? 'Entrar' : `Tu cuenta, ${user.name}`}
                aria-expanded={open}
            >
                <PanelAccountAvatar src={user.avatar} />
            </button>
            {open ? (
                <div className="header-popover simple-account animate-slide-down">
                    {guestSlot ?? (
                        <>
                            <div className="simple-account__who">
                                <span className="simple-account__avatar"><PanelAccountAvatar src={user.avatar} /></span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate font-medium">{user.name}</span>
                                    {user.detail ? <span className="block truncate text-sm text-(--fg-muted)">{user.detail}</span> : null}
                                </span>
                            </div>
                            {context ? <div className="mb-2">{context}</div> : null}
                            <PanelAccountActions {...actions} theme="phone" onNavigate={() => setOpen(false)} />
                        </>
                    )}
                    {extra ? <div className="mt-2">{extra}</div> : null}
                </div>
            ) : null}
        </div>
    );
}
