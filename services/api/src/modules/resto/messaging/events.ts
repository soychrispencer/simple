import { z } from 'zod';
import { defineEvent } from '../../platform/domain/events.js';

/** Conversaciones. Sin nombre, teléfono ni texto: los eventos se guardan y lo personal debe poder borrarse. */
export const chatReceivedV1 = defineEvent('chat.message_received', 1, 'chat', z.object({ needsPerson: z.boolean() }));
export const chatHandoffV1 = defineEvent('chat.handoff', 1, 'chat', z.object({ reason: z.enum(['requested', 'assistant', 'failed', 'limit']) }));
export const chatUpdatedV1 = defineEvent('chat.updated', 1, 'chat', z.object({}));
