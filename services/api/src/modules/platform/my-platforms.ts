import { and, eq, inArray, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    accountUsers,
    agendaProfessionalProfiles,
    listings,
    serenataMusicians,
    serenataOwners,
    subscriptionPlans,
    subscriptions,
    ticketEvents,
    ticketOrganizers,
    tiendaProducts,
    tiendaStores,
} from '../../db/schema.js';

export type MyPlatform = {
    vertical: 'agenda' | 'autos' | 'propiedades' | 'serenatas' | 'tickets' | 'tiendas';
    /** La persona ya usa esta plataforma (tiene perfil, tienda, eventos o publicaciones). */
    active: boolean;
    planLabel: string | null;
    detail: string | null;
};

function planLabelFor(planId: string | null | undefined): string {
    if (planId === 'enterprise' || planId === 'business' || planId === 'producer') return 'Negocios';
    if (planId === 'pro' || planId === 'pro_plus' || planId === 'event_pro') return 'Pro';
    return 'Gratis';
}

/** Qué plataformas Simple usa la persona y con qué plan, para Mi cuenta › Tus plataformas. */
export async function listMyPlatforms(userId: string): Promise<MyPlatform[]> {
    const [agendaProfile] = await db
        .select({ plan: agendaProfessionalProfiles.plan, isPublished: agendaProfessionalProfiles.isPublished })
        .from(agendaProfessionalProfiles)
        .where(eq(agendaProfessionalProfiles.userId, userId))
        .limit(1);
    const [owner] = await db.select({ id: serenataOwners.id }).from(serenataOwners).where(eq(serenataOwners.userId, userId)).limit(1);
    const [musician] = await db.select({ id: serenataMusicians.id }).from(serenataMusicians).where(eq(serenataMusicians.userId, userId)).limit(1);
    const listingRows = await db
        .select({ vertical: listings.vertical, count: sql<number>`count(*)::int` })
        .from(listings)
        .where(and(eq(listings.ownerId, userId), inArray(listings.vertical, ['autos', 'propiedades'])))
        .groupBy(listings.vertical);

    const userAccountRows = await db
        .select({ accountId: accountUsers.accountId })
        .from(accountUsers)
        .where(eq(accountUsers.userId, userId));
    const accountIds = userAccountRows.map((r) => r.accountId);

    const [storesRows, tiendaProdRows, ticketOrgRows, ticketEventRows, subscriptionRows] = await Promise.all([
        accountIds.length
            ? db
                .select({ displayName: tiendaStores.displayName, isVerified: tiendaStores.isVerified })
                .from(tiendaStores)
                .where(inArray(tiendaStores.accountId, accountIds))
                .limit(1)
            : Promise.resolve([]),
        accountIds.length
            ? db
                .select({ count: sql<number>`count(*)::int` })
                .from(tiendaProducts)
                .where(and(inArray(tiendaProducts.accountId, accountIds), eq(tiendaProducts.status, 'active')))
            : Promise.resolve([{ count: 0 }]),
        accountIds.length
            ? db
                .select({ displayName: ticketOrganizers.displayName })
                .from(ticketOrganizers)
                .where(inArray(ticketOrganizers.accountId, accountIds))
                .limit(1)
            : Promise.resolve([]),
        accountIds.length
            ? db
                .select({ count: sql<number>`count(*)::int` })
                .from(ticketEvents)
                .where(inArray(ticketEvents.accountId, accountIds))
            : Promise.resolve([{ count: 0 }]),
        db
            .select({ vertical: subscriptions.vertical, planId: subscriptionPlans.planId })
            .from(subscriptions)
            .innerJoin(subscriptionPlans, eq(subscriptionPlans.id, subscriptions.planId))
            .where(
                and(
                    eq(subscriptions.status, 'active'),
                    accountIds.length
                        ? or(eq(subscriptions.userId, userId), inArray(subscriptions.accountId, accountIds))!
                        : eq(subscriptions.userId, userId),
                ),
            ),
    ]);

    const paidPlan = (vertical: string) => subscriptionRows.find((row) => row.vertical === vertical)?.planId ?? null;
    const listingCount = (vertical: string) => listingRows.find((row) => row.vertical === vertical)?.count ?? 0;

    const marketplace = (vertical: 'autos' | 'propiedades'): MyPlatform => {
        const count = listingCount(vertical);
        const plan = paidPlan(vertical);
        return {
            vertical,
            active: count > 0 || Boolean(plan),
            planLabel: count > 0 || plan ? planLabelFor(plan) : null,
            detail: count > 0 ? (count === 1 ? '1 publicación' : `${count} publicaciones`) : null,
        };
    };

    const tiendaStore = storesRows[0] ?? null;
    const tiendaActiveProds = tiendaProdRows[0]?.count ?? 0;
    const tiendasPlan = paidPlan('tiendas');
    const tiendasActive = Boolean(tiendaStore || tiendaActiveProds > 0 || tiendasPlan);

    const ticketOrg = ticketOrgRows[0] ?? null;
    const ticketEventsCount = ticketEventRows[0]?.count ?? 0;
    const ticketsPlan = paidPlan('tickets');
    const ticketsActive = Boolean(ticketOrg || ticketEventsCount > 0 || ticketsPlan);

    return [
        {
            vertical: 'tiendas',
            active: tiendasActive,
            planLabel: tiendasActive ? planLabelFor(tiendasPlan) : null,
            detail: tiendaActiveProds > 0
                ? `${tiendaStore?.displayName ?? 'Tu vitrina'} · ${tiendaActiveProds} producto(s)`
                : tiendaStore
                    ? `Vitrina ${tiendaStore.displayName}`
                    : null,
        },
        {
            vertical: 'tickets',
            active: ticketsActive,
            planLabel: ticketsActive ? planLabelFor(ticketsPlan) : null,
            detail: ticketEventsCount > 0
                ? `${ticketEventsCount} evento(s) creado(s)`
                : ticketOrg
                    ? `Productora ${ticketOrg.displayName}`
                    : null,
        },
        {
            vertical: 'agenda',
            active: Boolean(agendaProfile),
            planLabel: agendaProfile ? planLabelFor(paidPlan('agenda') ?? agendaProfile.plan) : null,
            detail: agendaProfile ? (agendaProfile.isPublished ? 'Página publicada' : 'Página sin publicar') : null,
        },
        marketplace('autos'),
        marketplace('propiedades'),
        {
            vertical: 'serenatas',
            active: Boolean(owner || musician),
            planLabel: owner || musician ? planLabelFor(paidPlan('serenatas')) : null,
            detail: owner ? 'Dueño de grupo' : musician ? 'Músico' : null,
        },
    ];
}
