import { PanelEmptyState } from '@simple/ui/panel';

export const newId = () => crypto.randomUUID().slice(0, 8);

export function toLocalInput(iso: string | null | undefined): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const fromLocalInput = (value: string): string | null => (value ? new Date(value).toISOString() : null);

export function Empty({ children }: { children: React.ReactNode }) {
    return <PanelEmptyState title={null} description={children} />;
}

export const messageOf = (err: unknown, fallback = 'No pudimos completar la acción.') => (err instanceof Error ? err.message : fallback);
