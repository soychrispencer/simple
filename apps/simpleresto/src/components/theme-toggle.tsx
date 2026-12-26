'use client';

import { IconMoon, IconSun } from '@tabler/icons-react';
import { ThemeToggleButton } from '@simple/ui/theme';

/** Botón claro/oscuro para páginas que se renderizan en el servidor (menú público). */
export function ThemeToggle() {
    return <ThemeToggleButton SunIcon={IconSun} MoonIcon={IconMoon} />;
}
