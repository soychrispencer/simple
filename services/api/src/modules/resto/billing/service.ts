import { isPlatformLaunchActive } from '@simple/utils';
import { SUBSCRIPTION_PLANS_BY_VERTICAL, type SubscriptionPlanRecord } from '../../advertising/types.js';
import { requirePermission, RESTO_VERTICAL, type RestoActor } from '../tenant/service.js';

/** Suscripción vigente del negocio en `modules/subscriptions` del Core. */
export type RestoSubscriptionRecord = {
    planSlug: string;
    planName: string;
    status: string;
    billingCycle: 'monthly' | 'annual';
    priceMonthly: number;
    currency: string;
    startedAt: Date;
    expiresAt: Date | null;
};
export type LoadRestoSubscription = (userId: string, accountId: string) => Promise<RestoSubscriptionRecord | null>;

type PlanDto = Pick<SubscriptionPlanRecord, 'id' | 'name' | 'description' | 'priceMonthly' | 'currency' | 'features'>;

export type RestoPlanDto = {
    plan: PlanDto;
    /** Etapa de lanzamiento: sin cobro de suscripción. */
    launch: boolean;
    /** null = usa el plan gratuito, sin suscripción contratada. */
    subscription: { status: string; billingCycle: 'monthly' | 'annual'; startedAt: string; expiresAt: string | null } | null;
    /** Planes pagados que se pueden contratar hoy. */
    upgrades: PlanDto[];
};

const toPlan = ({ id, name, description, priceMonthly, currency, features }: SubscriptionPlanRecord): PlanDto => ({ id, name, description, priceMonthly, currency, features });

/** Plan del negocio (no del local): una suscripción cubre todos sus locales. */
export async function getRestoPlan(actor: RestoActor, load: LoadRestoSubscription): Promise<RestoPlanDto> {
    requirePermission(actor, 'location:manage');
    const catalog = SUBSCRIPTION_PLANS_BY_VERTICAL[RESTO_VERTICAL];
    const free = catalog.find((plan) => plan.id === 'free')!;
    const current = await load(actor.userId, actor.businessId);
    const active = current?.status === 'active' ? current : null;
    const matched = active ? catalog.find((plan) => plan.id === active.planSlug) : free;
    const launch = isPlatformLaunchActive(RESTO_VERTICAL);
    return {
        // Un plan retirado del catálogo sigue mostrando lo que el negocio contrató.
        plan: matched ? toPlan(matched) : { ...toPlan(free), id: active!.planSlug, name: active!.planName, description: '', priceMonthly: active!.priceMonthly, currency: active!.currency },
        launch,
        subscription: active && {
            status: active.status,
            billingCycle: active.billingCycle,
            startedAt: active.startedAt.toISOString(),
            expiresAt: active.expiresAt?.toISOString() ?? null,
        },
        upgrades: launch ? [] : catalog.filter((plan) => plan.id !== 'free' && plan.id !== active?.planSlug).map(toPlan),
    };
}
