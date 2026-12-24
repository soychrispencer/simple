'use client';

import type { ReactNode } from 'react';

export type FinanceSummaryCard = {
    label: string;
    value: string;
    icon?: ReactNode;
    hint?: string;
    tone?: 'default' | 'success' | 'warning' | 'danger';
};

const TONE_CLASSES: Record<NonNullable<FinanceSummaryCard['tone']>, string> = {
    default: 'bg-(--bg-muted) text-(--fg-muted)',
    success: 'bg-(--color-success-bg) text-(--color-success-text)',
    warning: 'bg-(--color-warning-bg) text-(--color-warning-text)',
    danger: 'bg-(--color-error-bg) text-(--color-error-text)',
};

export function FinanceSummaryCards({ cards }: { cards: FinanceSummaryCard[] }) {
    return (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {cards.map((card) => {
                const toneClass = TONE_CLASSES[card.tone ?? 'default'];
                return (
                    <div
                        key={card.label}
                        className="rounded-card border p-4 bg-(--surface) border-(--border)"
                    >
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-medium uppercase tracking-wide text-(--fg-muted)">
                                {card.label}
                            </span>
                            {card.icon ? (
                                <span
                                    className={`flex h-7 w-7 items-center justify-center rounded-lg ${toneClass}`}
                                >
                                    {card.icon}
                                </span>
                            ) : null}
                        </div>
                        <p className="text-xl font-semibold text-(--fg)">{card.value}</p>
                        {card.hint ? (
                            <p className="mt-1 text-xs text-(--fg-muted)">{card.hint}</p>
                        ) : null}
                    </div>
                );
            })}
        </div>
    );
}
