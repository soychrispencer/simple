import { IconBookmark, IconClick, IconEye, IconMessage } from '@tabler/icons-react';
import { formatMetric } from './utils';
import type { ListingEngagement } from '../types';

/** Vistas, clics, contactos y guardados de una publicación propia. */
export default function ListingEngagementRow({ engagement }: { engagement: ListingEngagement }) {
    const items = [
        { label: 'Vistas', value: engagement.views, icon: IconEye },
        { label: 'Clics', value: engagement.clicks, icon: IconClick },
        { label: 'Contactos', value: engagement.messages, icon: IconMessage },
        { label: 'Guardados', value: engagement.saves, icon: IconBookmark },
    ].filter((item) => typeof item.value === 'number');

    if (items.length === 0) return null;

    return (
        <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-(--fg-muted)">
            {items.map(({ label, value, icon: Icon }) => (
                <div key={label} className="flex items-center gap-1.5" title={label}>
                    <dt><Icon size={16} aria-hidden /><span className="sr-only">{label}</span></dt>
                    <dd className="font-medium text-(--fg)">{formatMetric(value as number)}</dd>
                </div>
            ))}
        </dl>
    );
}
