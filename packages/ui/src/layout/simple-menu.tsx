'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IconDots } from '@tabler/icons-react';
import { joinClasses } from '../shared/join-classes';

export type SimpleMenuItem = {
    label: ReactNode;
    icon?: ReactNode;
    onSelect?: () => void;
    href?: string;
    /** Abre el enlace en otra pestaña. */
    external?: boolean;
    /** El enlace baja un archivo. */
    download?: boolean;
    disabled?: boolean;
    /** Empieza un grupo nuevo. */
    separated?: boolean;
};

/** Botón de tres puntos con sus opciones. Lo que no corresponde mostrar se pasa como `false` o `null`. */
export function SimpleMenu({ items, label, title, disabled, soft = true, className }: {
    items: ReadonlyArray<SimpleMenuItem | false | null | undefined>;
    /** Nombre del botón para lectores de pantalla. */
    label: string;
    title?: ReactNode;
    disabled?: boolean;
    /** Botón gris; en falso, blanco sobre el fondo de la página. */
    soft?: boolean;
    className?: string;
}) {
    const [open, setOpen] = useState(false);
    const [up, setUp] = useState(false);
    const [left, setLeft] = useState(false);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const close = () => setOpen(false);

    function toggle() {
        // Al pie de la pantalla se abre hacia arriba para que no quede cortado.
        const box = buttonRef.current?.getBoundingClientRect();
        const height = items.filter(Boolean).length * 48 + 40;
        setUp(Boolean(box && box.bottom + height > window.innerHeight - 96 && box.top > height));
        // En la mitad izquierda crece hacia la derecha.
        setLeft(Boolean(box && box.left + box.width / 2 < window.innerWidth / 2 && box.right < 330));
        setOpen((current) => !current);
    }

    useEffect(() => {
        if (!open) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            setOpen(false);
            buttonRef.current?.focus();
        };
        document.addEventListener('keydown', onKeyDown, true);
        return () => document.removeEventListener('keydown', onKeyDown, true);
    }, [open]);

    return (
        <div className={joinClasses('simple-menu', className)}>
            <button ref={buttonRef} type="button" disabled={disabled} aria-label={label} aria-haspopup="menu" aria-expanded={open} className={joinClasses('simple-round', soft && 'simple-menu__dots')} onClick={toggle}><IconDots size={20} /></button>
            {open ? (
                <>
                    <button type="button" tabIndex={-1} aria-label="Cerrar opciones" className="simple-menu__backdrop" onClick={close} />
                    <div role="menu" aria-label={label} className={joinClasses('simple-menu__list', up && 'simple-menu__list--up', left && 'simple-menu__list--left')}>
                        {title ? <p className="simple-menu__title">{title}</p> : null}
                        {items.map((item, index) => {
                            if (!item) return null;
                            const props = { role: 'menuitem', className: joinClasses('simple-menu__item', item.separated && 'simple-menu__item--separated') };
                            const content = <>{item.icon}<span>{item.label}</span></>;
                            if (item.href?.startsWith('/') && !item.external && !item.download) return <Link key={index} {...props} href={item.href} onClick={close}>{content}</Link>;
                            return item.href
                                ? <a key={index} {...props} href={item.href} download={item.download} {...(item.external ? { target: '_blank', rel: 'noopener noreferrer' } : null)} onClick={close}>{content}</a>
                                : <button key={index} {...props} type="button" disabled={item.disabled} onClick={() => { close(); item.onSelect?.(); }}>{content}</button>;
                        })}
                    </div>
                </>
            ) : null}
        </div>
    );
}
