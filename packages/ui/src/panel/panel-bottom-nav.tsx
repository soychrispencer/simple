'use client';

import Link from 'next/link';
import { SimpleBar, type SimpleBarItem, type SimpleBarProps } from '../layout/simple-bar.js';
import { openPanelMobileMenu } from './panel-shell.js';
import { panelSectionIcon, type PanelSectionId } from './panel-tree.js';

/** Un lugar de la barra con el ícono de su sección, igual que en el menú. */
export function panelBarItem(id: PanelSectionId, item: Omit<SimpleBarItem, 'icon'>): SimpleBarItem {
    return { ...item, icon: panelSectionIcon(id) };
}

/** Barra de abajo del panel en el celular: lo de todos los días a un toque; el resto, en «Más». */
export function PanelBottomNav({ items, LinkComponent = Link }: { items: SimpleBarItem[]; LinkComponent?: SimpleBarProps['LinkComponent'] }) {
    return (
        <SimpleBar
            items={items}
            LinkComponent={LinkComponent}
            ariaLabel="Navegación del panel"
            onMoreClick={() => openPanelMobileMenu()}
            moreActive={!items.some((item) => item.active)}
        />
    );
}
