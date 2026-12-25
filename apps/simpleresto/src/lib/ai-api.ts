import { request, type RestoTranslation } from './resto-api';
import type { RestoAiUsage } from './inventory-api';
import type { DocumentPayload } from './read-document';

/** Asistencia con IA y pronóstico (Fase 15). Nada se guarda hasta que alguien lo acepta. */
export type MenuProposal = {
    aiRunId: string;
    categories: Array<{ name: string; products: Array<{ name: string; description: string | null; amountMinor: number | null; sizes: Array<{ name: string; amountMinor: number }>; exists: boolean }> }>;
};
export type ImportMenuInput = {
    aiRunId: string;
    edited: boolean;
    publish: boolean;
    categories: Array<{ name: string; products: Array<{ name: string; description: string | null; amountMinor: number; sizes: Array<{ name: string; amountMinor: number }> }> }>;
};
export type MenuLanguage = 'en' | 'pt';
export type TranslationBatch = { aiRunId: string | null; remaining: number; items: Array<{ productId: string; version: number; name: string; description: string | null; translation: RestoTranslation }> };

export type AiSource = { title: string; period: string; facts: string[] };
export type RestoForecast = {
    date: string;
    weeks: number;
    enough: boolean;
    expectedMinor: number;
    expectedSoFarMinor: number;
    actualMinor: number;
    hours: Array<{ hour: number; expectedMinor: number; actualMinor: number }>;
};
export type DaySummary = { aiRunId: string; date: string; createdAt: string; headline: string; cause: string; action: string; sources: AiSource[]; unverified: string[]; decided: boolean };
export type ProductAdvice = 'star' | 'promote' | 'adjust' | 'remove' | 'none';
export type ProductPerformance = {
    days: number;
    unitsSold: number;
    enough: boolean;
    withoutCost: number;
    products: Array<{ productId: string; name: string; units: number; totalMinor: number; marginMinor: number | null; marginPercent: number | null; advice: ProductAdvice }>;
};
export type AiAnswer = { aiRunId: string; answer: string; sources: AiSource[]; unverified: string[] };

const base = (locationId: string) => `/locations/${locationId}`;

export const aiApi = {
    usage: (locationId: string) => request<RestoAiUsage>('GET', `${base(locationId)}/ai`),
    readMenu: (locationId: string, document: DocumentPayload) => request<MenuProposal>('POST', `${base(locationId)}/ai/menu`, { body: document }),
    importMenu: (locationId: string, input: ImportMenuInput, key: string) => request<{ created: number }>('POST', `${base(locationId)}/ai/menu/import`, { body: input, idempotencyKey: key }),
    describe: (locationId: string, input: { productId: string | null; name: string; description: string | null; details: string | null }) => request<{ aiRunId: string; description: string }>('POST', `${base(locationId)}/ai/description`, { body: input }),
    translate: (locationId: string, input: { language: MenuLanguage; name: string; description: string | null; groups: Array<{ id: string; name: string; options: Array<{ id: string; name: string }> }> }) => request<{ aiRunId: string; translation: RestoTranslation }>('POST', `${base(locationId)}/ai/translation`, { body: input }),
    translateMissing: (locationId: string, language: MenuLanguage) => request<TranslationBatch>('POST', `${base(locationId)}/ai/translations`, { body: { language } }),
    applyTranslations: (locationId: string, input: { aiRunId: string; edited: boolean; language: MenuLanguage; items: Array<{ productId: string; version: number; translation: RestoTranslation }> }, key: string) => request<{ updated: number }>('POST', `${base(locationId)}/ai/translations/apply`, { body: input, idempotencyKey: key }),
    insights: (locationId: string) => request<{ forecast: RestoForecast; summary: DaySummary | null; ai: RestoAiUsage }>('GET', `${base(locationId)}/insights`),
    products: (locationId: string) => request<ProductPerformance>('GET', `${base(locationId)}/insights/products`),
    summarize: (locationId: string) => request<DaySummary>('POST', `${base(locationId)}/ai/summary`, { body: {} }),
    ask: (locationId: string, question: string, previous: Array<{ question: string; answer: string }>) => request<AiAnswer>('POST', `${base(locationId)}/ai/ask`, { body: { question, previous } }),
    decide: (locationId: string, runId: string, decision: 'accepted' | 'edited' | 'discarded') => request<null>('POST', `${base(locationId)}/ai/runs/${runId}/decision`, { body: { decision } }),
};
