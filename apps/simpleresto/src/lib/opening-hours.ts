import type { Translate } from './i18n';
import type { OpeningPeriod, PublicHours } from './resto-api';

/** 1 = lunes … 7 = domingo. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export const WEEKDAY_LABEL: Record<number, string> = { 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado', 7: 'Domingo' };

export const periodLabel = ({ opens, closes }: Pick<OpeningPeriod, 'opens' | 'closes'>) => (opens === closes ? 'Todo el día' : `${opens} a ${closes}`);

/** "Abierto hasta las 22:00" o "Cerrado, abre mañana a las 12:00". */
export function openingLabel(hours: PublicHours, t: Translate): string {
    if (hours.open) return hours.closesAt ? t('Abierto hasta las {time}', { time: hours.closesAt }) : t('Abierto');
    if (!hours.opensAt) return t('Cerrado');
    const { day, time, daysAhead } = hours.opensAt;
    if (daysAhead === 0) return t('Cerrado, abre hoy a las {time}', { time });
    if (daysAhead === 1) return t('Cerrado, abre mañana a las {time}', { time });
    const name = t(WEEKDAY_LABEL[day]);
    return t('Cerrado, abre el {day} a las {time}', { day: name === WEEKDAY_LABEL[day] ? name.toLowerCase() : name, time });
}
