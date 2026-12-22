'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { AccountTeamManager, PanelButton, PanelNotice, PanelPageFrame, SkeletonList } from '@simple/ui/panel';
import { clockLabel } from '@/components/orders/use-now';
import { useResto } from '@/components/resto-context';
import { BusinessSpaceCard } from '@/components/team/business-space-card';
import { ClockCard } from '@/components/team/clock-card';
import { Attendance, Schedule } from '@/components/team/schedule';
import { RestoPageHeader } from '@/components/ui/resto-page-header';
import { teamApi, type TeamWeek } from '@/lib/growth-api';
import { addDays, localToday } from '@/lib/local-time';
import { dayLabel, mondayOf, weekLabel } from '@/lib/team-week';

type Tab = 'shifts' | 'hours' | 'people';
const TABS: Array<{ id: Tab; label: string }> = [{ id: 'shifts', label: 'Turnos' }, { id: 'hours', label: 'Horas' }, { id: 'people', label: 'Personas' }];

function Members({ invitationToken = '' }: { invitationToken?: string }) {
    const router = useRouter();
    const { user, openAuth, logout } = useAuth();
    return <AccountTeamManager embedded vertical="resto" invitationToken={invitationToken} user={user ? { email: user.email } : null} openAuth={openAuth} logout={logout} navigate={(href) => router.push(href)} replaceRoute={(href) => router.replace(href)} />;
}

function TeamPage() {
    const params = useSearchParams();
    const invitation = params.get('accept')?.trim() ?? '';
    const { state, activeLocation: location } = useResto();
    const [tab, setTab] = useState<Tab>('shifts');
    const timezone = location?.timezone ?? 'America/Santiago';
    const today = localToday(timezone);
    const [monday, setMonday] = useState(() => mondayOf(today));
    const [week, setWeek] = useState<TeamWeek | null>(null);
    const [error, setError] = useState<string | null>(null);
    const locationId = location?.id;
    const load = useCallback(async () => {
        if (!locationId) return;
        const result = await teamApi.week(locationId, monday);
        if (result.ok) setWeek(result.data);
        setError(result.ok ? null : result.error.message);
    }, [locationId, monday]);
    useEffect(() => { void load(); }, [load]);

    if (invitation) return <main className="container-app py-10"><Members invitationToken={invitation} /></main>;
    if (!location || state.status !== 'ready') return null;
    const { business, user } = state.context;
    const next = week?.shifts.find((shift) => shift.userId === user.id && Date.parse(shift.endsAt) > Date.now());
    const nextLabel = next ? `${dayLabel(localToday(timezone, new Date(next.startsAt)), { weekday: 'short' })} ${clockLabel(next.startsAt, timezone)}–${clockLabel(next.endsAt, timezone)}` : null;
    const thisWeek = monday === mondayOf(today);
    return (
        <PanelPageFrame>
            <RestoPageHeader eyebrow={location.name} title="Equipo" description="Quién trabaja, cuándo y cuántas horas." />
            {week ? <div className="mt-8"><ClockCard location={location} mine={week.mine} nextShift={thisWeek ? nextLabel : null} onChanged={() => void load()} /></div> : null}
            <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
                <div className="ro-segment" role="tablist" aria-label="Equipo">
                    {TABS.map((item) => <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)}>{item.label}</button>)}
                </div>
                {tab !== 'people' ? (
                    <div className="flex items-center gap-2">
                        {!thisWeek ? <PanelButton variant="secondary" className="h-10 px-4" onClick={() => setMonday(mondayOf(today))}>Esta semana</PanelButton> : null}
                        <PanelButton variant="secondary" className="h-10 w-10 p-0!" ariaLabel="Semana anterior" onClick={() => setMonday(addDays(monday, -7))}><IconChevronLeft size={18} stroke={1.8} /></PanelButton>
                        <span className="min-w-36 text-center text-sm font-semibold tabular-nums" aria-live="polite">{weekLabel(monday)}</span>
                        <PanelButton variant="secondary" className="h-10 w-10 p-0!" ariaLabel="Semana siguiente" onClick={() => setMonday(addDays(monday, 7))}><IconChevronRight size={18} stroke={1.8} /></PanelButton>
                    </div>
                ) : null}
            </div>
            {error ? <div className="mt-6"><PanelNotice tone="error">{error}</PanelNotice></div> : null}
            {tab === 'people' ? (
                business.isPersonal ? <BusinessSpaceCard personalAccountId={business.id} suggestedName={location.name} /> : <div className="mt-6"><Members /></div>
            ) : !week ? (error ? null : <div className="mt-6"><SkeletonList count={3} /></div>)
                : tab === 'shifts' ? <Schedule location={location} week={week} monday={monday} onChanged={() => void load()} />
                    : <Attendance location={location} week={week} monday={monday} onChanged={() => void load()} />}
        </PanelPageFrame>
    );
}

export default function Page() {
    return <Suspense><TeamPage /></Suspense>;
}
