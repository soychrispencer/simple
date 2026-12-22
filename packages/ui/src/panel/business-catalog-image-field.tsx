'use client';

import { useRef, useState } from 'react';
import { IconLoader2, IconPhoto, IconTrash } from '@tabler/icons-react';
import { RAW_IMAGE_MAX_SIZE_KB, resolveAppMediaUrl, uploadMediaFile } from '@simple/utils';
import { AvatarUpload, type AvatarUploadHandle } from '../avatar-upload.js';
import { PanelButton } from './panel-button.js';
import { PanelField } from './panel-display.js';
import {
    BUSINESS_CATALOG_IMAGE_FRAME_CLASS,
    BUSINESS_CATALOG_IMAGE_MEDIA_CLASS,
} from './business-catalog-image-styles.js';

export type BusinessCatalogImageFieldProps = {
    label?: string;
    hint?: string;
    imageUrl?: string | null;
    disabled?: boolean;
    onChange: (url: string | null) => void;
    onError?: (message: string) => void;
    /** Sube el WebP recortado. Por defecto usa `/api/media/upload`. */
    onUpload?: (file: File, croppedBlob: Blob) => Promise<{ url: string }>;
    /** Cuadro pequeño «Subir foto», para mostrarlo junto a otros campos. */
    compact?: boolean;
};

const DEFAULT_HINT = 'Recorta la imagen y se guarda en WebP para ahorrar espacio. Al reemplazarla, la anterior se elimina del servidor.';

export function BusinessCatalogImageField({
    label = 'Imagen',
    hint = DEFAULT_HINT,
    imageUrl,
    disabled = false,
    onChange,
    onError,
    onUpload,
    compact = false,
}: BusinessCatalogImageFieldProps) {
    const uploadRef = useRef<AvatarUploadHandle>(null);
    const [uploading, setUploading] = useState(false);
    const resolvedUrl = resolveAppMediaUrl(imageUrl);

    async function defaultUpload(_file: File, croppedBlob: Blob) {
        const uploadFile = new File([croppedBlob], 'catalog.webp', { type: 'image/webp' });
        const result = await uploadMediaFile(uploadFile, { fileType: 'image', purpose: 'default' });
        if (!result.ok || !result.result?.url) {
            throw new Error(result.error ?? 'No se pudo subir la imagen.');
        }
        return { url: result.result.url };
    }

    const uploader = (
        <AvatarUpload
            ref={uploadRef}
            hideTrigger
            currentUrl={resolvedUrl}
            config={{
                maxSize: RAW_IMAGE_MAX_SIZE_KB,
                maxWidth: 1200,
                maxHeight: 900,
                aspectRatio: 4 / 3,
                circular: false,
                shape: 'card',
                onUpload: async (file, croppedBlob) => {
                    setUploading(true);
                    try {
                        const upload = onUpload ?? defaultUpload;
                        return await upload(file, croppedBlob);
                    } finally {
                        setUploading(false);
                    }
                },
            }}
            onSuccess={(url) => onChange(url?.trim() ? url : null)}
            onError={(message) => onError?.(message)}
        />
    );

    if (compact) {
        return (
            <div className="flex w-28 shrink-0 flex-col items-center gap-1.5">
                <button
                    type="button"
                    disabled={disabled || uploading}
                    onClick={() => uploadRef.current?.openPicker()}
                    aria-label={resolvedUrl ? 'Cambiar foto' : 'Subir foto'}
                    className="relative flex aspect-square w-full flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border border-dashed border-border text-xs text-fg-muted transition-colors hover:border-(--fg-muted) hover:text-fg"
                >
                    {resolvedUrl ? (
                        <img src={resolvedUrl} alt="" className="absolute inset-0 size-full object-cover" />
                    ) : (
                        <>
                            <IconPhoto size={24} stroke={1.5} aria-hidden />
                            Subir foto
                        </>
                    )}
                    {uploading ? (
                        <span className="absolute inset-0 flex items-center justify-center bg-black/35 text-white">
                            <IconLoader2 size={20} className="animate-spin" aria-hidden />
                        </span>
                    ) : null}
                </button>
                {resolvedUrl ? (
                    <button type="button" disabled={disabled || uploading} onClick={() => onChange(null)} className="text-xs text-fg-muted underline underline-offset-2 hover:text-fg">
                        Quitar foto
                    </button>
                ) : null}
                {uploader}
            </div>
        );
    }

    return (
        <PanelField label={label} hint={hint} className="md:col-span-2">
            <div className="flex flex-col gap-3 sm:max-w-sm">
                <div className={`relative aspect-[4/3] w-full border border-border ${BUSINESS_CATALOG_IMAGE_FRAME_CLASS}`}>
                    {resolvedUrl ? (
                        <img src={resolvedUrl} alt="" className={BUSINESS_CATALOG_IMAGE_MEDIA_CLASS} />
                    ) : (
                        <div className="flex h-full flex-col items-center justify-center gap-2 text-fg-muted">
                            <IconPhoto size={28} stroke={1.5} aria-hidden />
                            <span className="text-sm">Sin imagen</span>
                        </div>
                    )}
                    {uploading ? (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/35 text-white">
                            <IconLoader2 size={22} className="animate-spin" aria-hidden />
                        </div>
                    ) : null}
                </div>

                <div className="flex flex-wrap gap-2">
                    <PanelButton
                        variant="secondary"
                        size="sm"
                        disabled={disabled || uploading}
                        onClick={() => uploadRef.current?.openPicker()}
                    >
                        {resolvedUrl ? 'Cambiar imagen' : 'Agregar imagen'}
                    </PanelButton>
                    {resolvedUrl ? (
                        <PanelButton
                            variant="secondary"
                            size="sm"
                            disabled={disabled || uploading}
                            onClick={() => onChange(null)}
                        >
                            <IconTrash size={14} aria-hidden />
                            Quitar
                        </PanelButton>
                    ) : null}
                </div>

                {uploader}
            </div>
        </PanelField>
    );
}
