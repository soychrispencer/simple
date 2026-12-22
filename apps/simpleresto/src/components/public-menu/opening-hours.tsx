import { WEEKDAY_LABEL, WEEKDAYS, openingLabel, periodLabel } from '@/lib/opening-hours';
import type { PublicHours } from '@/lib/resto-api';

/** Horario de la semana al pie del menú público. */
export function OpeningHours({ hours }: { hours: PublicHours }) {
    return (
        <section aria-labelledby="horario" className="mx-auto w-full max-w-5xl px-5 pb-12 sm:px-8">
            <div className="rm-ticket max-w-md">
                <h2 id="horario" className="text-lg font-semibold tracking-tight font-display">Horario</h2>
                <p className="mt-0.5 text-sm text-fg-secondary">{openingLabel(hours)}</p>
                <dl className="mt-4 grid gap-2.5 text-sm">
                    {WEEKDAYS.map((day) => {
                        const periods = hours.periods.filter((period) => period.day === day);
                        return (
                            <div key={day} className="flex items-start justify-between gap-4">
                                <dt>{WEEKDAY_LABEL[day]}</dt>
                                <dd className="text-right tabular-nums text-fg-secondary">
                                    {periods.length === 0 ? 'Cerrado' : periods.map((period) => <span key={period.opens} className="block">{periodLabel(period)}</span>)}
                                </dd>
                            </div>
                        );
                    })}
                </dl>
            </div>
        </section>
    );
}
