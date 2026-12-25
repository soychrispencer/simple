'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconTrash } from '@tabler/icons-react';
import type { TiendaCollectionView } from '@simple/types';
import { PanelEmptyState, PanelField, PanelNotice, PanelPageHeader, PanelSectionTabs } from '@simple/ui/panel';
import { catalogTabs } from '@/components/panel/panel-section-tabs';
import { tiendasFetch } from '@/lib/tiendas-api';

export default function SellerCollectionsPage() {
    const [collections, setCollections] = useState<TiendaCollectionView[]>([]);
    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);

    const load = useCallback(async () => {
        const res = await tiendasFetch<{ collections: TiendaCollectionView[] }>('/api/tiendas/panel/collections');
        if (res.ok && res.data?.collections) setCollections(res.data.collections);
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!name.trim()) return;
        setSaving(true);
        setError('');
        const res = await tiendasFetch('/api/tiendas/panel/collections', {
            method: 'POST',
            body: JSON.stringify({
                name: name.trim(),
                description: description.trim() || null,
            }),
        });
        setSaving(false);
        if (!res.ok) {
            setError(res.error || 'No se pudo crear la colección.');
            return;
        }
        setName('');
        setDescription('');
        void load();
    };

    const handleDelete = async (id: string) => {
        setError('');
        const res = await tiendasFetch(`/api/tiendas/panel/collections/${encodeURIComponent(id)}`, { method: 'DELETE' });
        if (!res.ok) setError(res.error || 'No se pudo eliminar la colección.');
        void load();
    };

    return (
        <div className="grid gap-4">
            <PanelPageHeader title="Catálogo" description="Agrupa productos en tu tienda: nuevos, regalos, liquidación." />
            <PanelSectionTabs items={catalogTabs} activeKey="colecciones" ariaLabel="Secciones del catálogo" />
            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}

            <form onSubmit={handleCreate} className="simple-card grid gap-4 p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <PanelField label="Nombre"><input type="text" required value={name} onChange={(event) => setName(event.target.value)} placeholder="Nuevos ingresos" className="form-input" /></PanelField>
                <PanelField label="Descripción (opcional)"><input type="text" value={description} onChange={(event) => setDescription(event.target.value)} className="form-input" /></PanelField>
                <button type="submit" className="simple-chip simple-chip--ink justify-center" disabled={saving}>{saving ? 'Creando…' : 'Crear'}</button>
            </form>

            {collections.length === 0 ? (
                <PanelEmptyState title="Aún no tienes colecciones" description="Crea una y elígela al publicar cada producto." />
            ) : (
                <ul className="simple-card px-5 py-2">
                    {collections.map((collection) => (
                        <li key={collection.id} className="simple-row">
                            <span className="min-w-0 flex-1">
                                <span className="simple-row__title">{collection.name}</span>
                                <span className="simple-row__detail">{[`${collection.productCount ?? 0} ${collection.productCount === 1 ? 'producto' : 'productos'}`, collection.description].filter(Boolean).join('. ')}</span>
                            </span>
                            <button type="button" onClick={() => void handleDelete(collection.id)} className="simple-round simple-round--muted" aria-label={`Eliminar ${collection.name}`}><IconTrash size={18} /></button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
