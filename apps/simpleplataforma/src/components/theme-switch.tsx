'use client';

import { IconMoon, IconSun } from '@tabler/icons-react';
import { ThemeToggleButton } from '@simple/ui/theme';

export function ThemeSwitch() {
    return <ThemeToggleButton variant="plain" className="simple-round" iconSize={20} SunIcon={IconSun} MoonIcon={IconMoon} />;
}
