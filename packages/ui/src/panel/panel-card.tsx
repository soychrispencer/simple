'use client';

import { joinClasses } from '../shared/join-classes';

export type PanelCardProps = {
    children: React.ReactNode;
    className?: string;
    tone?: 'surface' | 'default' | 'subtle';
    size?: 'sm' | 'md' | 'lg';
};


export function PanelCard(props: PanelCardProps) {
    const {
        children,
        className,
        tone = 'surface',
        size = 'md',
    } = props;

    const paddingClass = size === 'sm'
        ? 'p-4'
        : size === 'lg'
            ? 'p-5 md:p-6'
            : 'p-4 md:p-5';

    return (
        <div
            className={joinClasses('panel-card', `panel-card--${tone}`, paddingClass, className)}
        >
            {children}
        </div>
    );
}

