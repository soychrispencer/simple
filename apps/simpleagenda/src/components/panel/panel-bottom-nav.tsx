'use client';

import { usePathname } from 'next/navigation';
import { IconPlus } from '@tabler/icons-react';
import { PanelBottomNav as SharedBottomNav, panelBarItem } from '@simple/ui/panel';
import { isPanelNavActive } from '@/components/panel/panel-nav-config';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';

export function PanelBottomNav() {
    const pathname = usePathname() ?? '';
    const vocab = useAgendaVocab();
    const place = (href: string, label: string) => ({ href, label, active: isPanelNavActive(pathname, href) });

    return (
        <SharedBottomNav
            items={[
                panelBarItem('inicio', place('/panel', 'Inicio')),
                panelBarItem('agenda', place('/panel/agenda', 'Agenda')),
                { href: '/panel/agenda?nueva=1', label: 'Nueva', icon: IconPlus },
                panelBarItem('clientes', place('/panel/clientes', vocab.Clients)),
            ]}
        />
    );
}
