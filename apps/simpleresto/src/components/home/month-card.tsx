'use client';

import { useEffect, useState } from 'react';
import { PanelMonthCard } from '@simple/ui/panel';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { useOptionalLiveOrders } from '@/components/live-orders-context';
import { restoReportsApi, type RestoLocation, type RestoMonth } from '@/lib/resto-api';

/** Cómo va el mes del local. Cada venta nueva lo actualiza. */
export function MonthCard({ location }: { location: RestoLocation }) {
    const revision = useOptionalLiveOrders()?.revision ?? 0;
    const [month, setMonth] = useState<RestoMonth | null>(null);
    useEffect(() => {
        let active = true;
        void restoReportsApi.month(location.id).then((result) => { if (active && result.ok) setMonth(result.data); });
        return () => { active = false; };
    }, [location.id, revision]);
    const money = (amountMinor: number) => formatMoney({ amountMinor, currency: location.currency as CurrencyCode });

    return (
        <PanelMonthCard
            month={month}
            statsHref="/panel/reportes"
            metrics={[
                { key: 'sales', label: 'Vendido', money, lead: true, href: '/panel/reportes' },
                { key: 'payments', label: 'Cuentas cobradas', unit: ['cuenta', 'cuentas'] },
                { key: 'average', label: 'Promedio por cuenta', money, dashAtZero: true },
                { key: 'units', label: 'Productos vendidos' },
                { key: 'tips', label: 'Propinas', money },
            ]}
        />
    );
}
