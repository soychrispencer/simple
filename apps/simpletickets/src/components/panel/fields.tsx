'use client';

import { useId } from 'react';

export const newId = () => crypto.randomUUID().slice(0, 8);

export function toLocalInput(iso: string | null | undefined): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const fromLocalInput = (value: string): string | null => (value ? new Date(value).toISOString() : null);

type FieldProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & { label: string; hint?: string; value: string | number; onChange: (value: string) => void };

export function Field({ label, hint, value, onChange, className, ...rest }: FieldProps) {
    const id = useId();
    return (
        <div className={className}>
            <label htmlFor={id} className="tk-label">{label}</label>
            <input id={id} className="tk-input" value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
            {hint ? <p className="tk-hint">{hint}</p> : null}
        </div>
    );
}

export function AreaField({ label, hint, value, onChange, rows = 3, placeholder }: { label: string; hint?: string; value: string; onChange: (value: string) => void; rows?: number; placeholder?: string }) {
    const id = useId();
    return (
        <div>
            <label htmlFor={id} className="tk-label">{label}</label>
            <textarea id={id} rows={rows} placeholder={placeholder} className="tk-area" value={value} onChange={(e) => onChange(e.target.value)} />
            {hint ? <p className="tk-hint">{hint}</p> : null}
        </div>
    );
}

export function SelectField({ label, hint, value, onChange, options, className }: { label: string; hint?: string; value: string; onChange: (value: string) => void; options: Array<{ value: string; label: string }>; className?: string }) {
    const id = useId();
    return (
        <div className={className}>
            <label htmlFor={id} className="tk-label">{label}</label>
            <select id={id} className="tk-input" value={value} onChange={(e) => onChange(e.target.value)}>
                {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            {hint ? <p className="tk-hint">{hint}</p> : null}
        </div>
    );
}

export function Toggle({ label, hint, checked, onChange, children }: { label: string; hint?: string; checked: boolean; onChange: (value: boolean) => void; children?: React.ReactNode }) {
    return (
        <div className="border-b border-(--border) py-3 last:border-0">
            <label className="flex cursor-pointer items-start justify-between gap-4">
                <span><span className="block text-sm font-medium text-(--fg)">{label}</span>{hint ? <span className="mt-0.5 block text-xs text-(--fg-muted)">{hint}</span> : null}</span>
                <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
                <span aria-hidden className="relative mt-0.5 h-6 w-10 shrink-0 rounded-full bg-(--border-strong) transition after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition peer-checked:bg-(--accent) peer-checked:after:translate-x-4 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-(--accent)" />
            </label>
            {checked && children ? <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">{children}</div> : null}
        </div>
    );
}

export function Empty({ children }: { children: React.ReactNode }) {
    return <p className="rounded-xl border border-dashed border-(--border) p-6 text-center text-sm text-(--fg-muted)">{children}</p>;
}

export const messageOf = (err: unknown, fallback = 'No pudimos completar la acción.') => (err instanceof Error ? err.message : fallback);
