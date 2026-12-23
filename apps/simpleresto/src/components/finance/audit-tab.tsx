'use client';

import { useCallback, useState } from 'react';
import { PanelButton, PanelNotice } from '@simple/ui/panel';
import { auditText } from '@/lib/audit-text';
import { financeApi, type AuditEntry, type AuditGroup } from '@/lib/finance-api';
import { useFinance, type FinanceProps } from './shared';

const GROUPS: Array<[AuditGroup, string]> = [['all', 'Todo'], ['orders', 'Anulaciones y descuentos'], ['cash', 'Dinero'], ['menu', 'Carta e inventario'], ['settings', 'Ajustes']];

export function AuditTab(props: FinanceProps) {
    const [group, setGroup] = useState<AuditGroup>('all');
    return (
        <>
            <p className="mt-6 text-sm text-fg-secondary">Quién hizo qué y cuándo. Nadie puede editar ni borrar este registro.</p>
            <div className="mt-4 overflow-x-auto [scrollbar-width:none]"><div className="ro-segment" role="tablist" aria-label="Filtrar la auditoría">{GROUPS.map(([id, label]) => <button key={id} type="button" role="tab" className="whitespace-nowrap" aria-selected={group === id} onClick={() => setGroup(id)}>{label}</button>)}</div></div>
            <AuditList key={group} {...props} group={group} />
        </>
    );
}

function AuditList({ location, money, group }: FinanceProps & { group: AuditGroup }) {
    const { data, fallback } = useFinance(useCallback(() => financeApi.audit(location.id, group, null), [group, location.id]));
    const [more, setMore] = useState<{ items: AuditEntry[]; next: number | null } | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    if (!data) return fallback;
    const items = [...data.items, ...(more?.items ?? [])];
    const next = more ? more.next : data.next;
    if (items.length === 0) return <p className="ro-empty mt-6">Todavía no hay nada que mostrar.</p>;
    const at = (iso: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-CL', { hourCycle: 'h23', ...options, timeZone: location.timezone }).format(new Date(iso));
    const days = new Map<string, AuditEntry[]>();
    for (const item of items) {
        const day = at(item.at, { weekday: 'long', day: 'numeric', month: 'long' });
        days.set(day, [...(days.get(day) ?? []), item]);
    }
    async function loadMore() {
        if (!next) return;
        setBusy(true);
        const result = await financeApi.audit(location.id, group, next);
        setBusy(false);
        setError(result.ok ? null : result.error.message);
        if (result.ok) setMore({ items: [...(more?.items ?? []), ...result.data.items], next: result.data.next });
    }
    return (
        <div className="mt-6 grid gap-7">
            {[...days].map(([day, entries]) => (
                <section key={day}>
                    <h2 className="mb-2 text-sm font-semibold first-letter:uppercase">{day}</h2>
                    <ul className="rp-surface rp-list">
                        {entries.map((entry) => {
                            const text = auditText(entry, money);
                            return (
                                <li key={entry.seq} className="rp-row flex-row! items-center gap-4 px-4 py-3">
                                    <span className="rr-dot" data-tone={text.tone ?? 'plain'} aria-hidden />
                                    <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{text.title}</span><span className="block text-[13px] text-fg-muted">{at(entry.at, { hour: '2-digit', minute: '2-digit' })} · {entry.by ?? 'Automático'}{entry.approvedBy ? `, con autorización de ${entry.approvedBy}` : ''}{text.detail ? ` · ${text.detail}` : ''}</span></span>
                                    {text.amount ? <span className="shrink-0 text-sm font-semibold tabular-nums">{text.amount}</span> : null}
                                </li>
                            );
                        })}
                    </ul>
                </section>
            ))}
            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            {next ? <PanelButton variant="secondary" className="h-11 justify-self-center px-6" loading={busy} onClick={() => void loadMore()}>Ver más</PanelButton> : null}
        </div>
    );
}
