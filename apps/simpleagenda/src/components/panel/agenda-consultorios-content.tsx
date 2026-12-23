'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    createAgendaLocation,
    deleteAgendaLocation,
    fetchAgendaLocations,
    fetchAgendaProfile,
    hasAgendaFullAccess,
    saveAgendaProfile,
    updateAgendaLocation,
    type AgendaLocation,
} from '@/lib/agenda-api';
import {
    agendaLocationToAddressBookEntry,
    agendaPayloadFromDraft,
} from '@/lib/agenda-location-address-adapter';
import { agendaBusinessLocationToProfilePayload } from '@/components/panel/agenda-business-location-fields';
import { AddressBookManager, useGoogleMapsBrowserKey, type AddressBookManagerSubmitInput } from '@simple/ui/address-book';
import { PanelNotice, usePanelUndo } from '@simple/ui/panel';
import {
    AGENDA_LOCATIONS_CHANGED_EVENT,
    AGENDA_PRICING,
    dispatchAgendaLocationsChanged,
    getCommunesForRegion,
    LOCATION_REGIONS,
    structuredLocationFromAddressBookEntry,
} from '@simple/utils';

function structuredLocationFromAgendaLocation(location: AgendaLocation) {
    return structuredLocationFromAddressBookEntry(agendaLocationToAddressBookEntry(location));
}

async function syncAgendaProfileFromDefaultLocation(defaultLocation: AgendaLocation) {
    await saveAgendaProfile({
        ...agendaBusinessLocationToProfilePayload(structuredLocationFromAgendaLocation(defaultLocation)),
        address: defaultLocation.isActive ? defaultLocation.addressLine : null,
    });
}

export function AgendaBusinessLocationsContent() {
    const undo = usePanelUndo();
    const googleMapsApiKey = useGoogleMapsBrowserKey();
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const [entries, setEntries] = useState(() => [] as ReturnType<typeof agendaLocationToAddressBookEntry>[]);
    const [featuredOnProfileId, setFeaturedOnProfileId] = useState<string | null>(null);
    const [hasFullAccess, setHasFullAccess] = useState(true);
    const [activeLocationsCount, setActiveLocationsCount] = useState(0);

    const loadLocations = useCallback(async () => {
        const [items, profile] = await Promise.all([fetchAgendaLocations(), fetchAgendaProfile()]);
        const mapped = items.map(agendaLocationToAddressBookEntry);
        setEntries(mapped);
        setActiveLocationsCount(items.filter((item) => item.isActive).length);
        setHasFullAccess(!profile || hasAgendaFullAccess(profile));
        const defaultLocation = items.find((item) => item.isDefault) ?? null;
        setFeaturedOnProfileId(defaultLocation?.isActive ? defaultLocation.id : null);
        setLoading(false);
        return items;
    }, []);

    useEffect(() => {
        void loadLocations();
    }, [loadLocations]);

    const regions = useMemo(
        () => LOCATION_REGIONS.map((item) => ({ value: item.id, label: item.name })),
        [],
    );
    const getCommunes = useCallback(
        (regionId: string) => getCommunesForRegion(regionId).map((item) => ({ value: item.id, label: item.name })),
        [],
    );

    const onSaveEntry = useCallback(async (draft: AddressBookManagerSubmitInput) => {
        const payload = agendaPayloadFromDraft(draft);
        if (!payload.name) {
            setMessage('El nombre de la dirección es obligatorio.');
            return false;
        }
        if (!payload.addressLine) {
            setMessage('La dirección es obligatoria.');
            return false;
        }

        if (!draft.id && !hasFullAccess && activeLocationsCount >= AGENDA_PRICING.free.activeLocations) {
            setMessage(`Tu plan Gratis permite hasta ${AGENDA_PRICING.free.activeLocations} ubicación activa. Pásate a Pro para agregar más sedes.`);
            return false;
        }

        setSaving(true);
        setMessage(null);
        const result = draft.id
            ? await updateAgendaLocation(draft.id, payload)
            : await createAgendaLocation(payload);
        setSaving(false);

        if (!result.ok) {
            setMessage(result.error ?? 'No se pudo guardar la dirección.');
            return false;
        }

        const items = await loadLocations();
        if (draft.isDefault) {
            const defaultLocation = items.find((item) => item.isDefault);
            if (defaultLocation) {
                await syncAgendaProfileFromDefaultLocation(defaultLocation);
            }
        }
        dispatchAgendaLocationsChanged();
        setMessage(draft.id ? 'Dirección actualizada.' : 'Dirección agregada.');
        return true;
    }, [activeLocationsCount, hasFullAccess, loadLocations]);

    const onDeleteEntry = useCallback(async (entryId: string) => {
        const entry = entries.find((item) => item.id === entryId);
        if (!entry) return;
        setMessage(null);
        setEntries((prev) => prev.filter((item) => item.id !== entryId));
        undo.run({
            message: `Eliminaste «${entry.label}»`,
            commit: () => deleteAgendaLocation(entryId),
            revert: () => void loadLocations(),
            onCommitted: () => {
                void loadLocations();
                dispatchAgendaLocationsChanged();
            },
            errorMessage: 'No se pudo eliminar la dirección.',
        });
    }, [entries, loadLocations, undo]);

    const freeLocationLimitReached = !loading && !hasFullAccess && activeLocationsCount >= AGENDA_PRICING.free.activeLocations;

    const noticeTone = message?.toLowerCase().includes('no se pudo') || message?.includes('obligator') || message?.includes('plan Gratis')
        ? 'error'
        : 'success';

    return (
        <div className="grid gap-5">
            {freeLocationLimitReached ? (
                <PanelNotice tone="info">
                    El plan Gratis incluye hasta {AGENDA_PRICING.free.activeLocations} ubicación presencial activa.{' '}
                    <Link href="/panel/configuracion/plan" className="font-semibold underline">
                        Ver planes Pro
                    </Link>
                </PanelNotice>
            ) : null}
            <AddressBookManager
                showHeader={false}
                googleMapsApiKey={googleMapsApiKey}
                entries={entries}
                regions={regions}
                getCommunes={getCommunes}
                loading={loading}
                saving={saving}
                deletingId={null}
                onSaveEntry={onSaveEntry}
                onDeleteEntry={onDeleteEntry}
                defaultKind="clinic"
                defaultPublicVisible
                featuredOnProfileId={featuredOnProfileId}
                profileBadgeLabel="En ficha"
                showInactiveBadge
                inactiveBadgeLabel="Inactiva"
            />
            {message ? <PanelNotice tone={noticeTone}>{message}</PanelNotice> : null}
        </div>
    );
}
