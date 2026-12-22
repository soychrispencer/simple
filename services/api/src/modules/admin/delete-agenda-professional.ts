import { eq, inArray } from 'drizzle-orm';

/**
 * Borra un perfil de SimpleAgenda con todo lo que cuelga de él (clientes, citas, servicios, pagos…).
 * Lo usan la eliminación de un usuario y la eliminación de un perfil suelto desde SimpleAdmin.
 */
export async function deleteAgendaProfessionalData(
    tx: any,
    tables: Record<string, any>,
    professionalId: string,
): Promise<void> {
    const {
        agendaClients,
        agendaPacks,
        agendaClientTagAssignments,
        agendaClientAttachments,
        agendaClientPacks,
        agendaConsentSignatures,
        agendaWaitlistEntries,
        agendaAutoMessageSends,
        agendaGroupAttendees,
        agendaNpsResponses,
        agendaSessionNotes,
        agendaPayments,
        agendaAppointments,
        agendaReferrals,
        agendaPromotions,
        agendaClientTags,
        agendaBlockedSlots,
        agendaAvailabilityRules,
        agendaLocations,
        agendaServices,
        agendaAuditEvents,
        agendaNotificationEvents,
        agendaProfessionalProfiles,
    } = tables;

    const clientRows = await tx
        .select({ id: agendaClients.id })
        .from(agendaClients)
        .where(eq(agendaClients.professionalId, professionalId));
    const clientIds = clientRows.map((r: { id: string }) => r.id);

    const packRows = await tx
        .select({ id: agendaPacks.id })
        .from(agendaPacks)
        .where(eq(agendaPacks.professionalId, professionalId));
    const packIds = packRows.map((r: { id: string }) => r.id);

    if (agendaConsentSignatures) {
        await tx.delete(agendaConsentSignatures).where(eq(agendaConsentSignatures.professionalId, professionalId));
    }
    if (agendaWaitlistEntries) {
        await tx.delete(agendaWaitlistEntries).where(eq(agendaWaitlistEntries.professionalId, professionalId));
    }
    if (agendaAutoMessageSends) {
        await tx.delete(agendaAutoMessageSends).where(eq(agendaAutoMessageSends.professionalId, professionalId));
    }
    if (clientIds.length > 0) {
        await tx.delete(agendaClientTagAssignments).where(inArray(agendaClientTagAssignments.clientId, clientIds));
        await tx.delete(agendaClientAttachments).where(inArray(agendaClientAttachments.clientId, clientIds));
        await tx.delete(agendaClientPacks).where(inArray(agendaClientPacks.clientId, clientIds));
    }
    if (packIds.length > 0) {
        await tx.delete(agendaClientPacks).where(inArray(agendaClientPacks.packId, packIds));
    }
    await tx.delete(agendaGroupAttendees).where(eq(agendaGroupAttendees.professionalId, professionalId));

    await tx.delete(agendaNpsResponses).where(eq(agendaNpsResponses.professionalId, professionalId));
    await tx.delete(agendaSessionNotes).where(eq(agendaSessionNotes.professionalId, professionalId));
    await tx.delete(agendaPayments).where(eq(agendaPayments.professionalId, professionalId));
    await tx.delete(agendaAppointments).where(eq(agendaAppointments.professionalId, professionalId));
    await tx.delete(agendaReferrals).where(eq(agendaReferrals.professionalId, professionalId));
    await tx.delete(agendaPromotions).where(eq(agendaPromotions.professionalId, professionalId));
    await tx.delete(agendaPacks).where(eq(agendaPacks.professionalId, professionalId));
    await tx.delete(agendaClientTags).where(eq(agendaClientTags.professionalId, professionalId));
    if (clientIds.length > 0) {
        await tx.delete(agendaClients).where(inArray(agendaClients.id, clientIds));
    }
    await tx.delete(agendaBlockedSlots).where(eq(agendaBlockedSlots.professionalId, professionalId));
    await tx.delete(agendaAvailabilityRules).where(eq(agendaAvailabilityRules.professionalId, professionalId));
    await tx.delete(agendaLocations).where(eq(agendaLocations.professionalId, professionalId));
    await tx.delete(agendaServices).where(eq(agendaServices.professionalId, professionalId));
    await tx.delete(agendaAuditEvents).where(eq(agendaAuditEvents.professionalId, professionalId));
    await tx.delete(agendaNotificationEvents).where(eq(agendaNotificationEvents.professionalId, professionalId));
    await tx.delete(agendaProfessionalProfiles).where(eq(agendaProfessionalProfiles.id, professionalId));
}
