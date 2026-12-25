import { z } from 'zod';

const metaId = (label: string) => z.string().trim().regex(/^\d{6,40}$/, `Copia el ${label} desde Meta: son solo números.`);

export const connectWhatsappSchema = z.object({
    phoneNumberId: metaId('identificador del número'),
    wabaId: metaId('identificador de la cuenta de WhatsApp Business'),
    accessToken: z.string().trim().min(40, 'Copia el token completo.').max(1000),
    appSecret: z.string().trim().regex(/^[a-f0-9]{32}$/i, 'La clave secreta tiene 32 letras y números.'),
});
export type ConnectWhatsappInput = z.infer<typeof connectWhatsappSchema>;

export const chatReplySchema = z.object({ body: z.string().trim().min(1, 'Escribe un mensaje.').max(4000, 'El mensaje es demasiado largo.') });
export const chatModeSchema = z.object({ mode: z.enum(['assistant', 'person']) });
