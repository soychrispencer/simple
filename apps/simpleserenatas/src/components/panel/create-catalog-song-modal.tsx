'use client';

import { useEffect, useState } from 'react';
import { PanelScrollModal, PanelButton } from '@simple/ui/panel';
import { PanelField } from '@simple/ui/panel';
import { serenatasApi, type CatalogSong } from '@/lib/serenatas-api';
import { SUGGESTED_REPERTOIRE_TAGS } from '@/lib/repertoire-tags';
import { FieldInput, FormFeedback, type FormStatus } from './shared';

export function CreateCatalogSongModal({
    initialTitle = '',
    onClose,
    onCreated,
}: {
    initialTitle?: string;
    onClose: () => void;
    onCreated: (song: CatalogSong) => void;
}) {
    const [title, setTitle] = useState(initialTitle);
    const [artist, setArtist] = useState('Tradicional');
    const [tagsInput, setTagsInput] = useState('');
    const [status, setStatus] = useState<FormStatus>({ loading: false, error: null, ok: null });

    useEffect(() => {
        setTitle(initialTitle);
    }, [initialTitle]);

    async function submit() {
        const trimmedTitle = title.trim();
        if (!trimmedTitle) {
            setStatus({ loading: false, error: 'Escribe el título de la canción.', ok: null });
            return;
        }
        setStatus({ loading: true, error: null, ok: null });
        const tags = tagsInput.split(',').map((item) => item.trim()).filter(Boolean);
        const response = await serenatasApi.createCatalogSong({
            title: trimmedTitle,
            artist: artist.trim() || null,
            tags,
        });
        if (!response.ok || !response.item) {
            setStatus({
                loading: false,
                error: response.error ?? 'No pudimos crear la canción en el banco.',
                ok: null,
            });
            return;
        }
        onCreated(response.item);
        onClose();
    }

    return (
        <PanelScrollModal
                title="Nueva canción en el banco"
                description="Solo si no existe en el catálogo. Quedará normalizada para que otros mariachis la reutilicen."
                onClose={onClose}
                size="md"
                zIndexClass="z-[90]"
                footer={(
                    <div className="modal-actions">
                    <PanelButton variant="secondary" disabled={status.loading} onClick={onClose}>
                        Cancelar
                    </PanelButton>
                    <PanelButton disabled={status.loading || !title.trim()} onClick={() => void submit()}>
                        Crear y seleccionar
                    </PanelButton>
                    </div>
                )}
            >

                <div className="grid gap-3">
                    <PanelField label="Título" required>
                        <FieldInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Las Mañanitas" />
                    </PanelField>
                    <PanelField label="Artista / autor">
                        <FieldInput value={artist} onChange={(e) => setArtist(e.target.value)} placeholder="Tradicional" />
                    </PanelField>
                    <PanelField label="Etiquetas" hint="Separadas por coma. Opcional.">
                        <FieldInput
                            value={tagsInput}
                            onChange={(e) => setTagsInput(e.target.value)}
                            placeholder="Cumpleaños, Tradicional"
                        />
                        <div className="mt-2 flex flex-wrap gap-1">
                            {SUGGESTED_REPERTOIRE_TAGS.map((tag) => (
                                <button
                                    key={tag}
                                    type="button"
                                    className="rounded-button border border-border px-2 py-0.5 text-2xs text-fg-muted hover:border-accent-border"
                                    onClick={() => setTagsInput((prev) => (prev ? `${prev}, ${tag}` : tag))}
                                >
                                    + {tag}
                                </button>
                            ))}
                        </div>
                    </PanelField>
                </div>

                <FormFeedback status={status} />
        </PanelScrollModal>
    );
}
