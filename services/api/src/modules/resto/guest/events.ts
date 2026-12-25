import { z } from 'zod';
import { defineEvent } from '../../platform/domain/events.js';

const kind = z.enum(['waiter', 'bill']);
export const tableCalledV1 = defineEvent('table.called', 1, 'table', z.object({ callId: z.string(), kind, tableName: z.string() }));
export const tableCallAttendedV1 = defineEvent('table.call_attended', 1, 'table', z.object({ callIds: z.array(z.string()) }));
