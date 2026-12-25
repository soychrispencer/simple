'use client';

import { Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { IconPhotoPlus } from '@tabler/icons-react';
import type { TiendaBankTransferDetails, TiendaShippingConfig } from '@simple/types';
import { BrandIcon } from '@simple/ui/brand';
import { MediaImage } from '@simple/ui/content';
import { SimpleAction, SimpleLoading } from '@simple/ui/layout';
import { PanelField, PanelMiNegocioShell, PanelNotice, PanelSwitchRow } from '@simple/ui/panel';
import {
    buildMercadoPagoConnectUrl,
    disconnectMercadoPagoIntegration,
    fetchMercadoPagoIntegrationStatus,
    getCommunesForRegion,
    LOCATION_REGIONS,
    type MercadoPagoIntegrationStatus,
} from '@simple/utils';
import { businessTabs } from '@/components/panel/panel-section-tabs';
import { tiendasFetch, uploadTiendaImage } from '@/lib/tiendas-api';

const SECTION_COPY = {
    datos: 'Cómo te encuentran y te reconocen tus compradores.',
    entregas: 'Envíos y retiro en tu tienda.',
    configuraciones: 'Cómo te pagan. El dinero llega directo a ti.',
} as const;
type Section = keyof typeof SECTION_COPY;
const SECTION_BY_PARAM: Record<string, Section> = { entregas: 'entregas', pagos: 'configuraciones' };

export default function MiTiendaPage() {
    return <Suspense><MiTienda /></Suspense>;
}

function MiTienda() {
    const section = SECTION_BY_PARAM[useSearchParams().get('s') ?? ''] ?? 'datos';
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');

    const [displayName, setDisplayName] = useState('');
    const [slug, setSlug] = useState('');
    const [bio, setBio] = useState('');
    const [logoUrl, setLogoUrl] = useState('');
    const [whatsapp, setWhatsapp] = useState('');
    const [regionId, setRegionId] = useState(LOCATION_REGIONS[0]?.id ?? '');
    const [communeId, setCommuneId] = useState('');

    const [legalName, setLegalName] = useState('');
    const [taxId, setTaxId] = useState('');
    const [verificationStatus, setVerificationStatus] = useState('none');
    const [isVerified, setIsVerified] = useState(false);

    const [mpStatus, setMpStatus] = useState<MercadoPagoIntegrationStatus | null>(null);
    const [acceptsBankTransfer, setAcceptsBankTransfer] = useState(false);
    const [bankDetails, setBankDetails] = useState<TiendaBankTransferDetails>({
        bankName: 'BancoEstado',
        accountType: 'Cuenta corriente',
        accountNumber: '',
        holderName: '',
        holderTaxId: '',
        notificationEmail: '',
    });
    const [acceptsCashOnPickup, setAcceptsCashOnPickup] = useState(false);

    const [shipping, setShipping] = useState<TiendaShippingConfig>({
        pickupEnabled: true,
        pickupAddressLabel: '',
        pickupCommuneName: '',
        pickupInstructions: 'Coordinar horario tras la compra.',
        shippingEnabled: true,
        localRateClp: 3990,
        nationalRateClp: 5990,
        freeShippingOverClp: 49990,
        estimatedDaysLabel: '2 a 4 días hábiles',
    });

    const communes = useMemo(() => (regionId ? getCommunesForRegion(regionId) : []), [regionId]);
    const selectedRegion = useMemo(() => LOCATION_REGIONS.find((r) => r.id === regionId), [regionId]);
    const selectedCommune = useMemo(() => communes.find((c) => c.id === communeId), [communes, communeId]);

    useEffect(() => {
        Promise.all([
            tiendasFetch<{ store: any }>('/api/tiendas/panel/store'),
            fetchMercadoPagoIntegrationStatus('tiendas'),
        ]).then(([storeRes, mpRes]) => {
            if (storeRes.ok && storeRes.data?.store) {
                const s = storeRes.data.store;
                setDisplayName(s.displayName ?? '');
                setSlug(s.slug ?? '');
                setBio(s.bio ?? '');
                setLogoUrl(s.logoUrl ?? '');
                setWhatsapp(s.whatsapp ?? '');
                if (s.regionId) setRegionId(s.regionId);
                if (s.communeId) setCommuneId(s.communeId);
                setLegalName(s.legalName ?? '');
                setTaxId(s.taxId ?? '');
                setVerificationStatus(s.verificationStatus ?? 'none');
                setIsVerified(Boolean(s.isVerified));
                setAcceptsBankTransfer(Boolean(s.acceptsBankTransfer));
                if (s.bankTransferDetails) setBankDetails(s.bankTransferDetails);
                setAcceptsCashOnPickup(Boolean(s.acceptsCashOnPickup));
                if (s.shippingConfig) setShipping(s.shippingConfig);
            }
            setMpStatus(mpRes);
            setLoading(false);
        });
    }, []);

    const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const res = await uploadTiendaImage(file, 'logo');
        if (res.ok && res.data?.url) setLogoUrl(res.data.url);
        else setError(res.error || 'No pudimos subir la imagen.');
    };

    const handleSave = async (requestVerification = false) => {
        setSaving(true);
        setError('');
        setMessage('');
        const res = await tiendasFetch<{ store: any }>('/api/tiendas/panel/store', {
            method: 'PUT',
            body: JSON.stringify({
                displayName,
                slug,
                bio,
                logoUrl: logoUrl || null,
                whatsapp: whatsapp || null,
                legalName: legalName || null,
                taxId: taxId || null,
                regionId,
                regionName: selectedRegion?.name ?? null,
                communeId: communeId || null,
                communeName: selectedCommune?.name ?? null,
                acceptsBankTransfer: isVerified ? acceptsBankTransfer : false,
                bankTransferDetails: isVerified && acceptsBankTransfer ? bankDetails : null,
                acceptsCashOnPickup,
                shippingConfig: {
                    ...shipping,
                    pickupCommuneName: selectedCommune?.name ?? shipping.pickupCommuneName,
                    pickupRegionName: selectedRegion?.name ?? shipping.pickupRegionName,
                },
                requestVerification,
            }),
        });
        setSaving(false);
        if (!res.ok) {
            setError(res.error || 'No pudimos guardar los cambios.');
            return;
        }
        if (res.data?.store) {
            setVerificationStatus(res.data.store.verificationStatus);
            setIsVerified(Boolean(res.data.store.isVerified));
        }
        setMessage(requestVerification ? 'Recibimos tus datos. Te avisaremos cuando esté lista la verificación.' : 'Guardamos los cambios.');
    };

    const handleDisconnectMp = async () => {
        const res = await disconnectMercadoPagoIntegration('tiendas');
        if (res.ok) {
            setMpStatus(await fetchMercadoPagoIntegrationStatus('tiendas'));
        }
    };

    if (loading) {
        return <PanelMiNegocioShell tabs={businessTabs} activeKey={section} description={SECTION_COPY[section]}><SimpleLoading /></PanelMiNegocioShell>;
    }

    const patchBank = (patch: Partial<TiendaBankTransferDetails>) => setBankDetails((prev) => ({ ...prev, ...patch }));
    const patchShipping = (patch: Partial<TiendaShippingConfig>) => setShipping((prev) => ({ ...prev, ...patch }));
    const inReview = !isVerified && verificationStatus === 'pending';

    return (
        <PanelMiNegocioShell tabs={businessTabs} activeKey={section} description={SECTION_COPY[section]}>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
                {section === 'datos' ? (
                    <>
                        <Block title="Tu tienda">
                            <div className="flex items-center gap-4">
                                <span className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-(--bg-muted) text-(--fg-muted)">
                                    {logoUrl ? <MediaImage src={logoUrl} alt="Logo" className="size-full object-cover" /> : <BrandIcon appId="simpletiendas" size="md" variant="ghost" />}
                                </span>
                                <label className="simple-chip simple-chip--soft cursor-pointer"><IconPhotoPlus size={18} aria-hidden /> {logoUrl ? 'Cambiar logo' : 'Subir logo'}<input type="file" accept="image/*" onChange={handleUploadLogo} className="sr-only" /></label>
                            </div>
                            <div className="grid gap-5 sm:grid-cols-2">
                                <PanelField label="Nombre"><input type="text" value={displayName} onChange={(event) => setDisplayName(event.target.value)} className="form-input" /></PanelField>
                                <PanelField label="Dirección web" hint={`simpletiendas.app/tienda/${slug || 'tu-tienda'}`}><input type="text" value={slug} onChange={(event) => setSlug(event.target.value)} className="form-input" /></PanelField>
                                <PanelField label="Región">
                                    <select value={regionId} onChange={(event) => setRegionId(event.target.value)} className="form-select">
                                        {LOCATION_REGIONS.map((region) => <option key={region.id} value={region.id}>{region.name}</option>)}
                                    </select>
                                </PanelField>
                                <PanelField label="Comuna">
                                    <select value={communeId} onChange={(event) => setCommuneId(event.target.value)} className="form-select">
                                        <option value="">Elige una</option>
                                        {communes.map((commune) => <option key={commune.id} value={commune.id}>{commune.name}</option>)}
                                    </select>
                                </PanelField>
                                <PanelField label="Presentación" className="sm:col-span-2"><textarea rows={3} value={bio} onChange={(event) => setBio(event.target.value)} placeholder="Qué vendes y en qué horario atiendes" className="form-textarea" /></PanelField>
                            </div>
                        </Block>

                        <Block title={isVerified ? 'Tienda verificada' : 'Verifica tu tienda'} detail={isVerified ? 'Los compradores ven que tu RUT está confirmado.' : inReview ? 'Estamos revisando tus datos.' : 'Confirma tu RUT para dar confianza y recibir transferencias.'}>
                            <div className="grid gap-5 sm:grid-cols-2">
                                <PanelField label="RUT"><input type="text" value={taxId} onChange={(event) => setTaxId(event.target.value)} placeholder="76.543.210-K" className="form-input" /></PanelField>
                                <PanelField label="Razón social o nombre completo"><input type="text" value={legalName} onChange={(event) => setLegalName(event.target.value)} className="form-input" /></PanelField>
                            </div>
                            {!isVerified && !inReview ? <button type="button" className="simple-chip simple-chip--soft justify-self-start" disabled={saving || !taxId.trim() || !legalName.trim()} onClick={() => void handleSave(true)}>Pedir verificación</button> : null}
                        </Block>
                    </>
                ) : null}

                {section === 'configuraciones' ? (
                        <Block title="Cómo cobras">
                            <ul>
                                <li className="simple-row">
                                    <span className="min-w-0 flex-1">
                                        <span className="simple-row__title">Mercado Pago</span>
                                        <span className="simple-row__detail whitespace-normal!">{mpStatus?.connected ? 'Conectado' : 'Tarjetas de débito, crédito y cuotas'}</span>
                                    </span>
                                    {mpStatus?.connected
                                        ? <button type="button" className="simple-chip simple-chip--soft" onClick={() => void handleDisconnectMp()}>Desconectar</button>
                                        : <a href={buildMercadoPagoConnectUrl('tiendas', typeof window !== 'undefined' ? window.location.href : '/panel/mi-tienda')} className="simple-chip simple-chip--ink">Conectar</a>}
                                </li>
                            </ul>
                            <div className="border-t border-(--border)">
                                <PanelSwitchRow title="Transferencia" detail={isVerified ? 'El comprador sube su comprobante' : 'Se activa al verificar tu RUT, para evitar estafas'} checked={isVerified && acceptsBankTransfer} disabled={!isVerified} onChange={setAcceptsBankTransfer} />
                                <PanelSwitchRow title="Pago al retirar" detail="Reservan y te pagan en la tienda" checked={acceptsCashOnPickup} onChange={setAcceptsCashOnPickup} />
                            </div>
                            {isVerified && acceptsBankTransfer ? (
                                <div className="animate-scale-in grid gap-5 border-t border-(--border) pt-5 sm:grid-cols-2">
                                    <PanelField label="Banco"><input type="text" value={bankDetails.bankName} onChange={(event) => patchBank({ bankName: event.target.value })} className="form-input" /></PanelField>
                                    <PanelField label="Tipo de cuenta"><input type="text" value={bankDetails.accountType} onChange={(event) => patchBank({ accountType: event.target.value })} className="form-input" /></PanelField>
                                    <PanelField label="Número de cuenta"><input type="text" inputMode="numeric" value={bankDetails.accountNumber} onChange={(event) => patchBank({ accountNumber: event.target.value })} className="form-input" /></PanelField>
                                    <PanelField label="RUT del titular"><input type="text" value={bankDetails.holderTaxId} onChange={(event) => patchBank({ holderTaxId: event.target.value })} placeholder="76.123.456-7" className="form-input" /></PanelField>
                                    <PanelField label="Nombre del titular" className="sm:col-span-2"><input type="text" value={bankDetails.holderName} onChange={(event) => patchBank({ holderName: event.target.value })} className="form-input" /></PanelField>
                                </div>
                            ) : null}
                        </Block>
                ) : null}

                {section === 'entregas' ? (
                        <Block title="Cómo entregas">
                            <div>
                                <PanelSwitchRow title="Envío a domicilio" checked={shipping.shippingEnabled} onChange={(shippingEnabled) => patchShipping({ shippingEnabled })} />
                                <PanelSwitchRow title="Retiro en tu tienda" detail="Siempre gratis" checked={shipping.pickupEnabled} onChange={(pickupEnabled) => patchShipping({ pickupEnabled })} />
                            </div>
                            {shipping.shippingEnabled ? (
                                <div className="grid gap-5 border-t border-(--border) pt-5 sm:grid-cols-2">
                                    <PanelField label="Envío en tu región"><input type="number" min={0} inputMode="numeric" value={shipping.localRateClp} onChange={(event) => patchShipping({ localRateClp: Number(event.target.value) })} className="form-input" /></PanelField>
                                    <PanelField label="Envío a otras regiones"><input type="number" min={0} inputMode="numeric" value={shipping.nationalRateClp} onChange={(event) => patchShipping({ nationalRateClp: Number(event.target.value) })} className="form-input" /></PanelField>
                                    <PanelField label="Envío gratis desde" hint="Déjalo vacío si no ofreces."><input type="number" min={0} inputMode="numeric" value={shipping.freeShippingOverClp ?? ''} onChange={(event) => patchShipping({ freeShippingOverClp: event.target.value === '' ? null : Number(event.target.value) })} className="form-input" /></PanelField>
                                    <PanelField label="Cuánto demora"><input type="text" value={shipping.estimatedDaysLabel ?? ''} onChange={(event) => patchShipping({ estimatedDaysLabel: event.target.value })} placeholder="2 a 4 días hábiles" className="form-input" /></PanelField>
                                </div>
                            ) : null}
                            {shipping.pickupEnabled ? <PanelField label="Indicaciones para retirar"><input type="text" value={shipping.pickupInstructions ?? ''} onChange={(event) => patchShipping({ pickupInstructions: event.target.value })} className="form-input" /></PanelField> : null}
                        </Block>
                ) : null}

                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                {message ? <PanelNotice tone="success">{message}</PanelNotice> : null}
                <SimpleAction disabled={saving} onClick={() => void handleSave(false)}>{saving ? 'Guardando…' : 'Guardar'}</SimpleAction>
            </div>
        </PanelMiNegocioShell>
    );
}

function Block({ title, detail, children }: { title: string; detail?: string; children: ReactNode }) {
    return (
        <section className="simple-card grid grid-cols-[minmax(0,1fr)] gap-5 p-5">
            <div>
                <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
                {detail ? <p className="mt-1 text-(--fg-muted)">{detail}</p> : null}
            </div>
            {children}
        </section>
    );
}
