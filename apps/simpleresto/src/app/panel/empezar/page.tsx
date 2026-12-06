'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { FormError, PanelButton, PanelCard, PanelChoiceCard, PanelField, PanelNotice, PanelSelect, useToast } from '@simple/ui/panel';
import { useResto } from '@/components/resto-context';
import {
    RESTO_BUSINESS_TYPES,
    RESTO_COUNTRIES,
    restoApi,
    type RestoBusinessType,
    type RestoCountryCode,
} from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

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
        <main className="container-app max-w-2xl py-8 md:py-12">
            <h1 className="text-2xl font-semibold tracking-tight md:text-3xl" style={{ fontFamily: 'var(--font-display, inherit)' }}>
                Configura tu local
            </h1>
            <p className="mt-2 text-sm md:text-base" style={{ color: 'var(--fg-secondary, var(--fg-muted))' }}>
                {businessName ? <>Lo crearemos dentro de <strong>{businessName}</strong>. </> : null}
                Solo necesitamos lo básico; el resto lo ajustas cuando quieras.
            </p>

            <form onSubmit={handleSubmit} noValidate className="mt-8 grid gap-6">
                <PanelCard>
                    <div className="grid gap-5">
                        <PanelField label="Nombre del local" required>
                            <input
                                className="form-input"
                                value={name}
                                onChange={(event) => setName(event.target.value)}
                                placeholder="Ej.: Café Central"
                                maxLength={120}
                                autoFocus
                                aria-invalid={Boolean(fieldErrors.name)}
                            />
                            {fieldErrors.name ? <FormError className="mt-1.5">{fieldErrors.name}</FormError> : null}
                        </PanelField>

                        <fieldset>
                            <legend className="mb-2 text-sm font-medium">¿Qué tipo de negocio es?</legend>
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Tipo de negocio">
                                {RESTO_BUSINESS_TYPES.map((type) => (
                                    <PanelChoiceCard
                                        key={type.id}
                                        selected={businessType === type.id}
                                        selectionMode="radio"
                                        onClick={() => setBusinessType(type.id)}
                                        className="min-h-12 justify-center text-sm"
                                    >
                                        {type.label}
                                    </PanelChoiceCard>
                                ))}
                            </div>
                            {fieldErrors.businessType ? <FormError className="mt-1.5">{fieldErrors.businessType}</FormError> : null}
                        </fieldset>
                    </div>
                </PanelCard>

                <PanelCard>
                    <div className="grid gap-5 sm:grid-cols-2">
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
                        <PanelField label="Dirección" hint="Opcional" className="sm:col-span-2">
                            <input className="form-input" value={addressLine} onChange={(event) => setAddressLine(event.target.value)} maxLength={200} placeholder="Calle y número" />
                        </PanelField>
                    </div>
                </PanelCard>

                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}

                <div className="flex justify-end">
                    <PanelButton type="submit" variant="primary" loading={submitting} className="h-12 w-full px-6 sm:h-11 sm:w-auto">
                        Crear local
                    </PanelButton>
                </div>
            </form>
        </main>
    );
}
