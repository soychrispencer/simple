'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { fetchVerticalOnboarding } from '@simple/utils';
import { availableSerenataRoles } from '@/lib/app-mode';
import { useSerenata } from '@/context/serenata-context';
import type { SerenataRole } from '@/lib/app-mode';
import { serenatasApi } from '@/lib/serenatas-api';
import { PanelNotice } from '@simple/ui/panel';

const ROLE_LABELS = {
    client: 'Cliente',
    musician: 'Músico',
    owner: 'Dueño',
} as const;

/** Se cambia en el menú de la cuenta (`sidebar`). Sobre el contenido solo aparece cuando falta elegir el primero. */
export function SerenataRoleSwitcher({ sidebar = false }: { sidebar?: boolean }) {
    const { profiles, activeRole, setActiveRole, refresh, loadState } = useSerenata();
    const router = useRouter();
    const pathname = usePathname() ?? '/panel';
    // La dirección cambia después de montar el panel: por eso se observa y no se lee una sola vez.
    const requestedRole = useSearchParams()?.get('setup_serenata_role') ?? null;
    const roles = availableSerenataRoles(profiles);
    const missingRoles = (['client', 'musician', 'owner'] as const).filter((role) => !roles.includes(role));
    const [creatingRole, setCreatingRole] = useState<SerenataRole | null>(null);
    const handledIntent = useRef(false);
    const [error, setError] = useState<string | null>(null);

    const createProfile = async (role: SerenataRole, fromWelcome = false) => {
        setError(null);
        setCreatingRole(role);
        try {
            const response = role === 'client'
                ? await serenatasApi.saveClientProfile({})
                : role === 'musician'
                    ? await serenatasApi.saveMusicianProfile({ hasInstrument: false, hasMariachiAttire: false })
                    : await serenatasApi.registerOwner();
            if (!response.ok) {
                setError(response.error ?? 'No pudimos crear el perfil. Intenta nuevamente.');
                return;
            }
            setActiveRole(role);
            try {
                await refresh();
            } catch {
                // La recarga automática de perfiles puede terminar después del cambio de pantalla.
            }
            router.replace(
                role === 'owner'
                    ? '/panel/mi-negocio'
                    : role === 'musician'
                        ? '/panel/mi-cuenta?account_tab=musician'
                        : fromWelcome
                            ? '/mariachis'
                            : '/panel/mi-cuenta?account_tab=data',
            );
        } catch {
            setError('No pudimos crear el perfil. Intenta nuevamente.');
        } finally {
            setCreatingRole(null);
        }
    };

    const createProfileRef = useRef(createProfile);
    createProfileRef.current = createProfile;

    // Viene de la bienvenida: ya eligió su perfil, así que se crea y entra directo.
    useEffect(() => {
        if (sidebar || loadState !== 'ready' || handledIntent.current) return;
        if (requestedRole !== 'client' && requestedRole !== 'musician' && requestedRole !== 'owner') return;
        handledIntent.current = true;

        void fetchVerticalOnboarding('serenatas').then(async (onboarding) => {
            const confirmed = onboarding?.status === 'completed' && !onboarding.shouldShow && onboarding.answers.serenataRole === requestedRole;
            if (confirmed && !profiles[requestedRole]) {
                await createProfileRef.current(requestedRole, true);
                return;
            }
            if (confirmed) setActiveRole(requestedRole);
            router.replace(pathname, { scroll: false });
        }).catch(() => setError('No pudimos preparar tu perfil. Recarga el panel para continuar.'));
    }, [loadState, pathname, profiles, requestedRole, router, setActiveRole, sidebar]);

    const handleRoleChange = async (value: string) => {
        setError(null);
        if (value.startsWith('create:')) {
            const role = value.slice('create:'.length) as SerenataRole;
            await createProfile(role);
            return;
        }

        const role = value as SerenataRole;
        if (!roles.includes(role)) return;
        setActiveRole(role);
        router.replace('/panel');
    };

    const label = roles.length > 0 ? 'Trabajando como' : 'Empieza con';
    const select = (
        <select
            aria-label={roles.length > 0 ? 'Cambiar perfil activo' : 'Elegir perfil de SimpleSerenatas'}
            value={roles.includes(activeRole) ? activeRole : ''}
            disabled={creatingRole != null}
            onChange={(event) => void handleRoleChange(event.target.value)}
            className={sidebar ? 'simple-side__select' : 'form-select form-input--sm min-w-0 flex-1 font-medium'}
        >
            <option value="" disabled>{roles.length > 0 ? 'Seleccionar perfil' : 'Elige un perfil'}</option>
            {roles.length > 0 ? (
                <optgroup label="Tus perfiles">
                    {roles.map((role) => (
                        <option key={role} value={role}>{ROLE_LABELS[role]}</option>
                    ))}
                </optgroup>
            ) : null}
            {missingRoles.length > 0 ? (
                <optgroup label={roles.length > 0 ? 'Agregar perfil' : 'Crear perfil'}>
                    {missingRoles.map((role) => (
                        <option key={role} value={`create:${role}`}>
                            {creatingRole === role ? 'Creando…' : `Crear perfil: ${ROLE_LABELS[role]}`}
                        </option>
                    ))}
                </optgroup>
            ) : null}
        </select>
    );

    if (sidebar) {
        return (
            <label className="grid gap-1">
                <span className="simple-side__muted text-sm">{label}</span>
                {select}
                {error ? <span role="alert" className="text-sm">{error}</span> : null}
            </label>
        );
    }

    const choosing = loadState === 'ready' && roles.length === 0;
    // En el computador el perfil se elige en el menú de la cuenta: aquí no queda un hueco.
    if (!creatingRole && !choosing && !error) return null;

    return (
        <div className={`container-app flex flex-col items-end gap-2 pt-3 lg:pt-0 lg:pb-4 ${creatingRole || error ? '' : 'lg:hidden'}`}>
            {creatingRole ? <PanelNotice className="w-full"><p>Preparando tu perfil de {ROLE_LABELS[creatingRole].toLowerCase()}…</p></PanelNotice> : null}
            {choosing && !creatingRole ? (
                <label className="flex w-full items-center gap-2 lg:hidden">
                    <span className="shrink-0 text-sm text-(--fg-muted)">{label}</span>
                    {select}
                </label>
            ) : null}
            {error ? <p role="alert" className="max-w-full text-right text-xs text-(--danger)">{error}</p> : null}
        </div>
    );
}
