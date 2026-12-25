'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { IconArrowUpRight, IconX } from '@tabler/icons-react';
import { getSimpleAppBrand, type SimpleAppId } from '@simple/config';
import { BrandIcon } from './brand-logo';

/** Apps publicadas y para qué sirve cada una, en una línea. */
const APPS: Array<{ id: SimpleAppId; detail: string }> = [
    { id: 'simpleagenda', detail: 'Citas y clientes' },
    { id: 'simpleautos', detail: 'Compra y vende autos' },
    { id: 'simplepropiedades', detail: 'Casas y departamentos' },
    { id: 'simpleserenatas', detail: 'Mariachis para tu evento' },
    { id: 'simpletiendas', detail: 'Compra directo a la tienda' },
    { id: 'simplefans', detail: 'Sigue a quienes crean' },
];

/** Pantalla negra con todas las apps de Simple. Se abre tocando el ícono de la app en el encabezado. */
export function AppSwitcher({ currentAppId, onClose }: { currentAppId: SimpleAppId; onClose: () => void }) {
    const closeRef = useRef<HTMLButtonElement>(null);
    const onCloseRef = useRef(onClose);

    useEffect(() => {
        onCloseRef.current = onClose;
    }, [onClose]);

    useEffect(() => {
        const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const { overflow } = document.body.style;
        document.body.style.overflow = 'hidden';
        closeRef.current?.focus();
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onCloseRef.current();
        };
        document.addEventListener('keydown', onKey);
        return () => {
            document.body.style.overflow = overflow;
            document.removeEventListener('keydown', onKey);
            previous?.focus();
        };
    }, []);

    return createPortal(
        <div className="simple-apps" role="dialog" aria-modal="true" aria-label="Apps de Simple">
            <div className="mx-auto max-w-lg">
                <div className="mb-8 flex items-center justify-between gap-4">
                    <p className="simple-apps__title">Simple</p>
                    <button ref={closeRef} type="button" onClick={onClose} className="simple-round simple-apps__close" aria-label="Cerrar">
                        <IconX size={20} aria-hidden />
                    </button>
                </div>
                <ul className="simple-apps__list">
                    {APPS.map(({ id, detail }) => {
                        const brand = getSimpleAppBrand(id);
                        const current = id === currentAppId;
                        const content = (
                            <>
                                <BrandIcon appId={id} size="xl" />
                                <span className="min-w-0 flex-1">
                                    <span className="simple-apps__name">{brand.name.replace(/^Simple/, '')}</span>
                                    <span className="simple-apps__detail">{current ? 'Estás aquí' : detail}</span>
                                </span>
                                {current ? null : <IconArrowUpRight size={22} aria-hidden />}
                            </>
                        );
                        return (
                            <li key={id}>
                                {current ? (
                                    <button type="button" className="simple-apps__row" aria-current="true" onClick={onClose}>{content}</button>
                                ) : (
                                    <a className="simple-apps__row" href={brand.siteUrl}>{content}</a>
                                )}
                            </li>
                        );
                    })}
                </ul>
            </div>
        </div>,
        document.body,
    );
}
