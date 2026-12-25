import { ACCOUNT_SECTION_DESCRIPTIONS, pickAccountTabs, type PanelAccountKey } from '@simple/ui/panel';
import type { AppMode, SerenataRole } from '@/lib/app-mode';
import type { Profiles } from '@/lib/serenatas-api';

function ownerFeaturesEnabled(profiles: Profiles): boolean {
    return Boolean(profiles.owner);
}
import { profilePanelHref } from '@/lib/panel-routes';

export const ACCOUNT_TAB_VALUES = [
    'data',
    'security',
    'musician',
    'ubicacion',
    'notifications',
    'appearance',
    'integrations',
    'subscription',
    'platforms',
    'help',
] as const;

export type AccountTab = (typeof ACCOUNT_TAB_VALUES)[number];

/** Nombre y orden salen del árbol común; aquí solo se anota la clave que usa la dirección. */
const TREE_KEYS: Partial<Record<PanelAccountKey, AccountTab>> = {
    datos: 'data',
    'perfil-musico': 'musician',
    seguridad: 'security',
    notificaciones: 'notifications',
    ubicacion: 'ubicacion',
    apariencia: 'appearance',
    integraciones: 'integrations',
    plan: 'subscription',
    plataformas: 'platforms',
    ayuda: 'help',
};
const ACCOUNT_TABS = pickAccountTabs(TREE_KEYS).map((tab) => ({ key: TREE_KEYS[tab.key] as AccountTab, label: tab.label }));

/** El mismo texto que lleva esa sección en las demás apps. */
export function accountTabDescription(tab: AccountTab): string | undefined {
    const key = (Object.keys(TREE_KEYS) as PanelAccountKey[]).find((item) => TREE_KEYS[item] === tab);
    return key ? ACCOUNT_SECTION_DESCRIPTIONS[key] : undefined;
}

const ACCOUNT_TAB_STORAGE_KEY = 'simple-serenatas:account-tab';

const LEGACY_ACCOUNT_TAB_ALIASES: Record<string, AccountTab> = {
    plan: 'subscription',
    seguridad: 'security',
    suscripcion: 'subscription',
    suscripciones: 'subscription',
    addresses: 'ubicacion',
    direcciones: 'ubicacion',
    musico: 'musician',
    'perfil-publico': 'musician',
    'datos-musico': 'musician',
    'datos-personales': 'data',
    personal: 'data',
    cuenta: 'data',
    notificaciones: 'notifications',
    apariencia: 'appearance',
    appearance: 'appearance',
    integraciones: 'integrations',
    plataformas: 'platforms',
    ayuda: 'help',
};

export function normalizeAccountTab(value: string | null | undefined): AccountTab | null {
    if (!value) return null;
    const legacy = LEGACY_ACCOUNT_TAB_ALIASES[value];
    if (legacy) return legacy;
    return isAccountTab(value) ? value : null;
}

export function isAccountTab(value: string | null | undefined): value is AccountTab {
    return Boolean(value && (ACCOUNT_TAB_VALUES as readonly string[]).includes(value));
}

function accountTabStorageKey(userId: string | null | undefined, role: SerenataRole | undefined): string | null {
    return userId ? `${ACCOUNT_TAB_STORAGE_KEY}:${userId}:${role ?? 'client'}` : null;
}

export function readStoredAccountTab(userId?: string | null, role?: SerenataRole): AccountTab | null {
    if (typeof window === 'undefined') return null;
    const key = accountTabStorageKey(userId, role);
    if (!key) return null;
    try {
        return normalizeAccountTab(window.localStorage.getItem(key));
    } catch {
        return null;
    }
}

export function storeAccountTab(tab: AccountTab, userId?: string | null, role?: SerenataRole): void {
    if (typeof window === 'undefined') return;
    const key = accountTabStorageKey(userId, role);
    if (!key) return;
    try {
        window.localStorage.setItem(key, tab);
    } catch {
        // La preferencia no debe bloquear la navegación.
    }
}

export function resolveAccountTab(
    urlTab: string | null | undefined,
    userId?: string | null,
    role?: SerenataRole,
): AccountTab {
    return normalizeAccountTab(urlTab) ?? readStoredAccountTab(userId, role) ?? 'data';
}

export function profileSectionHref(accountTab?: AccountTab): string {
    return profilePanelHref(accountTab);
}

/** Pestañas visibles según el perfil de trabajo activo y las capacidades disponibles. */
export function getAccountPillItems(
    mode: AppMode,
    profiles: Profiles,
    activeRole?: SerenataRole,
): { key: AccountTab; label: string }[] {
    const role = activeRole ?? (profiles.owner ? 'owner' : profiles.musician ? 'musician' : 'client');
    const canPay = mode === 'work' && (
        (role === 'owner' && ownerFeaturesEnabled(profiles))
        || (role === 'musician' && Boolean(profiles.musician))
    );
    const hidden = new Set<AccountTab>([
        ...(mode === 'work' && role === 'musician' && profiles.musician ? [] : ['musician' as const]),
        ...(canPay ? [] : ['subscription' as const]),
    ]);
    return ACCOUNT_TABS.filter((tab) => !hidden.has(tab.key));
}

export function isAccountTabVisible(
    tab: AccountTab,
    mode: AppMode,
    profiles: Profiles,
    activeRole?: SerenataRole,
): boolean {
    return getAccountPillItems(mode, profiles, activeRole).some((item) => item.key === tab);
}
