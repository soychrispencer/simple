'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { IconCopy, IconExternalLink, IconWorld } from '@tabler/icons-react';
import { FormError, PanelButton, PanelField, PanelSwitch, useToast } from '@simple/ui/panel';
import { SettingsRow, SettingsSection } from '@/components/ui/settings-section';
import { restoApi, type RestoApiError, type RestoLocation } from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

type Props = {
    location: RestoLocation;
    canManage: boolean;
    /** Guarda la versión nueva del local en el contexto (y en el formulario del padre). */
    onUpdated: (location: RestoLocation) => void;
};

function conflictLocation(error: RestoApiError): RestoLocation | null {
    if (error.code !== 'version_conflict') return null;
    const location = error.details?.location as RestoLocation | undefined;
    return location?.id ? location : null;
}

/**
 * Fase 2 — dirección pública del menú (`/{slug}`) y el interruptor para publicarlo.
 * El menú solo se ve si el dueño lo publica; lo que aparece son los productos
 * publicados con precio en este local.
 */
export function PublicMenuCard({ location, canManage, onUpdated }: Props) {
    const { toast } = useToast();
    const slugKey = useIdempotentKey('set-menu-slug');
    const publishKey = useIdempotentKey('set-public-menu');
    const [slug, setSlug] = useState(location.slug);
    const [savingSlug, setSavingSlug] = useState(false);
    const [publishing, setPublishing] = useState(false);
    const [slugError, setSlugError] = useState<string | null>(null);
    const [origin, setOrigin] = useState('');

    useEffect(() => setOrigin(window.location.origin), []);
    useEffect(() => setSlug(location.slug), [location.slug]);

    const published = location.settings.publicMenu;
    const publicUrl = `${origin}/${location.slug}`;

    function handleConflictOrError(error: RestoApiError, setInlineError?: (message: string) => void) {
        const fresh = conflictLocation(error);
        if (fresh) {
            onUpdated(fresh);
            toast('El local cambió en otro dispositivo. Revisa y vuelve a intentarlo.', 'warning');
            return;
        }
        const fieldError = error.details?.fieldErrors?.slug;
        if (setInlineError && fieldError) setInlineError(fieldError);
        else toast(error.message, 'error');
    }

    async function saveSlug(event: FormEvent) {
        event.preventDefault();
        if (savingSlug) return;
        const next = slug.trim().toLowerCase();
        if (next === location.slug) return;
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(next) || next.length < 3 || next.length > 60) {
            setSlugError('Usa de 3 a 60 caracteres: minúsculas, números y guiones.');
            return;
        }
        const body = { expectedVersion: location.version, slug: next };
        setSavingSlug(true);
        setSlugError(null);
        const result = await restoApi.updateLocationSettings(location.id, body, slugKey.keyFor({ locationId: location.id, ...body }));
        setSavingSlug(false);
        if (!result.ok) return handleConflictOrError(result.error, setSlugError);
        slugKey.reset();
        onUpdated(result.data);
        toast('Dirección del menú actualizada.', 'success');
    }

    async function togglePublished(next: boolean) {
        if (publishing) return;
        const body = { expectedVersion: location.version, publicMenu: next };
        setPublishing(true);
        const result = await restoApi.updateLocationSettings(location.id, body, publishKey.keyFor({ locationId: location.id, ...body }));
        setPublishing(false);
        if (!result.ok) return handleConflictOrError(result.error);
        publishKey.reset();
        onUpdated(result.data);
        toast(next ? 'Tu menú ya está publicado.' : 'Tu menú dejó de estar visible.', 'success');
    }

    async function copyLink() {
        try {
            await navigator.clipboard.writeText(publicUrl);
            toast('Enlace copiado.', 'success');
        } catch {
            toast('No pudimos copiar el enlace. Cópialo manualmente.', 'error');
        }
    }

    const host = origin.replace(/^https?:\/\//, '');

    return (
        <SettingsSection
            id="menu-publico"
            title="Menú público"
            badge={<span className="rp-status" data-tone={published ? 'success' : undefined}>{published ? 'Publicado' : 'Sin publicar'}</span>}
            description="Una página con tu carta y precios para compartir o imprimir en un QR. Muestra solo productos publicados con precio en este local."
        >
            <div className="rp-link-card flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                <span className="rp-quick-icon"><IconWorld size={20} stroke={1.8} /></span>
                <div className="min-w-0 flex-1">
                    <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Tu enlace</p>
                    <p className="truncate text-[15px] font-medium">
                        <span style={{ color: 'var(--fg-muted)' }}>{host}/</span>{location.slug}
                    </p>
                </div>
                {published ? (
                    <div className="flex gap-2">
                        <PanelButton variant="secondary" className="h-10 flex-1 px-3 sm:flex-none" onClick={() => void copyLink()}>
                            <IconCopy size={16} stroke={1.8} /> Copiar
                        </PanelButton>
                        <a href={`/${location.slug}`} target="_blank" rel="noopener noreferrer" className="rp-ghost-link h-10! flex-1 justify-center sm:flex-none">
                            <IconExternalLink size={16} stroke={1.8} /> Abrir
                        </a>
                    </div>
                ) : null}
            </div>

            <div className="mt-5">
                <SettingsRow
                    title="Publicar menú"
                    description={published ? 'Cualquiera con el enlace puede ver tu menú.' : 'Nadie puede verlo hasta que lo publiques.'}
                    control={(
                        <PanelSwitch
                            checked={published}
                            onChange={(next) => void togglePublished(next)}
                            disabled={!canManage || publishing}
                            ariaLabel="Publicar el menú"
                        />
                    )}
                />
            </div>

            <form onSubmit={saveSlug} noValidate className="mt-5 border-t pt-5" style={{ borderColor: 'var(--border)' }}>
                <PanelField label="Dirección del menú" hint="Minúsculas, números y guiones. Si la cambias, el enlace anterior deja de funcionar.">
                    <div className="flex flex-col gap-2 sm:flex-row">
                        <div className="rp-search flex h-11 min-w-0 flex-1 items-center overflow-hidden">
                            <span className="hidden shrink-0 pl-3.5 text-sm sm:inline" style={{ color: 'var(--fg-muted)' }}>{host}/</span>
                            <input
                                className="h-full min-w-0 flex-1 bg-transparent px-3.5 text-sm outline-none sm:pl-0"
                                value={slug}
                                onChange={(event) => setSlug(event.target.value)}
                                maxLength={60}
                                disabled={!canManage || savingSlug}
                                aria-label="Dirección del menú"
                                aria-invalid={Boolean(slugError)}
                                autoCapitalize="none"
                                autoCorrect="off"
                                spellCheck={false}
                            />
                        </div>
                        {canManage ? (
                            <PanelButton
                                type="submit"
                                variant="secondary"
                                loading={savingSlug}
                                disabled={slug.trim().toLowerCase() === location.slug}
                                className="h-11 w-full sm:w-auto"
                            >
                                Guardar dirección
                            </PanelButton>
                        ) : null}
                    </div>
                    {slugError ? <FormError className="mt-1.5">{slugError}</FormError> : null}
                </PanelField>
            </form>
        </SettingsSection>
    );
}
