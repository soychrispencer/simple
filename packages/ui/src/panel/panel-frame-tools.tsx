'use client';

import type { ReactNode } from 'react';
import { IconMoon, IconSun } from '@tabler/icons-react';
import { ThemeToggleButton } from '../theme-toggle-button';
import { PanelAccountMenu, type PanelAccountMenuProps } from './panel-account-menu';

/** Arriba a la derecha del panel, en el mismo orden que en el encabezado del sitio: avisos, claro u oscuro, cuenta y, al final, el botón de la página. */
export function PanelFrameTools({ notificationSlot, ...account }: PanelAccountMenuProps & { notificationSlot?: ReactNode }) {
    return (
        <div className="simple-frame__tools">
            {notificationSlot}
            <ThemeToggleButton SunIcon={IconSun} MoonIcon={IconMoon} />
            <PanelAccountMenu {...account} />
        </div>
    );
}
