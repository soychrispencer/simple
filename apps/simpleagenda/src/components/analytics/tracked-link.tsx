'use client';

import type { AnchorHTMLAttributes } from 'react';
import { track, type AgendaEventName, type AgendaEventProps } from '@/lib/analytics';

type TrackedLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
    event: AgendaEventName;
    eventProps?: AgendaEventProps;
};

/** Enlace normal que además registra un evento de analítica al hacer clic. */
export function TrackedLink({ event, eventProps, onClick, ...props }: TrackedLinkProps) {
    return (
        <a
            {...props}
            onClick={(e) => {
                track(event, eventProps);
                onClick?.(e);
            }}
        />
    );
}
