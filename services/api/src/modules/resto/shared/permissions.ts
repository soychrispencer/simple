/**
 * Owner / Staff (ADR-014). La UI muestra solo dos roles; debajo hay permisos
 * finos que cada command exige. El rol se deriva de la membresía Core de la cuenta.
 */
export const RESTO_PERMISSIONS = [
    'location:manage',
    'team:manage',
    'catalog:write',
    'stock:write',
    'orders:write',
    'orders:cancel',
    'payments:capture',
    'discounts:apply',
    'shift:manage',
    'sales:read',
    'sensitive:read',
    'customers:write',
    'customers:manage',
    'chats:reply',
] as const;

export type RestoPermission = (typeof RESTO_PERMISSIONS)[number];
export type RestoRole = 'owner' | 'staff';

const OWNER_PERMISSIONS: readonly RestoPermission[] = RESTO_PERMISSIONS;

/** Staff vende, opera la caja y registra mermas y conteos, atiende reservas y clientes; no cambia la carta, no anula ni ve información sensible. */
const STAFF_PERMISSIONS: readonly RestoPermission[] = [
    'stock:write',
    'orders:write',
    'payments:capture',
    'shift:manage',
    'customers:write',
    'chats:reply',
];

export function restoRoleFromAccountRole(accountRole: string | null | undefined): RestoRole | null {
    if (accountRole === 'owner' || accountRole === 'admin') return 'owner';
    if (accountRole === 'agent') return 'staff';
    return null;
}

export function permissionsForRole(role: RestoRole): readonly RestoPermission[] {
    return role === 'owner' ? OWNER_PERMISSIONS : STAFF_PERMISSIONS;
}

export function roleHasPermission(role: RestoRole, permission: RestoPermission): boolean {
    return permissionsForRole(role).includes(permission);
}
