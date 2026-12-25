'use client';

import { PanelStatCard } from './panel-display.js';

export type FinanceSummaryCard = {
    label: string;
    value: string;
    hint?: string;
};

export function FinanceSummaryCards({ cards }: { cards: FinanceSummaryCard[] }) {
    return (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {cards.map((card) => <PanelStatCard key={card.label} label={card.label} value={card.value} meta={card.hint} />)}
        </div>
    );
}
