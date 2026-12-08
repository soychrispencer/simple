import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    agendaProfessionalProfiles,
    listings,
    serenataMusicians,
    serenataOwners,
    subscriptionPlans,
    subscriptions,
} from '../../db/schema.js';

export type MyPlatform = {
    vertical: 'agenda' | 'autos' | 'propiedades' | 'serenatas';
    /** La persona ya usa esta plataforma (tiene perfil o publicaciones). */
    active: boolean;
    planLabel: string | null;
    detail: string | null;
};

function planLabelFor(planId: string | null | undefined): string {
    if (planId === 'enterprise' || planId === 'business') return 'Negocios';
    if (planId === 'pro' || planId === 'pro_plus') return 'Pro';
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
    const subscriptionRows = await db
        .select({ vertical: subscriptions.vertical, planId: subscriptionPlans.planId })
        .from(subscriptions)
        .innerJoin(subscriptionPlans, eq(subscriptionPlans.id, subscriptions.planId))
        .where(and(eq(subscriptions.userId, userId), eq(subscriptions.status, 'active')));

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

    return [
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
