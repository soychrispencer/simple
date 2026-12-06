'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IconCircleCheck, IconCircleDashed, IconClock } from '@tabler/icons-react';
import { PanelCard, PanelPageFrame, PanelPageHeader, PanelStatusBadge } from '@simple/ui/panel';
import { useResto } from '@/components/resto-context';
import { RESTO_BUSINESS_TYPES, RESTO_COUNTRIES, restoCatalogApi } from '@/lib/resto-api';

type Step = { id: string; title: string; description: string; state: 'done' | 'todo' | 'soon'; href?: string; cta?: string };

export default function PanelHomePage() {
    const { activeLocation } = useResto();
    const catalogEnabled = Boolean(activeLocation?.flags.catalog);
    const locationId = activeLocation?.id ?? null;
    /** Productos a la venta en este local; null mientras carga o si la carta no está activa. */
    const [menuCounts, setMenuCounts] = useState<{ total: number; sellable: number } | null>(null);

    useEffect(() => {
        if (!catalogEnabled || !locationId) return;
        let cancelled = false;
        void restoCatalogApi.get(locationId).then((result) => {
            if (!cancelled && result.ok) {
                setMenuCounts({
                    total: result.data.products.length,
                    sellable: result.data.products.filter((product) => product.sellable).length,
                });
            }
        });
        return () => {
            cancelled = true;
        };
    }, [catalogEnabled, locationId]);

    if (!activeLocation) return null;

    const typeLabel = RESTO_BUSINESS_TYPES.find((item) => item.id === activeLocation.businessType)?.label ?? 'Negocio';
    const countryLabel = RESTO_COUNTRIES.find((item) => item.code === activeLocation.countryCode)?.label ?? activeLocation.countryCode;
    const hasContact = Boolean(activeLocation.addressLine && activeLocation.phone);
    const taxPercent = activeLocation.settings.taxRateBasisPoints / 100;

    // Checklist calculado solo con datos reales del local; nada simulado.
    const steps: Step[] = [
        {
            id: 'location',
            title: 'Local creado',
            description: `${typeLabel} en ${countryLabel}, operando en ${activeLocation.currency}.`,
            state: 'done',
        },
        {
            id: 'contact',
            title: 'Dirección y teléfono',
            description: hasContact ? 'Tus clientes sabrán dónde encontrarte.' : 'Completa los datos de contacto del local.',
            state: hasContact ? 'done' : 'todo',
            href: '/panel/ajustes',
            cta: 'Completar',
        },
        {
            id: 'taxes',
            title: 'Impuestos de tus precios',
            description: `Tus precios ${activeLocation.settings.pricesIncludeTax ? 'incluyen' : 'no incluyen'} impuesto (${taxPercent.toLocaleString('es-CL')} %). Puedes cambiarlo en Ajustes.`,
            state: 'done',
            href: '/panel/ajustes',
            cta: 'Revisar',
        },
        catalogEnabled
            ? {
                id: 'menu',
                title: 'Carta',
                description: menuCounts?.sellable
                    ? `Tienes ${menuCounts.sellable} ${menuCounts.sellable === 1 ? 'producto' : 'productos'} a la venta.`
                    : menuCounts?.total
                        ? 'Ningún producto está a la venta ahora. Revisa borradores y agotados.'
                        : 'Agrega tus productos con su precio.',
                state: menuCounts?.sellable ? 'done' : 'todo',
                href: '/panel/menu',
                cta: menuCounts?.sellable ? 'Ver menú' : menuCounts?.total ? 'Revisar' : 'Agregar',
            }
            : {
                id: 'menu',
                title: 'Carta',
                description: 'Crea tus categorías, productos y precios. Disponible en la próxima etapa.',
                state: 'soon',
            },
        {
            id: 'sell',
            title: 'Primera venta',
            description: 'Vende desde el punto de venta y cobra en caja. Disponible en una próxima etapa.',
            state: 'soon',
        },
    ];

    const pending = steps.filter((step) => step.state === 'todo').length;

    return (
        <PanelPageFrame>
            <PanelPageHeader
                title={activeLocation.name}
                description={pending > 0 ? `Te ${pending === 1 ? 'falta 1 paso' : `faltan ${pending} pasos`} para dejar tu local listo.` : 'Tu local está configurado.'}
            />
            <PanelCard className="mt-6">
                <ol className="divide-y" style={{ borderColor: 'var(--border)' }}>
                    {steps.map((step) => (
                        <li key={step.id} className="flex items-start gap-3 py-4 first:pt-0 last:pb-0">
                            <StepIcon state={step.state} />
                            <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                    <p className="font-medium">{step.title}</p>
                                    {step.state === 'soon' ? <PanelStatusBadge label="Próximamente" tone="neutral" size="xs" /> : null}
                                </div>
                                <p className="mt-0.5 text-sm" style={{ color: 'var(--fg-muted)' }}>{step.description}</p>
                            </div>
                            {step.state !== 'soon' && step.href ? (
                                <Link
                                    href={step.href}
                                    className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium"
                                    style={step.state === 'todo' ? { color: 'var(--accent-ink)', background: 'var(--accent-soft)' } : { color: 'var(--fg-muted)' }}
                                >
                                    {step.cta}
                                </Link>
                            ) : null}
                        </li>
                    ))}
                </ol>
            </PanelCard>
        </PanelPageFrame>
    );
}

function StepIcon({ state }: { state: Step['state'] }) {
    if (state === 'done') return <IconCircleCheck size={22} className="mt-0.5 shrink-0" style={{ color: 'var(--color-success, #16a34a)' }} aria-label="Completo" />;
    if (state === 'soon') return <IconClock size={22} className="mt-0.5 shrink-0" style={{ color: 'var(--fg-muted)' }} aria-label="Próximamente" />;
    return <IconCircleDashed size={22} className="mt-0.5 shrink-0" style={{ color: 'var(--accent-ink)' }} aria-label="Pendiente" />;
}
