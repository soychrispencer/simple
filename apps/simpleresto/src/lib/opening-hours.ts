import type { OpeningPeriod, PublicHours } from './resto-api';

/** 1 = lunes … 7 = domingo. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export const WEEKDAY_LABEL: Record<number, string> = { 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado', 7: 'Domingo' };

export const periodLabel = ({ opens, closes }: Pick<OpeningPeriod, 'opens' | 'closes'>) => (opens === closes ? 'Todo el día' : `${opens} a ${closes}`);

/** "Abierto hasta las 22:00" o "Cerrado, abre mañana a las 12:00". */
export function openingLabel(hours: PublicHours): string {
    if (hours.open) return hours.closesAt ? `Abierto hasta las ${hours.closesAt}` : 'Abierto';
    if (!hours.opensAt) return 'Cerrado';
    const { day, time, daysAhead } = hours.opensAt;
    const when = daysAhead === 0 ? 'hoy' : daysAhead === 1 ? 'mañana' : `el ${WEEKDAY_LABEL[day].toLowerCase()}`;
    return `Cerrado, abre ${when} a las ${time}`;
}
