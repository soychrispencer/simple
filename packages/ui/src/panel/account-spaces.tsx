'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { IconBuildingStore, IconCheck, IconPlus, IconUser } from '@tabler/icons-react';
import { createBusinessWorkspace, fetchCurrentAccountContext, switchCurrentAccount, type AccountMembership } from '@simple/utils';

type AccountContext = NonNullable<Awaited<ReturnType<typeof fetchCurrentAccountContext>>>;

/** Con qué cuentas puede trabajar la persona: la suya y las de los negocios donde participa. */
export function useAccountSpaces(userId: string | undefined, onLoaded?: (context: AccountContext) => void) {
    const [loaded, setLoaded] = useState<{ userId: string; context: AccountContext } | null>(null);

    useEffect(() => {
        if (!userId) return;
        let active = true;
        void fetchCurrentAccountContext().then((context) => {
            if (!active || !context) return;
            setLoaded({ userId, context });
            onLoaded?.(context);
        }).catch(() => undefined);
        return () => { active = false; };
    }, [onLoaded, userId]);

    // Nunca se muestran los espacios de otra persona tras un cambio de sesión.
    const context = loaded && loaded.userId === userId ? loaded.context : null;
    // Quien trabaja solo con su cuenta no tiene nada que elegir.
    return context && context.memberships.length > 1 ? <PanelAccountSpaces context={context} /> : undefined;
}

function spaceDetail({ account, role }: AccountMembership) {
    if (account?.isPersonal) return 'Tu cuenta personal';
    if (role === 'owner') return 'Tu negocio';
    return role === 'admin' ? 'Administras este negocio' : 'Trabajas en este negocio';
}

/** «Trabajas en»: va dentro del menú de la cuenta, en computador y en el celular. */
function PanelAccountSpaces({ context: { account, memberships } }: { context: AccountContext }) {
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [creating, setCreating] = useState(false);
    const [name, setName] = useState('');

    const run = useCallback(async (action: () => Promise<{ ok: boolean; error?: string }>) => {
        setSaving(true);
        setError(null);
        const result = await action().catch(() => ({ ok: false, error: undefined }));
        if (result.ok) {
            window.location.assign('/panel');
            return;
        }
        setError(result.error ?? 'No se pudo. Inténtalo de nuevo.');
        setSaving(false);
    }, []);

    const create = (event: FormEvent) => {
        event.preventDefault();
        if (name.trim()) void run(() => createBusinessWorkspace(name.trim()));
    };

    return (
        <section className="border-y border-(--border) py-2" aria-label="Trabajas en">
            <p className="px-3 py-1 text-sm text-(--fg-muted)">Trabajas en</p>
            {memberships.map((membership) => {
                const current = membership.accountId === account?.id;
                const Icon = membership.account?.isPersonal ? IconUser : IconBuildingStore;
                return (
                    <button
                        key={membership.accountId}
                        type="button"
                        disabled={saving || current}
                        aria-current={current || undefined}
                        onClick={() => void run(() => switchCurrentAccount(membership.accountId))}
                        className="simple-side__item py-1.5"
                    >
                        <Icon size={20} stroke={1.8} aria-hidden />
                        <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium text-(--fg)">{membership.account?.name ?? 'Negocio'}</span>
                            <span className="block truncate text-sm text-(--fg-muted)">{spaceDetail(membership)}</span>
                        </span>
                        {current ? <IconCheck size={20} stroke={2} aria-label="Elegida" /> : null}
                    </button>
                );
            })}
            {account?.isPersonal && !creating ? (
                <button type="button" disabled={saving} onClick={() => setCreating(true)} className="simple-side__item">
                    <IconPlus size={20} stroke={1.8} aria-hidden />
                    Agregar otro negocio
                </button>
            ) : null}
            {creating ? (
                <form onSubmit={create} className="grid gap-2 px-3 py-2">
                    <input autoFocus required maxLength={160} value={name} disabled={saving} onChange={(event) => setName(event.target.value)} aria-label="Nombre del negocio" placeholder="Nombre del negocio" className="form-input" />
                    <div className="flex gap-2">
                        <button type="submit" disabled={saving || !name.trim()} className="simple-chip simple-chip--ink">{saving ? 'Creando' : 'Crear'}</button>
                        <button type="button" disabled={saving} onClick={() => setCreating(false)} className="simple-chip simple-chip--soft">Cancelar</button>
                    </div>
                </form>
            ) : null}
            {error ? <p role="alert" className="px-3 py-1 text-sm text-(--color-error)">{error}</p> : null}
        </section>
    );
}
