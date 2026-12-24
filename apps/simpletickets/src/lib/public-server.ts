import type { TicketEventView, TicketOrganizerView } from '@simple/types';

const API_BASE = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4000';
export const SITE_URL = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3006').replace(/\/$/, '');

async function get<T>(path: string): Promise<T | null> {
    try {
        const res = await fetch(`${API_BASE}/api/public/tickets${path}`, { cache: 'no-store' });
        if (!res.ok) return null;
        const data = await res.json() as T & { ok?: boolean };
        return data.ok ? data : null;
    } catch {
        return null;
    }
}

export async function loadPublicEvent(slug: string, code?: string | null): Promise<TicketEventView | null> {
    const qs = code?.trim() ? `?code=${encodeURIComponent(code.trim())}` : '';
    return (await get<{ event: TicketEventView }>(`/events/${encodeURIComponent(slug)}${qs}`))?.event ?? null;
}

export async function loadPublicEvents(): Promise<TicketEventView[]> {
    return (await get<{ events: TicketEventView[] }>('/events'))?.events ?? [];
}

export const loadOrganizer = (slug: string) => get<{ organizer: TicketOrganizerView; events: TicketEventView[] }>(`/organizers/${encodeURIComponent(slug)}`);

export const absoluteUrl = (url: string | null | undefined) => (!url ? null : url.startsWith('http') ? url : `${SITE_URL}${url.startsWith('/') ? '' : '/'}${url}`);
