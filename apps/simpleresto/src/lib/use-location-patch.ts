import { useState } from 'react';
import { useToast } from '@simple/ui/panel';
import { restoApi, type RestoLocation, type UpdateLocationSettingsInput } from './resto-api';
import { useIdempotentKey } from './use-idempotent-key';

/** Guarda un ajuste suelto del local. Si cambió en otro dispositivo, trae la versión nueva y avisa. */
export function useLocationPatch(location: RestoLocation, onUpdated: (location: RestoLocation) => void) {
    const { toast } = useToast();
    const key = useIdempotentKey('patch-location');
    const [saving, setSaving] = useState(false);

    async function patch(changes: Omit<UpdateLocationSettingsInput, 'expectedVersion'>, success?: string): Promise<boolean> {
        if (saving) return false;
        const body = { expectedVersion: location.version, ...changes };
        setSaving(true);
        const result = await restoApi.updateLocationSettings(location.id, body, key.keyFor({ locationId: location.id, ...body }));
        setSaving(false);
        if (!result.ok) {
            const fresh = result.error.code === 'version_conflict' ? result.error.details?.location as RestoLocation | undefined : undefined;
            if (fresh?.id) onUpdated(fresh);
            toast(fresh?.id ? 'El local cambió en otro dispositivo. Revisa y vuelve a intentarlo.' : result.error.message, fresh?.id ? 'warning' : 'error');
            return false;
        }
        key.reset();
        onUpdated(result.data);
        if (success) toast(success, 'success');
        return true;
    }
    return { saving, patch };
}
