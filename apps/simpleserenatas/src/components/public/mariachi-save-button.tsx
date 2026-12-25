'use client';

import { useEffect, useState, type MouseEvent } from 'react';
import { IconHeart, IconHeartFilled } from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { isMariachiSaved, subscribeSavedMariachis, toggleSavedMariachi } from '@/lib/saved-mariachis';


export function MariachiSaveButton({ providerGroupId, className = 'simple-listing__save' }: { providerGroupId: string; className?: string }) {
    const { isLoggedIn, openAuth } = useAuth();
    const [favorite, setFavorite] = useState(false);

    useEffect(() => {
        setFavorite(isMariachiSaved(providerGroupId));
        return subscribeSavedMariachis(() => setFavorite(isMariachiSaved(providerGroupId)));
    }, [providerGroupId]);

    const handleSave = async (event: MouseEvent<HTMLButtonElement>) => {
        event.preventDefault();
        event.stopPropagation();
        if (!isLoggedIn) {
            openAuth('login');
            return;
        }
        const result = await toggleSavedMariachi(providerGroupId);
        if (result.ok) setFavorite(result.saved);
    };

    return (
        <button
            type="button"
            className={className}
            aria-label={favorite ? 'Quitar de guardados' : 'Guardar mariachi'}
            aria-pressed={favorite}
            onClick={(event) => {
                void handleSave(event);
            }}
        >
            {favorite ? (
                <IconHeartFilled size={20} aria-hidden />
            ) : (
                <IconHeart size={20} aria-hidden />
            )}
        </button>
    );
}
