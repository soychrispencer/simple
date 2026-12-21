'use client';

import Link from 'next/link';
import { IconBrandWhatsapp, IconChevronRight, IconCreditCard } from '@tabler/icons-react';
import { PanelBlockHeader, PanelCard } from '@simple/ui/panel';
import { AgendaSettingsShell } from '@/components/panel/agenda-settings-shell';
import { AgendaGoogleCalendarIntegrationCard } from '@/components/panel/agenda-google-calendar-integration-card';
import { AgendaInstagramIntegrationCard } from '@/components/panel/agenda-instagram-integration-card';

function IntegrationLink({ href, icon, title, description }: {
    href: string;
    icon: React.ReactNode;
    title: string;
    description: string;
}) {
    return (
        <Link
            href={href}
            className="flex items-center justify-between gap-3 rounded-2xl border border-(--border) bg-(--surface) px-4 py-3 transition hover:border-(--fg-muted)/40"
        >
            <span className="flex items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-(--bg-subtle) text-fg-secondary">
                    {icon}
                </span>
                <span>
                    <span className="block text-sm font-semibold text-fg">{title}</span>
                    <span className="block text-xs text-fg-muted">{description}</span>
                </span>
            </span>
            <IconChevronRight size={16} className="shrink-0 text-fg-muted" aria-hidden />
        </Link>
    );
}

export default function ConfiguracionIntegracionesPage() {
    return (
        <AgendaSettingsShell
            activeKey="integraciones"
            description="Conecta SimpleAgenda con las herramientas que ya usas."
        >
            <div className="grid min-w-0 gap-6">
                <AgendaGoogleCalendarIntegrationCard />
                <AgendaInstagramIntegrationCard />
                <PanelCard size="lg" className="space-y-3">
                    <PanelBlockHeader title="Otras conexiones" className="mb-1" />
                    <IntegrationLink
                        href="/panel/cobros/como-te-pagan#mercadopago"
                        icon={<IconCreditCard size={18} />}
                        title="Mercado Pago"
                        description="Cobra con tarjeta al reservar. Se conecta en Cobros › Cómo te pagan."
                    />
                    <IntegrationLink
                        href="/panel/configuracion/avisos"
                        icon={<IconBrandWhatsapp size={18} />}
                        title="WhatsApp"
                        description="Recordatorios automáticos y su cuota del mes."
                    />
                </PanelCard>
            </div>
        </AgendaSettingsShell>
    );
}
