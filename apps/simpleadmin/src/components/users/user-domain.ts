import type { AdminSessionUser, AdminUserRole, AdminUserSnapshot, AdminUserStatus, AdminVertical } from '@/lib/api';
import { formatAgendaProMonthlyPrice, formatAgendaTeamsMonthlyPrice } from '@simple/utils';

export type VerticalFilter = 'all' | AdminVertical;
export type StatusFilter = 'all' | AdminUserStatus;
export type PlanFilter = 'all' | 'paid' | 'trial' | 'free';
export type PrimaryVerticalValue = 'none' | 'autos' | 'propiedades' | 'agenda';
export type SubscriptionStatusValue = 'active' | 'cancelled' | 'expired';
export type SerenatasProfile = 'client' | 'musician' | 'owner';

export type AdminCapabilities = {
    manageUsers: boolean;
    deleteUsers: boolean;
    sendEmail: boolean;
    manageSubscriptions: boolean;
    manageSerenatas: boolean;
};

export function capabilitiesFor(user: AdminSessionUser): AdminCapabilities {
    const unrestricted = user.role === 'superadmin';
    return {
        manageUsers: unrestricted,
        deleteUsers: unrestricted,
        sendEmail: unrestricted,
        manageSubscriptions: unrestricted,
        manageSerenatas: unrestricted,
    };
}

export const VERTICAL_OPTIONS: Array<{ value: VerticalFilter; label: string }> = [
    { value: 'all', label: 'Todas las plataformas' },
    { value: 'agenda', label: 'SimpleAgenda' },
    { value: 'autos', label: 'SimpleAutos' },
    { value: 'propiedades', label: 'SimplePropiedades' },
    { value: 'serenatas', label: 'SimpleSerenatas' },
];

export const STATUS_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
    { value: 'all', label: 'Todos los estados' },
    { value: 'verified', label: 'Verificados' },
    { value: 'active', label: 'Activos' },
    { value: 'suspended', label: 'Suspendidos' },
];

export const PLAN_FILTER_OPTIONS: Array<{ value: PlanFilter; label: string }> = [
    { value: 'all', label: 'Todos los planes' },
    { value: 'paid', label: 'Con plan de pago' },
    { value: 'trial', label: 'En prueba Pro' },
    { value: 'free', label: 'En Gratis' },
];

export const ROLE_OPTIONS: Array<{ value: AdminUserRole; label: string }> = [
    { value: 'user', label: 'Usuario' },
    { value: 'admin', label: 'Admin' },
    { value: 'superadmin', label: 'Superadmin' },
];

export const PRIMARY_VERTICAL_OPTIONS: Array<{ value: PrimaryVerticalValue; label: string }> = [
    { value: 'none', label: 'Sin plataforma base' },
    { value: 'agenda', label: 'SimpleAgenda' },
    { value: 'autos', label: 'SimpleAutos' },
    { value: 'propiedades', label: 'SimplePropiedades' },
];

export const SUBSCRIPTION_STATUS_OPTIONS: Array<{ value: SubscriptionStatusValue; label: string }> = [
    { value: 'active', label: 'Activa' },
    { value: 'cancelled', label: 'Cancelada' },
    { value: 'expired', label: 'Expirada' },
];

export const PLAN_OPTIONS: Record<AdminVertical, Array<{ value: string; label: string }>> = {
    agenda: [
        { value: 'free', label: 'Gratis' },
        { value: 'pro', label: `Pro · ${formatAgendaProMonthlyPrice()}` },
        { value: 'enterprise', label: `Negocios · ${formatAgendaTeamsMonthlyPrice()}` },
    ],
    autos: [{ value: 'free', label: 'Gratis' }, { value: 'pro', label: 'Pro' }, { value: 'enterprise', label: 'Enterprise' }],
    propiedades: [{ value: 'free', label: 'Gratis' }, { value: 'pro', label: 'Pro' }, { value: 'enterprise', label: 'Enterprise' }],
    serenatas: [{ value: 'free', label: 'Gratis' }, { value: 'pro', label: 'Pro' }],
    fans: [
        { value: 'free', label: 'Gratis' },
        { value: 'impulse', label: 'Impulso' },
        { value: 'pro', label: 'Pro' },
        { value: 'studio', label: 'Estudio' },
    ],
};

export const SERENATAS_PROFILE_OPTIONS: Array<{ value: SerenatasProfile; label: string }> = [
    { value: 'client', label: 'Cliente' },
    { value: 'musician', label: 'Músico' },
    { value: 'owner', label: 'Proveedor' },
];

export function formatDateTime(value: number | null): string {
    if (!value) return 'Sin registro';
    return new Intl.DateTimeFormat('es-CL', {
        day: '2-digit',
        month: '2-digit',
        year: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    }).format(new Date(value));
}

export function statusLabel(status: AdminUserStatus): string {
    if (status === 'verified') return 'Verificado';
    if (status === 'suspended') return 'Suspendido';
    return 'Activo';
}

export function roleLabel(role: AdminUserRole): string {
    if (role === 'superadmin') return 'Superadmin';
    if (role === 'admin') return 'Admin';
    return 'Usuario';
}

export function verticalLabel(vertical: AdminVertical | null): string {
    return VERTICAL_OPTIONS.find((option) => option.value === vertical)?.label ?? 'Sin plataforma';
}

export function activitySummary(user: AdminUserSnapshot): string {
    return user.lastLoginAt ? `Último ingreso ${formatDateTime(user.lastLoginAt)}` : `Registro ${formatDateTime(user.createdAt)}`;
}

export function platformSummary(user: AdminUserSnapshot): string {
    return user.platformAccesses.length ? user.platformAccesses.map((access) => access.label).join(', ') : 'Sin plataforma activada';
}

export function statusTone(status: AdminUserStatus): 'success' | 'warning' | 'danger' {
    if (status === 'verified') return 'success';
    if (status === 'suspended') return 'danger';
    return 'warning';
}

export function getSubscriptionSummary(user: AdminUserSnapshot, vertical: AdminVertical): string {
    if (vertical === 'serenatas') {
        const provider = user.subscriptions?.serenatasProvider ?? user.subscriptions?.serenatas;
        const musician = user.subscriptions?.serenatasMusician;
        const summary = (label: string, item: typeof provider) => item
            ? `${label}: ${item.planId || 'free'} · ${item.status}`
            : null;
        const profiles = [summary('Proveedor', provider), summary('Músico', musician)].filter(Boolean);
        return profiles.length ? profiles.join(' | ') : 'Sin plan';
    }
    const item = user.subscriptions?.[vertical];
    if (!item) return 'Sin plan';
    const plan = vertical === 'agenda' && 'plan' in item ? item.plan : 'planId' in item ? item.planId : null;
    if (vertical === 'agenda') {
        if (item.status === 'trial') return 'Prueba Pro · 30 días';
        if (plan === 'enterprise') return item.status === 'expired' ? 'Negocios vencido' : 'Negocios activo';
        if (plan === 'pro') return item.status === 'expired' ? 'Pro vencido' : 'Pro activo';
        if (plan === 'pro_plus') return item.status === 'expired' ? 'Pro vencido' : 'Pro (legado) activo';
        return 'Gratis';
    }
    return `${plan || 'free'}${item.status ? ` · ${item.status}` : ''}`;
}

export function primaryPlanBadge(user: AdminUserSnapshot): { label: string; tone: 'success' | 'info' | 'warning' | 'neutral' } {
    const agenda = user.subscriptions?.agenda;
    if (agenda) {
        if (agenda.status === 'active') {
            return { label: agenda.plan === 'enterprise' ? 'Negocios' : 'Pro', tone: 'success' };
        }
        if (agenda.status === 'trial') return { label: 'Prueba Pro', tone: 'info' };
        if (agenda.status === 'expired') return { label: 'Vencido', tone: 'warning' };
    }
    for (const v of ['autos', 'propiedades', 'serenatas'] as const) {
        const sub = user.subscriptions?.[v];
        if (sub?.status === 'active') return { label: `${sub.planName || sub.planId || 'Pro'}`, tone: 'success' };
    }
    return { label: 'Gratis', tone: 'neutral' };
}

export function toDateInputValue(value: unknown): string {
    if (typeof value !== 'string' || !value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

export function dateInputToIso(value: string): string | null {
    return value ? new Date(`${value}T23:59:59.000Z`).toISOString() : null;
}
