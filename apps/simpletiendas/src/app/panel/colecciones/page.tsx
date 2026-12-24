'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconFolders, IconTrash } from '@tabler/icons-react';
import type { TiendaCollectionView } from '@simple/types';
import { PanelButton, PanelCard, PanelNotice, PanelPageHeader, PanelEmptyState } from '@simple/ui/panel';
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
        <div className="space-y-5">
            <PanelPageHeader
                title="Colecciones de tu vitrina"
                description={'Organiza tus productos en secciones propias (ej. "Nuevos ingresos", "Packs de regalo", "Liquidación") visibles en tu vitrina pública.'}
            />
            <PanelCard size="md">
            <form onSubmit={handleCreate} className="space-y-4">
                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Nombre de la colección (ej: Nuevos ingresos)"
                        className="form-input"
                    />
                    <input
                        type="text"
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="Descripción breve opcional"
                        className="form-input"
                    />
                </div>
                <PanelButton type="submit" variant="primary" disabled={saving} className="h-9 px-4 text-xs">
                    {saving ? 'Creando…' : 'Crear colección'}
                </PanelButton>
            </form>
            </PanelCard>

            {collections.length === 0 ? (
                <PanelEmptyState illustration={<IconFolders size={28} className="text-(--fg-muted)" />} title="Aún no tienes colecciones" description="Agrupa tus productos para ordenar tu vitrina." />
            ) : (
                <div className="divide-y divide-(--border) rounded-2xl border border-(--border) bg-(--surface) px-5">
                    {collections.map((col) => (
                        <div key={col.id} className="flex items-center justify-between py-3.5 text-xs">
                            <div>
                                <p className="font-bold text-(--fg)">
                                    {col.name}{' '}
                                    <span className="ml-1.5 rounded-full bg-(--accent-subtle) px-2 py-0.5 text-2xs font-bold text-(--accent-ink)">
                                        {col.productCount ?? 0} productos
                                    </span>
                                </p>
                                {col.description ? (
                                    <p className="mt-0.5 text-(--fg-muted)">{col.description}</p>
                                ) : null}
                            </div>
                            <button
                                type="button"
                                onClick={() => void handleDelete(col.id)}
                                className="text-(--fg-muted) hover:text-error"
                                title="Eliminar colección"
                            >
                                <IconTrash size={16} />
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
