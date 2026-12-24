'use client';

import { useEffect } from 'react';
import { IconX } from '@tabler/icons-react';
import { CartGroups } from '@/components/cart/cart-groups';
import { useCart } from '@/context/cart-context';

/** Carro a un costado en computador; en el celular sube desde abajo. */
export function CartDrawer() {
    const { drawerOpen, closeDrawer } = useCart();

    useEffect(() => {
        if (!drawerOpen) return;
        const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') closeDrawer(); };
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        window.addEventListener('keydown', onKeyDown);
        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [closeDrawer, drawerOpen]);

    if (!drawerOpen) return null;

    return (
        <div className="fixed inset-0 z-80 flex items-end sm:items-stretch sm:justify-end" role="dialog" aria-modal="true" aria-label="Tu carro">
            <button type="button" aria-label="Cerrar el carro" onClick={closeDrawer} className="modal-overlay fixed inset-0" />
            <aside className="modal-panel relative flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-[2.25rem] bg-(--bg) sm:m-3 sm:max-h-none sm:max-w-md sm:rounded-[2.25rem]">
                <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3">
                    <h2 className="type-section-title">Tu carro</h2>
                    <button type="button" onClick={closeDrawer} className="simple-round" aria-label="Cerrar"><IconX size={20} /></button>
                </div>
                <div className="overflow-y-auto px-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]"><CartGroups onLeave={closeDrawer} /></div>
            </aside>
        </div>
    );
}
