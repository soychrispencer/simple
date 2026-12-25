'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { fetchAccountPublicProfile, fetchCurrentAccountContext, updateAccountProfile, type PublicProfileVertical } from '@simple/utils';
import { PanelNotice } from '../panel/panel-primitives.js';
import { isValidPhoneForMode, normalizePhoneInput } from '../panel/phone-input.js';
import { SimplePublishSection } from '../simple-publish/simple-publish-section.js';

type ContactSource =
    | { kind: 'loading' }
    /** El perfil público activo ya muestra un teléfono: manda ese. */
    | { kind: 'profile'; phone: string }
    /** Cuenta personal: se muestra el teléfono de la cuenta. */
    | { kind: 'account' }
    /** Espacio de empresa sin teléfono en su perfil: el personal nunca se muestra. */
    | { kind: 'business' };

const PHONE_ERROR = 'Escribe un celular chileno, por ejemplo +56 9 1234 5678, o deja el campo vacío.';

/** Teléfono que verán los interesados. Se pide al publicar, no al crear la cuenta. */
export function useMarketplacePublishContact(vertical: PublicProfileVertical, user: { id: string; phone?: string | null } | null) {
    const userId = user?.id ?? null;
    const accountPhone = user?.phone?.trim() ?? '';
    const [source, setSource] = useState<ContactSource>({ kind: 'loading' });
    const [draft, setDraft] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!userId) return;
        let mounted = true;
        void Promise.all([
            fetchAccountPublicProfile(vertical).catch(() => null),
            fetchCurrentAccountContext().catch(() => null),
        ]).then(([response, context]) => {
            if (!mounted) return;
            const profile = response?.profile;
            const profilePhone = profile?.isPublished ? profile.publicWhatsapp?.trim() || profile.publicPhone?.trim() : '';
            if (profilePhone) setSource({ kind: 'profile', phone: profilePhone });
            else if (context?.account && !context.account.isPersonal) setSource({ kind: 'business' });
            else setSource({ kind: 'account' });
        });
        return () => {
            mounted = false;
        };
    }, [userId, vertical]);

    const value = draft ?? accountPhone;

    const change = useCallback((next: string) => {
        setDraft(next);
        setError(null);
    }, []);

    /** Guarda el teléfono si cambió. Devuelve false cuando hay algo que corregir. */
    const save = useCallback(async (): Promise<boolean> => {
        if (source.kind !== 'account' || draft === null) return true;
        const phone = normalizePhoneInput(draft, 'cl');
        if (phone === accountPhone) return true;
        if (!isValidPhoneForMode(phone, 'cl')) {
            setError(PHONE_ERROR);
            return false;
        }
        const result = await updateAccountProfile({ phone });
        if (!result.ok) {
            setError(result.error ?? 'No pudimos guardar tu teléfono. Intenta de nuevo.');
            return false;
        }
        setDraft(phone);
        return true;
    }, [accountPhone, draft, source.kind]);

    return { source, value, error, change, save };
}

export function MarketplacePublishContactSection({
    contact,
    disabled = false,
}: {
    contact: ReturnType<typeof useMarketplacePublishContact>;
    disabled?: boolean;
}) {
    const { source, value, error, change } = contact;
    if (source.kind === 'loading') return null;

    return (
        <SimplePublishSection title="Contacto" description="Así te hablarán los interesados.">
            {source.kind === 'account' ? (
                <div data-publish-invalid={error ? 'true' : undefined}>
                    <label htmlFor="publish-contact-phone" className="mb-1 block text-sm font-medium text-(--fg)">
                        Teléfono o WhatsApp <span className="font-normal text-(--fg-muted)">(opcional)</span>
                    </label>
                    <input
                        id="publish-contact-phone"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        className="form-input"
                        placeholder="+56 9 1234 5678"
                        value={value}
                        disabled={disabled}
                        onChange={(event) => change(event.target.value)}
                        aria-invalid={error ? true : undefined}
                        aria-describedby="publish-contact-phone-hint"
                    />
                    <p id="publish-contact-phone-hint" className="mt-1 text-xs text-(--fg-muted)">
                        {value.trim()
                            ? 'Se verá en todos tus avisos y queda guardado en tu cuenta.'
                            : 'Si lo dejas vacío, te contactarán por mensaje o correo.'}
                    </p>
                    {error ? <p className="mt-2 text-xs text-(--color-error)" role="alert" data-publish-error="true">{error}</p> : null}
                </div>
            ) : source.kind === 'profile' ? (
                <p className="text-sm text-(--fg-secondary)">
                    Se mostrará el teléfono de tu perfil público: <span className="font-medium text-(--fg)">{source.phone}</span>.{' '}
                    <Link href="/panel/mi-negocio" className="font-medium text-(--accent-ink) underline">Cambiarlo en Configuración</Link>
                </p>
            ) : (
                <PanelNotice tone="warning">
                    Tu empresa aún no tiene un teléfono visible.{' '}
                    <Link href="/panel/mi-negocio" className="font-medium underline">Agrégalo en Configuración</Link>{' '}
                    y activa tu perfil público para que aparezca en tus avisos.
                </PanelNotice>
            )}
        </SimplePublishSection>
    );
}
