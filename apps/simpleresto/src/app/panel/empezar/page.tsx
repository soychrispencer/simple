'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
    IconBread,
    IconBuildingStore,
    IconBurger,
    IconCoffee,
    IconGlassFull,
    IconIceCream2,
    IconMotorbike,
    IconToolsKitchen2,
    IconTruck,
} from '@tabler/icons-react';
import { FormError, PanelButton, PanelField, PanelNotice, PanelSelect, useToast } from '@simple/ui/panel';
import { FieldControl } from '@/components/ui/field-control';
import { useResto } from '@/components/resto-context';
import {
    RESTO_BUSINESS_TYPES,
    RESTO_COUNTRIES,
    restoApi,
    type RestoBusinessType,
    type RestoCountryCode,
} from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

const TYPE_ICON: Record<RestoBusinessType, typeof IconCoffee> = {
    restaurant: IconToolsKitchen2,
    cafe: IconCoffee,
    food_truck: IconTruck,
    bar: IconGlassFull,
    dark_kitchen: IconMotorbike,
    bakery: IconBread,
    ice_cream: IconIceCream2,
    fast_food: IconBurger,
    other: IconBuildingStore,
};

export default function EmpezarPage() {
    const router = useRouter();
    const { toast } = useToast();
    const { state, upsertLocation, setActiveLocationId } = useResto();
    const { keyFor, reset } = useIdempotentKey('create-location');

    const [name, setName] = useState('');
    const [businessType, setBusinessType] = useState<RestoBusinessType | null>(null);
    const [countryCode, setCountryCode] = useState<RestoCountryCode>('CL');
    const [addressLine, setAddressLine] = useState('');
    const [phone, setPhone] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

    const country = useMemo(() => RESTO_COUNTRIES.find((item) => item.code === countryCode) ?? RESTO_COUNTRIES[0], [countryCode]);
    const canManage = state.status === 'ready' && state.context.permissions.includes('location:manage');
    const businessName = state.status === 'ready' ? state.context.business.name : '';

    async function handleSubmit(event: FormEvent) {
        event.preventDefault();
        if (submitting) return;
        const nextErrors: Record<string, string> = {};
        if (name.trim().length < 2) nextErrors.name = 'Escribe el nombre de tu local.';
        if (!businessType) nextErrors.businessType = 'Elige el tipo de negocio.';
        setFieldErrors(nextErrors);
        if (Object.keys(nextErrors).length > 0 || !businessType) return;

        const body = {
            name: name.trim(),
            businessType,
            countryCode,
            currency: country.currency,
            timezone: country.timezone,
            addressLine: addressLine.trim() || null,
            phone: phone.trim() || null,
        };
        setSubmitting(true);
        setError(null);
        const result = await restoApi.createLocation(body, keyFor(body));
        setSubmitting(false);
        if (!result.ok) {
            setError(result.error.message);
            setFieldErrors(result.error.details?.fieldErrors ?? {});
            return;
        }
        reset();
        upsertLocation(result.data);
        setActiveLocationId(result.data.id);
        toast(`${result.data.name} está listo.`, 'success');
        router.replace('/panel');
    }

    if (!canManage) {
        return (
            <main className="container-app max-w-xl py-12">
                <PanelNotice tone="info">
                    Tu negocio todavía no tiene un local configurado. Pídele al dueño que lo cree desde SimpleResto.
                </PanelNotice>
            </main>
        );
    }

    return (
        <main className="container-app max-w-2xl py-10 md:py-16">
            <div className="rp-onboarding-mark" aria-hidden><IconToolsKitchen2 size={26} stroke={1.7} /></div>
            <p className="rp-eyebrow mt-6">Paso 1 de 1 · Toma menos de un minuto</p>
            <h1 className="rp-title mt-2">Configura tu local</h1>
            <p className="mt-3 text-[15px] leading-relaxed text-fg-secondary">
                {businessName ? <>Lo crearemos dentro de <strong className="text-fg">{businessName}</strong>. </> : null}
                Solo necesitamos lo básico; el resto lo ajustas cuando quieras.
            </p>

            <form onSubmit={handleSubmit} noValidate className="mt-10 grid gap-6">
                <div className="rp-surface grid gap-6 p-5 sm:p-7">
                    <PanelField label="Nombre del local" required>
                        <FieldControl error={fieldErrors.name}>
                            <input
                            className="form-input h-12 text-base"
                            value={name}
                            onChange={(event) => setName(event.target.value)}
                            placeholder="Ej.: Café Central"
                            maxLength={120}
                            autoFocus
                            aria-invalid={Boolean(fieldErrors.name)}
                        />
                        </FieldControl>
                    </PanelField>

                    <fieldset>
                        <legend className="mb-3 text-sm font-medium">¿Qué tipo de negocio es?</legend>
                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3" role="radiogroup" aria-label="Tipo de negocio">
                            {RESTO_BUSINESS_TYPES.map((type) => {
                                const Icon = TYPE_ICON[type.id];
                                const selected = businessType === type.id;
                                return (
                                    <button
                                        key={type.id}
                                        type="button"
                                        role="radio"
                                        aria-checked={selected}
                                        data-selected={selected}
                                        onClick={() => setBusinessType(type.id)}
                                        className="rp-type-tile"
                                    >
                                        <span className="rp-type-icon"><Icon size={20} stroke={1.7} /></span>
                                        <span className="text-sm font-medium leading-tight">{type.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                        {fieldErrors.businessType ? <FormError className="mt-1.5">{fieldErrors.businessType}</FormError> : null}
                    </fieldset>
                </div>

                <div className="rp-surface grid gap-5 p-5 sm:grid-cols-2 sm:p-7">
                    <PanelField label="País" hint={`Moneda ${country.currency} · Hora ${country.timezone.replace(/_/g, ' ')}`}>
                        <PanelSelect value={countryCode} onChange={(event) => setCountryCode(event.target.value as RestoCountryCode)} aria-label="País">
                            {RESTO_COUNTRIES.map((item) => (
                                <option key={item.code} value={item.code}>{item.label}</option>
                            ))}
                        </PanelSelect>
                    </PanelField>
                    <PanelField label="Teléfono" hint="Opcional">
                        <input className="form-input" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} maxLength={40} placeholder="+56 9 1234 5678" />
                    </PanelField>
                    <PanelField label="Dirección" hint="Opcional · aparece en tu menú público" className="sm:col-span-2">
                        <input className="form-input" value={addressLine} onChange={(event) => setAddressLine(event.target.value)} maxLength={200} placeholder="Calle y número" />
                    </PanelField>
                </div>

                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}

                <div className="flex justify-end">
                    <PanelButton type="submit" variant="primary" loading={submitting} className="h-12 w-full px-7 text-base sm:w-auto">
                        Crear local
                    </PanelButton>
                </div>
            </form>
        </main>
    );
}
