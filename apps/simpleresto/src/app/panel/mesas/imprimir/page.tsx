'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IconArrowLeft, IconPrinter } from '@tabler/icons-react';
import { PanelButton, PanelPageFrame, SkeletonList } from '@simple/ui/panel';
import { useLiveOrders } from '@/components/live-orders-context';
import { useResto } from '@/components/resto-context';
import { TableQr, tableOrderUrl } from '@/components/tables/table-qr';
import { RestoPageHeader } from '@/components/ui/resto-page-header';

/** Hoja imprimible: una tarjeta por mesa con su QR. Al imprimir se oculta todo lo demás. */
export default function ImprimirQrPage() {
    const { activeLocation } = useResto();
    const live = useLiveOrders();
    const [origin, setOrigin] = useState('');
    useEffect(() => setOrigin(window.location.origin), []);

    if (!activeLocation) return null;

    return (
        <PanelPageFrame>
            <div className="ro-print-hide">
                <RestoPageHeader
                    eyebrow={<Link href="/panel/mesas" className="inline-flex items-center gap-1"><IconArrowLeft size={14} stroke={2} /> Mesas</Link>}
                    title="Imprimir QR"
                    description="Una tarjeta por mesa. Imprime en papel grueso o plastifícalas; el QR funciona mientras no generes uno nuevo."
                    actions={(
                        <PanelButton variant="primary" className="h-11 px-5" onClick={() => window.print()} disabled={!origin || live.tables.length === 0}>
                            <IconPrinter size={18} /> Imprimir
                        </PanelButton>
                    )}
                />
            </div>

            {live.status === 'loading' || !origin ? (
                <div className="mt-8"><SkeletonList /></div>
            ) : (
                <div className="ro-print-area mt-8">
                    {live.tables.map((table) => (
                        <article key={table.id} className="simple-light ro-print-card">
                            <p className="ro-print-brand">{activeLocation.name}</p>
                            <TableQr value={tableOrderUrl(origin, activeLocation.slug, table.publicToken)} label={`QR de ${table.name}`} className="ro-print-qr" />
                            <p className="ro-print-table">{table.name}</p>
                            <p className="ro-print-hint">Escanea para ver el menú y pedir</p>
                        </article>
                    ))}
                </div>
            )}
        </PanelPageFrame>
    );
}
