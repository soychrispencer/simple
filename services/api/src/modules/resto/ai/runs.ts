import { and, count, eq, gte, inArray, ne } from 'drizzle-orm';
import type { z } from 'zod';
import { restoAiRuns, type RestoAiStatus } from '../../../db/schema/resto.js';
import { generateGeminiText } from '../../../lib/gemini.js';
import { DomainError } from '../../platform/domain/errors.js';
import { isRestoFeatureEnabled, parseLocationSettings } from '../shared/flags.js';
import type { RestoActor, RestoLocationRow } from '../tenant/service.js';

export type RestoAiRequest = { prompt: string; responseSchema?: Record<string, unknown>; image?: { mimeType: string; data: string }; timeoutMs?: number };
/** Quien responde. Separado del Core para probar sin llamar a nadie. */
export type RestoAi = (request: RestoAiRequest) => Promise<string>;

/** null = el servidor no tiene la IA configurada. */
export function defaultRestoAi(): RestoAi | null {
    const apiKey = (process.env.GOOGLE_AI_API_KEY || '').trim();
    if (!apiKey) return null;
    return ({ prompt, ...options }) => generateGeminiText(prompt, apiKey, options);
}

export type AiUsageDto = { available: boolean; usedThisMonth: number; monthlyLimit: number };

const monthStart = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

async function usedThisMonth(db: any, locationId: string, now: Date): Promise<number> {
    const [row] = await db.select({ used: count() }).from(restoAiRuns)
        .where(and(eq(restoAiRuns.locationId, locationId), gte(restoAiRuns.createdAt, monthStart(now)), ne(restoAiRuns.status, 'failed')));
    return row.used;
}

export async function getAiUsage(db: any, ai: RestoAi | null, location: RestoLocationRow, now = new Date()): Promise<AiUsageDto> {
    const settings = parseLocationSettings(location.settings);
    return {
        available: ai !== null && isRestoFeatureEnabled(settings, 'ai'),
        usedThisMonth: await usedThisMonth(db, location.id, now),
        monthlyLimit: settings.aiMonthlyLimit,
    };
}

/**
 * Pide algo a la IA y lo guarda como propuesta. Nunca cambia datos del negocio: eso lo hace el
 * command de siempre cuando una persona acepta. `actor` null = lo pidió un cliente o una tarea.
 */
export async function suggest<T extends z.ZodTypeAny>(
    db: any,
    ai: RestoAi | null,
    input: { location: RestoLocationRow; actor: RestoActor | null; feature: string; request: RestoAiRequest; output: T; now?: Date; /** La respuesta trae datos de clientes: se cuenta el uso, pero no se guarda. */ personal?: boolean },
): Promise<{ runId: string; output: z.output<T> }> {
    const { location } = input;
    const settings = parseLocationSettings(location.settings);
    if (!ai || !isRestoFeatureEnabled(settings, 'ai')) throw new DomainError('feature_disabled', 'La asistencia con IA no está disponible en este local.');
    if (await usedThisMonth(db, location.id, input.now ?? new Date()) >= settings.aiMonthlyLimit) {
        throw new DomainError('precondition_failed', 'Llegaste al tope mensual de usos de IA. El dueño puede subirlo en Ajustes.', { reason: 'ai_limit' });
    }
    const [run] = await db.insert(restoAiRuns).values({
        accountId: location.accountId, locationId: location.id, feature: input.feature, createdByUserId: input.actor?.userId ?? null,
    }).returning({ id: restoAiRuns.id });
    let output: z.output<T>;
    try {
        output = input.output.parse(JSON.parse(await ai(input.request)));
    } catch (error) {
        await db.update(restoAiRuns).set({ status: 'failed' }).where(eq(restoAiRuns.id, run.id));
        console.warn(`[resto] la IA falló en ${input.feature}`, error instanceof Error ? error.message : error);
        throw new DomainError('conflict', 'La IA no pudo responder. Inténtalo de nuevo en un momento.', { reason: 'ai_unavailable' });
    }
    await db.update(restoAiRuns).set({ status: 'suggested', output: input.personal ? null : output }).where(eq(restoAiRuns.id, run.id));
    return { runId: run.id, output };
}

/** Registra qué hizo el equipo con la propuesta. Solo cuenta la primera decisión. */
export async function decideAiRun(dbOrTx: any, locationId: string, runId: string, status: Extract<RestoAiStatus, 'accepted' | 'edited' | 'discarded'>): Promise<void> {
    await dbOrTx.update(restoAiRuns).set({ status, decidedAt: new Date() })
        .where(and(eq(restoAiRuns.id, runId), eq(restoAiRuns.locationId, locationId), inArray(restoAiRuns.status, ['suggested'])));
}
