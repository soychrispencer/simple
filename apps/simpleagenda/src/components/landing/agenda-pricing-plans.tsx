'use client';

import { useState } from 'react';
import { IconCheck } from '@tabler/icons-react';
import {
    AGENDA_PLAN_CATALOG,
    AGENDA_PRICING,
    formatAgendaProAnnualMonthlyPrice,
} from '@simple/utils';
import { PlanCta } from './agenda-cta';

type BillingCycle = 'monthly' | 'annual';

/** Total con IVA (19 %), para que nadie se sorprenda al pagar. */
function withVat(netClp: number, annual: boolean): string {
    const total = Math.round(netClp * 1.19).toLocaleString('es-CL');
    return `Total con IVA: $${total} ${annual ? 'al año' : 'al mes'}`;
}

export function AgendaPricingPlans() {
    const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
    const annual = billingCycle === 'annual';

    const plans = [
        {
            id: 'free',
            name: AGENDA_PLAN_CATALOG.free.name,
            price: '$0',
            priceDetail: '/ mes',
            annualDetail: null,
            withVat: null,
            description: 'Recibe citas desde tu enlace y organiza tu agenda sin costo.',
            // El detalle de las canceladas queda en la comparación y en las preguntas frecuentes.
            lead: `Hasta ${AGENDA_PRICING.free.monthlyBookings} citas nuevas al mes, para siempre`,
            features: [
                AGENDA_PLAN_CATALOG.free.features[1],
                'Enlace de reservas, agenda y ficha de clientes',
                'Confirmaciones y recordatorios por correo + wa.me manual',
            ],
            action: 'gratis' as const,
        },
        {
            id: 'pro',
            name: AGENDA_PLAN_CATALOG.pro.name,
            price: annual ? `$${AGENDA_PRICING.proAnnualTotalNetClp.toLocaleString('es-CL')}` : `$${AGENDA_PLAN_CATALOG.pro.priceMonthlyNetClp.toLocaleString('es-CL')}`,
            priceDetail: annual ? '+ IVA / año' : '+ IVA / mes',
            annualDetail: annual ? `Equivale a aprox. ${formatAgendaProAnnualMonthlyPrice()}` : null,
            withVat: withVat(annual ? AGENDA_PRICING.proAnnualTotalNetClp : AGENDA_PLAN_CATALOG.pro.priceMonthlyNetClp, annual),
            description: 'Todo incluido para 1 profesional: tu web con dominio propio, cobros y WhatsApp automático.',
            lead: 'Citas, servicios y ubicaciones sin límites',
            features: [
                AGENDA_PLAN_CATALOG.pro.features[1],
                AGENDA_PLAN_CATALOG.pro.features[2],
                AGENDA_PLAN_CATALOG.pro.features[3],
                AGENDA_PLAN_CATALOG.pro.features[4],
                'Publicidad en Instagram, Facebook y Google',
            ],
            action: 'pro' as const,
        },
        {
            id: 'enterprise',
            name: AGENDA_PLAN_CATALOG.business.name,
            price: annual ? `$${AGENDA_PRICING.teamsAnnualTotalNetClp.toLocaleString('es-CL')}` : `$${AGENDA_PRICING.teamsMonthlyNetClp.toLocaleString('es-CL')}`,
            priceDetail: annual ? '+ IVA / año' : '+ IVA / mes',
            annualDetail: annual ? `Equivale a aprox. ${AGENDA_PRICING.teamsAnnualMonthlyEquivalentNetClp.toLocaleString('es-CL')} + IVA / mes` : null,
            withVat: withVat(annual ? AGENDA_PRICING.teamsAnnualTotalNetClp : AGENDA_PRICING.teamsMonthlyNetClp, annual),
            description: AGENDA_PLAN_CATALOG.business.description,
            lead: AGENDA_PLAN_CATALOG.business.features[0],
            features: [
                AGENDA_PLAN_CATALOG.business.features[1],
                AGENDA_PLAN_CATALOG.business.features[2],
                AGENDA_PLAN_CATALOG.business.features[3],
                'Publicidad en Instagram, Facebook y Google',
            ],
            action: 'enterprise' as const,
        },
    ];

    return (
        <>
            <div className="mt-7 flex flex-col gap-3 sm:mt-8 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm font-medium text-[var(--fg-secondary)]">Elige cómo pagar Pro y Negocios</p>
                <div className="inline-flex w-full rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-1 sm:w-auto" role="group" aria-label="Frecuencia de pago">
                    <button
                        type="button"
                        aria-pressed={!annual}
                        onClick={() => setBillingCycle('monthly')}
                        className={`min-h-10 flex-1 rounded-lg px-4 text-sm font-semibold transition-colors sm:flex-none ${!annual ? 'bg-[var(--bg)] text-[var(--fg)] shadow-sm' : 'text-[var(--fg-secondary)]'}`}
                    >
                        Mensual
                    </button>
                    <button
                        type="button"
                        aria-pressed={annual}
                        onClick={() => setBillingCycle('annual')}
                        className={`min-h-10 flex-1 rounded-lg px-4 text-sm font-semibold transition-colors sm:flex-none ${annual ? 'bg-[var(--bg)] text-[var(--fg)] shadow-sm' : 'text-[var(--fg-secondary)]'}`}
                    >
                        Anual <span className="ml-1 text-[var(--fg-secondary)]">· Ahorra {AGENDA_PRICING.proAnnualDiscountPct}%</span>
                    </button>
                </div>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[var(--fg-muted)]" aria-live="polite">
                {annual ? 'El total anual se cobra por adelantado y se renueva cada 12 meses. Los precios son netos + IVA.' : 'Los planes pagados se renuevan según el ciclo elegido. Los precios son netos + IVA.'}
            </p>

            <div className="mt-4 grid grid-cols-1 items-stretch gap-4 sm:mt-5 lg:grid-cols-3 lg:gap-5">
                {plans.map((plan) => {
                    const isPro = plan.action === 'pro';
                    return (
                        <article
                            key={plan.id}
                            className={`agenda-panel agenda-plan-card relative flex min-w-0 flex-col p-6 sm:p-7 ${isPro ? 'agenda-plan-featured' : ''}`}
                        >
                            <div className="agenda-plan-card__heading flex min-h-7 items-center justify-between gap-3">
                                <h3 className="text-xl font-bold">{plan.name}</h3>
                                {isPro ? (
                                    <span className="agenda-plan-featured__badge rounded-full px-2.5 py-1 text-2xs font-bold">Recomendado</span>
                                ) : null}
                            </div>

                            <div className="agenda-plan-card__price mt-5">
                                <p className="flex min-h-11 flex-wrap items-baseline gap-x-2 gap-y-1 leading-tight">
                                    <span className="agenda-numeral text-4xl font-bold sm:text-5xl">{plan.price}</span>
                                    <span className="text-xs font-medium text-[var(--fg-secondary)]">{plan.priceDetail}</span>
                                </p>
                                {plan.annualDetail ? (
                                    <p className="mt-2 text-xs leading-relaxed text-[var(--fg-muted)]">{plan.annualDetail}</p>
                                ) : null}
                                {plan.withVat ? (
                                    <p className="mt-1 text-xs leading-relaxed text-[var(--fg-muted)]">{plan.withVat}</p>
                                ) : null}
                            </div>

                            <p className="agenda-plan-card__description mt-3 text-sm leading-relaxed text-[var(--fg-secondary)]">
                                {plan.description}
                            </p>

                            <div className="mt-5 flex-1 border-t border-[var(--border)] pt-5">
                                <p className="agenda-plan-feature-lead mb-3 text-sm font-bold">{plan.lead}</p>
                                <ul className="mb-6 space-y-3 text-sm leading-relaxed text-[var(--fg-secondary)]">
                                    {plan.features.map((feature) => (
                                        <li key={feature} className="flex items-start gap-2.5">
                                            <IconCheck
                                                size={16}
                                                className={`mt-0.5 shrink-0 ${isPro ? 'text-[var(--agenda-lime)]' : 'text-[var(--fg-muted)]'}`}
                                                stroke={2.5}
                                            />
                                            <span>{feature}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>

                            <PlanCta
                                plan={plan.action}
                                billingCycle={billingCycle}
                                className={`agenda-button mt-auto min-h-11 w-full ${isPro ? '' : 'agenda-button--secondary'}`}
                            />
                        </article>
                    );
                })}
            </div>
        </>
    );
}
