'use client';

import { useT } from '@/lib/i18n';
import { WEEKDAY_LABEL, WEEKDAYS, openingLabel, periodLabel } from '@/lib/opening-hours';
import type { PublicHours } from '@/lib/resto-api';

/** Horario de la semana al pie del menú público. */
export function OpeningHours({ hours }: { hours: PublicHours }) {
    const t = useT();
    return (
        <section aria-labelledby="horario" className="mx-auto w-full max-w-5xl px-5 pb-12 sm:px-8">
            <div className="rm-ticket max-w-md">
                <h2 id="horario" className="text-lg font-semibold tracking-tight font-display">{t('Horario')}</h2>
                <p className="mt-0.5 text-sm text-fg-secondary">{openingLabel(hours, t)}</p>
                <dl className="mt-4 grid gap-2.5 text-sm">
                    {WEEKDAYS.map((day) => {
                        const periods = hours.periods.filter((period) => period.day === day);
                        return (
                            <div key={day} className="flex items-start justify-between gap-4">
                                <dt>{t(WEEKDAY_LABEL[day])}</dt>
                                <dd className="text-right tabular-nums text-fg-secondary">
                                    {periods.length === 0 ? t('Cerrado') : periods.map((period) => <span key={period.opens} className="block">{t(periodLabel(period))}</span>)}
                                </dd>
                            </div>
                        );
                    })}
                </dl>
            </div>
        </section>
    );
}

/** El estado de apertura dentro de una página del servidor. */
export function OpeningLabel({ hours }: { hours: PublicHours }) {
    return <>{openingLabel(hours, useT())}</>;
}
