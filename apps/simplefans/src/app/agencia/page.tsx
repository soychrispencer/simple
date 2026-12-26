'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { SimpleMenu, SimpleTabs } from '@simple/ui/layout';
import { PanelTitleActions, PanelButton, PanelField, PanelScrollModal, usePanelConfirm } from '@simple/ui/panel';
import { useAuth } from '@simple/auth';
import {
    convertFansAmount,
    fansFetch,
    formatFansMoney,
    useFansDisplayCurrency,
    type FansCurrencyCode,
} from '@/lib/fans-api';
import { FansShell } from '@/components/fans-shell';
import { CreatorAvatar, GuestAccessCard, StudioSkeleton } from '@/components/fans-ui';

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
    { id: 'chatter', label: 'Mensajes', hint: 'Responde a los fans y vende por mensajes.' },
    { id: 'editor', label: 'Contenido', hint: 'Sube y programa publicaciones.' },
    { id: 'manager', label: 'Encargado', hint: 'Coordina toda la página.' },
    { id: 'accounting', label: 'Pagos', hint: 'Solo ve ventas y pagos.' },
] as const;
type AgencyRole = (typeof ROLE_OPTIONS)[number]['id'];

const SECTIONS = [
    { id: 'panel', label: 'Creadores' },
    { id: 'equipo', label: 'Equipo' },
    { id: 'rendimiento', label: 'Ventas' },
    { id: 'creadores', label: 'Sumar' },
] as const;

const BILLING_ES: Record<string, string> = { trialing: 'en prueba', grace: 'plan por renovar', pending_verification: 'falta verificar su identidad', paused: 'en pausa' };

const ROLE_ES: Record<string, string> = { owner: 'Dueño', ...Object.fromEntries(ROLE_OPTIONS.map(({ id, label }) => [id, label])) };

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
    const { confirm } = usePanelConfirm();
    const searchParams = useSearchParams();
    const { user, authLoading, openAuth } = useAuth();
    const [currency, setCurrency] = useFansDisplayCurrency();
    const [section, setSection] = useState<AgencySection>(() => resolveSection(searchParams.get('seccion')));
    const [data, setData] = useState<AgencyOverview | null>(null);
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState<string | null>(null);

    const [inviteEmail, setInviteEmail] = useState('');
    const [inviteRole, setInviteRole] = useState<AgencyRole>('chatter');
    const [inviteSplit, setInviteSplit] = useState('10');
    const [inviteProfiles, setInviteProfiles] = useState<string[]>([]);
    const [inviting, setInviting] = useState(false);
    const [removingKey, setRemovingKey] = useState<string | null>(null);
    const [editingAgency, setEditingAgency] = useState(false);

    const load = useCallback(async () => {
        if (!user) return;
        const res = await fansFetch<AgencyOverview>('/api/fans/studio/agency');
        if (res.ok) setData(res as unknown as AgencyOverview);
        else setNotice(res.error || 'No pudimos cargar tu agencia.');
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
        if (!await confirm({ title: `¿Quitar a ${member.name}?`, message: 'Dejará de tener acceso a tus creadores.', confirmLabel: 'Quitar', tone: 'danger' })) return;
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
        setNotice(failures.length === 0 ? `${member.name} ya no tiene acceso a tus creadores.` : failures.join(', '));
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

    if (!authLoading && !user) {
        return (
            <FansShell currency={currency} onCurrencyChange={setCurrency}>
                <div className="container-app py-4 lg:pt-0 lg:pb-8"><GuestAccessCard title="Todos tus creadores en un solo lugar" description="Entra para ver cómo le va a cada uno y repartir el trabajo con tu equipo." onCtaClick={() => openAuth('login')} /></div>
            </FansShell>
        );
    }

    return (
        <FansShell currency={currency} onCurrencyChange={setCurrency}>
            <div className="container-app simple-enter grid grid-cols-[minmax(0,1fr)] gap-6 py-4 lg:gap-8 lg:pt-0 lg:pb-8">
                {notice ? <div className="simple-notice" role="status"><span>{notice}</span><button type="button" className="simple-link" onClick={() => setNotice(null)}>Cerrar</button></div> : null}
                {loading ? <StudioSkeleton /> : !data ? <button type="button" className="simple-chip simple-chip--ink justify-self-start" onClick={() => { setLoading(true); void load(); }}>Intentar de nuevo</button> : (
                    <>
                        <header className="panel-title-row flex flex-wrap items-center justify-between gap-4 lg:items-start">
                            <div className="flex min-w-0 items-center gap-4">
                                <CreatorAvatar src={data.agency?.logoUrl} name={data.agencyName || 'Agencia'} size="lg" />
                                <h1 className="type-section-title lg:text-[2.75rem]!">{data.agencyName || 'Tu agencia'}</h1>
                            </div>
                            <PanelTitleActions className="flex flex-wrap gap-2">
                                {data.agency?.isOwner ? <button type="button" onClick={() => setEditingAgency(true)} className="simple-chip">Editar</button> : null}
                                <Link href="/cuenta?tab=plan" className="simple-chip">{data.slots.used} de {data.slots.max} {data.slots.max === 1 ? 'página' : 'páginas'}</Link>
                            </PanelTitleActions>
                        </header>

                        {editingAgency && data.agency?.isOwner ? (
                            <AgencyIdentityForm
                                agency={data.agency}
                                onDone={(message) => {
                                    setNotice(message);
                                    setEditingAgency(false);
                                    void load();
                                }}
                                onCancel={() => setEditingAgency(false)}
                            />
                        ) : null}

                        {!data.isAgency ? (
                            <section className="simple-card simple-card--signal grid justify-items-start gap-4 p-5 lg:p-6">
                                <div><h2 className="type-section-title">¿Trabajas con varios creadores?</h2><p className="mt-2 max-w-xl">Con el plan Estudio manejas hasta 5 páginas, sumas a tu equipo y ves cuánto vende cada persona.</p></div>
                                <Link href="/cuenta?tab=plan" className="simple-card__button lg:w-auto lg:px-8">Ver el plan</Link>
                            </section>
                        ) : null}

                        <SimpleTabs label="Partes de la agencia" items={SECTIONS} value={section} onChange={goTo} />

                        {section === 'panel' ? (
                            creators.length === 0 ? (
                                <div className="grid justify-items-start gap-4"><p className="text-(--fg-muted)">Todavía no tienes creadores. Crea una página o invita a alguien.</p><button type="button" onClick={() => goTo('creadores')} className="simple-chip simple-chip--ink">Sumar creadores</button></div>
                            ) : (
                                <>
                                    <section className="simple-card p-5 lg:p-6">
                                        <p className="text-(--fg-muted)">Ventas de {monthLabel}</p>
                                        <p className="mt-1 text-[2.75rem] leading-none font-semibold tracking-tight">{formatFansMoney(totals.monthNet, currency)}</p>
                                        <p className="mt-2 text-(--fg-muted)">{totals.subs} {totals.subs === 1 ? 'suscriptor' : 'suscriptores'}{totals.newSubs > 0 ? `, ${totals.newSubs} ${totals.newSubs === 1 ? 'nuevo' : 'nuevos'} este mes` : ''}</p>
                                    </section>
                                    <ul className="grid gap-4 lg:grid-cols-2">
                                        {creators.map((creator) => {
                                            const pending = [
                                                creator.unreadCount > 0 ? `${creator.unreadCount} sin leer` : null,
                                                creator.pendingManualPayments > 0 ? `${creator.pendingManualPayments} ${creator.pendingManualPayments === 1 ? 'pago' : 'pagos'} por confirmar` : null,
                                                BILLING_ES[creator.billingStatus] ?? null,
                                            ].filter(Boolean).join(', ');
                                            return (
                                                <li key={creator.id} className="simple-card grid content-start gap-4 p-5">
                                                    <div className="flex items-center gap-3">
                                                        <CreatorAvatar src={creator.avatarUrl} name={creator.displayName} />
                                                        <div className="min-w-0 flex-1"><h2 className="truncate font-semibold">{creator.displayName}</h2><p className="truncate text-sm text-(--fg-muted)">@{creator.handle}</p></div>
                                                        <p className="shrink-0 text-right"><span className="block text-lg font-semibold">{formatFansMoney(convertFansAmount(creator.monthNet, toCurrency(creator.currency), currency), currency)}</span><span className="block text-sm text-(--fg-muted)">{creator.activeSubscribers} {creator.activeSubscribers === 1 ? 'suscriptor' : 'suscriptores'}</span></p>
                                                    </div>
                                                    {pending ? <p>{pending}</p> : null}
                                                    <div className="flex flex-wrap gap-2">
                                                        <Link href={`/studio?profileId=${creator.id}`} className="simple-chip simple-chip--ink">Abrir</Link>
                                                        <Link href={`/mensajes?creatorId=${creator.id}`} className="simple-chip simple-chip--soft">Mensajes</Link>
                                                        <Link href={`/creador/${creator.handle}`} className="simple-chip simple-chip--soft">Ver página</Link>
                                                    </div>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </>
                            )
                        ) : null}

                        {section === 'equipo' ? (
                            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-2">
                                <form onSubmit={handleInvite} className="simple-card grid gap-5 p-5 lg:p-6">
                                    <div><h2 className="type-section-title">Suma a alguien</h2><p className="mt-1 text-(--fg-muted)">Necesita tener una cuenta en Simple.</p></div>
                                    {teamEligible.length === 0 ? <p>Para trabajar en equipo, la página necesita el plan Estudio. <Link href="/cuenta?tab=plan" className="simple-link">Ver planes</Link></p> : (
                                        <>
                                            <PanelField label="Su correo"><input type="email" required value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} className="form-input" /></PanelField>
                                            <RoleFields role={inviteRole} split={inviteSplit} canPickManager={Boolean(data.agency?.isOwner)} onRole={setInviteRole} onSplit={setInviteSplit} />
                                            <CreatorPicker creators={assignableCreators} value={inviteProfiles} onChange={setInviteProfiles} />
                                            <button type="submit" disabled={inviting || !inviteEmail.trim()} className="simple-chip simple-chip--ink justify-self-start">{inviting ? 'Sumando…' : 'Sumar'}</button>
                                        </>
                                    )}
                                </form>
                                <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
                                    <h2 className="type-section-title">Tu equipo</h2>
                                    {data.team.length === 0 ? <p className="text-(--fg-muted)">Todavía trabajas por tu cuenta.</p> : data.team.map((member) => member.teamId ? (
                                        <TeamMemberCard
                                            key={member.userId}
                                            member={member}
                                            creators={assignableCreators}
                                            canEditManagers={Boolean(data.agency?.isOwner)}
                                            removing={removingKey === member.userId}
                                            onRemove={() => void removeFromAll(member)}
                                            onSaved={(message) => {
                                                setNotice(message);
                                                void load();
                                            }}
                                            onError={setNotice}
                                        />
                                    ) : (
                                        <article key={member.userId} className="simple-card grid gap-2 p-5">
                                            <MemberHeader member={member} disabled={removingKey === member.userId} onRemove={() => void removeFromAll(member)} />
                                            {member.assignments.map((item) => (
                                                <div key={item.membershipId} className="flex items-center justify-between gap-3">
                                                    <span className="min-w-0 truncate">{item.displayName}, {(ROLE_ES[item.role] ?? item.role).toLowerCase()}{item.splitPct > 0 ? `, ${item.splitPct}%` : ''}</span>
                                                    <button type="button" disabled={removingKey === item.membershipId} onClick={() => void removeAssignment(item.profileId, item.membershipId)} className="simple-chip simple-chip--soft">Quitar</button>
                                                </div>
                                            ))}
                                        </article>
                                    ))}
                                </section>
                            </div>
                        ) : null}

                        {section === 'rendimiento' ? (
                            performanceByPerson.length === 0 ? <p className="text-(--fg-muted)">Cuando tu equipo escriba y venda por mensajes, verás aquí cuánto logra cada persona.</p> : (
                                <section className="grid grid-cols-[minmax(0,1fr)] gap-4">
                                    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="type-section-title">Ventas por mensajes</h2><button type="button" onClick={downloadCsv} className="simple-chip">Descargar</button></div>
                                    <ul className="simple-card px-5 py-2">
                                        {performanceByPerson.map((person) => (
                                            <li key={person.userId} className="simple-row block!">
                                                <details>
                                                    <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4">
                                                        <span className="min-w-0"><span className="block font-semibold">{person.name}</span><span className="block text-sm text-(--fg-muted)">{person.messages} mensajes, {person.sales} {person.sales === 1 ? 'venta' : 'ventas'}</span></span>
                                                        <span className="shrink-0 text-right"><span className="block text-lg font-semibold">{formatFansMoney(person.gross, currency)}</span>{person.commission > 0 ? <span className="block text-sm text-(--fg-muted)">Le tocan {formatFansMoney(person.commission, currency)}</span> : null}</span>
                                                    </summary>
                                                    <ul className="grid gap-2 pb-4">
                                                        {person.rows.map((row) => <li key={row.profileId} className="flex justify-between gap-4 text-(--fg-muted)"><span className="min-w-0">{row.displayName}, {row.attributedSalesCount} {row.attributedSalesCount === 1 ? 'venta' : 'ventas'}</span><span className="shrink-0">{formatFansMoney(row.attributedGrossAmount, toCurrency(row.currency))}</span></li>)}
                                                    </ul>
                                                </details>
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            )
                        ) : null}

                        {section === 'creadores' ? (
                            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-2">
                                <section className="simple-card grid gap-4 p-5 lg:p-6">
                                    <div><h2 className="type-section-title">Invita a un creador</h2><p className="mt-1 text-(--fg-muted)">Mándale este enlace. Al aceptar te da acceso a su página. El dinero sigue llegando a su cuenta y puede quitarte el acceso cuando quiera.</p></div>
                                    <input readOnly value={inviteLink} onFocus={(e) => e.currentTarget.select()} className="form-input" aria-label="Enlace de invitación" />
                                    <button type="button" onClick={() => { void navigator.clipboard?.writeText(inviteLink); setNotice('Enlace copiado.'); }} className="simple-chip simple-chip--ink justify-self-start">Copiar enlace</button>
                                </section>
                                <section className="simple-card grid gap-4 p-5 lg:p-6">
                                    <div><h2 className="type-section-title">Crea una página nueva</h2><p className="mt-1 text-(--fg-muted)">Usas {data.slots.used} de las {data.slots.max} de tu plan.</p></div>
                                    {data.slots.used < data.slots.max ? <Link href="/studio?nuevo=1" className="simple-chip simple-chip--ink justify-self-start">Crear página</Link> : <Link href="/cuenta?tab=plan" className="simple-chip simple-chip--soft justify-self-start">Ampliar el plan</Link>}
                                </section>
                            </div>
                        ) : null}
                    </>
                )}
            </div>
        </FansShell>
    );
}

/** Qué hace una persona del equipo y cuánto gana por lo que vende. */
function RoleFields({ role, split, canPickManager, disabled, onRole, onSplit }: { role: string; split: string; canPickManager: boolean; disabled?: boolean; onRole: (role: AgencyRole) => void; onSplit: (split: string) => void }) {
    return (
        <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
            <PanelField label="Qué hace" hint={ROLE_OPTIONS.find((option) => option.id === role)?.hint}>
                <select value={role} disabled={disabled} onChange={(e) => onRole(e.target.value as AgencyRole)} className="form-select">
                    {ROLE_OPTIONS.map((option) => <option key={option.id} value={option.id} disabled={option.id === 'manager' && !canPickManager}>{option.label}</option>)}
                </select>
            </PanelField>
            <PanelField label="Su comisión, en %"><input type="number" min={0} max={50} inputMode="numeric" disabled={disabled} value={split} onChange={(e) => onSplit(e.target.value)} className="form-input" /></PanelField>
        </div>
    );
}

/** Con qué creadores trabaja. Solo sirven las páginas con plan Estudio. */
function CreatorPicker({ creators, value, disabled, onChange }: { creators: AgencyCreator[]; value: string[]; disabled?: boolean; onChange: (ids: string[]) => void }) {
    return (
        <fieldset disabled={disabled}>
            <legend className="mb-2 font-semibold">Con quién trabaja</legend>
            <div className="flex flex-wrap gap-2">
                {creators.filter((creator) => creator.saasPlan === 'studio' || value.includes(creator.id)).map((creator) => <button key={creator.id} type="button" aria-pressed={value.includes(creator.id)} onClick={() => onChange(value.includes(creator.id) ? value.filter((id) => id !== creator.id) : [...value, creator.id])} className="simple-chip simple-chip--soft">{creator.displayName}</button>)}
            </div>
        </fieldset>
    );
}

function MemberHeader({ member, disabled, onRemove }: { member: AgencyTeamMember; disabled: boolean; onRemove: () => void }) {
    return (
        <div className="flex items-center justify-between gap-3">
            <div className="min-w-0"><h3 className="truncate text-lg font-semibold">{member.name}</h3>{member.email && member.email !== member.name ? <p className="truncate text-sm text-(--fg-muted)">{member.email}</p> : null}</div>
            <SimpleMenu label={`Opciones de ${member.name}`} disabled={disabled} items={[{ label: 'Quitar del equipo', onSelect: onRemove }]} />
        </div>
    );
}

function AgencyIdentityForm({ agency, onDone, onCancel }: { agency: AgencyInfo; onDone: (message: string) => void; onCancel: () => void }) {
    const [name, setName] = useState(agency.name);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    async function saveName(event: React.FormEvent) {
        event.preventDefault();
        if (name.trim() === agency.name) return onCancel();
        setSaving(true);
        const res = await fansFetch<{ message?: string }>('/api/fans/studio/agency', { method: 'PATCH', body: JSON.stringify({ name }) });
        setSaving(false);
        if (res.ok) onDone(res.message || 'Guardado.');
        else setError(res.error || 'No pudimos guardar el nombre.');
    }

    async function uploadLogo(file: File) {
        if (!file.type.startsWith('image/')) return setError('Elige una imagen.');
        setSaving(true);
        const body = new FormData();
        body.append('file', file, file.name || 'logo.jpg');
        const res = await fetch('/api/fans/studio/agency/logo', { method: 'POST', credentials: 'include', body }).catch(() => null);
        const json = await res?.json().catch(() => null) as { ok?: boolean; message?: string; error?: string } | null;
        setSaving(false);
        if (res?.ok && json?.ok) onDone(json.message || 'Logo guardado.');
        else setError(json?.error || 'No pudimos subir el logo.');
    }

    async function removeLogo() {
        setSaving(true);
        const res = await fansFetch('/api/fans/studio/agency', { method: 'PATCH', body: JSON.stringify({ logoUrl: null }) });
        setSaving(false);
        if (res.ok) onDone('Quitamos el logo.');
        else setError(res.error || 'No pudimos quitar el logo.');
    }

    return (
        <PanelScrollModal title="Tu agencia" description="Así te ven los creadores cuando los invitas." onClose={onCancel} footer={<div className="modal-actions"><PanelButton variant="secondary" onClick={onCancel}>Cancelar</PanelButton><PanelButton type="submit" form="agency-form" disabled={saving || name.trim().length < 2}>Guardar</PanelButton></div>}>
            <form id="agency-form" onSubmit={saveName} className="grid gap-5">
                <div className="flex flex-wrap items-center gap-3">
                    <CreatorAvatar src={agency.logoUrl} name={name || 'Agencia'} size="lg" />
                    <label className="simple-chip simple-chip--soft cursor-pointer">{agency.logoUrl ? 'Cambiar logo' : 'Subir logo'}<input type="file" accept="image/*" disabled={saving} className="sr-only" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void uploadLogo(file); }} /></label>
                    {agency.logoUrl ? <button type="button" disabled={saving} onClick={() => void removeLogo()} className="simple-chip simple-chip--soft">Quitar</button> : null}
                </div>
                <PanelField label="Nombre"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required minLength={2} className="form-input" /></PanelField>
                {error ? <p className="simple-notice simple-notice--error" role="alert">{error}</p> : null}
            </form>
        </PanelScrollModal>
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
        <article className="simple-card grid gap-5 p-5">
            <MemberHeader member={member} disabled={removing || locked} onRemove={onRemove} />
            <RoleFields role={role} split={split} canPickManager={canEditManagers} disabled={locked} onRole={setRole} onSplit={setSplit} />
            <CreatorPicker creators={creators} value={profiles} disabled={locked} onChange={setProfiles} />
            {dirty ? (
                <div className="animate-slide-down flex flex-wrap gap-2">
                    <button type="button" disabled={saving} onClick={() => void save()} className="simple-chip simple-chip--ink">{saving ? 'Guardando…' : 'Guardar'}</button>
                    <button type="button" onClick={() => { setRole(initialRole); setSplit(String(member.splitPct ?? 0)); setProfiles(initialProfiles); }} className="simple-chip simple-chip--soft">Deshacer</button>
                </div>
            ) : null}
        </article>
    );
}
