'use client';

import type { ReactNode } from 'react';
import { SimpleMenu } from '@simple/ui/layout';

export type RowMenuItem = { label: string; icon?: ReactNode; onSelect: () => void; tone?: 'default' | 'danger'; disabled?: boolean };

/** Acciones secundarias de una fila: el menú de tres puntos común, con lo que borra al final. */
export function RowMenu({ label, items, disabled = false }: { label: string; items: RowMenuItem[]; disabled?: boolean }) {
    if (items.length === 0) return null;
    return <SimpleMenu label={label} disabled={disabled} items={items.map(({ tone, ...item }, index) => ({ ...item, separated: tone === 'danger' && index > 0 }))} />;
}
