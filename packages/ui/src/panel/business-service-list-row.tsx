'use client';

import type { ReactNode } from 'react';
import { IconLoader2, IconPhoto, IconTrash } from '@tabler/icons-react';
import { resolveAppMediaUrl } from '@simple/utils';
import { PanelButton } from './panel-button.js';
import { PanelIconButton } from './panel-display.js';
import { PanelStatusBadge, PanelSwitch, type PanelStatusBadgeProps } from './panel-primitives.js';
import {
    BUSINESS_CATALOG_IMAGE_FRAME_COMPACT_CLASS,
    BUSINESS_CATALOG_IMAGE_MEDIA_CLASS,
} from './business-catalog-image-styles.js';

export type BusinessServiceListRowProps = {
    name: string;
    meta?: ReactNode;
    description?: string | null;
    imageUrl?: string | null;
    isActive: boolean;
    /** Color del servicio (calendario). Franja en la miniatura. */
    accentColor?: string | null;
    /** Reemplaza la insignia de pausado. */
    statusBadge?: Pick<PanelStatusBadgeProps, 'label' | 'tone'>;
    /** Oculta la miniatura (p. ej. promociones sin imagen). */
    hideThumbnail?: boolean;
    /** Qué mostrar cuando no hay imageUrl: placeholder de foto o badge compacto de color. */
    emptyThumbnail?: 'placeholder' | 'color';
    isEditing?: boolean;
    toggling?: boolean;
    deleting?: boolean;
    actionsDisabled?: boolean;
    onToggle: () => void;
    onEdit: () => void;
    onDelete: () => void;
};

function MetaContent({ meta }: { meta: ReactNode }) {
    return <div className="text-sm text-fg-muted">{typeof meta === 'string' ? meta.split(' · ').filter(Boolean).join(', ') : meta}</div>;
}

function ListRowThumbnail({
    imageUrl,
    accentColor,
    emptyThumbnail = 'placeholder',
    name,
}: {
    imageUrl?: string | null;
    accentColor?: string | null;
    emptyThumbnail?: 'placeholder' | 'color';
    name: string;
}) {
    const resolved = resolveAppMediaUrl(imageUrl);
    const stripeColor = accentColor ?? 'var(--accent)';

    if (!resolved && emptyThumbnail === 'color') {
        return (
            <div
                className="flex h-11 w-11 shrink-0 items-center justify-center self-start rounded-xl border border-(--border) sm:self-center"
                style={{
                    background: `color-mix(in oklab, ${stripeColor} 12%, var(--surface))`,
                }}
                aria-hidden
            >
                <span
                    className="h-3.5 w-3.5 rounded-full ring-2 ring-(--surface)"
                    style={{ background: stripeColor }}
                />
                <span className="sr-only">{name}</span>
            </div>
        );
    }

    return (
        <div
            className={`relative size-14 shrink-0 self-start sm:self-center ${BUSINESS_CATALOG_IMAGE_FRAME_COMPACT_CLASS}`}
        >
            {resolved ? (
                <img
                    src={resolved}
                    alt=""
                    className={`absolute inset-0 ${BUSINESS_CATALOG_IMAGE_MEDIA_CLASS}`}
                />
            ) : (
                <div
                    className="absolute inset-0 flex items-center justify-center"
                    style={{
                        background: accentColor
                            ? `color-mix(in oklab, ${accentColor} 14%, var(--bg-muted))`
                            : 'var(--bg-muted)',
                    }}
                >
                    <IconPhoto size={22} className="text-fg-muted/70" stroke={1.5} />
                </div>
            )}
            <span className="sr-only">{name}</span>
        </div>
    );
}

/** Fila de servicio unificada para editores de Mi negocio. */
export function BusinessServiceListRow({
    name,
    meta,
    description,
    imageUrl,
    isActive,
    accentColor,
    statusBadge,
    hideThumbnail = false,
    emptyThumbnail = 'placeholder',
    isEditing = false,
    toggling = false,
    deleting = false,
    actionsDisabled = false,
    onToggle,
    onEdit,
    onDelete,
}: BusinessServiceListRowProps) {
    return (
            <div className={`simple-row items-center gap-4 ${isActive ? '' : 'opacity-65'}`}>
                {hideThumbnail ? null : (
                    <ListRowThumbnail
                        imageUrl={imageUrl}
                        accentColor={accentColor}
                        emptyThumbnail={emptyThumbnail}
                        name={name}
                    />
                )}

                <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                    <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate font-semibold text-fg">{name}</p>
                            {statusBadge ? (
                                <PanelStatusBadge label={statusBadge.label} tone={statusBadge.tone} size="xs" />
                            ) : isActive ? null : <PanelStatusBadge label="Pausado" tone="neutral" size="xs" />}
                        </div>
                        {meta ? <MetaContent meta={meta} /> : null}
                        {description ? (
                            <p className="line-clamp-2 text-sm leading-snug text-fg-secondary">{description}</p>
                        ) : null}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2 ">
                        {toggling ? (
                            <IconLoader2 size={14} className="animate-spin text-fg-muted" />
                        ) : (
                            <PanelSwitch
                                checked={isActive}
                                onChange={onToggle}
                                size="sm"
                                ariaLabel={isActive ? 'Pausar servicio' : 'Activar servicio'}
                                disabled={actionsDisabled}
                            />
                        )}
                        <PanelButton
                            variant={isEditing ? 'accent' : 'secondary'}
                            size="sm"
                            disabled={actionsDisabled || deleting}
                            onClick={onEdit}
                        >
                            {isEditing ? 'Editando…' : 'Editar'}
                        </PanelButton>
                        <PanelIconButton
                            label="Eliminar servicio"
                            onClick={onDelete}
                            disabled={deleting || actionsDisabled}
                            className="border border-border hover:border-error-border hover:bg-error-subtle"
                        >
                            {deleting ? (
                                <IconLoader2 size={13} className="animate-spin" />
                            ) : (
                                <IconTrash size={13} />
                            )}
                        </PanelIconButton>
                    </div>
                </div>
            </div>
    );
}
