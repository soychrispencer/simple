/** Arma pacientes y citas de ejemplo alrededor de la fecha de hoy. Sin base de datos: se puede probar solo. */
import type { DemoIndustry } from './industries.js';

export const DEMO_TIMEZONE = 'America/Santiago';
export const DEMO_CLIENT_COUNT = 30;
const PAST_DAYS = 56;
const FUTURE_DAYS = 21;

const FIRST = ['Javiera', 'Benjamín', 'Antonia', 'Vicente', 'Josefa', 'Martín', 'Florencia', 'Tomás', 'Isidora', 'Joaquín', 'Catalina', 'Agustín', 'Constanza', 'Ignacio', 'Daniela', 'Sebastián', 'Francisca', 'Cristóbal', 'Amanda', 'Nicolás', 'Carolina', 'Felipe', 'Rocío', 'Andrés', 'Macarena', 'Pablo', 'Trinidad', 'Rodrigo', 'Magdalena', 'Gonzalo'];
const LAST = ['González', 'Muñoz', 'Rojas', 'Díaz', 'Pérez', 'Soto', 'Contreras', 'Silva', 'Martínez', 'Sepúlveda', 'Morales', 'Rodríguez', 'López', 'Fuentes', 'Hernández', 'Torres', 'Araya', 'Flores', 'Espinoza', 'Valenzuela'];
const SOURCES = ['Instagram', 'Recomendación', 'Google', 'Página web', 'Facebook'];
const METHODS = ['transfer', 'cash', 'mercadopago', 'card'] as const;

export type DemoClient = { firstName: string; lastName: string; phone: string; source: string; createdAt: Date };
export type DemoAppointment = {
    client: number;
    service: number;
    startsAt: Date;
    endsAt: Date;
    modality: 'online' | 'presential';
    status: 'completed' | 'confirmed' | 'pending' | 'cancelled' | 'no_show';
    payment: { status: 'paid' | 'pending'; method: (typeof METHODS)[number]; paidAt: Date | null } | null;
    createdAt: Date;
    /** Llegó por el anuncio: 'active' | 'finished'. */
    campaign: 'active' | 'finished' | null;
};

/** Fecha y hora de pared en Santiago → instante real (considera el horario de verano). */
export function santiagoDate(day: string, time: string): Date {
    const wanted = Date.parse(`${day}T${time}:00Z`);
    const offset = (instant: number) => {
        const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: DEMO_TIMEZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
            .formatToParts(new Date(instant)).map((part) => [part.type, part.value]));
        return Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:00Z`) - instant;
    };
    return new Date(wanted - offset(wanted - offset(wanted)));
}

export function santiagoDay(from: Date, addDays: number): string {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: DEMO_TIMEZONE }).format(from);
    return new Date(Date.parse(`${today}T12:00:00Z`) + addDays * 86_400_000).toISOString().slice(0, 10);
}

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const toTime = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export function planDemoAgenda(industry: DemoIndustry, now = new Date()): { clients: DemoClient[]; appointments: DemoAppointment[] } {
    // Pseudoazar fijo por rubro: al recargar se ve igual, corrido a la fecha de hoy.
    let seed = [...industry.id].reduce((total, char) => total + char.charCodeAt(0), 7);
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

    const clients = Array.from({ length: DEMO_CLIENT_COUNT }, (_, index): DemoClient => ({
        firstName: FIRST[index % FIRST.length]!,
        lastName: LAST[(index * 7) % LAST.length]!,
        // Número que no existe: nada se le puede enviar a una persona real.
        phone: `+56 9 0000 ${String(1000 + index)}`,
        source: SOURCES[index % SOURCES.length]!,
        createdAt: new Date(now.getTime() - (10 + Math.floor(random() * 80)) * 86_400_000),
    }));

    const appointments: DemoAppointment[] = [];
    let next = 0;
    for (let offset = -PAST_DAYS; offset <= FUTURE_DAYS; offset += 1) {
        const day = santiagoDay(now, offset);
        if (!industry.days.includes(new Date(`${day}T12:00:00Z`).getUTCDay())) continue;
        // La semana que viene más llena que las siguientes, como una agenda de verdad.
        const perDay = offset > 7 ? 1 + Math.floor(random() * 2) : 2 + Math.floor(random() * 3);
        let cursor = toMinutes(industry.hours.start) + 60 * Math.floor(random() * 2);
        for (let slot = 0; slot < perDay; slot += 1) {
            const serviceIndex = Math.floor(random() * industry.services.length);
            const service = industry.services[serviceIndex]!;
            if (cursor + service.minutes > toMinutes(industry.hours.end)) break;
            const startsAt = santiagoDate(day, toTime(cursor));
            const endsAt = new Date(startsAt.getTime() + service.minutes * 60_000);
            cursor += Math.ceil((service.minutes + 15) / 30) * 30 + 30 * Math.floor(random() * 4);

            const past = endsAt.getTime() < now.getTime();
            const roll = random();
            const status = past
                ? (roll < 0.06 ? 'no_show' : roll < 0.14 ? 'cancelled' : 'completed')
                : (roll < 0.1 ? 'pending' : 'confirmed');
            const unpaid = random() < 0.08;
            const method = METHODS[Math.floor(random() * METHODS.length)]!;
            const ad = random();
            appointments.push({
                client: next++ % DEMO_CLIENT_COUNT,
                service: serviceIndex,
                startsAt,
                endsAt,
                modality: service.online && random() < 0.4 ? 'online' : 'presential',
                status,
                payment: status === 'completed' ? { status: unpaid ? 'pending' : 'paid', method, paidAt: unpaid ? null : endsAt } : null,
                createdAt: new Date(Math.min(now.getTime(), startsAt.getTime() - (1 + Math.floor(random() * 6)) * 86_400_000)),
                campaign: ad < 0.09 && offset > -14 && offset <= 10 ? 'active' : ad < 0.12 && offset < -20 && offset > -42 ? 'finished' : null,
            });
        }
    }
    return { clients, appointments };
}
