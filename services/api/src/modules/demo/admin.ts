import { eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { agendaProfessionalProfiles, users } from '../../db/schema.js';
import { DEMO_INDUSTRIES } from './industries.js';
import { seedDemoAgenda, type DemoSeedResult } from './seed.js';

export async function listDemoAccounts() {
    const accounts = await db.select({ email: users.email, slug: agendaProfessionalProfiles.slug, displayName: agendaProfessionalProfiles.displayName, updatedAt: agendaProfessionalProfiles.updatedAt })
        .from(agendaProfessionalProfiles)
        .innerJoin(users, eq(users.id, agendaProfessionalProfiles.userId))
        .where(eq(agendaProfessionalProfiles.isDemo, true));
    return { industries: DEMO_INDUSTRIES.map(({ id, label, profession }) => ({ id, label, profession })), accounts };
}

export async function loadDemoAccount(
    input: { email: string; industry: string },
    ensureProfile: (row: typeof users.$inferSelect) => Promise<{ id: string } | null | undefined>,
): Promise<DemoSeedResult> {
    const industry = DEMO_INDUSTRIES.find((item) => item.id === input.industry);
    if (!industry) return { ok: false, error: 'Elige un rubro.' };
    const email = input.email.trim().toLowerCase();
    const [user] = email ? await db.select().from(users).where(sql`lower(${users.email}) = ${email}`).limit(1) : [];
    if (!user) return { ok: false, error: 'No hay una cuenta con ese correo. Regístrala primero en SimpleAgenda.' };
    if (user.role !== 'user') return { ok: false, error: 'Una cuenta de administrador no puede ser demo.' };
    const profile = await ensureProfile(user);
    if (!profile) return { ok: false, error: 'No pudimos preparar la agenda de esa cuenta.' };
    return seedDemoAgenda(profile.id, industry);
}
