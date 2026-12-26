'use client';

import { SimpleAction } from '@simple/ui/layout';
import { useAgendaSignup, type AgendaCtaLocation } from './use-agenda-signup';

/** Botón de registro de la portada; isla de cliente con el texto según sesión. */
export function AgendaCta({ location }: { location: AgendaCtaLocation }) {
    const { label, start } = useAgendaSignup();

    return (
        <div className="w-full max-w-sm">
            <SimpleAction onClick={() => start(location)}>{label}</SimpleAction>
        </div>
    );
}

type PlanCtaProps = {
    plan: 'pro' | 'enterprise' | 'gratis';
    billingCycle?: 'monthly' | 'annual';
    className?: string;
};

/** Botón de cada plan; el texto y el destino dependen de la sesión. */
export function PlanCta({ plan, billingCycle = 'monthly', className }: PlanCtaProps) {
    const { label, startPlan } = useAgendaSignup();
    const text = plan === 'pro'
        ? `Contratar Pro${billingCycle === 'annual' ? ' anual' : ''}`
        : plan === 'enterprise'
            ? `Contratar Negocios${billingCycle === 'annual' ? ' anual' : ''}`
            : label;

    return (
        <button type="button" onClick={() => startPlan(plan, billingCycle)} className={className}>
            {text}
        </button>
    );
}
