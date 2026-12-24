'use client';

import { todayKey } from '@simple/utils';
import { useState } from 'react';
import { IconDownload, IconLoader2 } from '@tabler/icons-react';
import { API_BASE } from '@simple/config';
import { PanelBlockHeader, PanelButton, PanelCard, PanelNotice } from '@simple/ui/panel';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';

/** Descarga todo el negocio (clientes, citas, notas, cobros, servicios…) en un archivo. */
export function AgendaDataExportCard() {
    const vocab = useAgendaVocab();
    const [downloading, setDownloading] = useState(false);
    const [error, setError] = useState('');

    const handleExport = async () => {
        if (downloading) return;
        setDownloading(true);
        setError('');
        try {
            const res = await fetch(`${API_BASE}/api/agenda/export`, { credentials: 'include' });
            if (!res.ok) {
                const data = await res.json().catch(() => null) as { error?: string } | null;
                setError(data?.error ?? 'No pudimos preparar tus datos. Inténtalo de nuevo.');
                return;
            }
            const blob = await res.blob();
            const disposition = res.headers.get('Content-Disposition') ?? '';
            const filename = /filename="([^"]+)"/.exec(disposition)?.[1]
                ?? `simpleagenda-datos-${todayKey()}.json`;
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            link.remove();
            URL.revokeObjectURL(url);
        } catch {
            setError('No pudimos descargar tus datos. Revisa tu conexión.');
        } finally {
            setDownloading(false);
        }
    };

    return (
        <PanelCard size="lg" className="space-y-4">
            <PanelBlockHeader
                title="Tus datos"
                description={`Descarga una copia de todo tu negocio: ${vocab.clients}, citas, notas, cobros y servicios. Es tuya en cualquier plan.`}
                className="mb-0"
            />
            <div>
                <PanelButton variant="secondary" size="sm" disabled={downloading} onClick={() => void handleExport()}>
                    {downloading ? <IconLoader2 size={14} className="animate-spin" /> : <IconDownload size={14} />}
                    {downloading ? 'Preparando…' : 'Exportar todos tus datos'}
                </PanelButton>
            </div>
            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
        </PanelCard>
    );
}
