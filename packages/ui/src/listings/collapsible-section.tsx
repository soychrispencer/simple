'use client';

import { useState, type ReactNode } from 'react';
import { IconChevronDown } from '@tabler/icons-react';
import { PanelBlockHeader, PanelCard } from '../panel';

/** Tarjeta plegable de las fichas públicas. */
export function CollapsibleSection({
    title,
    children,
    defaultExpanded = false,
}: {
    title: string;
    children: ReactNode;
    defaultExpanded?: boolean;
}) {
    const [isExpanded, setIsExpanded] = useState(defaultExpanded);

    return (
        <PanelCard size="lg">
            <button
                type="button"
                onClick={() => setIsExpanded(!isExpanded)}
                className="flex w-full items-center justify-between text-left"
                aria-expanded={isExpanded}
            >
                <PanelBlockHeader title={title} className="mb-0" />
                <IconChevronDown
                    size={20}
                    className="transition-transform duration-200 text-(--fg-secondary)"
                    style={{ transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)' }}
                />
            </button>
            {isExpanded && <div className="mt-4">{children}</div>}
        </PanelCard>
    );
}
