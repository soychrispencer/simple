'use client';

import { useEffect, useState, type FormEvent } from 'react';
import {
    FormError,
    PanelBlockHeader,
    PanelButton,
    PanelCard,
    PanelField,
    PanelNotice,
    PanelPageFrame,
    PanelPageHeader,
    PanelSelect,
    PanelStatusBadge,
    PanelSwitch,
    useToast,
} from '@simple/ui/panel';
import { useResto } from '@/components/resto-context';
import {
    RESTO_BUSINESS_TYPES,
    RESTO_CAPABILITY_COPY,
    restoApi,
    type RestoApiError,
    type RestoBusinessType,
    type RestoCapability,
    type RestoLocation,
    type UpdateLocationSettingsInput,
} from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

type FormState = {
    name: string;
    businessType: RestoBusinessType;
    addressLine: string;
    phone: string;
    pricesIncludeTax: boolean;
    taxPercent: string;
};

function formFromLocation(location: RestoLocation): FormState {
    return {
        name: location.name,
        businessType: location.businessType,
        addressLine: location.addressLine ?? '',
        phone: location.phone ?? '',
        pricesIncludeTax: location.settings.pricesIncludeTax,
        taxPercent: String(location.settings.taxRateBasisPoints / 100),
    };
}

/** Convierte "19" o "19,5" a puntos base enteros (1900 / 1950). */
function parseTaxPercent(value: string): number | null {
    const normalized = value.trim().replace(',', '.');
    if (!/^\d{1,2}(\.\d{1,2})?$/.test(normalized)) return null;
    const basisPoints = Math.round(Number(normalized) * 100);
    return basisPoints <= 5000 ? basisPoints : null;
}

function conflictLocation(error: RestoApiError): RestoLocation | null {
    if (error.code !== 'version_conflict') return null;
    const location = error.details?.location as RestoLocation | undefined;
    return location?.id ? location : null;
}

export default function AjustesPage() {
    const { activeLocation, upsertLocation, can, reload } = useResto();
    const { toast } = useToast();
    const settingsKey = useIdempotentKey('update-location-settings');
    const capabilityKey = useIdempotentKey('set-capability');

    const [form, setForm] = useState<FormState | null>(null);
    const [baseVersion, setBaseVersion] = useState<number | null>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
    const [pendingCapability, setPendingCapability] = useState<RestoCapability | null>(null);

    // Sincroniza el formulario solo cuando cambia de local o tras guardar.
    useEffect(() => {
        if (!activeLocation) return;
        if (baseVersion === null || form === null) {
            setForm(formFromLocation(activeLocation));
            setBaseVersion(activeLocation.version);
        }
    }, [activeLocation, baseVersion, form]);

    if (!activeLocation || !form) return null;
    const location = activeLocation;
    const canManage = can('location:manage');

    function update<K extends keyof FormState>(key: K, value: FormState[K]) {
        setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    }

    function buildChanges(current: FormState): Omit<UpdateLocationSettingsInput, 'expectedVersion'> | { error: string } {
        const base = formFromLocation(location);
        const changes: Omit<UpdateLocationSettingsInput, 'expectedVersion'> = {};
        if (current.name.trim() !== base.name) changes.name = current.name.trim();
        if (current.businessType !== base.businessType) changes.businessType = current.businessType;
        if (current.addressLine.trim() !== base.addressLine) changes.addressLine = current.addressLine.trim() || null;
        if (current.phone.trim() !== base.phone) changes.phone = current.phone.trim() || null;
        if (current.pricesIncludeTax !== base.pricesIncludeTax) changes.pricesIncludeTax = current.pricesIncludeTax;
        const taxBasisPoints = parseTaxPercent(current.taxPercent);
        if (taxBasisPoints === null) return { error: 'Escribe un porcentaje entre 0 y 50, por ejemplo 19.' };
        if (taxBasisPoints !== location.settings.taxRateBasisPoints) changes.taxRateBasisPoints = taxBasisPoints;
        return changes;
    }

    function applyFresh(fresh: RestoLocation) {
        upsertLocation(fresh);
        setForm(formFromLocation(fresh));
        setBaseVersion(fresh.version);
    }

    async function handleSave(event: FormEvent) {
        event.preventDefault();
        if (!form || saving) return;
        const changes = buildChanges(form);
        if ('error' in changes) {
            setFieldErrors({ taxRateBasisPoints: changes.error });
            return;
        }
        if (Object.keys(changes).length === 0) {
            toast('No hay cambios para guardar.', 'info');
            return;
        }
        const body = { expectedVersion: location.version, ...changes };
        setSaving(true);
        setError(null);
        setFieldErrors({});
        const result = await restoApi.updateLocationSettings(location.id, body, settingsKey.keyFor(body));
        setSaving(false);
        if (!result.ok) {
            const fresh = conflictLocation(result.error);
            if (fresh) {
                applyFresh(fresh);
                setError('Alguien más actualizó este local. Cargamos la versión actual; revisa y vuelve a guardar.');
                return;
            }
            setError(result.error.message);
            setFieldErrors(result.error.details?.fieldErrors ?? {});
            return;
        }
        settingsKey.reset();
        applyFresh(result.data);
        toast('Cambios guardados.', 'success');
    }

    async function toggleCapability(capability: RestoCapability, enabled: boolean) {
        if (pendingCapability) return;
        const body = { expectedVersion: location.version, capability, enabled };
        setPendingCapability(capability);
        const result = await restoApi.setCapability(location.id, body, capabilityKey.keyFor(body));
        setPendingCapability(null);
        if (!result.ok) {
            const fresh = conflictLocation(result.error);
            if (fresh) {
                upsertLocation(fresh);
                toast('El local cambió en otro dispositivo. Revisa y vuelve a intentarlo.', 'warning');
            } else {
                toast(result.error.message, 'error');
                if (result.error.status >= 500 || result.error.status === 0) void reload();
            }
            return;
        }
        capabilityKey.reset();
        upsertLocation(result.data);
        setBaseVersion(result.data.version);
    }

    return (
        <PanelPageFrame>
            <PanelPageHeader title="Ajustes" description={`Datos y forma de operar de ${location.name}.`} />

            {!canManage ? (
                <PanelNotice tone="info" className="mt-4">Solo el dueño o un administrador puede cambiar estos ajustes.</PanelNotice>
            ) : null}

            <form onSubmit={handleSave} noValidate className="mt-6 grid gap-6">
                <PanelCard>
                    <PanelBlockHeader title="Local" description="Así se identifica tu local en SimpleResto." />
                    <fieldset disabled={!canManage || saving} className="mt-4 grid gap-5 sm:grid-cols-2">
                        <PanelField label="Nombre" required>
                            <input className="form-input" value={form.name} onChange={(event) => update('name', event.target.value)} maxLength={120} aria-invalid={Boolean(fieldErrors.name)} />
                            {fieldErrors.name ? <FormError className="mt-1.5">{fieldErrors.name}</FormError> : null}
                        </PanelField>
                        <PanelField label="Tipo de negocio">
                            <PanelSelect value={form.businessType} onChange={(event) => update('businessType', event.target.value as RestoBusinessType)} aria-label="Tipo de negocio" disabled={!canManage || saving}>
                                {RESTO_BUSINESS_TYPES.map((type) => (
                                    <option key={type.id} value={type.id}>{type.label}</option>
                                ))}
                            </PanelSelect>
                        </PanelField>
                        <PanelField label="Dirección">
                            <input className="form-input" value={form.addressLine} onChange={(event) => update('addressLine', event.target.value)} maxLength={200} placeholder="Calle y número" />
                        </PanelField>
                        <PanelField label="Teléfono">
                            <input className="form-input" type="tel" value={form.phone} onChange={(event) => update('phone', event.target.value)} maxLength={40} placeholder="+56 9 1234 5678" />
                        </PanelField>
                    </fieldset>
                    <p className="mt-4 text-xs" style={{ color: 'var(--fg-muted)' }}>
                        País {location.countryCode} · Moneda {location.currency} · Zona horaria {location.timezone.replace(/_/g, ' ')}. La moneda no se puede cambiar una vez creado el local.
                    </p>
                </PanelCard>

                <PanelCard>
                    <PanelBlockHeader title="Impuestos" description="Define cómo se interpretan los precios de tu carta. SimpleResto aún no emite boletas ni facturas electrónicas." />
                    <fieldset disabled={!canManage || saving} className="mt-4 grid gap-5 sm:grid-cols-2">
                        <div className="flex items-center justify-between gap-4 rounded-xl border px-4 py-3" style={{ borderColor: 'var(--border)' }}>
                            <div>
                                <p className="text-sm font-medium">Mis precios incluyen impuesto</p>
                                <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Lo habitual en Chile (IVA incluido).</p>
                            </div>
                            <PanelSwitch checked={form.pricesIncludeTax} onChange={(next) => update('pricesIncludeTax', next)} ariaLabel="Mis precios incluyen impuesto" disabled={!canManage || saving} />
                        </div>
                        <PanelField label="Tasa de impuesto (%)">
                            <input className="form-input" inputMode="decimal" value={form.taxPercent} onChange={(event) => update('taxPercent', event.target.value)} aria-invalid={Boolean(fieldErrors.taxRateBasisPoints)} />
                            {fieldErrors.taxRateBasisPoints ? <FormError className="mt-1.5">{fieldErrors.taxRateBasisPoints}</FormError> : null}
                        </PanelField>
                    </fieldset>
                </PanelCard>

                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}

                {canManage ? (
                    <div className="flex justify-end">
                        <PanelButton type="submit" variant="primary" loading={saving} className="h-12 w-full px-6 sm:h-11 sm:w-auto">Guardar cambios</PanelButton>
                    </div>
                ) : null}
            </form>

            <PanelCard className="mt-6">
                <PanelBlockHeader title="Cómo opera tu local" description="Activa solo lo que usas; SimpleResto se adapta y muestra únicamente lo necesario." />
                <ul className="mt-4 grid gap-3">
                    {(Object.keys(RESTO_CAPABILITY_COPY) as RestoCapability[]).map((capability) => {
                        const copy = RESTO_CAPABILITY_COPY[capability];
                        const enabled = location.settings.capabilities[capability];
                        return (
                            <li key={capability} className="flex items-center justify-between gap-4 rounded-xl border px-4 py-3" style={{ borderColor: 'var(--border)' }}>
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <p className="text-sm font-medium">{copy.label}</p>
                                        {!copy.available ? <PanelStatusBadge label="Próximamente" tone="neutral" size="xs" /> : null}
                                    </div>
                                    <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>{copy.description}</p>
                                </div>
                                <PanelSwitch
                                    checked={enabled}
                                    onChange={(next) => void toggleCapability(capability, next)}
                                    disabled={!canManage || !copy.available || pendingCapability !== null}
                                    ariaLabel={copy.label}
                                />
                            </li>
                        );
                    })}
                </ul>
            </PanelCard>
        </PanelPageFrame>
    );
}
