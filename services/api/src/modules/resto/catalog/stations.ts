import { and, asc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { restoStations } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import { requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import { stationsChangedV1 } from './events.js';

export type StationDto = { id: string; name: string };
export const saveStationSchema = z.object({ name: z.string().trim().min(1, 'Escribe el nombre.').max(40, 'Usa hasta 40 caracteres.') });

const MAX_STATIONS = 8;

export async function listStations(dbOrTx: any, businessId: string): Promise<StationDto[]> {
    return dbOrTx.select({ id: restoStations.id, name: restoStations.name }).from(restoStations)
        .where(eq(restoStations.accountId, businessId)).orderBy(asc(restoStations.position), asc(restoStations.createdAt));
}

type Output = Promise<{ value: StationDto[]; events: DomainEventEnvelope[] }>;

async function changed(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, id: string, action: 'saved' | 'deleted', name: string): Output {
    const event = buildEvent(stationsChangedV1, { ...context, locationId: location.id }, { aggregateId: id, payload: { action, name } });
    await writeOutbox(tx, [event]);
    return { value: await listStations(tx, actor.businessId), events: [event] };
}

export async function saveStationCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, id: string | null, input: { name: string }): Output {
    requirePermission(actor, 'catalog:write');
    const current = await listStations(tx, actor.businessId);
    if (current.some((station) => station.id !== id && station.name.toLowerCase() === input.name.toLowerCase())) {
        throw new DomainError('conflict', 'Ya tienes una estación con ese nombre.', { fieldErrors: { name: 'Ese nombre ya existe.' } });
    }
    if (!id && current.length >= MAX_STATIONS) throw new DomainError('conflict', `Puedes tener hasta ${MAX_STATIONS} estaciones.`);
    const [row] = id
        ? await tx.update(restoStations).set(input).where(and(eq(restoStations.id, id), eq(restoStations.accountId, actor.businessId))).returning({ id: restoStations.id })
        : await tx.insert(restoStations).values({
            ...input, accountId: actor.businessId,
            position: sql`(select coalesce(max(${restoStations.position}) + 1, 0) from ${restoStations} where ${restoStations.accountId} = ${actor.businessId})`,
        }).returning({ id: restoStations.id });
    if (!row) throw new DomainError('not_found', 'No encontramos esa estación.');
    return changed(tx, actor, context, location, row.id, 'saved', input.name);
}

/** Sus categorías vuelven a la cocina. */
export async function deleteStationCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, id: string): Output {
    requirePermission(actor, 'catalog:write');
    const [row] = await tx.delete(restoStations).where(and(eq(restoStations.id, id), eq(restoStations.accountId, actor.businessId))).returning({ name: restoStations.name });
    if (!row) throw new DomainError('not_found', 'No encontramos esa estación.');
    return changed(tx, actor, context, location, id, 'deleted', row.name);
}
