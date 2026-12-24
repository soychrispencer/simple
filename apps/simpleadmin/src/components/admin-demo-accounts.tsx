'use client';

import { useCallback, useEffect, useState } from 'react';
import { API_BASE } from '@simple/config';
import { PanelButton, PanelNotice, PanelPageHeader, usePanelConfirm } from '@simple/ui/panel';

type Industry = { id: string; label: string; profession: string };
type DemoAccount = { email: string; slug: string; displayName: string | null };
type Loaded = { url: string; clients: number; appointments: number };

/** Cuentas demo de SimpleAgenda para presentaciones: se elige el rubro y se llenan de nuevo. */
export function AdminDemoAccounts() {
    const { confirm } = usePanelConfirm();
    const [industries, setIndustries] = useState<Industry[]>([]);
    const [accounts, setAccounts] = useState<DemoAccount[]>([]);
    const [email, setEmail] = useState('');
    const [industry, setIndustry] = useState('psicologia');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [loaded, setLoaded] = useState<Loaded | null>(null);

    const load = useCallback(async () => {
        const response = await fetch(`${API_BASE}/api/admin/demo-accounts`, { credentials: 'include' });
        const json = await response.json().catch(() => null) as { ok?: boolean; error?: string; industries?: Industry[]; accounts?: DemoAccount[] } | null;
        if (!response.ok || !json?.ok) return setError(json?.error ?? 'No pudimos cargar las cuentas demo.');
        setIndustries(json.industries ?? []);
        setAccounts(json.accounts ?? []);
        setEmail((current) => current || (json.accounts?.[0]?.email ?? ''));
    }, []);

    useEffect(() => { void load(); }, [load]);

    const submit = async () => {
        const label = industries.find((item) => item.id === industry)?.label ?? industry;
        if (!await confirm({
            title: '¿Reemplazar los datos de esta agenda?', message: `Se borrará todo lo que tenga la agenda de ${email.trim()} y se llenará con datos de ejemplo de ${label}.`,
            confirmLabel: 'Borrar y llenar', tone: 'danger',
        })) return;
        setBusy(true);
        setError('');
        setLoaded(null);
        const response = await fetch(`${API_BASE}/api/admin/demo-accounts`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, industry }),
        }).catch(() => null);
        const json = await response?.json().catch(() => null) as (Loaded & { ok?: boolean; error?: string }) | null | undefined;
        setBusy(false);
        if (!response?.ok || !json?.ok) return setError(json?.error ?? 'No pudimos cargar los datos demo.');
        setLoaded(json);
        void load();
    };

    return (
        <div className="container-app panel-page space-y-6 py-6">
            <PanelPageHeader title="Cuentas demo" description="Para presentaciones: una agenda completa, con datos inventados del rubro que elijas." />

            <section className="space-y-4 rounded-2xl border border-border bg-surface p-5">
                <label className="block space-y-1.5">
                    <span className="text-sm font-medium text-fg">Correo de la cuenta demo</span>
                    <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} list="demo-emails" placeholder="demo@tucorreo.cl" className="form-input w-full" />
                    <datalist id="demo-emails">{accounts.map((account) => <option key={account.email} value={account.email} />)}</datalist>
                    <span className="block text-xs text-fg-muted">Primero regístrala en SimpleAgenda. Solo sirve una cuenta recién creada o una que ya sea demo.</span>
                </label>
                <label className="block space-y-1.5">
                    <span className="text-sm font-medium text-fg">Rubro de la presentación</span>
                    <select value={industry} onChange={(event) => setIndustry(event.target.value)} className="form-select w-full">
                        {industries.map((item) => <option key={item.id} value={item.id}>{item.label} · {item.profession}</option>)}
                    </select>
                </label>
                <PanelButton variant="accent" onClick={() => void submit()} disabled={busy || !email.trim() || !industries.length}>
                    {busy ? 'Cargando datos…' : 'Cargar datos demo'}
                </PanelButton>
            </section>

            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            {loaded ? (
                <PanelNotice tone="success">
                    Listo: {loaded.clients} pacientes o clientes y {loaded.appointments} citas.{' '}
                    <a href={loaded.url} target="_blank" rel="noreferrer" className="font-semibold underline">Ver la página pública</a>. Para el panel, entra a SimpleAgenda con la cuenta demo.
                </PanelNotice>
            ) : null}
        </div>
    );
}
