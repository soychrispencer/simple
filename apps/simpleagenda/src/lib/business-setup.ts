import type { BusinessSetupStep, PanelBillingAccess } from '@simple/ui/panel';
import { resolvePanelBillingAccess } from '@simple/ui/panel';
import {
    fetchAgendaAvailability,
    fetchAgendaProfile,
    fetchAgendaServices,
    hasAgendaFullAccess,
    type AgendaProfile,
} from '@/lib/agenda-api';
import {
    resolveAgendaOperatorFields,
} from '@simple/utils';
import { buildAgendaVocabFromSubtype } from '@/lib/vocabulary';

export type AgendaBusinessSetupStatus = {
    steps: BusinessSetupStep[];
    billing: PanelBillingAccess;
    propertyVisitsEnabled: boolean;
    /** Perfil ya público: se puede mostrar el banner “listo para recibir citas”. */
    isPublished: boolean;
    publicUrl: string | null;
    displayName: string | null;
};

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://simpleagenda.app').replace(/\/$/, '');

type SetupServices = Awaited<ReturnType<typeof fetchAgendaServices>>;
type SetupAvailability = Awaited<ReturnType<typeof fetchAgendaAvailability>>;

export type AgendaSetupChecks = {
    hasName: boolean;
    hasProfession: boolean;
    hasSlug: boolean;
    hasServices: boolean;
    hasAvailability: boolean;
    isPublished: boolean;
};

/** Única fuente de verdad de "qué falta": la usan Inicio, los avisos de cada página y el botón Publicar. */
export function agendaSetupChecks(
    profile: AgendaProfile | null,
    services: SetupServices,
    availability: SetupAvailability,
): AgendaSetupChecks {
    return {
        hasName: Boolean(profile?.displayName?.trim()),
        hasProfession: Boolean(profile?.profession?.trim()),
        hasSlug: Boolean(profile?.slug?.trim()),
        hasServices: services.some((service) => service.isActive !== false && (!service.kind || service.kind === 'appointment')),
        hasAvailability: Boolean(availability.alwaysOpen) || availability.rules.some(
            (rule) => rule.isActive && Boolean(rule.startTime) && Boolean(rule.endTime),
        ),
        isPublished: Boolean(profile?.isPublished),
    };
}

export function agendaCanPublish(checks: AgendaSetupChecks): boolean {
    return checks.hasName && checks.hasProfession && checks.hasSlug && checks.hasServices && checks.hasAvailability;
}

export function buildAgendaSetupSteps(checks: AgendaSetupChecks, clientsLabel: string): BusinessSetupStep[] {
    // 3 pasos rápidos para empezar a atender hoy + publicar página pública (opcional si solo agendas manual).
    return [
        {
            id: 'servicios',
            label: '1. Crea tu primer servicio',
            description: 'Qué ofreces, duración y precio (opcional).',
            href: '/panel/mis-servicios#agenda-first-service',
            complete: checks.hasServices,
        },
        {
            id: 'horarios',
            label: '2. Define tu horario',
            description: 'Días y horas en que atiendes.',
            href: '/panel/disponibilidad',
            complete: checks.hasAvailability,
        },
        {
            id: 'perfil',
            label: '3. Tu nombre y especialidad',
            description: `Cómo te verán tus ${clientsLabel} en correos y reservas.`,
            // El nombre se edita en Mi página; el rubro en Configuración › General.
            href: !checks.hasName ? '/panel/mi-pagina#agenda-public-profile' : '/panel/configuracion',
            complete: checks.hasName && checks.hasProfession,
        },
        {
            id: 'publicar',
            label: 'Publicar tu página (opcional)',
            description: 'Activa tu link si quieres que reserven solos; igual puedes agendar manualmente hoy.',
            href: checks.hasSlug ? '/panel/mi-pagina' : '/panel/mi-pagina/compartir#agenda-public-link',
            complete: checks.isPublished,
        },
    ];
}

/**
 * Camino mínimo para vender valor: perfil → servicio → horario → publicar.
 * Medios de pago quedan fuera del onboarding crítico (se configuran después).
 */
export async function fetchAgendaBusinessSetupStatus(): Promise<AgendaBusinessSetupStatus> {
    const [profile, services, availability] = await Promise.all([
        fetchAgendaProfile(),
        fetchAgendaServices(),
        fetchAgendaAvailability(),
    ]);

    const operator = resolveAgendaOperatorFields({
        accountKind: profile?.accountKind,
        operatorSubtype: profile?.operatorSubtype,
        profession: profile?.profession,
    });
    const vocab = buildAgendaVocabFromSubtype(operator.operatorSubtype);
    const billing = resolvePanelBillingAccess({
        planId: profile?.plan ?? 'free',
        planExpiresAt: profile?.planExpiresAt ?? null,
        subscriptionHref: '/panel/configuracion/plan',
    });
    // Con acceso completo (trial/pro), no mostrar expired en el carril de setup.
    const billingForSetup: PanelBillingAccess =
        profile && hasAgendaFullAccess(profile) && billing.status === 'expired'
            ? { ...billing, status: profile.plan === 'pro' || profile.plan === 'pro_plus' ? 'pro' : 'trial' }
            : billing;

    const checks = agendaSetupChecks(profile, services, availability);
    const isPublished = checks.isPublished;
    const slug = profile?.slug?.trim() || null;
    const publicUrl = slug ? `${APP_URL}/${slug}` : null;
    const appointmentSteps = buildAgendaSetupSteps(checks, vocab.clients);
    return {
        steps: appointmentSteps,
        billing: billingForSetup,
        propertyVisitsEnabled: false,
        isPublished,
        publicUrl,
        displayName: profile?.displayName?.trim() || null,
    };
}
