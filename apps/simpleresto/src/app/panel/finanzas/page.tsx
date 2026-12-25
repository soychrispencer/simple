'use client';

import { useState } from 'react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { PanelNotice, PanelPageFrame } from '@simple/ui/panel';
import { AuditTab } from '@/components/finance/audit-tab';
import { CreditTab } from '@/components/finance/credit-tab';
import { ExpensesTab } from '@/components/finance/expenses-tab';
import { SummaryTab } from '@/components/finance/summary-tab';
import { useResto } from '@/components/resto-context';
import { RestoPageHeader } from '@/components/ui/resto-page-header';

const TABS = [['summary', 'Resumen'], ['expenses', 'Gastos'], ['credit', 'Cuentas de clientes'], ['audit', 'Auditoría']] as const;

export default function FinancePage() {
    const { activeLocation: location, can } = useResto();
    const [tab, setTab] = useState<(typeof TABS)[number][0]>('summary');
    if (!location) return null;
    const header = <RestoPageHeader title="Finanzas" description="Cuánto ganas, cuánto debes y cuánto te deben." />;
    if (!can('sales:read')) return <PanelPageFrame>{header}<PanelNotice tone="neutral" className="mt-8">Solo el dueño o un administrador ve las finanzas del local.</PanelNotice></PanelPageFrame>;
    const shared = {
        location, money: (amountMinor: number) => formatMoney({ amountMinor, currency: location.currency as CurrencyCode }),
        today: new Intl.DateTimeFormat('en-CA', { timeZone: location.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()),
    };
    return (
        <PanelPageFrame>
            {header}
            <div className="mt-6 overflow-x-auto [scrollbar-width:none]"><div className="ro-segment" role="tablist" aria-label="Secciones de finanzas">
                {TABS.filter(([id]) => id !== 'credit' || location.flags.customers).map(([id, label]) => <button key={id} type="button" role="tab" className="whitespace-nowrap" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>)}
            </div></div>
            {tab === 'summary' ? <SummaryTab key={location.id} {...shared} /> : tab === 'expenses' ? <ExpensesTab key={location.id} {...shared} /> : tab === 'credit' ? <CreditTab key={location.id} {...shared} /> : <AuditTab key={location.id} {...shared} />}
        </PanelPageFrame>
    );
}
