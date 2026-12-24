'use client';

import { useEffect, useMemo, useState } from 'react';
import { IconSearch } from '@tabler/icons-react';
import { serenatasApi, type RepertoireSong } from '@/lib/serenatas-api';

const PREVIEW_COUNT = 8;

export function MariachiRepertoireSection({ groupSlug }: { groupSlug: string }) {
    const [songs, setSongs] = useState<RepertoireSong[]>([]);
    const [loading, setLoading] = useState(true);
    
    const [searchQuery, setSearchQuery] = useState('');
    const [expanded, setExpanded] = useState(false);
    const [selectedTag, setSelectedTag] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        void serenatasApi.marketplaceGroupRepertoire(groupSlug).then((response) => {
            if (cancelled) return;
            setSongs(response.ok ? response.items : []);
            setLoading(false);
        });
        return () => {
            cancelled = true;
        };
    }, [groupSlug]);

    // Obtener los tags más populares (hasta 8)
    const tagCounts = useMemo(() => {
        const counts = new Map<string, number>();
        for (const song of songs) {
            for (const tag of song.tags ?? []) {
                const key = tag.trim();
                if (!key) continue;
                counts.set(key, (counts.get(key) ?? 0) + 1);
            }
        }
        return [...counts.entries()]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 8);
    }, [songs]);

    // Filtrar canciones según búsqueda y tag seleccionado
    const filteredSongs = useMemo(() => {
        return songs.filter((song) => {
            const matchesSearch =
                song.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                (song.artist && song.artist.toLowerCase().includes(searchQuery.toLowerCase()));
            
            const matchesTag = !selectedTag || (song.tags && song.tags.includes(selectedTag));

            return matchesSearch && matchesTag;
        });
    }, [songs, searchQuery, selectedTag]);

    if (loading) {
        return null;
    }

    if (songs.length === 0) return null;

    const visibleSongs = expanded || searchQuery || selectedTag ? filteredSongs : filteredSongs.slice(0, PREVIEW_COUNT);

    return (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
            <h2 className="type-section-title">Repertorio</h2>
            {songs.length > PREVIEW_COUNT ? (
                <label className="simple-search">
                    <IconSearch size={20} className="shrink-0" aria-hidden />
                    <input type="text" placeholder="Busca tu canción" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} aria-label="Busca tu canción" />
                </label>
            ) : null}
            {tagCounts.length > 1 ? (
                <div className="simple-scroll-row -mx-(--container-pad) px-(--container-pad) lg:mx-0 lg:px-0" role="group" aria-label="Tipo de canción">
                    <button type="button" className="simple-chip" aria-pressed={selectedTag === null} onClick={() => setSelectedTag(null)}>Todas</button>
                    {tagCounts.map(([tag]) => (
                        <button key={tag} type="button" className="simple-chip" aria-pressed={selectedTag === tag} onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}>{tag}</button>
                    ))}
                </div>
            ) : null}
            {filteredSongs.length === 0 ? (
                <p className="simple-notice">No está en su lista, pero puedes pedirla al enviar tu solicitud.</p>
            ) : (
                <ul className="simple-card px-5 py-2 sm:columns-2 sm:gap-8">
                    {visibleSongs.map((song) => (
                        <li key={song.id} className="min-w-0 break-inside-avoid py-3">
                            <span className="simple-row__title">{song.title}</span>
                            {song.artist ? <span className="simple-row__detail">{song.artist}</span> : null}
                        </li>
                    ))}
                </ul>
            )}
            {visibleSongs.length < filteredSongs.length ? (
                <button type="button" className="simple-chip justify-self-start" onClick={() => setExpanded(true)}>Ver las {filteredSongs.length} canciones</button>
            ) : null}
        </section>
    );
}
