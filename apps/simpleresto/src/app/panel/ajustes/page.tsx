'use client';

import { Suspense, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
    PanelButton,
    PanelField,
    PanelNotice,
    PanelPageFrame,
    PanelSelect,
    PanelSwitch,
    useToast,
} from '@simple/ui/panel';
import { MercadoPagoIntegrationCard } from '@simple/ui/integrations';
import { FieldControl } from '@/components/ui/field-control';
import { PublicMenuCard } from '@/components/public-menu-card';
import { AiSettingsCard, InventorySettingsCard } from '@/components/settings/automation-cards';
import { FeedbackSettingsCard, LoyaltySettingsCard, ReservationSettingsCard } from '@/components/settings/customers-cards';
import { FiscalCard } from '@/components/settings/fiscal-card';
import { GuestExperienceCard } from '@/components/settings/guest-experience-card';
import { NotificationsCard } from '@/components/settings/notifications-card';
import { OpeningHoursCard } from '@/components/settings/opening-hours-card';
import { ApiKeysCard } from '@/components/settings/api-keys-card';
import { DeliveryAppsCard } from '@/components/settings/delivery-apps-card';
import { KioskCard } from '@/components/settings/kiosk-card';
import { WhatsappCard } from '@/components/settings/whatsapp-card';
import { PlanCard } from '@/components/settings/plan-card';
import { UberDirectRow } from '@/components/settings/uber-direct-row';
import { useResto } from '@/components/resto-context';
import { RestoPageHeader } from '@/components/ui/resto-page-header';
import { StationsCard } from '@/components/settings/stations-card';
import { ApprovalCard } from '@/components/settings/approval-card';
import { SettingsRow, SettingsSection } from '@/components/ui/settings-section';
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
import { settingsGroupOf, visibleSettings, type SettingsGroupId } from '@/lib/navigation';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

type FormState = {
    name: string;
    businessType: RestoBusinessType;
    addressLine: string;
    phone: string;
    pricesIncludeTax: boolean;
    taxPercent: string;
    tipPercent: string;
};

function formFromLocation(location: RestoLocation): FormState {
    return {
        name: location.name,
        businessType: location.businessType,
        addressLine: location.addressLine ?? '',
        phone: location.phone ?? '',
        pricesIncludeTax: location.settings.pricesIncludeTax,
        taxPercent: String(location.settings.taxRateBasisPoints / 100),
        tipPercent: String(location.settings.tipSuggestionPercent),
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

export default function Page() {
    return <Suspense><AjustesPage /></Suspense>;
}

function AjustesPage() {
    const router = useRouter();
    const requested = useSearchParams().get('s');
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

    const groups = visibleSettings(activeLocation?.flags ?? {});
    // Un enlace antiguo trae solo el ancla: su grupo se deduce de ella.
    const [anchorGroup] = useState<SettingsGroupId | null>(() => (typeof window === 'undefined' ? null : settingsGroupOf(window.location.hash.slice(1))));
    const group = groups.find((item) => item.id === (requested ?? anchorGroup))?.id ?? 'local';

    // Los datos llegan después de cargar la página, así que el navegador no alcanza a bajar solo a la sección del enlace.
    const ready = Boolean(activeLocation && form);
    useEffect(() => {
        const target = ready && window.location.hash ? document.getElementById(window.location.hash.slice(1)) : null;
        target?.scrollIntoView({ block: 'start' });
    }, [ready, group]);

    if (!activeLocation || !form) return null;
    const location = activeLocation;
    const canManage = can('location:manage');

    function update<K extends keyof FormState>(key: K, value: FormState[K]) {
        setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    }

    function buildChanges(current: FormState): Omit<UpdateLocationSettingsInput, 'expectedVersion'> | { field: string; error: string } {
        const base = formFromLocation(location);
        const changes: Omit<UpdateLocationSettingsInput, 'expectedVersion'> = {};
        if (current.name.trim() !== base.name) changes.name = current.name.trim();
        if (current.businessType !== base.businessType) changes.businessType = current.businessType;
        if (current.addressLine.trim() !== base.addressLine) changes.addressLine = current.addressLine.trim() || null;
        if (current.phone.trim() !== base.phone) changes.phone = current.phone.trim() || null;
        if (current.pricesIncludeTax !== base.pricesIncludeTax) changes.pricesIncludeTax = current.pricesIncludeTax;
        const taxBasisPoints = parseTaxPercent(current.taxPercent);
        if (taxBasisPoints === null) return { field: 'taxRateBasisPoints', error: 'Escribe un porcentaje entre 0 y 50, por ejemplo 19.' };
        if (taxBasisPoints !== location.settings.taxRateBasisPoints) changes.taxRateBasisPoints = taxBasisPoints;
        const tipPercent = /^\d{1,2}$/.test(current.tipPercent.trim()) ? Number(current.tipPercent) : null;
        if (tipPercent === null || tipPercent > 30) return { field: 'tipSuggestionPercent', error: 'Escribe un número entre 0 y 30.' };
        if (tipPercent !== location.settings.tipSuggestionPercent) changes.tipSuggestionPercent = tipPercent;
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
            setFieldErrors({ [changes.field]: changes.error });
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

    const pendingChanges = buildChanges(form);
    const dirty = 'error' in pendingChanges || Object.keys(pendingChanges).length > 0;

    return (
        <PanelPageFrame>
            <RestoPageHeader
                title="Configuración"
            />

            {!canManage ? (
                <PanelNotice tone="info" className="mt-6">Solo el dueño o un administrador puede cambiar estos ajustes.</PanelNotice>
            ) : null}

            <div className="rn-settings mt-6">
                <nav className="rn-groups" aria-label="Grupos de ajustes">
                    {groups.map((item) => (
                        <button key={item.id} type="button" aria-current={item.id === group} onClick={() => router.replace(`/panel/ajustes?s=${item.id}`, { scroll: false })}>
                            {item.label}<small>{item.hint}</small>
                        </button>
                    ))}
                </nav>
                <div className="rp-settings min-w-0">
                {group === 'local' ? (
                    <>
                <form onSubmit={handleSave} noValidate>
                    <SettingsSection
                        id="datos"
                        title="Datos del local"
                        description={<>Así se identifica tu local. El nombre y los datos de contacto aparecen en tu menú público.</>}
                    >
                        <fieldset disabled={!canManage || saving} className="grid gap-5 sm:grid-cols-2">
                            <PanelField label="Nombre" required>
                                <FieldControl error={fieldErrors.name}>
                                    <input className="form-input" value={form.name} onChange={(event) => update('name', event.target.value)} maxLength={120} aria-invalid={Boolean(fieldErrors.name)} />
                                </FieldControl>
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
                        <dl className="rp-facts mt-6 grid grid-cols-3 gap-3 border-t pt-5 border-border">
                            <div><dt>País</dt><dd>{location.countryCode}</dd></div>
                            <div><dt>Moneda</dt><dd>{location.currency}</dd></div>
                            <div><dt>Zona horaria</dt><dd className="truncate">{location.timezone.replace(/_/g, ' ')}</dd></div>
                        </dl>
                        <p className="mt-3 text-sm text-fg-muted">La moneda no se puede cambiar una vez creado el local.</p>
                    </SettingsSection>

                    <SettingsSection
                        id="impuestos"
                        title="Impuestos"
                        description="Define cómo se interpretan los precios de tu carta. La misma tasa se usa en tus boletas electrónicas."
                    >
                        <fieldset disabled={!canManage || saving} className="grid gap-5">
                            <SettingsRow
                                title="Mis precios incluyen impuesto"
                                description="Lo habitual en Chile (IVA incluido)."
                                control={<PanelSwitch checked={form.pricesIncludeTax} onChange={(next) => update('pricesIncludeTax', next)} ariaLabel="Mis precios incluyen impuesto" disabled={!canManage || saving} />}
                            />
                            <div className="max-w-48">
                                <PanelField label="Tasa de impuesto (%)">
                                    <FieldControl error={fieldErrors.taxRateBasisPoints}>
                                        <input className="form-input tabular-nums" inputMode="decimal" value={form.taxPercent} onChange={(event) => update('taxPercent', event.target.value)} aria-invalid={Boolean(fieldErrors.taxRateBasisPoints)} />
                                    </FieldControl>
                                </PanelField>
                            </div>
                        </fieldset>
                    </SettingsSection>

                    {location.flags.settlement ? (
                        <SettingsSection title="Propina" description="Se sugiere al cobrar y en la precuenta. Siempre es voluntaria y va aparte de la venta. Con 0 no se sugiere.">
                            <div className="max-w-48">
                                <PanelField label="Propina sugerida (%)">
                                    <FieldControl error={fieldErrors.tipSuggestionPercent}>
                                        <input className="form-input tabular-nums" inputMode="numeric" maxLength={2} disabled={!canManage || saving} value={form.tipPercent} onChange={(event) => update('tipPercent', event.target.value.replace(/\D/g, ''))} aria-invalid={Boolean(fieldErrors.tipSuggestionPercent)} />
                                    </FieldControl>
                                </PanelField>
                            </div>
                        </SettingsSection>
                    ) : null}

                    {error ? <PanelNotice tone="error" className="mb-6">{error}</PanelNotice> : null}

                    {canManage && (dirty || saving) ? (
                        <div className="rp-savebar sticky bottom-4 z-20 mb-2 flex items-center justify-between gap-3 px-4 py-3" role="region" aria-label="Cambios sin guardar">
                            <p className="text-sm font-medium">Tienes cambios sin guardar</p>
                            <div className="flex items-center gap-2">
                                <PanelButton
                                    variant="secondary"
                                    className="h-10 px-4"
                                    disabled={saving}
                                    onClick={() => {
                                        setForm(formFromLocation(location));
                                        setFieldErrors({});
                                        setError(null);
                                    }}
                                >
                                    Descartar
                                </PanelButton>
                                <PanelButton type="submit" variant="primary" loading={saving} className="h-10 px-5">Guardar</PanelButton>
                            </div>
                        </div>
                    ) : null}
                </form>
                <OpeningHoursCard
                    location={location}
                    canManage={canManage}
                    onUpdated={(fresh) => {
                        upsertLocation(fresh);
                        setBaseVersion(fresh.version);
                    }}
                />
                    </>
                ) : null}
                {group === 'operacion' ? (
                    <>
                <SettingsSection
                    id="como-opera"
                    title="Cómo opera tu local"
                    description="Activa solo lo que usas; SimpleResto se adapta y muestra únicamente lo necesario."
                >
                    <ul className="rp-settings-list grid">
                        {(Object.keys(RESTO_CAPABILITY_COPY) as RestoCapability[]).map((capability) => {
                            const copy = RESTO_CAPABILITY_COPY[capability];
                            const available = copy.available && (capability !== 'hasDelivery' || location.flags.delivery) && (capability !== 'hasInventory' || location.flags.inventory);
                            const enabled = location.settings.capabilities[capability];
                            return (
                                <li key={capability}>
                                    <SettingsRow
                                        title={copy.label}
                                        description={capability === 'hasDelivery' && available ? <>{copy.description} <Link href="/panel/delivery" className="font-medium underline underline-offset-4">Configurar</Link></> : copy.description}
                                        badge={!available ? <span className="rp-status">Próximamente</span> : null}
                                        control={(
                                            <PanelSwitch
                                                checked={enabled}
                                                onChange={(next) => void toggleCapability(capability, next)}
                                                disabled={!canManage || !available || pendingCapability !== null}
                                                ariaLabel={copy.label}
                                            />
                                        )}
                                    />
                                </li>
                            );
                        })}
                    </ul>
                </SettingsSection>
                {location.flags.kitchen && location.flags.catalog && location.settings.capabilities.hasKitchen ? <StationsCard key={`estaciones-${location.id}`} locationId={location.id} canManage={can('catalog:write')} /> : null}
                {location.flags.ordering && canManage ? <ApprovalCard /> : null}
                {location.flags.inventory && location.settings.capabilities.hasInventory ? <InventorySettingsCard location={location} canManage={canManage} onUpdated={upsertLocation} /> : null}
                {location.flags.ordering ? <NotificationsCard locationId={location.id} /> : null}
                    </>
                ) : null}
                {group === 'pedidos' ? (
                    <>
                {location.flags.public_menu && location.flags.catalog ? (
                    <PublicMenuCard
                        location={location}
                        canManage={canManage}
                        onUpdated={(fresh) => {
                            upsertLocation(fresh);
                            setBaseVersion(fresh.version);
                        }}
                    />
                ) : null}
                {location.flags.ordering && location.flags.catalog ? (
                    <GuestExperienceCard
                        location={location}
                        canManage={canManage}
                        onUpdated={(fresh) => {
                            upsertLocation(fresh);
                            setBaseVersion(fresh.version);
                        }}
                    />
                ) : null}
                {location.flags.kiosk && location.flags.ordering && canManage ? <KioskCard key={`totem-${location.id}`} locationId={location.id} charges={Boolean(location.flags.settlement)} /> : null}
                {location.flags.delivery && location.flags.ordering ? <UberDirectRow locationId={location.id} /> : null}
                {location.flags.channels && location.flags.ordering && canManage ? <DeliveryAppsCard key={`apps-${location.id}`} locationId={location.id} timezone={location.timezone} /> : null}
                    </>
                ) : null}
                {group === 'cobros' ? (
                    <>
                {location.flags.settlement ? (
                    <SettingsSection
                        id="mercadopago"
                        title="Cobros con Mercado Pago"
                        description="Conecta la cuenta de tu negocio para cobrar con QR o enlace desde la caja. El dinero llega directo a tu cuenta; Simple no lo retiene."
                    >
                        <MercadoPagoIntegrationCard embedded vertical="resto" description="Se usa en todos tus locales." />
                    </SettingsSection>
                ) : null}
                {location.flags.settlement ? <FiscalCard locationId={location.id} /> : null}
                    </>
                ) : null}
                {group === 'clientes' ? (
                    <>
                {location.flags.customers ? <LoyaltySettingsCard location={location} canManage={canManage} onUpdated={upsertLocation} /> : null}
                {location.flags.customers ? <ReservationSettingsCard location={location} canManage={canManage} onUpdated={upsertLocation} /> : null}
                {location.flags.customers && location.flags.ordering ? <FeedbackSettingsCard location={location} canManage={canManage} onUpdated={upsertLocation} /> : null}
                {location.flags.messaging && location.flags.ordering && canManage ? <WhatsappCard key={`whatsapp-${location.id}`} location={location} onUpdated={upsertLocation} /> : null}
                    </>
                ) : null}
                {group === 'conexiones' ? (
                    <>
                {location.flags.ai ? <AiSettingsCard key={location.id} location={location} canManage={canManage} onUpdated={upsertLocation} /> : null}
                {location.flags.api && canManage ? <ApiKeysCard key={`api-${location.id}`} locationId={location.id} /> : null}
                    </>
                ) : null}
                {group === 'plan' ? (
                    <>
                {canManage ? <PlanCard /> : null}
                {canManage ? (
                    <SettingsSection id="locales" title="Locales" description="Suma otro local con su propia carta, caja y equipo. Puedes copiar los precios de este.">
                        <Link href="/panel/locales" className="rp-text-button">Ver y agregar locales</Link>
                    </SettingsSection>
                ) : null}
                    </>
                ) : null}
                </div>
            </div>
        </PanelPageFrame>
    );
}
