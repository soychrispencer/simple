'use client';

import Link from 'next/link';
import { Suspense, useCallback, useEffect, useState } from 'react';
import {
    IconAdjustmentsHorizontal,
    IconCalendar,
    IconCheck,
    IconFlame,
    IconGift,
    IconPackage,
    IconRobot,
    IconSearch,
    IconSparkles,
    IconStarFilled,
    IconUsers,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import {
    fansFetch,
    formatApproximateCurrency,
    useFansDisplayCurrency,
    type FansContentLane,
    type FansCreatorKind,
    type FansCurrencyCode,
} from '@/lib/fans-api';
import { AgeGate18Modal, hasConfirmedAge18, setConfirmedAge18 } from '@/components/age-gate-modal';
import { ContentLaneBadge, CreatorKindBadge } from '@/components/creator-badge';
import { FansShell } from '@/components/fans-shell';
import { CreatorAvatar, ExploreSkeleton } from '@/components/fans-ui';

type ExploreCreator = {
    id: string;
    handle: string;
    displayName: string;
    headline?: string | null;
    bio?: string | null;
    category: string;
    countryCode: string;
    currency: FansCurrencyCode;
    avatarUrl?: string | null;
    coverUrl?: string | null;
    creatorKind: FansCreatorKind;
    creatorKindBadge: string;
    isAiProfile: boolean;
    verificationStatus: string;
    contentLane: FansContentLane;
    agendaSlug?: string | null;
    linkInBioTheme?: {
        accentColor?: string;
        layoutStyle?: 'editorial' | 'cards' | 'minimal';
        ctaLabel?: string;
    };
    followersCount: number;
    subscribersCount: number;
    isFeatured?: boolean;
    featuredUntil?: string | null;
    minPriceAmount: number | null;
    maxTrialDays: number;
    collectionsCount: number;
    activeVipPass: {
        code: string;
        label: string;
        durationHours: number;
        remainingUses: number;
    } | null;
    followingByMe: boolean;
    subscribedByMe: boolean;
};

function ExploreCreatorCard({
    cr,
    displayCurrency,
    onFollowToggle,
}: {
    cr: ExploreCreator;
    displayCurrency: FansCurrencyCode;
    onFollowToggle: (creatorId: string) => void;
}) {
    const accent = cr.linkInBioTheme?.accentColor
        || (cr.contentLane === 'adult_verified' ? '#E11D48' : cr.isAiProfile ? '#7C3AED' : '#18181B');
    const profileHref = cr.activeVipPass
        ? `/creador/${cr.handle}?pass=${encodeURIComponent(cr.activeVipPass.code)}`
        : `/creador/${cr.handle}`;

    return (
        <article
            className="rounded-3xl border overflow-hidden flex flex-col justify-between transition hover:shadow-md"
            style={{
                borderColor: cr.isFeatured ? 'color-mix(in srgb, #F59E0B 45%, var(--border))' : 'var(--border)',
                background: 'var(--surface)',
            }}
        >
            <div>
                <Link
                    href={`/creador/${cr.handle}`}
                    className="block h-24 relative overflow-hidden"
                    style={{ background: `linear-gradient(135deg, ${accent}, #0F172A)` }}
                >
                    {cr.coverUrl ? (
                        <>
                            <img src={cr.coverUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-transparent" />
                        </>
                    ) : null}
                    <div className="absolute top-2.5 left-2.5">
                        {cr.isFeatured ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2.5 py-0.5 text-[10px] font-extrabold text-slate-950 shadow">
                                <IconStarFilled size={10} /> Destacado
                            </span>
                        ) : null}
                    </div>
                    <div className="absolute top-2.5 right-2.5 flex items-center gap-1">
                        {cr.activeVipPass ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/95 px-2.5 py-0.5 text-[10px] font-extrabold text-white shadow">
                                <IconGift size={11} /> Acceso exclusivo {cr.activeVipPass.durationHours}h
                            </span>
                        ) : cr.maxTrialDays > 0 ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/95 px-2.5 py-0.5 text-[10px] font-extrabold text-white shadow">
                                {cr.maxTrialDays} días gratis
                            </span>
                        ) : null}
                    </div>
                </Link>

                <div className="px-4 pb-3 -mt-9 relative space-y-2">
                    <div className="flex items-end justify-between gap-2">
                        <Link
                            href={`/creador/${cr.handle}`}
                            className="rounded-full border-4 border-(--surface) shrink-0 shadow"
                        >
                            <CreatorAvatar
                                src={cr.avatarUrl}
                                name={cr.displayName}
                                size="lg"
                                isAi={cr.isAiProfile}
                            />
                        </Link>
                        <button
                            type="button"
                            onClick={() => onFollowToggle(cr.id)}
                            className="h-8 rounded-full px-3.5 text-xs font-bold border transition"
                            style={{
                                borderColor: cr.followingByMe ? 'var(--border)' : accent,
                                background: cr.followingByMe ? 'transparent' : `${accent}18`,
                                color: cr.followingByMe ? 'var(--fg)' : accent,
                            }}
                        >
                            {cr.followingByMe ? (
                                <span className="inline-flex items-center gap-1"><IconCheck size={13} /> Siguiendo</span>
                            ) : 'Seguir'}
                        </button>
                    </div>

                    <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                            <Link href={`/creador/${cr.handle}`} className="text-base font-extrabold hover:underline">
                                {cr.displayName}
                            </Link>
                            <CreatorKindBadge creatorKind={cr.creatorKind} verificationStatus={cr.verificationStatus} compact />
                            {cr.contentLane === 'adult_verified' ? <ContentLaneBadge lane={cr.contentLane} /> : null}
                        </div>
                        <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                            @{cr.handle} · {cr.countryCode} · {cr.subscribersCount} suscriptores · {cr.followersCount} seguidores
                        </div>
                    </div>

                    {cr.headline || cr.bio ? (
                        <p className="text-xs line-clamp-2 leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                            {cr.headline || cr.bio}
                        </p>
                    ) : null}

                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {cr.agendaSlug ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-(--border) px-2 py-0.5 text-[10px] font-semibold">
                                <IconCalendar size={11} style={{ color: accent }} /> Sesiones 1 a 1
                            </span>
                        ) : null}
                        {cr.collectionsCount > 0 ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-(--border) px-2 py-0.5 text-[10px] font-semibold">
                                <IconPackage size={11} style={{ color: accent }} /> {cr.collectionsCount} pack{cr.collectionsCount === 1 ? '' : 's'}
                            </span>
                        ) : null}
                    </div>
                </div>
            </div>

            <div className="px-4 py-3 border-t flex items-center justify-between gap-2" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                <div className="text-xs">
                    {cr.minPriceAmount !== null ? (
                        <span>
                            Desde <strong style={{ color: accent }}>{formatApproximateCurrency(cr.minPriceAmount, cr.currency, displayCurrency)}</strong>/mes
                        </span>
                    ) : (
                        <span style={{ color: 'var(--fg-muted)' }}>Perfil gratuito</span>
                    )}
                </div>
                <Link
                    href={profileHref}
                    className="h-8 shrink-0 whitespace-nowrap rounded-full px-4 text-xs font-bold inline-flex items-center"
                    style={{ background: accent, color: '#FFFFFF' }}
                >
                    {cr.activeVipPass ? 'Probar acceso →' : 'Ver perfil →'}
                </Link>
            </div>
        </article>
    );
}

function ExploreDirectoryContent() {
    const { user, openAuth } = useAuth();
    const [currency, setCurrency] = useFansDisplayCurrency();
    const [loading, setLoading] = useState(true);
    const [creators, setCreators] = useState<ExploreCreator[]>([]);
    const [searchInput, setSearchInput] = useState('');
    const [debouncedQ, setDebouncedQ] = useState('');
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [category, setCategory] = useState<'all' | 'fitness' | 'ai_virtual' | 'photography' | 'glamour'>('all');
    const [kindFilter, setKindFilter] = useState<'all' | 'human' | 'ai'>('all');
    const [laneFilter, setLaneFilter] = useState<'all' | 'sfw' | 'adult_verified'>('all');
    const [onlyVipPass, setOnlyVipPass] = useState(false);
    const [onlyAgenda, setOnlyAgenda] = useState(false);
    const [ageGateOpen, setAgeGateOpen] = useState(false);

    useEffect(() => {
        const t = setTimeout(() => setDebouncedQ(searchInput.trim()), 220);
        return () => clearTimeout(t);
    }, [searchInput]);

    const loadDirectory = useCallback(async () => {
        setLoading(true);
        const qs = new URLSearchParams({
            kind: kindFilter,
            lane: laneFilter,
            ...(category !== 'all' ? { category } : {}),
            ...(debouncedQ ? { q: debouncedQ } : {}),
            ...(onlyVipPass ? { vip: '1' } : {}),
            ...(onlyAgenda ? { agenda: '1' } : {}),
        });
        const res = await fansFetch<{ creators?: ExploreCreator[] }>(`/api/fans/explore?${qs.toString()}`);
        if (res.ok) {
            setCreators(res.creators ?? []);
        }
        setLoading(false);
    }, [kindFilter, laneFilter, category, debouncedQ, onlyVipPass, onlyAgenda]);

    useEffect(() => {
        void loadDirectory();
    }, [loadDirectory]);

    async function handleFollowToggle(creatorId: string) {
        if (!user) return openAuth('login');
        const res = await fansFetch<{ following: boolean }>(`/api/fans/follow/${creatorId}`, { method: 'POST' });
        if (res.ok) {
            setCreators((prev) => prev.map((c) => (
                c.id === creatorId
                    ? { ...c, followingByMe: res.following, followersCount: c.followersCount + (res.following ? 1 : -1) }
                    : c
            )));
        }
    }

    const activeFilterCount = (category !== 'all' ? 1 : 0)
        + (kindFilter !== 'all' ? 1 : 0)
        + (laneFilter !== 'all' ? 1 : 0)
        + (onlyVipPass ? 1 : 0)
        + (onlyAgenda ? 1 : 0);

    const featuredCreators = creators.filter((c) => c.isFeatured);
    const regularCreators = creators.filter((c) => !c.isFeatured);

    return (
        <FansShell currency={currency} onCurrencyChange={setCurrency}>
            <div className="mx-auto max-w-4xl px-3 sm:px-0 py-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h1 className="text-xl font-extrabold flex items-center gap-2 tracking-tight">
                            <IconSparkles size={20} style={{ color: 'var(--accent)' }} /> Explorar creadores
                        </h1>
                        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                            Creadores reales verificados, perfiles IA y salas activas sin comisiones ocultas.
                        </p>
                    </div>
                    <Link
                        href="/studio"
                        className="h-9 px-4 rounded-full text-xs font-bold inline-flex items-center shrink-0 transition hover:opacity-90"
                        style={{ background: 'var(--fans-ink)', color: 'var(--fans-ink-contrast)' }}
                    >
                        Crear perfil
                    </Link>
                </div>

                {/* Compact 1-line Search & Expandable Filters */}
                <section
                    className="rounded-2xl border p-2 space-y-2"
                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                >
                    <div className="flex items-center gap-1.5">
                        <div className="relative flex-1 min-w-0">
                            <IconSearch size={15} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--fg-muted)' }} />
                            <input
                                type="search"
                                value={searchInput}
                                onChange={(e) => setSearchInput(e.target.value)}
                                placeholder="Buscar creadores por nombre, @usuario o especialidad..."
                                className="w-full h-9 rounded-xl border border-(--border) bg-(--bg) pl-8 pr-3 text-xs outline-none"
                            />
                        </div>
                        <button
                            type="button"
                            onClick={() => setFiltersOpen((v) => !v)}
                            className="h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition"
                            style={{
                                borderColor: filtersOpen || activeFilterCount > 0 ? 'var(--accent)' : 'var(--border)',
                                background: filtersOpen || activeFilterCount > 0 ? 'var(--accent-subtle)' : 'var(--bg)',
                                color: filtersOpen || activeFilterCount > 0 ? 'var(--accent)' : 'var(--fg-muted)',
                            }}
                            aria-expanded={filtersOpen}
                        >
                            <IconAdjustmentsHorizontal size={15} />
                            <span className="hidden sm:inline">Filtros</span>
                            {activeFilterCount > 0 ? (
                                <span
                                    className="h-4 min-w-[16px] px-1 rounded-full text-[10px] font-bold inline-flex items-center justify-center"
                                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                >
                                    {activeFilterCount}
                                </span>
                            ) : null}
                        </button>
                    </div>

                    {filtersOpen ? (
                        <div className="pt-2 border-t border-(--border) space-y-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                                {([
                                    { id: 'all', label: 'Todos' },
                                    { id: 'fitness', label: 'Fitness & Salud' },
                                    { id: 'ai_virtual', label: 'Modelos & Estudio IA' },
                                    { id: 'photography', label: 'Fotografía' },
                                    { id: 'glamour', label: 'Editorial +18' },
                                ] as const).map((cat) => (
                                    <button
                                        key={cat.id}
                                        type="button"
                                        onClick={() => setCategory(cat.id)}
                                        className="h-7 shrink-0 rounded-full px-3 text-[11px] font-semibold border transition"
                                        style={{
                                            borderColor: category === cat.id ? 'var(--accent)' : 'var(--border)',
                                            background: category === cat.id ? 'var(--accent-subtle)' : 'transparent',
                                            color: category === cat.id ? 'var(--accent)' : 'var(--fg-muted)',
                                        }}
                                    >
                                        {cat.label}
                                    </button>
                                ))}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {([
                                        { id: 'all', label: 'Todos', icon: IconSparkles },
                                        { id: 'human', label: 'Solo Reales', icon: IconUsers },
                                        { id: 'ai', label: 'Perfiles IA', icon: IconRobot },
                                    ] as const).map((f) => {
                                        const Icon = f.icon;
                                        const active = kindFilter === f.id;
                                        return (
                                            <button
                                                key={f.id}
                                                type="button"
                                                onClick={() => setKindFilter(f.id)}
                                                className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold border transition"
                                                style={{
                                                    borderColor: active ? 'var(--accent)' : 'var(--border)',
                                                    background: active ? 'var(--accent-subtle)' : 'transparent',
                                                    color: active ? 'var(--accent)' : 'var(--fg-muted)',
                                                }}
                                            >
                                                <Icon size={13} /> {f.label}
                                            </button>
                                        );
                                    })}

                                    <button
                                        type="button"
                                        onClick={() => setOnlyVipPass((v) => !v)}
                                        className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold border transition"
                                        style={{
                                            borderColor: onlyVipPass ? '#10B981' : 'var(--border)',
                                            background: onlyVipPass ? 'rgba(16,185,129,0.12)' : 'transparent',
                                            color: onlyVipPass ? '#10B981' : 'var(--fg-muted)',
                                        }}
                                    >
                                        <IconGift size={13} /> Acceso exclusivo o prueba
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setOnlyAgenda((v) => !v)}
                                        className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold border transition"
                                        style={{
                                            borderColor: onlyAgenda ? 'var(--accent)' : 'var(--border)',
                                            background: onlyAgenda ? 'var(--accent-subtle)' : 'transparent',
                                            color: onlyAgenda ? 'var(--accent)' : 'var(--fg-muted)',
                                        }}
                                    >
                                        <IconCalendar size={13} /> Sesiones 1 a 1
                                    </button>
                                </div>

                                <div className="flex items-center gap-1">
                                    {([
                                        { id: 'all', label: 'Todo' },
                                        { id: 'sfw', label: 'Todo público' },
                                        { id: 'adult_verified', label: '+18' },
                                    ] as const).map((l) => (
                                        <button
                                            key={l.id}
                                            type="button"
                                            onClick={() => {
                                                if (l.id === 'adult_verified' && !hasConfirmedAge18()) {
                                                    setAgeGateOpen(true);
                                                    return;
                                                }
                                                setLaneFilter(l.id);
                                            }}
                                            className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition"
                                            style={{
                                                background: laneFilter === l.id ? 'var(--fans-adult-subtle)' : 'transparent',
                                                color: laneFilter === l.id ? 'var(--fans-adult)' : 'var(--fg-muted)',
                                            }}
                                        >
                                            {l.id === 'adult_verified' ? <IconFlame size={12} /> : null}
                                            {l.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                    ) : null}
                </section>

                {/* Creator Showcase Sections */}
                {loading ? (
                    <ExploreSkeleton count={4} />
                ) : creators.length === 0 ? (
                    <div className="rounded-3xl border p-8 text-center space-y-2" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                        <div className="text-sm font-bold">No encontramos creadores con esos filtros</div>
                        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                            Prueba limpiar la búsqueda o ampliar las categorías.
                        </p>
                    </div>
                ) : (
                    <div className="space-y-6">
                        {featuredCreators.length > 0 ? (
                            <section className="space-y-3">
                                <div className="flex items-center justify-between gap-2 px-1">
                                    <h2 className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--fg)' }}>
                                        <IconStarFilled size={13} className="text-amber-500" /> Creadores destacados
                                    </h2>
                                    <Link href="/studio?tab=wallet" className="text-xs font-semibold hover:underline" style={{ color: 'var(--accent)' }}>
                                        Destacar mi perfil →
                                    </Link>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {featuredCreators.map((cr) => (
                                        <ExploreCreatorCard
                                            key={cr.id}
                                            cr={cr}
                                            displayCurrency={currency}
                                            onFollowToggle={(id) => void handleFollowToggle(id)}
                                        />
                                    ))}
                                </div>
                            </section>
                        ) : null}

                        {regularCreators.length > 0 ? (
                            <section className="space-y-3">
                                <div className="flex items-center justify-between gap-2 px-1">
                                    <h2 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
                                        {featuredCreators.length > 0 ? 'Más creadores' : 'Creadores en Simple'}
                                    </h2>
                                    {featuredCreators.length === 0 ? (
                                        <Link href="/studio?tab=wallet" className="text-xs font-semibold hover:underline" style={{ color: 'var(--accent)' }}>
                                            Destacar mi perfil →
                                        </Link>
                                    ) : null}
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {regularCreators.map((cr) => (
                                        <ExploreCreatorCard
                                            key={cr.id}
                                            cr={cr}
                                            displayCurrency={currency}
                                            onFollowToggle={(id) => void handleFollowToggle(id)}
                                        />
                                    ))}
                                </div>
                            </section>
                        ) : null}
                    </div>
                )}
            </div>

            <AgeGate18Modal
                open={ageGateOpen}
                onConfirm={() => {
                    setConfirmedAge18();
                    setLaneFilter('adult_verified');
                    setAgeGateOpen(false);
                }}
                onCancel={() => setAgeGateOpen(false)}
            />
        </FansShell>
    );
}

export default function ExplorePage() {
    return (
        <Suspense fallback={<div className="p-8 text-center text-sm">Cargando creadores…</div>}>
            <ExploreDirectoryContent />
        </Suspense>
    );
}
