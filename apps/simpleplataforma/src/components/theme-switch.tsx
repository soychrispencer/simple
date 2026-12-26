'use client';

import { IconMoon, IconSun } from '@tabler/icons-react';
import { ThemeToggleButton } from '@simple/ui/theme';

export function ThemeSwitch() {
    return <ThemeToggleButton SunIcon={IconSun} MoonIcon={IconMoon} />;
}
