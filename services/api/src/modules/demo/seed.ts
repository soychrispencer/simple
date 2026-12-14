/**
 * Llena una cuenta demo de SimpleAgenda (borra lo anterior). Solo escribe en cuentas
 * vacías o ya marcadas como demo: nunca sobre la agenda de un profesional real.
 */
import { and, eq, inArray, isNull, ne } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    agendaAppointments, agendaAuditEvents, agendaAutoMessageSends, agendaAvailabilityRules, agendaBlockedSlots,
    agendaClientAttachments, agendaClientPacks, agendaClients, agendaClientTagAssignments, agendaClientTags,
    agendaConsentSignatures, agendaGroupAttendees, agendaLocations, agendaNotificationEvents, agendaNpsResponses,
    agendaPacks, agendaPayments, agendaProfessionalProfiles, agendaPromotions, agendaReferrals, agendaServices,
    agendaSessionNotes, agendaWaitlistEntries, metaAdCampaigns, metaAdCredits, users,
} from '../../db/schema.js';
import type { DemoIndustry } from './industries.js';
import { planDemoAgenda, santiagoDate, santiagoDay } from './plan.js';

const WEB_ORIGIN = 'https://simpleagenda.app';
type Profile = typeof agendaProfessionalProfiles.$inferSelect;
export type DemoSeedResult = { ok: true; slug: string; url: string; clients: number; appointments: number } | { ok: false; error: string };

/** Por qué no se puede usar una cuenta como demo; null si se puede. */
async function refusal(profile: Profile): Promise<string | null> {
    if (profile.isDemo) return null;
    if (profile.isPublished || profile.customDomain) return 'Esa cuenta ya tiene una página publicada. Usa una cuenta recién creada.';
    if (profile.googleRefreshToken || profile.mpAccessToken) return 'Esa cuenta tiene Google Calendar o Mercado Pago conectado. Usa una cuenta recién creada.';
    const [client] = await db.select({ id: agendaClients.id }).from(agendaClients).where(eq(agendaClients.professionalId, profile.id)).limit(1);
    const [appointment] = await db.select({ id: agendaAppointments.id }).from(agendaAppointments).where(eq(agendaAppointments.professionalId, profile.id)).limit(1);
    const [campaign] = await db.select({ id: metaAdCampaigns.id }).from(metaAdCampaigns).where(eq(metaAdCampaigns.userId, profile.userId)).limit(1);
    const [credit] = await db.select({ id: metaAdCredits.id }).from(metaAdCredits).where(eq(metaAdCredits.userId, profile.userId)).limit(1);
    if (client || appointment || campaign || credit) return 'Esa cuenta ya tiene pacientes, citas o publicidad. Usa una cuenta recién creada.';
    return null;
}

export async function seedDemoAgenda(profileId: string, industry: DemoIndustry, now = new Date()): Promise<DemoSeedResult> {
    const [profile] = await db.select().from(agendaProfessionalProfiles).where(eq(agendaProfessionalProfiles.id, profileId)).limit(1);
    if (!profile) return { ok: false, error: 'No encontramos la agenda de esa cuenta.' };
    const reason = await refusal(profile);
    if (reason) return { ok: false, error: reason };

    const [taken] = await db.select({ id: agendaProfessionalProfiles.id }).from(agendaProfessionalProfiles)
        .where(and(eq(agendaProfessionalProfiles.slug, `demo-${industry.id}`), ne(agendaProfessionalProfiles.id, profile.id))).limit(1);
    const slug = taken ? `demo-${industry.id}-${profile.id.slice(0, 4)}` : `demo-${industry.id}`;
    const image = (name: string) => `${WEB_ORIGIN}/hero/${name}.webp`;
    const { clients, appointments } = planDemoAgenda(industry, now);
    const mine = <T extends { professionalId: unknown }>(table: T) => eq(table.professionalId as typeof agendaClients.professionalId, profile.id);

    await db.transaction(async (tx) => {
        const oldClients = await tx.select({ id: agendaClients.id }).from(agendaClients).where(eq(agendaClients.professionalId, profile.id));
        if (oldClients.length) await tx.delete(agendaClientTagAssignments).where(inArray(agendaClientTagAssignments.clientId, oldClients.map((row) => row.id)));
        // El orden respeta las referencias entre tablas.
        for (const table of [
            agendaClientAttachments, agendaClientPacks, agendaGroupAttendees, agendaNpsResponses, agendaSessionNotes,
            agendaPayments, agendaConsentSignatures, agendaAutoMessageSends, agendaNotificationEvents, agendaWaitlistEntries,
            agendaAuditEvents, agendaReferrals, agendaAppointments, agendaPromotions, agendaBlockedSlots,
            agendaAvailabilityRules, agendaLocations, agendaPacks, agendaServices, agendaClients, agendaClientTags,
        ]) await tx.delete(table).where(mine(table));
        // Las campañas con una orden de pago real se conservan.
        await tx.delete(metaAdCampaigns).where(and(eq(metaAdCampaigns.userId, profile.userId), eq(metaAdCampaigns.vertical, 'agenda'), isNull(metaAdCampaigns.paymentOrderId)));

        const content = {
            heroHeadline: industry.headline,
            heroSubheadline: `${industry.profession} en ${industry.city}. Reserva tu hora en línea.`,
            aboutTitle: 'Sobre mí',
            aboutText: industry.bio,
            highlightsTitle: 'Cómo trabajo',
            highlights: industry.highlights,
            seoTitle: `${industry.displayName} · ${industry.profession} en ${industry.city}`,
            seoDescription: `${industry.headline} Reserva tu hora con ${industry.displayName} en ${industry.city}.`,
            faqs: industry.faqs,
        };
        await tx.update(agendaProfessionalProfiles).set({
            isDemo: true, slug, isPublished: true, listedInDirectory: false,
            displayName: industry.displayName, profession: industry.profession, headline: industry.headline, bio: industry.bio,
            avatarUrl: image(industry.avatar), coverUrl: image(industry.cover),
            city: industry.city, region: 'Región Metropolitana', address: industry.address,
            servesOnline: industry.services.some((item) => item.online), servesPresential: true,
            bookingWindowDays: 30, minNoticeHours: 12, cancellationHours: 24, acceptingBookings: true,
            confirmationMode: 'auto', allowsRecurrentBooking: true,
            encuadre: 'Puedes cambiar o cancelar tu hora hasta 24 horas antes desde el correo de confirmación.',
            requiresAdvancePayment: false, acceptsCash: true, acceptsTransfer: true, acceptsMp: false, acceptsPaymentLink: false,
            bankTransferData: { bank: 'Banco de ejemplo', accountType: 'Cuenta corriente', accountNumber: '000000000', holderName: industry.displayName, holderRut: '11.111.111-1', holderEmail: 'demo@example.com' },
            whatsappRemindersEnabled: false, surveyAutoEnabled: false, weeklySummaryEnabled: false,
            monthlyGoalKind: 'revenue', monthlyGoalTarget: 1_500_000,
            operatorSiteLayout: 'studio', operatorSiteColorMode: 'light', operatorSiteAccentColor: industry.accent,
            operatorSiteLandingConfig: {
                version: 1,
                brief: { audience: '', differentiators: '', credentials: '', tone: 'profesional' },
                draft: content, published: content, publishedAt: now.toISOString(),
            },
            plan: 'pro_plus', planExpiresAt: new Date(now.getTime() + 365 * 86_400_000), updatedAt: now,
        }).where(eq(agendaProfessionalProfiles.id, profile.id));
        await tx.update(users).set({ name: industry.displayName, avatarUrl: image(industry.avatar), primaryVertical: 'agenda', updatedAt: now })
            .where(eq(users.id, profile.userId));

        const services = await tx.insert(agendaServices).values(industry.services.map((item, position) => ({
            professionalId: profile.id, name: item.name, description: item.description, durationMinutes: item.minutes,
            price: String(item.price), isOnline: item.online, isPresential: true, position,
        }))).returning({ id: agendaServices.id });
        await tx.insert(agendaLocations).values({
            professionalId: profile.id, name: `Consulta ${industry.city}`, addressLine: industry.address,
            city: industry.city, region: 'Región Metropolitana', isDefault: true,
        });
        await tx.insert(agendaAvailabilityRules).values(industry.days.map((dayOfWeek) => ({
            professionalId: profile.id, dayOfWeek, startTime: industry.hours.start, endTime: industry.hours.end,
        })));

        const savedClients = await tx.insert(agendaClients).values(clients.map((client) => ({
            professionalId: profile.id, firstName: client.firstName, lastName: client.lastName, phone: client.phone,
            acquisitionSource: client.source, city: industry.city, createdAt: client.createdAt, updatedAt: client.createdAt,
            // Sin mensajes automáticos para personas inventadas.
            autoMessagesOptOutAt: now,
        }))).returning({ id: agendaClients.id });

        const campaign = async (kind: 'active' | 'finished', startOffset: number, endOffset: number, spendClp: number, impressions: number, clicks: number) => {
            const startAt = santiagoDate(santiagoDay(now, startOffset), '09:00');
            const endAt = santiagoDate(santiagoDay(now, endOffset), '23:00');
            const [row] = await tx.insert(metaAdCampaigns).values({
                userId: profile.userId, vertical: 'agenda', targetType: 'agenda_profile', targetId: profile.id, targetLabel: industry.displayName,
                destinationUrl: `${WEB_ORIGIN}/${slug}`, headline: industry.adHeadline, primaryText: industry.adText, imageUrl: image(industry.cover),
                geo: { mode: 'local', city: industry.city, radiusKm: 10, ageMin: 18, ageMax: 65 },
                dailyBudgetClp: 5000, durationDays: 14, budgetClp: 70_000, feePercent: 20, feeClp: 14_000, vatPercent: 19, vatClp: 15_960, chargeClp: 99_960,
                status: kind === 'active' ? 'active' : 'completed', paymentStatus: 'paid', paidAt: startAt, startAt, endAt,
                spendClp, impressions, clicks, channels: ['meta', 'google'],
                channelStats: {
                    meta: { status: kind === 'active' ? 'active' : 'completed', spendClp: Math.round(spendClp * 0.6), impressions: Math.round(impressions * 0.75), clicks: Math.round(clicks * 0.55) },
                    google: { status: kind === 'active' ? 'active' : 'completed', spendClp: spendClp - Math.round(spendClp * 0.6), impressions: impressions - Math.round(impressions * 0.75), clicks: clicks - Math.round(clicks * 0.55) },
                },
                // Sin ids externos no se sincroniza; las fechas evitan correos de «aprobado».
                approvedEmailAt: startAt, settledAt: kind === 'finished' ? endAt : null, createdAt: startAt,
            }).returning({ id: metaAdCampaigns.id });
            return row!.id;
        };
        const campaignIds = { active: await campaign('active', -6, 8, 41_000, 9_800, 190), finished: await campaign('finished', -42, -28, 70_000, 17_400, 380) };

        const savedAppointments = await tx.insert(agendaAppointments).values(appointments.map((item) => {
            const service = industry.services[item.service]!;
            const client = clients[item.client]!;
            return {
                professionalId: profile.id, serviceId: services[item.service]!.id, clientId: savedClients[item.client]!.id,
                clientName: `${client.firstName} ${client.lastName}`, clientPhone: client.phone,
                startsAt: item.startsAt, endsAt: item.endsAt, durationMinutes: service.minutes, modality: item.modality,
                location: item.modality === 'presential' ? industry.address : null, status: item.status, price: String(service.price),
                paymentStatus: item.payment?.status ?? 'not_required',
                cancelledAt: item.status === 'cancelled' ? item.createdAt : null, cancelledBy: item.status === 'cancelled' ? 'client' : null,
                reminderSentAt: now, reminder30minSentAt: now, whatsappReminderSentAt: now,
                metaAdCampaignId: item.campaign ? campaignIds[item.campaign] : null,
                createdAt: item.createdAt, updatedAt: item.createdAt,
            };
        })).returning({ id: agendaAppointments.id });

        const payments = appointments.flatMap((item, index) => item.payment ? [{
            professionalId: profile.id, appointmentId: savedAppointments[index]!.id, clientId: savedClients[item.client]!.id,
            amount: String(industry.services[item.service]!.price), method: item.payment.method, status: item.payment.status,
            paidAt: item.payment.paidAt, createdAt: item.endsAt, updatedAt: item.endsAt,
        }] : []);
        if (payments.length) await tx.insert(agendaPayments).values(payments);
    });

    return { ok: true, slug, url: `${WEB_ORIGIN}/${slug}`, clients: clients.length, appointments: appointments.length };
}
