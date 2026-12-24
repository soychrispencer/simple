'use client';

import type { ComponentType, ReactNode } from 'react';
import { IconArrowRight } from '@tabler/icons-react';
import { joinClasses } from '../shared/join-classes';

type CommonProps = {
    children: ReactNode;
    /** Segunda línea: qué se va a hacer o cuánto cuesta. */
    detail?: ReactNode;
    className?: string;
    loading?: boolean;
};

type LinkProps = CommonProps & {
    href: string;
    LinkComponent: ComponentType<{ href: string; className?: string; children: ReactNode }>;
};

type ButtonProps = CommonProps & {
    href?: undefined;
    onClick?: () => void;
    type?: 'button' | 'submit';
    disabled?: boolean;
    form?: string;
};

/** Acción principal de una pantalla: cápsula negra con la flecha en el color de la app. Una por pantalla. */
export function SimpleAction(props: LinkProps | ButtonProps) {
    const { children, detail, className, loading = false } = props;
    const content = (
        <>
            <span className="min-w-0">
                {children}
                {detail ? <span className="simple-action__detail">{detail}</span> : null}
            </span>
            <span className="simple-action__circle" aria-hidden>
                {loading ? <SimpleLoading /> : <IconArrowRight size={22} stroke={2} />}
            </span>
        </>
    );
    const classes = joinClasses('simple-action', className);

    if (props.href !== undefined) {
        const { LinkComponent, href } = props;
        return <LinkComponent href={href} className={classes}>{content}</LinkComponent>;
    }
    return (
        <button type={props.type ?? 'button'} form={props.form} onClick={props.onClick} disabled={props.disabled || loading} aria-busy={loading || undefined} className={classes}>
            {content}
        </button>
    );
}

/** Tres puntos que saltan mientras algo carga. */
export function SimpleLoading({ label }: { label?: string }) {
    return (
        <>
            <span className="simple-loading" aria-hidden><span /><span /><span /></span>
            {label ? <span className="sr-only" role="status">{label}</span> : null}
        </>
    );
}
