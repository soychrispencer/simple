import { logger } from '@simple/logger';
import { randomBytes } from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { normalizeTimezone, resolveOperatorDisplayLabel, type OperatorTier } from '@simple/utils';
import type { AppUser } from '../../lib/domain-types.js';
import { db } from '../../db/index.js';
import { accountVerticalSettings, accounts, agendaAccountTrials, agendaProfessionalProfiles } from '../../db/schema.js';
import { runAccountMemberWrite } from '../accounts/write-access.js';
import { ensureAgendaProfileTrial } from './plan-limits.js';
import { loadCurrentSubscriptionFromDb } from '../subscriptions/persist-db.js';
import { isValidAgendaSlug } from './runtime-support.js';

type EnsurePrimaryAccount = (user: AppUser) => Promise<{ id: string }>;

function slugBaseFromUser(user: Pick<AppUser, 'name' | 'email'>): string {
    const fromName = (user.name ?? '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9-]/g, '')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
    if (fromName.length >= 3) return fromName.slice(0, 40).replace(/-+$/g, '') || 'profesional';
    const emailPart = user.email.split('@')[0]?.toLowerCase().replace(/[^a-z0-9]/g, '') ?? '';
    if (emailPart.length >= 3) return emailPart.slice(0, 40);
    return 'profesional';
}

function parseOperatorTier(value: string | null | undefined): OperatorTier | null {
    return value === 'individual' || value === 'independent' || value === 'company'
        ? value
        : null;
}

export function buildSlugCandidates(base: string): string[] {
    const cleanBase = base.slice(0, 40).replace(/-+$/g, '') || 'profesional';
    const candidates: string[] = [cleanBase];
    for (let n = 2; n <= 9; n++) {
        candidates.push(`${cleanBase}-${n}`.slice(0, 60));
    }
    return candidates;
}

async function pickUniqueSlug(user: Pick<AppUser, 'name' | 'email'>): Promise<string> {
    const base = slugBaseFromUser(user);
    const preferredCandidates = buildSlugCandidates(base);
    for (const rawCandidate of preferredCandidates) {
        if (!isValidAgendaSlug(rawCandidate).ok) continue;
        const existing = await db
            .select({ id: agendaProfessionalProfiles.id })
            .from(agendaProfessionalProfiles)
            .where(eq(agendaProfessionalProfiles.slug, rawCandidate))
            .limit(1);
        if (existing.length === 0) return rawCandidate;
    }
    for (let attempt = 0; attempt < 8; attempt++) {
        const suffix = randomBytes(2).toString('hex');
        const candidate = `${base}-${suffix}`.slice(0, 60).replace(/-+$/g, '');
        if (!isValidAgendaSlug(candidate).ok) continue;
        const existing = await db
            .select({ id: agendaProfessionalProfiles.id })
            .from(agendaProfessionalProfiles)
            .where(eq(agendaProfessionalProfiles.slug, candidate))
            .limit(1);
        if (existing.length === 0) return candidate;
    }
    return `agenda-${randomBytes(3).toString('hex')}`;
}

export function createEnsureAgendaProfile(deps: { ensurePrimaryAccountForUser: EnsurePrimaryAccount }) {
    const { ensurePrimaryAccountForUser } = deps;

    return async function ensureAgendaProfile(user: AppUser) {
        for (let attempt = 0; attempt < 3; attempt++) {
            const account = await ensurePrimaryAccountForUser(user);
            const result = await runAccountMemberWrite(db, { userId: user.id, accountId: account.id }, async (tx) => {
                const [workspace] = await tx.select({
                    accountKind: accountVerticalSettings.accountKind,
                    operatorSubtype: accountVerticalSettings.operatorSubtype,
                    operatorSubtypeCustom: accountVerticalSettings.operatorSubtypeCustom,
                })
                    .from(accountVerticalSettings)
                    .where(and(
                        eq(accountVerticalSettings.accountId, account.id),
                        eq(accountVerticalSettings.vertical, 'agenda'),
                    ))
                    .limit(1);
                const storedWorkspaceTier = parseOperatorTier(workspace?.accountKind);

                const [accountRow] = await tx.select({
                    isPersonal: accounts.isPersonal,
                    ownerUserId: accounts.ownerUserId,
                })
                    .from(accounts)
                    .where(eq(accounts.id, account.id))
                    .limit(1);
                const isBusinessAccount = Boolean(accountRow && !accountRow.isPersonal);
                const workspaceTier = accountRow && !accountRow.isPersonal
                    ? storedWorkspaceTier === 'company' ? 'company' : null
                    : storedWorkspaceTier;
                const profileTier = isBusinessAccount ? 'company' : workspaceTier;
                const [scopedProfile] = await tx.select().from(agendaProfessionalProfiles)
                    .where(and(
                        eq(agendaProfessionalProfiles.userId, user.id),
                        eq(agendaProfessionalProfiles.accountId, account.id),
                    ))
                    .limit(1)
                    .for('update');
                let existing = scopedProfile;

                // Legacy profiles can be adopted only by their owner's personal workspace.
                if (!existing && accountRow?.isPersonal && accountRow.ownerUserId === user.id) {
                    const [legacyProfile] = await tx.select().from(agendaProfessionalProfiles)
                        .where(and(
                            eq(agendaProfessionalProfiles.userId, user.id),
                            isNull(agendaProfessionalProfiles.accountId),
                        ))
                        .limit(1)
                        .for('update');
                    existing = legacyProfile;
                }

                if (existing) {
                    const updates: Partial<typeof agendaProfessionalProfiles.$inferInsert> = {};
                    if (existing.accountId !== account.id) updates.accountId = account.id;
                    if (profileTier && existing.accountKind !== profileTier) {
                        updates.accountKind = profileTier;
                    }
                    if (isBusinessAccount) {
                        // A business profile must never keep an individual activity from an
                        // earlier workspace. Company activity comes from this account's
                        // Agenda workspace; preserve legacy company details only when no
                        // workspace settings row exists yet.
                        if (workspace) {
                            const operatorSubtype = workspaceTier === 'company'
                                ? workspace.operatorSubtype ?? null
                                : null;
                            const profession = workspaceTier === 'company' && workspace.operatorSubtype
                                ? resolveOperatorDisplayLabel(
                                    'agenda',
                                    'company',
                                    workspace.operatorSubtype,
                                    workspace.operatorSubtypeCustom,
                                )
                                : null;
                            if (existing.operatorSubtype !== operatorSubtype) updates.operatorSubtype = operatorSubtype;
                            if (existing.profession !== profession) updates.profession = profession;
                        } else if (existing.accountKind !== 'company') {
                            updates.operatorSubtype = null;
                            updates.profession = null;
                        }
                    } else {
                        if (workspace?.operatorSubtype && existing.operatorSubtype !== workspace.operatorSubtype) {
                            updates.operatorSubtype = workspace.operatorSubtype;
                        }
                        if (workspaceTier && workspace?.operatorSubtype) {
                            const profession = resolveOperatorDisplayLabel(
                                'agenda',
                                workspaceTier,
                                workspace.operatorSubtype,
                                workspace.operatorSubtypeCustom,
                            );
                            if (existing.profession !== profession) updates.profession = profession;
                        }
                    }
                    const [updated] = Object.keys(updates).length > 0
                        ? await tx.update(agendaProfessionalProfiles)
                            .set({ ...updates, updatedAt: new Date() })
                            .where(eq(agendaProfessionalProfiles.id, existing.id))
                            .returning()
                        : [existing];
                    return updated ?? existing;
                }

                let plan: 'free' | 'pro' | 'pro_plus' = 'free';
                const [activeTrial] = await tx.select({ endsAt: agendaAccountTrials.endsAt })
                    .from(agendaAccountTrials)
                    .where(and(
                        eq(agendaAccountTrials.accountId, account.id),
                        gt(agendaAccountTrials.endsAt, new Date()),
                    ))
                    .limit(1);
                let planExpiresAt: Date | null = activeTrial?.endsAt ?? null;
                try {
                    const accountSubscription = await loadCurrentSubscriptionFromDb(user.id, 'agenda', account.id);
                    if (accountSubscription && ['pro', 'pro_plus', 'enterprise'].includes(accountSubscription.planSlug)) {
                        plan = accountSubscription.planSlug === 'pro_plus' ? 'pro_plus' : 'pro';
                        planExpiresAt = accountSubscription.expiresAt ?? null;
                    }
                } catch (error) {
                    logger.warn('[agenda] could not load account plan while creating a professional profile', {
                        accountId: account.id,
                        error: error instanceof Error ? error.message : String(error),
                    });
                }

                const slug = await pickUniqueSlug(user);
                const displayName = user.name?.trim() || user.email.split('@')[0] || null;
                const residenceCountry = (user.residenceCountryCode ?? 'CL').trim().toUpperCase() || 'CL';
                const profileOperatorSubtype = isBusinessAccount
                    ? workspaceTier === 'company' ? workspace?.operatorSubtype ?? null : null
                    : workspace?.operatorSubtype ?? null;
                const [profile] = await tx.insert(agendaProfessionalProfiles)
                    .values({
                        accountId: account.id,
                        userId: user.id,
                        slug,
                        displayName,
                        accountKind: profileTier ?? 'individual',
                        operatorSubtype: profileOperatorSubtype,
                        profession: workspaceTier && workspace.operatorSubtype
                            ? resolveOperatorDisplayLabel(
                                'agenda',
                                workspaceTier,
                                workspace.operatorSubtype,
                                workspace.operatorSubtypeCustom,
                            )
                            : null,
                        countryCode: residenceCountry,
                        timezone: normalizeTimezone(user.timezone),
                        plan,
                        planExpiresAt,
                    })
                    .returning();
                return profile;
            });

            if (result.ok) return ensureAgendaProfileTrial(result.value);
        }

        throw new Error('El espacio activo cambió mientras preparábamos SimpleAgenda. Actualiza la página e inténtalo nuevamente.');
    };
}
