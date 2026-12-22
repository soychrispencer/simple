'use client';

import { PanelSectionTabs, type PanelSectionTabItem } from '@simple/ui/panel';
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
                        { key: 'uso', label: 'Uso del panel', href: '/uso' },
                        { key: 'sistema', label: 'Sistema y auditoría', href: '/sistema' },
                    ]
                    : []),
            ];
        case 'cuentas':
            return [
                { key: 'usuarios', label: 'Usuarios', href: '/cuentas' },
                ...(isSuperadmin
                    ? [{ key: 'agenda', label: 'Perfiles SimpleAgenda', href: '/cuentas/agenda' }]
                    : []),
            ];
        case 'operacion':
            return [
                { key: 'conversaciones', label: 'Conversaciones', href: '/operacion' },
                { key: 'publicaciones', label: 'Publicaciones', href: '/operacion/publicaciones' },
                { key: 'fans', label: 'SimpleFans', href: '/operacion/fans' },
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

export function AdminSectionBar({
    section,
    activeKey,
    role,
}: {
    section: AdminSectionKey;
    activeKey: string;
    role: AdminSessionUser['role'];
}) {
    const items = getAdminSectionTabs(section, role);
    if (items.length <= 1) return null;

    return (
        <div className="container-app pt-5 pb-1">
            <PanelSectionTabs items={items} activeKey={activeKey} ariaLabel={`Subsecciones de ${section}`} />
        </div>
    );
}
