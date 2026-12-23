'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    IconBuildingStore,
    IconChartBar,
    IconCopy,
    IconDownload,
    IconExternalLink,
    IconLayoutDashboard,
    IconPencil,
    IconPhotoUp,
    IconLink,
    IconMessage,
    IconPlus,
    IconUsers,
    IconX,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import {
    convertFansAmount,
    fansFetch,
    formatFansMoney,
    useFansDisplayCurrency,
    type FansCurrencyCode,
} from '@/lib/fans-api';
import { FansShell } from '@/components/fans-shell';
import { CreatorAvatar, StudioSkeleton } from '@/components/fans-ui';

type AgencyCreator = {
    id: string;
    handle: string;
    displayName: string;
    avatarUrl: string | null;
    currency: string;
    studioRole: string;
    isLegalOwner: boolean;
    isDelegated: boolean;
    saasPlan: string;
    /** El perfil es de esta agencia y puedes darle acceso a tu equipo. */
    canAssignTeam: boolean;
    billingStatus: string;
    monthNet: number;
    activeSubscribers: number;
    newSubscribersThisMonth: number;
    pendingManualPayments: number;
    unreadCount: number;
};

type AgencyTeamMember = {
    userId: string;
    /** null en accesos antiguos que aún no forman parte del equipo de la agencia. */
    teamId: string | null;
    name: string;
    email: string | null;
    role: string | null;
    splitPct: number;
    assignments: Array<{ membershipId: string; profileId: string; handle: string; displayName: string; role: string; splitPct: number; status: string }>;
};

type AgencyPerformanceRow = {
    userId: string;
    name: string;
    role: string;
    splitPct: number;
    profileId: string;
    handle: string;
    displayName: string;
    currency: string;
    messagesSentCount: number;
    ppvSentCount: number;
    attributedSalesCount: number;
    attributedGrossAmount: number;
    estimatedCommissionAmount: number;
};

type AgencyInfo = { id: string; name: string; logoUrl: string | null; isOwner: boolean };

type AgencyOverview = {
    isAgency: boolean;
    agency: AgencyInfo | null;
    agencyUserId: string;
    agencyName: string;
    creators: AgencyCreator[];
    team: AgencyTeamMember[];
    performance: AgencyPerformanceRow[];
    slots: { used: number; max: number; studioActive: boolean };
};

type AgencySection = 'panel' | 'equipo' | 'rendimiento' | 'creadores';

const ROLE_OPTIONS = [
    { id: 'chatter', label: 'Mensajes', hint: 'Responde a los fans y envía contenido pagado por chat.' },
    { id: 'editor', label: 'Contenido', hint: 'Sube y programa publicaciones.' },
    { id: 'manager', label: 'Manager', hint: 'Coordina todo el perfil, menos cambiar al titular.' },
    { id: 'accounting', label: 'Finanzas', hint: 'Solo ve ventas y pagos.' },
] as const;

const ROLE_ES: Record<string, string> = {
    owner: 'Titular',
    manager: 'Manager',
    chatter: 'Mensajes',
    editor: 'Contenido',
    accounting: 'Finanzas',
};

function resolveSection(raw: string | null): AgencySection {
    if (raw === 'equipo' || raw === 'rendimiento' || raw === 'creadores') return raw;
    return 'panel';
}

function toCurrency(code: string): FansCurrencyCode {
    return (['USD', 'CLP', 'MXN', 'COP', 'ARS', 'BRL', 'PEN'].includes(code) ? code : 'USD') as FansCurrencyCode;
}

function csvCell(value: string | number): string {
    const text = String(value);
    return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export default function AgencyPage() {
    return (
        <Suspense fallback={null}>
            <AgencyContent />
        </Suspense>
    );
}

function AgencyContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { user, authLoading, openAuth } = useAuth();
    const [currency, setCurrency] = useFansDisplayCurrency();
    const [section, setSection] = useState<AgencySection>(() => resolveSection(searchParams.get('seccion')));
    const [data, setData] = useState<AgencyOverview | null>(null);
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState<string | null>(null);

    const [inviteEmail, setInviteEmail] = useState('');
    const [inviteRole, setInviteRole] = useState<(typeof ROLE_OPTIONS)[number]['id']>('chatter');
    const [inviteSplit, setInviteSplit] = useState('10');
    const [inviteProfiles, setInviteProfiles] = useState<string[]>([]);
    const [inviting, setInviting] = useState(false);
    const [removingKey, setRemovingKey] = useState<string | null>(null);
    const [editingAgency, setEditingAgency] = useState(false);

    const load = useCallback(async () => {
        if (!user) return;
        const res = await fansFetch<AgencyOverview>('/api/fans/studio/agency');
        if (res.ok) setData(res as unknown as AgencyOverview);
        else setNotice(res.error || 'No se pudo cargar tu agencia.');
        setLoading(false);
    }, [user]);

    useEffect(() => {
        if (user) void load();
        else if (!authLoading) setLoading(false);
    }, [user, authLoading, load]);

    function goTo(next: AgencySection) {
        setSection(next);
        router.replace(next === 'panel' ? '/agencia' : `/agencia?seccion=${next}`, { scroll: false });
    }

    const creators = useMemo(() => data?.creators ?? [], [data]);
    const assignableCreators = creators.filter((c) => c.canAssignTeam);
    const teamEligible = assignableCreators.filter((c) => c.saasPlan === 'studio');

    const totals = useMemo(() => {
        return creators.reduce(
            (acc, c) => ({
                monthNet: acc.monthNet + convertFansAmount(c.monthNet, toCurrency(c.currency), currency),
                subs: acc.subs + c.activeSubscribers,
                newSubs: acc.newSubs + c.newSubscribersThisMonth,
                pending: acc.pending + c.pendingManualPayments,
                unread: acc.unread + c.unreadCount,
            }),
            { monthNet: 0, subs: 0, newSubs: 0, pending: 0, unread: 0 },
        );
    }, [creators, currency]);

    const performanceByPerson = useMemo(() => {
        const map = new Map<string, {
            userId: string;
            name: string;
            roles: Set<string>;
            messages: number;
            ppv: number;
            sales: number;
            gross: number;
            commission: number;
            rows: AgencyPerformanceRow[];
        }>();
        for (const row of data?.performance ?? []) {
            const entry = map.get(row.userId) ?? {
                userId: row.userId,
                name: row.name,
                roles: new Set<string>(),
                messages: 0,
                ppv: 0,
                sales: 0,
                gross: 0,
                commission: 0,
                rows: [],
            };
            entry.roles.add(row.role);
            entry.messages += row.messagesSentCount;
            entry.ppv += row.ppvSentCount;
            entry.sales += row.attributedSalesCount;
            entry.gross += convertFansAmount(row.attributedGrossAmount, toCurrency(row.currency), currency);
            entry.commission += convertFansAmount(row.estimatedCommissionAmount, toCurrency(row.currency), currency);
            entry.rows.push(row);
            map.set(row.userId, entry);
        }
        return Array.from(map.values()).sort((a, b) => b.gross - a.gross || b.messages - a.messages);
    }, [data, currency]);

    const monthLabel = new Date().toLocaleDateString('es-CL', { month: 'long' });

    async function handleInvite(e: React.FormEvent) {
        e.preventDefault();
        const email = inviteEmail.trim();
        if (!email) return;
        setInviting(true);
        const res = await fansFetch<{ message?: string }>('/api/fans/studio/agency/team', {
            method: 'POST',
            body: JSON.stringify({ email, role: inviteRole, splitPct: Number(inviteSplit) || 0, profileIds: inviteProfiles }),
        });
        setInviting(false);
        setNotice(res.ok ? (res.message || 'Listo.') : (res.error || 'No se pudo sumar a la persona.'));
        if (res.ok) {
            setInviteEmail('');
            setInviteProfiles([]);
            void load();
        }
    }

    async function removeAssignment(profileId: string, membershipId: string) {
        setRemovingKey(membershipId);
        const res = await fansFetch(`/api/fans/studio/profiles/${profileId}/agency/members/${membershipId}`, { method: 'DELETE' });
        setRemovingKey(null);
        if (!res.ok) setNotice(res.error || 'No se pudo quitar el acceso.');
        void load();
    }

    async function removeFromAll(member: AgencyTeamMember) {
        setRemovingKey(member.userId);
        if (member.teamId) {
            const res = await fansFetch<{ message?: string }>(`/api/fans/studio/agency/team/${member.teamId}`, { method: 'DELETE' });
            setRemovingKey(null);
            setNotice(res.ok ? `${member.name} ya no es parte de tu equipo.` : (res.error || 'No se pudo quitar a la persona.'));
            void load();
            return;
        }
        const failures: string[] = [];
        for (const a of member.assignments) {
            const res = await fansFetch(`/api/fans/studio/profiles/${a.profileId}/agency/members/${a.membershipId}`, { method: 'DELETE' });
            if (!res.ok) failures.push(`@${a.handle}: ${res.error || 'no se pudo quitar'}`);
        }
        setRemovingKey(null);
        setNotice(failures.length === 0 ? `${member.name} ya no tiene acceso a tus creadores.` : failures.join(' · '));
        void load();
    }

    function downloadCsv() {
        const header = ['Persona', 'Rol', 'Creador', 'Mensajes enviados', 'Contenido pagado enviado', 'Ventas', 'Vendido', 'Comisión %', 'Comisión', 'Moneda'];
        const lines = (data?.performance ?? []).map((r) => [
            r.name,
            ROLE_ES[r.role] ?? r.role,
            `@${r.handle}`,
            r.messagesSentCount,
            r.ppvSentCount,
            r.attributedSalesCount,
            r.attributedGrossAmount,
            r.splitPct,
            r.estimatedCommissionAmount,
            r.currency,
        ].map(csvCell).join(','));
        const BOM = String.fromCharCode(0xfeff);
        const blob = new Blob([BOM + [header.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `rendimiento-equipo-${new Date().toISOString().slice(0, 7)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    }

    const inviteLink = data && typeof window !== 'undefined'
        ? `${window.location.origin}/studio?tab=page&agencia=${data.agency?.id ?? data.agencyUserId}`
        : '';

    const sections: Array<{ id: AgencySection; label: string; icon: typeof IconUsers }> = [
        { id: 'panel', label: 'Panel', icon: IconLayoutDashboard },
        { id: 'equipo', label: 'Equipo', icon: IconUsers },
        { id: 'rendimiento', label: 'Rendimiento', icon: IconChartBar },
        { id: 'creadores', label: 'Sumar creadores', icon: IconPlus },
    ];

    return (
        <FansShell currency={currency} onCurrencyChange={setCurrency}>
            <div className="mx-auto max-w-4xl px-3 sm:px-0 py-4 space-y-5">
                {notice ? (
                    <div
                        className="rounded-2xl border px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-3"
                        style={{ borderColor: 'var(--accent)', background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}
                    >
                        <span>{notice}</span>
                        <button type="button" onClick={() => setNotice(null)} aria-label="Cerrar aviso">
                            <IconX size={14} />
                        </button>
                    </div>
                ) : null}

                {!authLoading && !user ? (
                    <div className="rounded-(--radius-card) border p-8 text-center space-y-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                        <h1 className="text-xl font-bold">Gestiona a tus creadores desde un solo lugar</h1>
                        <p className="text-xs max-w-md mx-auto leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                            Inicia sesión para ver los números de cada creador, armar tu equipo y medir quién vende más.
                        </p>
                        <button
                            type="button"
                            onClick={() => openAuth('login')}
                            className="h-10 rounded-(--radius-button) px-6 text-xs font-semibold"
                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                        >
                            Iniciar sesión
                        </button>
                    </div>
                ) : loading || !data ? (
                    <StudioSkeleton />
                ) : (
                    <>
                        <div className="flex flex-wrap items-end justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                                <AgencyLogo name={data.agencyName} logoUrl={data.agency?.logoUrl ?? null} size={52} />
                                <div className="min-w-0">
                                    <div className="text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--accent-ink)' }}>Agencia</div>
                                    <div className="flex items-center gap-1.5 min-w-0">
                                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight truncate">{data.agencyName || 'Tu agencia'}</h1>
                                        {data.agency?.isOwner ? (
                                            <button
                                                type="button"
                                                onClick={() => setEditingAgency((v) => !v)}
                                                className="h-7 w-7 rounded-full inline-flex items-center justify-center shrink-0 hover:bg-(--bg-subtle)"
                                                aria-label="Editar nombre y logo de la agencia"
                                                title="Editar nombre y logo"
                                            >
                                                <IconPencil size={14} />
                                            </button>
                                        ) : null}
                                    </div>
                                    <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                                        {creators.length === 1 ? '1 creador' : `${creators.length} creadores`} · {data.team.length === 1 ? '1 persona en el equipo' : `${data.team.length} personas en el equipo`}
                                    </p>
                                </div>
                            </div>
                            <Link
                                href="/cuenta?tab=plan"
                                className="h-9 rounded-(--radius-button) border px-3.5 text-xs font-semibold inline-flex items-center"
                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                            >
                                Plan y cupos ({data.slots.used}/{data.slots.max})
                            </Link>
                        </div>

                        {editingAgency && data.agency?.isOwner ? (
                            <AgencyIdentityForm
                                agency={data.agency}
                                onDone={(msg) => {
                                    setNotice(msg);
                                    setEditingAgency(false);
                                    void load();
                                }}
                                onError={setNotice}
                                onCancel={() => setEditingAgency(false)}
                            />
                        ) : null}

                        {!data.isAgency ? (
                            <div className="rounded-(--radius-card) border p-5 space-y-3" style={{ borderColor: 'var(--accent)', background: 'var(--accent-subtle)' }}>
                                <div className="flex items-center gap-2 text-sm font-bold">
                                    <IconBuildingStore size={18} style={{ color: 'var(--accent-ink)' }} /> ¿Manejas a varios creadores?
                                </div>
                                <p className="text-xs leading-relaxed max-w-xl" style={{ color: 'var(--fg-muted)' }}>
                                    Con el plan Estudio (US$79/mes) manejas hasta 5 perfiles, sumas a tu equipo (mensajes, contenido, finanzas) y ves
                                    cuánto vende cada persona. Los creadores también pueden darte acceso a su perfil con tu link.
                                </p>
                                <Link
                                    href="/cuenta?tab=plan"
                                    className="h-9 rounded-(--radius-button) px-4 text-xs font-semibold inline-flex items-center"
                                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                >
                                    Ver plan Estudio →
                                </Link>
                            </div>
                        ) : null}

                        <div role="tablist" aria-label="Secciones de la agencia" className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-2xl border p-1" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                            {sections.map((s) => {
                                const Icon = s.icon;
                                const active = section === s.id;
                                return (
                                    <button
                                        key={s.id}
                                        type="button"
                                        role="tab"
                                        aria-selected={active}
                                        onClick={() => goTo(s.id)}
                                        className="h-9 shrink-0 sm:flex-1 rounded-(--radius-button) text-[11px] sm:text-xs font-semibold px-3 whitespace-nowrap inline-flex items-center justify-center gap-1.5"
                                        style={{
                                            background: active ? 'var(--accent-subtle)' : 'transparent',
                                            color: active ? 'var(--accent-ink)' : 'var(--fg-muted)',
                                        }}
                                    >
                                        <Icon size={14} /> {s.label}
                                    </button>
                                );
                            })}
                        </div>

                        <div key={section} className="fans-fade-in space-y-4">
                            {section === 'panel' ? (
                                <>
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                        <div className="col-span-2 sm:col-span-1 rounded-2xl border p-3.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                            <div className="text-[11px] font-semibold" style={{ color: 'var(--fg-muted)' }}>Ingresos de {monthLabel}</div>
                                            <div className="text-xl font-bold">{formatFansMoney(totals.monthNet, currency)}</div>
                                        </div>
                                        <div className="rounded-2xl border p-3.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                            <div className="text-[11px] font-semibold" style={{ color: 'var(--fg-muted)' }}>Suscriptores</div>
                                            <div className="text-xl font-bold">{totals.subs}</div>
                                            {totals.newSubs > 0 ? <div className="text-[11px] text-emerald-500 font-semibold">+{totals.newSubs} este mes</div> : null}
                                        </div>
                                        <div className="rounded-2xl border p-3.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                            <div className="text-[11px] font-semibold" style={{ color: 'var(--fg-muted)' }}>Mensajes sin leer</div>
                                            <div className="text-xl font-bold">{totals.unread}</div>
                                        </div>
                                        <div className="rounded-2xl border p-3.5" style={{ borderColor: totals.pending > 0 ? 'rgba(245,158,11,0.5)' : 'var(--border)', background: 'var(--surface)' }}>
                                            <div className="text-[11px] font-semibold" style={{ color: 'var(--fg-muted)' }}>Pagos por confirmar</div>
                                            <div className="text-xl font-bold">{totals.pending}</div>
                                        </div>
                                    </div>

                                    {creators.length === 0 ? (
                                        <div className="rounded-(--radius-card) border p-6 text-center space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                            <div className="text-sm font-bold">Todavía no gestionas creadores</div>
                                            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Crea un perfil o comparte tu link para que un creador te dé acceso.</p>
                                            <button
                                                type="button"
                                                onClick={() => goTo('creadores')}
                                                className="h-9 rounded-(--radius-button) px-4 text-xs font-semibold"
                                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                            >
                                                Sumar creadores
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            {creators.map((cr) => (
                                                <div key={cr.id} className="rounded-(--radius-card) border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div className="flex items-center gap-2.5 min-w-0">
                                                            <CreatorAvatar src={cr.avatarUrl} name={cr.displayName} size="md" />
                                                            <div className="min-w-0">
                                                                <div className="text-sm font-bold truncate">{cr.displayName}</div>
                                                                <div className="text-[11px] truncate" style={{ color: 'var(--fg-muted)' }}>
                                                                    @{cr.handle}{cr.isDelegated ? ' · Te dio acceso' : cr.studioRole === 'manager' ? ' · Eres manager' : ''}
                                                                </div>
                                                            </div>
                                                        </div>
                                                        {cr.billingStatus !== 'active' ? (
                                                            <span className="rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0" style={{ background: 'rgba(245,158,11,0.15)', color: 'rgb(217,119,6)' }}>
                                                                {cr.billingStatus === 'trialing' ? 'En prueba' : cr.billingStatus === 'grace' ? 'Por renovar' : cr.billingStatus === 'pending_verification' ? 'Sin verificar' : 'Pausado'}
                                                            </span>
                                                        ) : null}
                                                    </div>
                                                    <div className="grid grid-cols-2 gap-2 text-xs">
                                                        <div className="rounded-xl p-2.5 bg-(--bg-subtle)">
                                                            <div className="text-[10px] font-semibold" style={{ color: 'var(--fg-muted)' }}>Este mes</div>
                                                            <div className="font-bold">{formatFansMoney(convertFansAmount(cr.monthNet, toCurrency(cr.currency), currency), currency)}</div>
                                                        </div>
                                                        <div className="rounded-xl p-2.5 bg-(--bg-subtle)">
                                                            <div className="text-[10px] font-semibold" style={{ color: 'var(--fg-muted)' }}>Suscriptores</div>
                                                            <div className="font-bold">
                                                                {cr.activeSubscribers}
                                                                {cr.newSubscribersThisMonth > 0 ? <span className="text-[10px] text-emerald-500 font-semibold"> +{cr.newSubscribersThisMonth}</span> : null}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    {cr.unreadCount > 0 || cr.pendingManualPayments > 0 ? (
                                                        <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                                                            {cr.unreadCount > 0 ? (
                                                                <span className="rounded-full px-2 py-0.5" style={{ background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}>
                                                                    {cr.unreadCount} sin leer
                                                                </span>
                                                            ) : null}
                                                            {cr.pendingManualPayments > 0 ? (
                                                                <span className="rounded-full px-2 py-0.5" style={{ background: 'rgba(245,158,11,0.15)', color: 'rgb(217,119,6)' }}>
                                                                    {cr.pendingManualPayments} pago{cr.pendingManualPayments === 1 ? '' : 's'} por confirmar
                                                                </span>
                                                            ) : null}
                                                        </div>
                                                    ) : null}
                                                    <div className="flex gap-2">
                                                        <Link
                                                            href={`/studio?profileId=${cr.id}`}
                                                            className="flex-1 h-9 rounded-full text-xs font-bold inline-flex items-center justify-center"
                                                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                                        >
                                                            Abrir Estudio
                                                        </Link>
                                                        <Link
                                                            href={`/mensajes?creatorId=${cr.id}`}
                                                            className="h-9 w-9 rounded-full border inline-flex items-center justify-center"
                                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                            aria-label={`Mensajes de ${cr.displayName}`}
                                                            title="Mensajes"
                                                        >
                                                            <IconMessage size={15} />
                                                        </Link>
                                                        <Link
                                                            href={`/creador/${cr.handle}`}
                                                            className="h-9 w-9 rounded-full border inline-flex items-center justify-center"
                                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                            aria-label={`Ver perfil de ${cr.displayName}`}
                                                            title="Ver perfil"
                                                        >
                                                            <IconExternalLink size={15} />
                                                        </Link>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </>
                            ) : null}

                            {section === 'equipo' ? (
                                <>
                                    <form onSubmit={handleInvite} className="rounded-(--radius-card) border p-4 sm:p-5 space-y-3.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                        <div>
                                            <h2 className="text-sm font-bold">Sumar a alguien al equipo</h2>
                                            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                                                La sumas una sola vez: eliges qué hace, su comisión y con qué creadores trabaja. Necesita una cuenta en Simple.
                                            </p>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
                                            <input
                                                type="email"
                                                required
                                                value={inviteEmail}
                                                onChange={(e) => setInviteEmail(e.target.value)}
                                                placeholder="correo@persona.com"
                                                className="h-10 rounded-(--radius-button) border px-3 text-xs"
                                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                            />
                                            <label className="h-10 rounded-(--radius-button) border px-3 text-xs inline-flex items-center gap-2" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                                <span style={{ color: 'var(--fg-muted)' }}>Comisión</span>
                                                <input
                                                    type="number"
                                                    min={0}
                                                    max={50}
                                                    value={inviteSplit}
                                                    onChange={(e) => setInviteSplit(e.target.value)}
                                                    className="w-12 bg-transparent text-center font-bold outline-none"
                                                    aria-label="Comisión sobre lo que venda"
                                                />
                                                <span className="font-bold">%</span>
                                            </label>
                                        </div>
                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="radiogroup" aria-label="Qué hace en el equipo">
                                            {ROLE_OPTIONS.map((r) => {
                                                const active = inviteRole === r.id;
                                                return (
                                                    <button
                                                        key={r.id}
                                                        type="button"
                                                        role="radio"
                                                        aria-checked={active}
                                                        onClick={() => setInviteRole(r.id)}
                                                        disabled={r.id === 'manager' && !data.agency?.isOwner}
                                                        className="rounded-2xl border p-2.5 text-left space-y-0.5 transition disabled:opacity-40"
                                                        style={{
                                                            borderColor: active ? 'var(--accent)' : 'var(--border)',
                                                            background: active ? 'var(--accent-subtle)' : 'var(--bg)',
                                                        }}
                                                    >
                                                        <div className="text-xs font-bold" style={{ color: active ? 'var(--accent-ink)' : 'var(--fg)' }}>{r.label}</div>
                                                        <div className="text-[10px] leading-snug" style={{ color: 'var(--fg-muted)' }}>{r.hint}</div>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                        <div className="space-y-1.5">
                                            <div className="text-[11px] font-bold" style={{ color: 'var(--fg-muted)' }}>Creadores</div>
                                            {teamEligible.length === 0 ? (
                                                <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                                                    Para sumar equipo, el creador debe tener el plan Estudio.{' '}
                                                    <Link href="/cuenta?tab=plan" className="font-bold underline" style={{ color: 'var(--accent-ink)' }}>Ver planes</Link>
                                                </p>
                                            ) : (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {assignableCreators.map((cr) => {
                                                        const eligible = cr.saasPlan === 'studio';
                                                        const checked = inviteProfiles.includes(cr.id);
                                                        return (
                                                            <button
                                                                key={cr.id}
                                                                type="button"
                                                                disabled={!eligible}
                                                                aria-pressed={checked}
                                                                onClick={() => setInviteProfiles((prev) => (prev.includes(cr.id) ? prev.filter((id) => id !== cr.id) : [...prev, cr.id]))}
                                                                title={eligible ? undefined : 'Este creador no tiene plan Estudio'}
                                                                className="h-8 rounded-(--radius-button) border px-3 text-[11px] font-semibold disabled:opacity-40"
                                                                style={{
                                                                    borderColor: checked ? 'var(--accent)' : 'var(--border)',
                                                                    background: checked ? 'var(--accent)' : 'var(--bg)',
                                                                    color: checked ? 'var(--accent-contrast)' : 'var(--fg)',
                                                                }}
                                                            >
                                                                @{cr.handle}
                                                            </button>
                                                        );
                                                    })}
                                                    {teamEligible.length > 1 ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => setInviteProfiles(inviteProfiles.length === teamEligible.length ? [] : teamEligible.map((c) => c.id))}
                                                            className="h-8 rounded-(--radius-button) px-3 text-[11px] font-semibold underline"
                                                            style={{ color: 'var(--accent-ink)' }}
                                                        >
                                                            {inviteProfiles.length === teamEligible.length ? 'Quitar todos' : 'Todos'}
                                                        </button>
                                                    ) : null}
                                                </div>
                                            )}
                                        </div>
                                        <button
                                            type="submit"
                                            disabled={inviting || !inviteEmail.trim()}
                                            className="h-10 rounded-(--radius-button) px-5 text-xs font-semibold disabled:opacity-50"
                                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                        >
                                            {inviting ? 'Sumando…' : 'Sumar al equipo'}
                                        </button>
                                    </form>

                                    <div className="rounded-(--radius-card) border p-4 sm:p-5 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                        <h2 className="text-sm font-bold">Tu equipo ({data.team.length})</h2>
                                        {data.team.length === 0 ? (
                                            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Aún no sumas a nadie. Cuando lo hagas, aparecerán aquí con los creadores que manejan.</p>
                                        ) : (
                                            <div className="space-y-2">
                                                {data.team.map((m) => m.teamId ? (
                                                    <TeamMemberCard
                                                        key={m.userId}
                                                        member={m}
                                                        creators={assignableCreators}
                                                        canEditManagers={Boolean(data.agency?.isOwner)}
                                                        removing={removingKey === m.userId}
                                                        onRemove={() => void removeFromAll(m)}
                                                        onSaved={(msg) => {
                                                            setNotice(msg);
                                                            void load();
                                                        }}
                                                        onError={setNotice}
                                                    />
                                                ) : (
                                                    <div key={m.userId} className="rounded-2xl p-3 space-y-2 bg-(--bg-subtle)">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <div className="min-w-0">
                                                                <div className="text-xs font-bold truncate">{m.name}</div>
                                                                {m.email && m.email !== m.name ? (
                                                                    <div className="text-[11px] truncate" style={{ color: 'var(--fg-muted)' }}>{m.email}</div>
                                                                ) : null}
                                                            </div>
                                                            <button
                                                                type="button"
                                                                disabled={removingKey === m.userId}
                                                                onClick={() => void removeFromAll(m)}
                                                                className="h-8 rounded-(--radius-button) border px-3 text-[11px] font-semibold text-rose-500 shrink-0 disabled:opacity-50"
                                                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                            >
                                                                Quitar del equipo
                                                            </button>
                                                        </div>
                                                        <div className="flex flex-wrap gap-1.5">
                                                            {m.assignments.map((a) => (
                                                                <span key={a.membershipId} className="inline-flex items-center gap-1 rounded-full border pl-2.5 pr-1 py-0.5 text-[11px]" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                                                                    <strong>@{a.handle}</strong> · {ROLE_ES[a.role] ?? a.role}{a.splitPct > 0 ? ` · ${a.splitPct}%` : ''}
                                                                    <button
                                                                        type="button"
                                                                        disabled={removingKey === a.membershipId}
                                                                        onClick={() => void removeAssignment(a.profileId, a.membershipId)}
                                                                        className="h-5 w-5 rounded-full inline-flex items-center justify-center hover:bg-(--bg-subtle) disabled:opacity-50"
                                                                        aria-label={`Quitar acceso a @${a.handle}`}
                                                                    >
                                                                        <IconX size={11} />
                                                                    </button>
                                                                </span>
                                                            ))}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </>
                            ) : null}

                            {section === 'rendimiento' ? (
                                <div className="rounded-(--radius-card) border p-4 sm:p-5 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <h2 className="text-sm font-bold">Quién vende más</h2>
                                            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Ventas hechas por mensaje y la comisión que le toca a cada persona, sumando todos tus creadores.</p>
                                        </div>
                                        <button
                                            type="button"
                                            disabled={(data.performance ?? []).length === 0}
                                            onClick={downloadCsv}
                                            className="h-9 rounded-(--radius-button) border px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                        >
                                            <IconDownload size={14} /> Descargar (CSV)
                                        </button>
                                    </div>
                                    {performanceByPerson.length === 0 ? (
                                        <p className="text-xs py-4 text-center" style={{ color: 'var(--fg-muted)' }}>
                                            Todavía no hay mensajes ni ventas del equipo para mostrar.
                                        </p>
                                    ) : (
                                        <div className="space-y-2">
                                            {performanceByPerson.map((p, index) => (
                                                <details key={p.userId} className="group rounded-2xl bg-(--bg-subtle)">
                                                    <summary className="list-none cursor-pointer p-3 flex items-center justify-between gap-3">
                                                        <div className="flex items-center gap-2.5 min-w-0">
                                                            <span className="h-7 w-7 rounded-full text-[11px] font-extrabold inline-flex items-center justify-center shrink-0" style={{ background: index === 0 ? 'var(--accent)' : 'var(--bg)', color: index === 0 ? 'var(--accent-contrast)' : 'var(--fg-muted)' }}>
                                                                {index + 1}
                                                            </span>
                                                            <div className="min-w-0">
                                                                <div className="text-xs font-bold truncate">{p.name}</div>
                                                                <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                                    {Array.from(p.roles).map((r) => ROLE_ES[r] ?? r).join(', ')} · {p.messages} mensajes · {p.sales} ventas
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <div className="text-right shrink-0">
                                                            <div className="text-sm font-bold">{formatFansMoney(p.gross, currency)}</div>
                                                            {p.commission > 0 ? (
                                                                <div className="text-[11px] font-semibold text-emerald-500">Comisión {formatFansMoney(p.commission, currency)}</div>
                                                            ) : null}
                                                        </div>
                                                    </summary>
                                                    <div className="px-3 pb-3 space-y-1">
                                                        {p.rows.map((r) => (
                                                            <div key={`${r.userId}-${r.profileId}`} className="flex items-center justify-between gap-2 text-[11px] rounded-xl px-2.5 py-1.5" style={{ background: 'var(--bg)' }}>
                                                                <span className="truncate"><strong>@{r.handle}</strong> · {r.messagesSentCount} mensajes · {r.ppvSentCount} con precio · {r.attributedSalesCount} ventas</span>
                                                                <span className="font-bold shrink-0">{formatFansMoney(r.attributedGrossAmount, toCurrency(r.currency))}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </details>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            ) : null}

                            {section === 'creadores' ? (
                                <>
                                    <div className="rounded-(--radius-card) border p-4 sm:p-5 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                        <div className="flex items-center gap-2 text-sm font-bold">
                                            <IconLink size={16} style={{ color: 'var(--accent-ink)' }} /> Invita a un creador que ya está en SimpleFans
                                        </div>
                                        <ol className="text-xs space-y-1 list-decimal pl-4" style={{ color: 'var(--fg-muted)' }}>
                                            <li>Mándale este link.</li>
                                            <li>Lo abre con su cuenta y toca «Dar acceso».</li>
                                            <li>Su perfil aparece en tu Panel. Su plata sigue llegando a sus cuentas y puede quitarte el acceso cuando quiera.</li>
                                        </ol>
                                        <div className="flex gap-2">
                                            <input
                                                readOnly
                                                value={inviteLink}
                                                onFocus={(e) => e.currentTarget.select()}
                                                className="flex-1 min-w-0 h-10 rounded-(--radius-button) border px-3 text-xs"
                                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                                aria-label="Link de invitación"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    void navigator.clipboard?.writeText(inviteLink);
                                                    setNotice('Link copiado.');
                                                }}
                                                className="h-10 rounded-(--radius-button) px-4 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                            >
                                                <IconCopy size={14} /> Copiar
                                            </button>
                                        </div>
                                    </div>

                                    <div className="rounded-(--radius-card) border p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                        <div className="space-y-0.5">
                                            <div className="text-sm font-bold">Crear un perfil nuevo</div>
                                            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                                                Usas {data.slots.used} de {data.slots.max} perfiles de tu plan.
                                            </p>
                                        </div>
                                        {data.slots.used < data.slots.max ? (
                                            <Link
                                                href="/studio?nuevo=1"
                                                className="h-9 rounded-(--radius-button) px-4 text-xs font-semibold inline-flex items-center gap-1"
                                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                            >
                                                <IconPlus size={14} /> Crear perfil
                                            </Link>
                                        ) : (
                                            <Link
                                                href="/cuenta?tab=plan"
                                                className="h-9 rounded-(--radius-button) border px-4 text-xs font-semibold inline-flex items-center"
                                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                            >
                                                Sumar cupos →
                                            </Link>
                                        )}
                                    </div>
                                </>
                            ) : null}
                        </div>
                    </>
                )}
            </div>
        </FansShell>
    );
}

function AgencyLogo({ name, logoUrl, size }: { name: string; logoUrl: string | null; size: number }) {
    const initials = (name || 'A')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() ?? '')
        .join('');
    return logoUrl ? (
        <img
            src={logoUrl}
            alt={`Logo de ${name}`}
            width={size}
            height={size}
            className="rounded-2xl object-cover shrink-0 border"
            style={{ width: size, height: size, borderColor: 'var(--border)' }}
        />
    ) : (
        <span
            className="rounded-2xl inline-flex items-center justify-center font-bold shrink-0"
            style={{ width: size, height: size, background: 'var(--accent-subtle)', color: 'var(--accent-ink)', fontSize: size * 0.36 }}
            aria-hidden
        >
            {initials}
        </span>
    );
}

function AgencyIdentityForm({
    agency,
    onDone,
    onError,
    onCancel,
}: {
    agency: AgencyInfo;
    onDone: (msg: string) => void;
    onError: (msg: string) => void;
    onCancel: () => void;
}) {
    const [name, setName] = useState(agency.name);
    const [saving, setSaving] = useState(false);
    const fileRef = useRef<HTMLInputElement>(null);

    async function saveName(e: React.FormEvent) {
        e.preventDefault();
        if (name.trim() === agency.name) return onCancel();
        setSaving(true);
        const res = await fansFetch<{ message?: string }>('/api/fans/studio/agency', { method: 'PATCH', body: JSON.stringify({ name }) });
        setSaving(false);
        if (res.ok) onDone(res.message || 'Agencia actualizada.');
        else onError(res.error || 'No se pudo guardar el nombre.');
    }

    async function uploadLogo(file: File) {
        if (!file.type.startsWith('image/')) return onError('El logo debe ser una imagen.');
        setSaving(true);
        const fd = new FormData();
        fd.append('file', file, file.name || 'logo.jpg');
        const res = await fetch('/api/fans/studio/agency/logo', { method: 'POST', credentials: 'include', body: fd });
        const json = await res.json().catch(() => null) as { ok?: boolean; message?: string; error?: string } | null;
        setSaving(false);
        if (res.ok && json?.ok) onDone(json.message || 'Logo actualizado.');
        else onError(json?.error || 'No se pudo subir el logo.');
    }

    async function removeLogo() {
        setSaving(true);
        const res = await fansFetch('/api/fans/studio/agency', { method: 'PATCH', body: JSON.stringify({ logoUrl: null }) });
        setSaving(false);
        if (res.ok) onDone('Logo quitado.');
        else onError(res.error || 'No se pudo quitar el logo.');
    }

    return (
        <form onSubmit={saveName} className="rounded-(--radius-card) border p-4 sm:p-5 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
            <div>
                <h2 className="text-sm font-bold">Tu agencia</h2>
                <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Así te ven los creadores cuando les mandas tu link y en su perfil mientras los gestionas.</p>
            </div>
            <div className="flex items-center gap-3">
                <AgencyLogo name={name} logoUrl={agency.logoUrl} size={56} />
                <div className="flex flex-wrap gap-2">
                    <button
                        type="button"
                        disabled={saving}
                        onClick={() => fileRef.current?.click()}
                        className="h-9 rounded-(--radius-button) border px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                        style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                    >
                        <IconPhotoUp size={14} /> {agency.logoUrl ? 'Cambiar logo' : 'Subir logo'}
                    </button>
                    {agency.logoUrl ? (
                        <button type="button" disabled={saving} onClick={() => void removeLogo()} className="h-9 rounded-(--radius-button) px-3 text-xs font-semibold text-rose-500 disabled:opacity-50">
                            Quitar
                        </button>
                    ) : null}
                </div>
                <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) void uploadLogo(file);
                    }}
                />
            </div>
            <label className="block space-y-1">
                <span className="text-[11px] font-bold" style={{ color: 'var(--fg-muted)' }}>Nombre de la agencia</span>
                <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={80}
                    required
                    minLength={2}
                    className="w-full h-10 rounded-(--radius-button) border px-3 text-xs"
                    style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                />
            </label>
            <div className="flex gap-2">
                <button
                    type="submit"
                    disabled={saving || name.trim().length < 2}
                    className="h-9 rounded-(--radius-button) px-4 text-xs font-semibold disabled:opacity-50"
                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                >
                    Guardar
                </button>
                <button type="button" onClick={onCancel} className="h-9 rounded-(--radius-button) border px-4 text-xs font-semibold" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                    Cancelar
                </button>
            </div>
        </form>
    );
}

function TeamMemberCard({
    member,
    creators,
    canEditManagers,
    removing,
    onRemove,
    onSaved,
    onError,
}: {
    member: AgencyTeamMember;
    creators: AgencyCreator[];
    canEditManagers: boolean;
    removing: boolean;
    onRemove: () => void;
    onSaved: (msg: string) => void;
    onError: (msg: string) => void;
}) {
    const initialRole = member.role ?? 'chatter';
    const initialProfiles = useMemo(() => member.assignments.map((a) => a.profileId).sort(), [member.assignments]);
    const [role, setRole] = useState(initialRole);
    const [split, setSplit] = useState(String(member.splitPct ?? 0));
    const [profiles, setProfiles] = useState<string[]>(initialProfiles);
    const [saving, setSaving] = useState(false);
    const locked = initialRole === 'manager' && !canEditManagers;

    const dirty = role !== initialRole
        || (Number(split) || 0) !== (member.splitPct ?? 0)
        || [...profiles].sort().join(',') !== initialProfiles.join(',');

    async function save() {
        setSaving(true);
        const res = await fansFetch<{ message?: string }>(`/api/fans/studio/agency/team/${member.teamId}`, {
            method: 'PATCH',
            body: JSON.stringify({ role, splitPct: Number(split) || 0, profileIds: profiles }),
        });
        setSaving(false);
        if (res.ok) onSaved(res.message || 'Cambios guardados.');
        else onError(res.error || 'No se pudieron guardar los cambios.');
    }

    return (
        <div className="rounded-2xl p-3 space-y-2.5 bg-(--bg-subtle)">
            <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{member.name}</div>
                    {member.email && member.email !== member.name ? (
                        <div className="text-[11px] truncate" style={{ color: 'var(--fg-muted)' }}>{member.email}</div>
                    ) : null}
                </div>
                <button
                    type="button"
                    disabled={removing || locked}
                    onClick={onRemove}
                    className="h-8 rounded-(--radius-button) border px-3 text-[11px] font-semibold text-rose-500 shrink-0 disabled:opacity-50"
                    style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                >
                    Quitar del equipo
                </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <select
                    value={role}
                    disabled={locked}
                    onChange={(e) => setRole(e.target.value)}
                    className="h-8 rounded-(--radius-button) border px-2.5 text-[11px] font-semibold"
                    style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                    aria-label={`Qué hace ${member.name}`}
                >
                    {ROLE_OPTIONS.map((r) => (
                        <option key={r.id} value={r.id} disabled={r.id === 'manager' && !canEditManagers}>{r.label}</option>
                    ))}
                </select>
                <label className="h-8 rounded-(--radius-button) border px-2.5 text-[11px] inline-flex items-center gap-1" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                    <span style={{ color: 'var(--fg-muted)' }}>Comisión</span>
                    <input
                        type="number"
                        min={0}
                        max={50}
                        value={split}
                        disabled={locked}
                        onChange={(e) => setSplit(e.target.value)}
                        className="w-9 bg-transparent text-center font-bold outline-none"
                        aria-label={`Comisión de ${member.name}`}
                    />
                    <span className="font-bold">%</span>
                </label>
            </div>
            <div className="flex flex-wrap gap-1.5" aria-label={`Creadores de ${member.name}`}>
                {creators.length === 0 ? (
                    <span className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>Sin creadores disponibles.</span>
                ) : creators.map((cr) => {
                    const checked = profiles.includes(cr.id);
                    const eligible = cr.saasPlan === 'studio' || checked;
                    return (
                        <button
                            key={cr.id}
                            type="button"
                            disabled={locked || !eligible}
                            aria-pressed={checked}
                            title={eligible ? undefined : 'Este creador no tiene plan Estudio'}
                            onClick={() => setProfiles((prev) => (prev.includes(cr.id) ? prev.filter((id) => id !== cr.id) : [...prev, cr.id]))}
                            className="h-7 rounded-full border px-2.5 text-[11px] font-bold disabled:opacity-40"
                            style={{
                                borderColor: checked ? 'var(--accent)' : 'var(--border)',
                                background: checked ? 'var(--accent)' : 'var(--bg)',
                                color: checked ? 'var(--accent-contrast)' : 'var(--fg)',
                            }}
                        >
                            @{cr.handle}
                        </button>
                    );
                })}
            </div>
            {dirty ? (
                <div className="flex gap-2">
                    <button
                        type="button"
                        disabled={saving}
                        onClick={() => void save()}
                        className="h-8 rounded-(--radius-button) px-3.5 text-[11px] font-semibold disabled:opacity-50"
                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    >
                        {saving ? 'Guardando…' : 'Guardar cambios'}
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setRole(initialRole);
                            setSplit(String(member.splitPct ?? 0));
                            setProfiles(initialProfiles);
                        }}
                        className="h-8 rounded-(--radius-button) px-3 text-[11px] font-semibold"
                        style={{ color: 'var(--fg-muted)' }}
                    >
                        Deshacer
                    </button>
                </div>
            ) : null}
        </div>
    );
}
