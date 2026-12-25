'use client';

import { IconMoon, IconSun } from '@tabler/icons-react';
import { ThemeToggleButton } from '@simple/ui/theme';

/** Botón claro/oscuro para páginas que se renderizan en el servidor (menú público). */
export function ThemeToggle() {
    return (
        <ThemeToggleButton
            variant="plain"
            SunIcon={IconSun}
            MoonIcon={IconMoon}
            className="rm-meta rm-meta-link inline-flex h-9 w-9 items-center justify-center rounded-button"
        />
    );
}
