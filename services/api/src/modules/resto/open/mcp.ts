import { z } from 'zod';
import { isDomainError } from '../../platform/domain/errors.js';
import { OPERATIONS, runOperation, type OperationContext } from './operations.js';

/**
 * Servidor MCP sin sesión: cada petición se basta sola. Habla la versión 2026-07-28
 * y contesta el saludo de las anteriores, que aún usan muchos asistentes.
 * https://modelcontextprotocol.io/specification
 */
export const MCP_VERSION = '2026-07-28';
const LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26'];
const SERVER = { name: 'simpleresto', title: 'SimpleResto', version: '1.0.0' };
const TTL_MS = 5 * 60_000;

export type McpReply = { status: number; body: unknown | null };
type Headers = (name: string) => string | undefined;

const requestSchema = z.object({ jsonrpc: z.literal('2.0'), id: z.union([z.string(), z.number()]).optional(), method: z.string(), params: z.record(z.string(), z.unknown()).optional() });

const tools = (ctx: OperationContext) => OPERATIONS.filter((item) => ctx.key.scopes.includes(item.scope)).map((item) => ({
    name: item.name, title: item.title, description: item.description,
    inputSchema: z.toJSONSchema(item.input, { io: 'input' }),
    annotations: { readOnlyHint: item.scope === 'read' || item.scope === 'sales', destructiveHint: Boolean(item.destructive), idempotentHint: item.idempotent, openWorldHint: false },
}));

export async function handleMcp(ctx: OperationContext, raw: unknown, header: Headers): Promise<McpReply> {
    const parsed = requestSchema.safeParse(raw);
    if (!parsed.success) return { status: 400, body: { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Petición inválida.' } } };
    const { id, method, params = {} } = parsed.data;
    // Una notificación no espera respuesta.
    if (id === undefined) return { status: 202, body: null };
    const ok = (result: Record<string, unknown>): McpReply => ({ status: 200, body: { jsonrpc: '2.0', id, result: { resultType: 'complete', ...result } } });
    const fail = (status: number, code: number, message: string, data?: unknown): McpReply => ({ status, body: { jsonrpc: '2.0', id, error: { code, message, ...(data ? { data } : {}) } } });

    const meta = params._meta as Record<string, unknown> | undefined;
    const version = header('mcp-protocol-version');
    const asked = String(meta?.['io.modelcontextprotocol/protocolVersion'] ?? version ?? '');
    if (method !== 'initialize' && asked && asked !== MCP_VERSION && !LEGACY.includes(asked)) {
        return fail(400, -32022, 'Versión del protocolo no disponible.', { supported: [MCP_VERSION, ...LEGACY], requested: asked });
    }
    if (asked === MCP_VERSION && method !== 'initialize') {
        const name = method === 'tools/call' ? params.name : undefined;
        if (version !== asked || header('mcp-method') !== method || (name !== undefined && header('mcp-name') !== name)) return fail(400, -32020, 'Las cabeceras no coinciden con la petición.');
    }

    const instructions = `Local: ${ctx.location.name}. Usa get_menu antes de crear pedidos y confirma con la persona antes de crear o anular uno.`;
    const capabilities = { tools: {} };
    switch (method) {
        case 'server/discover':
            return ok({ supportedVersions: [MCP_VERSION, ...LEGACY], capabilities, instructions, ttlMs: TTL_MS, cacheScope: 'private', _meta: { 'io.modelcontextprotocol/serverInfo': SERVER } });
        case 'initialize': {
            const wanted = String(params.protocolVersion ?? '');
            return ok({ protocolVersion: LEGACY.includes(wanted) ? wanted : LEGACY[0], capabilities, serverInfo: SERVER, instructions });
        }
        case 'ping':
            return ok({});
        case 'tools/list':
            return ok({ tools: tools(ctx), ttlMs: TTL_MS, cacheScope: 'private' });
        case 'tools/call': {
            const definition = OPERATIONS.find((item) => item.name === params.name && ctx.key.scopes.includes(item.scope));
            if (!definition) return fail(200, -32602, 'No existe esa herramienta o la llave no tiene permiso.');
            try {
                const result = await runOperation(ctx, definition, params.arguments) as Record<string, unknown>;
                return ok({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: false });
            } catch (error) {
                // El asistente puede corregirse si sabe qué falló; lo inesperado no se le cuenta.
                if (!isDomainError(error)) console.error('[resto] herramienta MCP', definition.name, error);
                return ok({ content: [{ type: 'text', text: isDomainError(error) ? error.message : 'Ocurrió un error inesperado. Intenta de nuevo.' }], isError: true });
            }
        }
        default:
            return fail(404, -32601, 'Método no disponible.');
    }
}
