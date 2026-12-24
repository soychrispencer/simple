'use client';

import { MediaImage } from '@simple/ui/content';
import { useEffect, useMemo, useState } from 'react';
import { IconCreditCard, IconLock, IconPhotoPlus, IconShieldCheck } from '@tabler/icons-react';
import type { TiendaBankTransferDetails, TiendaShippingConfig } from '@simple/types';
import {
    buildMercadoPagoConnectUrl,
    disconnectMercadoPagoIntegration,
    fetchMercadoPagoIntegrationStatus,
    getCommunesForRegion,
    LOCATION_REGIONS,
    type MercadoPagoIntegrationStatus,
} from '@simple/utils';
import { PanelButton, PanelNotice, SkeletonCard } from '@simple/ui/panel';
import { TiendasSettingsShell } from '@/components/panel/tiendas-settings-shell';
import { tiendasFetch, uploadTiendaImage } from '@/lib/tiendas-api';

export default function ConfigurarMiTiendaPage() {
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');

    // Identidad
    const [displayName, setDisplayName] = useState('');
    const [slug, setSlug] = useState('');
    const [bio, setBio] = useState('');
    const [logoUrl, setLogoUrl] = useState('');
    const [whatsapp, setWhatsapp] = useState('');
    const [regionId, setRegionId] = useState(LOCATION_REGIONS[0]?.id ?? '');
    const [communeId, setCommuneId] = useState('');

    // Verificación Antifraude (RUT)
    const [legalName, setLegalName] = useState('');
    const [taxId, setTaxId] = useState('');
    const [verificationStatus, setVerificationStatus] = useState('none');
    const [isVerified, setIsVerified] = useState(false);

    // Mercado Pago OAuth + Transferencia
    const [mpStatus, setMpStatus] = useState<MercadoPagoIntegrationStatus | null>(null);
    const [acceptsBankTransfer, setAcceptsBankTransfer] = useState(false);
    const [bankDetails, setBankDetails] = useState<TiendaBankTransferDetails>({
        bankName: 'BancoEstado',
        accountType: 'Cuenta Corriente / Vista',
        accountNumber: '',
        holderName: '',
        holderTaxId: '',
        notificationEmail: '',
    });
    const [acceptsCashOnPickup, setAcceptsCashOnPickup] = useState(false);

    // Envíos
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
        setMessage(requestVerification ? 'Solicitud de Tienda Verificada enviada a revisión.' : 'Configuración de tienda guardada.');
    };

    const handleDisconnectMp = async () => {
        const res = await disconnectMercadoPagoIntegration('tiendas');
        if (res.ok) {
            setMpStatus(await fetchMercadoPagoIntegrationStatus('tiendas'));
        }
    };

    if (loading) {
        return (
            <TiendasSettingsShell
                activeKey="tienda"
                description="Identidad de tu vitrina, cobros directos 0% comisión, envíos y verificación RUT."
            >
                <SkeletonCard />
            </TiendasSettingsShell>
        );
    }

    return (
        <TiendasSettingsShell
            activeKey="tienda"
            description="Identidad de tu vitrina, cobros directos 0% comisión, envíos y verificación RUT."
        >
        <div className="space-y-6">
            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            {message ? <PanelNotice tone="success">{message}</PanelNotice> : null}

            {/* 1. Identidad de Vitrina */}
            <section className="space-y-4 rounded-2xl border border-(--border) bg-(--surface) p-6">
                <h2 className="text-lg font-bold">1. Identidad de tu tienda</h2>
                <div className="flex items-center gap-4">
                    <div className="h-16 w-16 overflow-hidden rounded-2xl border border-(--border) bg-(--bg-subtle)">
                        {logoUrl ? <MediaImage src={logoUrl} alt="" className="h-full w-full object-cover" /> : null}
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-(--border) px-3.5 py-2 text-xs font-semibold hover:border-(--accent)">
                        <IconPhotoPlus size={16} /> Subir logo
                        <input type="file" accept="image/*" onChange={handleUploadLogo} className="hidden" />
                    </label>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                        <label htmlFor="tiendas-mi-tienda-nombre-de-tu-tienda" className="mb-1 block text-xs font-semibold">Nombre de tu tienda</label>
                        <input id="tiendas-mi-tienda-nombre-de-tu-tienda"
                            type="text"
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            className="h-10 w-full rounded-xl border border-(--border) bg-(--bg) px-3.5 text-sm"
                        />
                    </div>
                    <div>
                        <label htmlFor="tiendas-mi-tienda-enlace-publico-tienda" className="mb-1 block text-xs font-semibold">Enlace público (/tienda/...)</label>
                        <input id="tiendas-mi-tienda-enlace-publico-tienda"
                            type="text"
                            value={slug}
                            onChange={(e) => setSlug(e.target.value)}
                            className="h-10 w-full rounded-xl border border-(--border) bg-(--bg) px-3.5 text-sm"
                        />
                    </div>
                    <div>
                        <label htmlFor="tiendas-mi-tienda-region" className="mb-1 block text-xs font-semibold">Región</label>
                        <select id="tiendas-mi-tienda-region"
                            value={regionId}
                            onChange={(e) => setRegionId(e.target.value)}
                            className="form-select h-10 w-full rounded-xl border border-(--border) bg-(--bg) px-3 text-sm"
                        >
                            {LOCATION_REGIONS.map((r) => (
                                <option key={r.id} value={r.id}>{r.name}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label htmlFor="tiendas-mi-tienda-comuna" className="mb-1 block text-xs font-semibold">Comuna</label>
                        <select id="tiendas-mi-tienda-comuna"
                            value={communeId}
                            onChange={(e) => setCommuneId(e.target.value)}
                            className="form-select h-10 w-full rounded-xl border border-(--border) bg-(--bg) px-3 text-sm"
                        >
                            <option value="">Selecciona comuna</option>
                            {communes.map((c) => (
                                <option key={c.id} value={c.id}>{c.name}</option>
                            ))}
                        </select>
                    </div>
                    <div className="sm:col-span-2">
                        <label htmlFor="tiendas-mi-tienda-presentacion-breve" className="mb-1 block text-xs font-semibold">Presentación breve</label>
                        <textarea id="tiendas-mi-tienda-presentacion-breve"
                            rows={2}
                            value={bio}
                            onChange={(e) => setBio(e.target.value)}
                            placeholder="Qué vendes, horarios y compromiso con tus clientes…"
                            className="w-full rounded-xl border border-(--border) bg-(--bg) p-3 text-sm"
                        />
                    </div>
                </div>
            </section>

            {/* 2. Cobros Directos 0% Comisión */}
            <section className="space-y-4 rounded-2xl border border-(--border) bg-(--surface) p-6">
                <div>
                    <h2 className="text-lg font-bold">2. Cómo recibes tus pagos (0% comisión Simple)</h2>
                    <p className="text-xs text-(--fg-muted)">El dinero llega directo a tu cuenta sin pasar por Simple.</p>
                </div>

                {/* Mercado Pago OAuth */}
                <div className="flex flex-col justify-between gap-3 rounded-xl border border-(--accent-border) bg-(--accent-soft) p-4 sm:flex-row sm:items-center">
                    <div className="flex items-start gap-3">
                        <IconCreditCard size={22} className="mt-0.5 shrink-0 text-(--accent-ink)" />
                        <div className="text-xs">
                            <p className="font-bold text-(--fg)">
                                Mercado Pago OAuth · {mpStatus?.connected ? 'Conectado' : 'Sin conectar'}
                            </p>
                            <p className="text-(--fg-muted)">
                                Permite a tus clientes pagar con tarjetas de débito, crédito y cuotas directo a tu cuenta Mercado Pago.
                            </p>
                        </div>
                    </div>
                    {mpStatus?.connected ? (
                        <PanelButton type="button" variant="secondary" onClick={handleDisconnectMp} className="h-9 shrink-0 px-4 text-xs">
                            Desconectar
                        </PanelButton>
                    ) : (
                        <a
                            href={buildMercadoPagoConnectUrl('tiendas', typeof window !== 'undefined' ? window.location.href : '/panel/mi-tienda')}
                            className="inline-flex h-9 shrink-0 items-center justify-center rounded-xl bg-(--button-primary-bg) px-4 text-xs font-semibold text-(--accent-contrast)"
                        >
                            Conectar Mercado Pago
                        </a>
                    )}
                </div>

                {/* Transferencia Bancaria */}
                <div className="space-y-3 rounded-xl border border-(--border) p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className={`flex items-center gap-2 text-xs font-bold ${!isVerified ? 'cursor-not-allowed opacity-60' : ''}`}>
                            <input
                                type="checkbox"
                                checked={isVerified && acceptsBankTransfer}
                                disabled={!isVerified}
                                onChange={(e) => setAcceptsBankTransfer(e.target.checked)}
                                className="accent-(--accent)"
                            />
                            Aceptar transferencia bancaria electrónica
                        </label>
                        {isVerified ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-success-subtle px-2.5 py-0.5 text-2xs font-bold text-success">
                                <IconShieldCheck size={13} /> Habilitado por RUT Verificado
                            </span>
                        ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-warning-subtle px-2.5 py-0.5 text-2xs font-bold text-warning">
                                <IconLock size={13} /> Requiere Tienda Verificada
                            </span>
                        )}
                    </div>

                    {!isVerified ? (
                        <div className="rounded-xl border border-warning-border bg-warning-subtle p-3 text-xs text-warning">
                            <p className="font-bold">Protección Antifraude Simple</p>
                            <p className="mt-0.5 leading-relaxed opacity-90">
                                Para erradicar estafas por transferencia, este medio de cobro directo solo se activa cuando tu RUT está verificado (sección 4). Mientras tanto, puedes vender hoy mismo con <strong>Mercado Pago OAuth</strong> o <strong>pago presencial en retiro</strong>.
                            </p>
                        </div>
                    ) : null}

                    {isVerified && acceptsBankTransfer ? (
                        <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
                            <input
                                type="text"
                                value={bankDetails.bankName}
                                onChange={(e) => setBankDetails({ ...bankDetails, bankName: e.target.value })}
                                placeholder="Banco (ej. Banco de Chile)"
                                className="h-9 rounded-lg border border-(--border) bg-(--bg) px-3 text-xs"
                            />
                            <input
                                type="text"
                                value={bankDetails.accountType}
                                onChange={(e) => setBankDetails({ ...bankDetails, accountType: e.target.value })}
                                placeholder="Tipo de cuenta (Corriente / Vista)"
                                className="h-9 rounded-lg border border-(--border) bg-(--bg) px-3 text-xs"
                            />
                            <input
                                type="text"
                                value={bankDetails.accountNumber}
                                onChange={(e) => setBankDetails({ ...bankDetails, accountNumber: e.target.value })}
                                placeholder="Número de cuenta"
                                className="h-9 rounded-lg border border-(--border) bg-(--bg) px-3 text-xs"
                            />
                            <input
                                type="text"
                                value={bankDetails.holderTaxId}
                                onChange={(e) => setBankDetails({ ...bankDetails, holderTaxId: e.target.value })}
                                placeholder="RUT titular"
                                className="h-9 rounded-lg border border-(--border) bg-(--bg) px-3 text-xs"
                            />
                            <input
                                type="text"
                                value={bankDetails.holderName}
                                onChange={(e) => setBankDetails({ ...bankDetails, holderName: e.target.value })}
                                placeholder="Nombre titular"
                                className="h-9 rounded-lg border border-(--border) bg-(--bg) px-3 text-xs sm:col-span-2"
                            />
                        </div>
                    ) : null}

                    <label className="flex items-center gap-2 pt-1 text-xs font-semibold">
                        <input
                            type="checkbox"
                            checked={acceptsCashOnPickup}
                            onChange={(e) => setAcceptsCashOnPickup(e.target.checked)}
                            className="accent-(--accent)"
                        />
                        Permitir pago presencial cuando el comprador elige retiro en tienda
                    </label>
                </div>
            </section>

            {/* 3. Reglas simples de entrega */}
            <section className="space-y-4 rounded-2xl border border-(--border) bg-(--surface) p-6">
                <h2 className="text-lg font-bold">3. Despacho y retiro en tienda</h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="flex items-center gap-2 text-xs font-semibold">
                        <input
                            type="checkbox"
                            checked={shipping.shippingEnabled}
                            onChange={(e) => setShipping({ ...shipping, shippingEnabled: e.target.checked })}
                            className="accent-(--accent)"
                        />
                        Habilitar despacho a domicilio
                    </label>
                    <label className="flex items-center gap-2 text-xs font-semibold">
                        <input
                            type="checkbox"
                            checked={shipping.pickupEnabled}
                            onChange={(e) => setShipping({ ...shipping, pickupEnabled: e.target.checked })}
                            className="accent-(--accent)"
                        />
                        Habilitar retiro gratis en tienda
                    </label>

                    <div>
                        <label htmlFor="tiendas-mi-tienda-tarifa-despacho-misma-region-clp" className="mb-1 block text-xs font-medium">Tarifa despacho misma región (CLP)</label>
                        <input id="tiendas-mi-tienda-tarifa-despacho-misma-region-clp"
                            type="number"
                            min={0}
                            value={shipping.localRateClp}
                            onChange={(e) => setShipping({ ...shipping, localRateClp: Number(e.target.value) })}
                            className="h-9 w-full rounded-lg border border-(--border) bg-(--bg) px-3 text-xs"
                        />
                    </div>
                    <div>
                        <label htmlFor="tiendas-mi-tienda-tarifa-despacho-otras-regiones-clp" className="mb-1 block text-xs font-medium">Tarifa despacho otras regiones (CLP)</label>
                        <input id="tiendas-mi-tienda-tarifa-despacho-otras-regiones-clp"
                            type="number"
                            min={0}
                            value={shipping.nationalRateClp}
                            onChange={(e) => setShipping({ ...shipping, nationalRateClp: Number(e.target.value) })}
                            className="h-9 w-full rounded-lg border border-(--border) bg-(--bg) px-3 text-xs"
                        />
                    </div>
                    <div>
                        <label htmlFor="tiendas-mi-tienda-envio-gratis-desde-clp-vacio-si-no-aplic" className="mb-1 block text-xs font-medium">Envío gratis desde (CLP · vacío si no aplica)</label>
                        <input id="tiendas-mi-tienda-envio-gratis-desde-clp-vacio-si-no-aplic"
                            type="number"
                            min={0}
                            value={shipping.freeShippingOverClp ?? ''}
                            onChange={(e) =>
                                setShipping({
                                    ...shipping,
                                    freeShippingOverClp: e.target.value === '' ? null : Number(e.target.value),
                                })
                            }
                            className="h-9 w-full rounded-lg border border-(--border) bg-(--bg) px-3 text-xs"
                        />
                    </div>
                    <div>
                        <label htmlFor="tiendas-mi-tienda-plazo-estimado-de-entrega" className="mb-1 block text-xs font-medium">Plazo estimado de entrega</label>
                        <input id="tiendas-mi-tienda-plazo-estimado-de-entrega"
                            type="text"
                            value={shipping.estimatedDaysLabel ?? ''}
                            onChange={(e) => setShipping({ ...shipping, estimatedDaysLabel: e.target.value })}
                            placeholder="2 a 4 días hábiles"
                            className="h-9 w-full rounded-lg border border-(--border) bg-(--bg) px-3 text-xs"
                        />
                    </div>
                </div>
            </section>

            {/* 4. Verificación Antifraude (Tienda Verificada) */}
            <section className="space-y-4 rounded-2xl border border-(--border) bg-(--surface) p-6">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <IconShieldCheck size={20} className="text-(--accent-ink)" />
                        <h2 className="text-lg font-bold">4. Sello Tienda Verificada (Antifraude)</h2>
                    </div>
                    <span className="rounded-full bg-(--accent-subtle) px-3 py-1 text-xs font-semibold text-(--accent-ink)">
                        {isVerified ? 'Verificada' : verificationStatus === 'pending' ? 'En revisión' : 'Sin verificar'}
                    </span>
                </div>
                <p className="text-xs text-(--fg-muted)">
                    Valida tu RUT y nombre legal o razón social para mostrar el sello oficial de confianza en todas tus publicaciones.
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <input
                        type="text"
                        value={taxId}
                        onChange={(e) => setTaxId(e.target.value)}
                        placeholder="RUT (ej. 76.543.210-K)"
                        className="h-10 rounded-xl border border-(--border) bg-(--bg) px-3.5 text-sm"
                    />
                    <input
                        type="text"
                        value={legalName}
                        onChange={(e) => setLegalName(e.target.value)}
                        placeholder="Razón social o nombre completo"
                        className="h-10 rounded-xl border border-(--border) bg-(--bg) px-3.5 text-sm"
                    />
                </div>
                {!isVerified && verificationStatus !== 'pending' ? (
                    <PanelButton
                        type="button"
                        variant="secondary"
                        disabled={saving}
                        onClick={() => void handleSave(true)}
                        className="h-9 px-4 text-xs"
                    >
                        Solicitar sello Tienda Verificada
                    </PanelButton>
                ) : null}
            </section>

            <div className="flex justify-end">
                <PanelButton type="button" variant="primary" disabled={saving} onClick={() => void handleSave(false)} className="h-11 px-6 text-sm">
                    {saving ? 'Guardando…' : 'Guardar configuración'}
                </PanelButton>
            </div>
        </div>
        </TiendasSettingsShell>
    );
}
