import type { Context, Hono } from 'hono';
import { z } from 'zod';
import type { LoadRestoSubscription } from '../billing/service.js';
import { parseBody, parseUuid, readJson, type RestoRouteKit } from '../shared/http.js';
import { archiveLocationCommand, getBranchOverview, moveBusinessCommand } from '../tenant/branches.js';
import type { RestoActor, RestoLocationRow } from '../tenant/service.js';
import {
    clockCommand, clockSchema, copyWeekCommand, copyWeekSchema, deleteEntryCommand, deleteShiftCommand, getTeamWeek, loadTeamLocation, saveEntryCommand, saveEntrySchema, saveShiftCommand, saveShiftSchema,
    weekSchema,
} from './service.js';

const moveSchema = z.object({ fromAccountId: z.string().uuid() });

export function registerTeamRoutes(app: Hono, { db, readActor, runCommand }: RestoRouteKit, loadSubscription: LoadRestoSubscription): void {
    // ── Locales del negocio ──
    app.get('/overview', async (c) => {
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await getBranchOverview(db, await readActor(c)) });
    });
    app.post('/locations/:locationId/archive', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        return runCommand(c, { scope: `ArchiveLocation:${locationId}`, request: {} }, (tx, actor) => archiveLocationCommand(tx, actor, locationId));
    });
    app.post('/business/move', async (c) => {
        const { fromAccountId } = parseBody(moveSchema, await readJson(c));
        const { userId } = await readActor(c);
        const subscription = await loadSubscription(userId, fromAccountId);
        return runCommand(c, { scope: 'MoveBusiness', request: { fromAccountId } }, (tx, actor) => moveBusinessCommand(tx, actor, fromAccountId, subscription));
    });

    // ── Turnos y asistencia ──
    const base = '/locations/:locationId/team';
    const locationParam = (c: Context) => parseUuid(c.req.param('locationId'), 'Local');
    app.get(base, async (c) => {
        const actor = await readActor(c);
        const location = await loadTeamLocation(db, actor, locationParam(c));
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await getTeamWeek(db, actor, location, parseBody(weekSchema, c.req.query()).from) });
    });
    function command<S extends z.ZodTypeAny>(method: 'POST' | 'PUT' | 'DELETE', path: string, name: string, schema: S | null, run: (tx: any, actor: RestoActor, location: RestoLocationRow, input: z.output<S>, id: string) => Promise<{ value: unknown; events: [] }>) {
        app.on(method, `${base}${path}`, async (c) => {
            const locationId = locationParam(c);
            const id = path.includes(':id') ? parseUuid(c.req.param('id'), 'Registro') : '';
            const input = schema ? parseBody(schema, await readJson(c)) : ({} as z.output<S>);
            return runCommand(c, { scope: `${name}:${id || locationId}`, request: input }, async (tx, actor) => run(tx, actor, await loadTeamLocation(tx, actor, locationId), input, id));
        });
    }
    command('POST', '/clock', 'Clock', clockSchema, (tx, actor, location, input) => clockCommand(tx, actor, location, input));
    command('POST', '/shifts', 'CreateWorkShift', saveShiftSchema, (tx, actor, location, input) => saveShiftCommand(tx, actor, location, null, input));
    command('PUT', '/shifts/:id', 'UpdateWorkShift', saveShiftSchema, (tx, actor, location, input, id) => saveShiftCommand(tx, actor, location, id, input));
    command('DELETE', '/shifts/:id', 'DeleteWorkShift', null, (tx, actor, location, _input, id) => deleteShiftCommand(tx, actor, location, id));
    command('POST', '/copy-week', 'CopyWeek', copyWeekSchema, (tx, actor, location, input) => copyWeekCommand(tx, actor, location, input));
    command('POST', '/entries', 'CreateTimeEntry', saveEntrySchema, (tx, actor, location, input) => saveEntryCommand(tx, actor, location, null, input));
    command('PUT', '/entries/:id', 'UpdateTimeEntry', saveEntrySchema, (tx, actor, location, input, id) => saveEntryCommand(tx, actor, location, id, input));
    command('DELETE', '/entries/:id', 'DeleteTimeEntry', null, (tx, actor, location, _input, id) => deleteEntryCommand(tx, actor, location, id));
}
