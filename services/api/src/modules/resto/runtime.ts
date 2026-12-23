import { startOutboxPublisher, type OutboxHandler, type OutboxPublisher } from '../platform/domain/outbox.js';
import { openFacturaGateway } from '../openfactura/client.js';
import { startCampaignWorker } from './customers/campaigns.js';
import { restoFiscalHandler, startFiscalWorker } from './fiscal/documents.js';
import type { SendReceiptMail } from './fiscal/public.js';
import { restoLoyaltyHandler } from './customers/loyalty.js';
import { restoPushHandler } from './guest/devices.js';
import { restoStockHandler } from './inventory/consumption.js';
import { defaultRestoAi } from './ai/runs.js';
import { restoChatNoticeHandler } from './messaging/inbox.js';
import { startMessagingWorker } from './messaging/worker.js';
import { whatsappGateway } from './messaging/whatsapp.js';
import { mercadoPagoGateway } from './settlement/mercadopago.js';
import { startPointWorker } from './settlement/point.js';
import { channelGateways } from './channels/accounts.js';
import { restoChannelHandler, startChannelWorker } from './channels/orders.js';
import { restoRealtimeFanoutHandler } from './reactions/realtime.js';
import { restoTimelineHandler } from './reactions/timeline.js';

/** Consumidores registrados del outbox. Cada uno es idempotente por `name`. */
export const PLATFORM_OUTBOX_HANDLERS: readonly OutboxHandler[] = [restoRealtimeFanoutHandler, restoTimelineHandler, restoFiscalHandler, restoStockHandler, restoLoyaltyHandler, restoChatNoticeHandler, restoChannelHandler];

let publisher: OutboxPublisher | null = null;
let fiscalWorker: { stop: () => void } | null = null;
let messagingWorker: { stop: () => void } | null = null;
let pointWorker: { stop: () => void } | null = null;
let channelWorker: { stop: () => void } | null = null;
let campaignWorker: { stop: () => void } | null = null;

export function startPlatformOutbox(db: any, options: { sendMail?: SendReceiptMail } = {}): void {
    if (publisher) return;
    if (process.env.PLATFORM_OUTBOX_PUBLISHER === 'false') {
        console.info('[outbox] publicador desactivado (PLATFORM_OUTBOX_PUBLISHER=false)');
        return;
    }
    publisher = startOutboxPublisher(db, [...PLATFORM_OUTBOX_HANDLERS, restoPushHandler(db)], {
        intervalMs: Number(process.env.PLATFORM_OUTBOX_INTERVAL_MS) || 1000,
    });
    fiscalWorker = startFiscalWorker(db, openFacturaGateway, { onProcessed: kickPlatformOutbox });
    messagingWorker = startMessagingWorker({ db, gateway: whatsappGateway, ai: defaultRestoAi() }, { onProcessed: kickPlatformOutbox });
    pointWorker = startPointWorker(db, mercadoPagoGateway, { onProcessed: kickPlatformOutbox });
    channelWorker = startChannelWorker(db, channelGateways, { onProcessed: kickPlatformOutbox });
    // Fuera de producción el correo configurado también es real: una prueba no puede escribirle a nadie.
    if (options.sendMail && (process.env.NODE_ENV === 'production' || process.env.RESTO_CAMPAIGNS_SEND === 'true')) campaignWorker = startCampaignWorker(db, options.sendMail);
    else console.info('[resto] campañas por correo en pausa (solo salen en producción o con RESTO_CAMPAIGNS_SEND=true)');
    console.info('[outbox] publicador iniciado');
}

/** Adelanta la publicación tras un commit (no espera el siguiente intervalo). */
export function kickPlatformOutbox(): void {
    publisher?.kick();
}

export function stopPlatformOutbox(): void {
    fiscalWorker?.stop();
    fiscalWorker = null;
    messagingWorker?.stop();
    messagingWorker = null;
    pointWorker?.stop();
    pointWorker = null;
    channelWorker?.stop();
    channelWorker = null;
    campaignWorker?.stop();
    campaignWorker = null;
    publisher?.stop();
    publisher = null;
}
