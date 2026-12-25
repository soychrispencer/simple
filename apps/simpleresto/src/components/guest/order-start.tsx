'use client';

import { useState } from 'react';
import { IconMoped, IconShoppingBag } from '@tabler/icons-react';
import { DeliveryOrder } from '@/components/delivery/delivery-order';
import { MenuBrowser } from '@/components/public-menu/menu-browser';
import { useT } from '@/lib/i18n';
import type { PublicMenu } from '@/lib/public-menu';
import { PickupOrder } from './pickup-order';

/** Decide cómo se pide desde el enlace del local: retirar, a domicilio o solo mirar. El carrito es el mismo. */
export function OrderStart({ menu }: { menu: PublicMenu }) {
    const t = useT();
    const { pickup, delivery: hasDelivery, hours } = menu.location;
    // Cerrado no se despacha; para retirar se puede dejar una hora elegida.
    const delivery = hasDelivery && hours?.open !== false;
    const [mode, setMode] = useState<'pickup' | 'delivery'>(pickup ? 'pickup' : 'delivery');
    if (!pickup && !delivery) return <MenuBrowser menu={menu} />;
    const current = pickup && delivery ? mode : pickup ? 'pickup' : 'delivery';
    return (
        <>
            {pickup && delivery ? (
                <div className="mx-auto w-full max-w-5xl px-5 pt-5 sm:px-8">
                    <div className="rm-mode" role="radiogroup" aria-label={t('¿Cómo lo quieres?')}>
                        <button type="button" role="radio" aria-checked={current === 'pickup'} onClick={() => setMode('pickup')}><IconShoppingBag size={18} stroke={1.8} aria-hidden /> {t('Retirar en el local')}</button>
                        <button type="button" role="radio" aria-checked={current === 'delivery'} onClick={() => setMode('delivery')}><IconMoped size={18} stroke={1.8} aria-hidden /> {t('A domicilio')}</button>
                    </div>
                </div>
            ) : null}
            {current === 'pickup' ? <PickupOrder menu={menu} /> : <DeliveryOrder menu={menu} />}
        </>
    );
}
