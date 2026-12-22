'use client';

import { useEffect, useState } from 'react';
import { IconBell, IconBellFilled, IconHeart, IconHeartFilled, IconShare3 } from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { fetchCommunity, setFavorite, setFollow, type CommunityState } from '@/lib/tickets-public-api';

// Una sola consulta por carga aunque haya varios botones en pantalla.
let cached: { user: string; promise: Promise<CommunityState> } | null = null;
function loadCommunity(userId: string) {
    if (cached?.user !== userId) cached = { user: userId, promise: fetchCommunity() };
    return cached.promise;
}

function useToggle(initial: (state: CommunityState) => boolean, save: (active: boolean) => Promise<unknown>) {
    const { user, isLoggedIn, openAuth } = useAuth();
    const [active, setActive] = useState(false);
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (!isLoggedIn || !user) return;
        let alive = true;
        loadCommunity(user.id).then((state) => { if (alive) setActive(initial(state)); }).catch(() => {});
        return () => { alive = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isLoggedIn, user?.id]);
    async function toggle() {
        if (!isLoggedIn) return openAuth('login');
        setBusy(true);
        setActive(!active);
        try {
            await save(!active);
            cached = null;
        } catch {
            setActive(active);
        } finally {
            setBusy(false);
        }
    }
    return { active, busy, toggle };
}

export function FavoriteButton({ slug }: { slug: string }) {
    const { active, busy, toggle } = useToggle((s) => s.favoriteSlugs.includes(slug), (next) => setFavorite(slug, next));
    return (
        <button type="button" disabled={busy} aria-pressed={active} onClick={() => void toggle()} className="tk-btn-ghost">
            {active ? <IconHeartFilled size={15} /> : <IconHeart size={15} />}{active ? 'Guardado' : 'Guardar'}
        </button>
    );
}

export function FollowButton({ slug }: { slug: string }) {
    const { active, busy, toggle } = useToggle((s) => s.following.some((f) => f.slug === slug), (next) => setFollow(slug, next));
    return (
        <button type="button" disabled={busy} aria-pressed={active} onClick={() => void toggle()} className="tk-btn-ghost">
            {active ? <IconBellFilled size={15} /> : <IconBell size={15} />}{active ? 'Siguiendo' : 'Seguir'}
        </button>
    );
}

export function ShareButton({ title, url, label = 'Compartir' }: { title: string; url?: string; label?: string }) {
    const [copied, setCopied] = useState(false);
    async function share() {
        // Sin el código ni el pase personal que pudiera traer la dirección actual.
        const target = url ?? `${window.location.origin}${window.location.pathname}`;
        try {
            if (navigator.share) await navigator.share({ title, url: target });
            else {
                await navigator.clipboard.writeText(target);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
            }
        } catch { /* la persona cerró el menú de compartir */ }
    }
    return <button type="button" onClick={() => void share()} className="tk-btn-ghost"><IconShare3 size={15} />{copied ? 'Enlace copiado' : label}</button>;
}
