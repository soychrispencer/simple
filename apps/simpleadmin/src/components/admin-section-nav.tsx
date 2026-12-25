'use client';

import type { ReactNode } from 'react';
import { PanelHeaderTabs, PanelSectionTabs, type PanelSectionTabItem } from '@simple/ui/panel';
import type { AdminSessionUser } from '@/lib/api';

export type AdminSectionKey = 'inicio' | 'cuentas' | 'operacion' | 'crecimiento' | 'configuracion';

export function getAdminSectionTabs(
    section: AdminSectionKey,
    role: AdminSessionUser['role'],
): PanelSectionTabItem[] {
    const isSuperadmin = role === 'superadmin';

    switch (section) {
        case 'inicio':
            return [
                { key: 'resumen', label: 'Resumen', href: '/' },
                ...(isSuperadmin
                    ? [
                        { key: 'uso', label: 'Uso', href: '/uso' },
                        { key: 'sistema', label: 'Sistema', href: '/sistema' },
                    ]
                    : []),
            ];
        case 'cuentas':
            return [
                { key: 'usuarios', label: 'Usuarios', href: '/cuentas' },
                ...(isSuperadmin
                    ? [{ key: 'agenda', label: 'Agenda', href: '/cuentas/agenda' }]
                    : []),
            ];
        case 'operacion':
            return [
                { key: 'conversaciones', label: 'Conversaciones', href: '/operacion' },
                { key: 'publicaciones', label: 'Publicaciones', href: '/operacion/publicaciones' },
                { key: 'fans', label: 'Fans', href: '/operacion/fans' },
                { key: 'tickets', label: 'Tickets', href: '/tickets' },
                { key: 'tiendas', label: 'Tiendas', href: '/tiendas' },
            ];
        case 'crecimiento':
            return [
                { key: 'publicidad', label: 'Publicidad', href: '/crecimiento' },
                { key: 'novedades', label: 'Novedades', href: '/crecimiento/novedades' },
            ];
        case 'configuracion':
            return [
                { key: 'whatsapp', label: 'WhatsApp', href: '/configuracion' },
                { key: 'demo', label: 'Cuentas demo', href: '/configuracion/demo' },
            ];
    }
}

/** Muestra la página con las pestañas de su sección debajo del título. */
export function AdminSection({
    section,
    activeKey,
    role,
    children,
}: {
    children: ReactNode;
    section: AdminSectionKey;
    activeKey: string;
    role: AdminSessionUser['role'];
}) {
    const items = getAdminSectionTabs(section, role);
    if (items.length <= 1) return children;

    return (
        <PanelHeaderTabs tabs={<PanelSectionTabs items={items} activeKey={activeKey} ariaLabel={`Subsecciones de ${section}`} />}>{children}</PanelHeaderTabs>
    );
}
