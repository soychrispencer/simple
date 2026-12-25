'use client';

import type { ReactNode } from 'react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { PanelNotice, PanelPageFrame } from '@simple/ui/panel';
import { useResto } from '@/components/resto-context';
import { RestoPageHeader } from '@/components/ui/resto-page-header';
import type { RestoLocation } from '@/lib/resto-api';

type Money = (amountMinor: number) => string;

/** Clientes, Promoción y Opiniones: solo las ve quien administra a los clientes. */
export function CustomersFrame({ title, children }: { title: string; children: (location: RestoLocation, money: Money) => ReactNode }) {
    const { activeLocation, can } = useResto();
    if (!activeLocation) return null;
    const money: Money = (amountMinor) => formatMoney({ amountMinor, currency: activeLocation.currency as CurrencyCode });
    return (
        <PanelPageFrame>
            <RestoPageHeader title={title} />
            {can('customers:manage')
                ? children(activeLocation, money)
                : <PanelNotice tone="neutral" className="mt-8">Solo el dueño ve esta parte. Puedes buscar clientes al cobrar.</PanelNotice>}
        </PanelPageFrame>
    );
}
