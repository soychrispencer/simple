'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { IconCheck, IconPlus } from '@tabler/icons-react';
import { SimpleLoading } from '@simple/ui/layout';
import { PanelAccountSwitcher, PanelAreaField, PanelMiNegocioShell, PanelQrShareCard, PanelSwitchRow, PanelTextField, usePanelConfirm, useToast } from '@simple/ui/panel';
import { useAuth } from '@simple/auth';
import type { TicketOrganizerView } from '@simple/types';
import { businessTabs } from '@/components/panel/panel-section-tabs';
import {
    createOrganizerBrand,
    disconnectTicketsMercadoPago,
    fetchOrganizerBrands,
    fetchTicketsOverview,
    updateOrganizerBrand,
} from '@/lib/tickets-api';

const SECTION_COPY = {
    datos: 'Tu marca organizadora y tus datos legales.',
    apariencia: 'Lo que ven quienes compran tus entradas.',
    configuraciones: 'Dónde recibes el dinero de tus entradas.',
} as const;
type Section = keyof typeof SECTION_COPY;
const SECTION_BY_PARAM: Record<string, Section> = { pagina: 'apariencia', pagos: 'configuraciones' };

export default function OrganizerSettingsPage() {
    return <Suspense><OrganizerSettings /></Suspense>;
}

function OrganizerSettings() {
    const section = SECTION_BY_PARAM[useSearchParams().get('s') ?? ''] ?? 'datos';
    const { user } = useAuth();
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [creatingBrand, setCreatingBrand] = useState(false);
    const [showNewBrand, setShowNewBrand] = useState(false);
    const [newBrandName, setNewBrandName] = useState('');
    const [mpConnected, setMpConnected] = useState(false);
    const [mpUserId, setMpUserId] = useState<string | null>(null);
    const [brands, setBrands] = useState<TicketOrganizerView[]>([]);
    const [selectedBrandId, setSelectedBrandId] = useState('');

    const [displayName, setDisplayName] = useState('');
    const [slug, setSlug] = useState('');
    const [bio, setBio] = useState('');
    const [supportEmail, setSupportEmail] = useState('');
    const [legalName, setLegalName] = useState('');
    const [taxId, setTaxId] = useState('');
    const [acceptsBankTransfer, setAcceptsBankTransfer] = useState(false);
    const [bankTransferInstructions, setBankTransferInstructions] = useState('');

    const [metaPixelId, setMetaPixelId] = useState('');
    const [gaMeasurementId, setGaMeasurementId] = useState('');

    function hydrateBrandForm(brand: TicketOrganizerView) {
        setSelectedBrandId(brand.id ?? '');
        setDisplayName(brand.displayName ?? '');
        setSlug(brand.slug ?? '');
        setBio(brand.bio ?? '');
        setSupportEmail(brand.supportEmail ?? brand.contactEmail ?? '');
        setLegalName(brand.legalName ?? '');
        setTaxId(brand.taxId ?? '');
        setAcceptsBankTransfer(Boolean(brand.acceptsBankTransfer));
        setBankTransferInstructions(brand.bankTransferInstructions ?? '');
        setMetaPixelId(brand.metaPixelId ?? '');
        setGaMeasurementId(brand.gaMeasurementId ?? '');
    }

    const loadAll = useCallback(async () => {
        try {
            const [res, brandList] = await Promise.all([
                fetchTicketsOverview(),
                fetchOrganizerBrands(),
            ]);
            setMpConnected(res.payment.connected);
            setMpUserId(res.payment.mpUserId ?? null);
            setBrands(brandList);
            const target = brandList.find((b) => b.id === selectedBrandId) ?? brandList[0] ?? res.organizer;
            if (target) hydrateBrandForm(target);
        } catch (err) {
            toast(err instanceof Error ? err.message : 'Error cargando configuración', 'error');
        } finally {
            setLoading(false);
        }
    }, [selectedBrandId, toast]);

    useEffect(() => {
        const sp = new URLSearchParams(window.location.search);
        const mpStatus = sp.get('mp');
        const mpMsg = sp.get('mpMessage');
        if (mpStatus === 'connected') {
            toast(mpMsg || 'Mercado Pago conectado correctamente.', 'success');
        } else if (mpStatus === 'error') {
            toast(mpMsg || 'No se pudo conectar Mercado Pago.', 'error');
        }
        void loadAll();
    }, [loadAll, toast]);

    async function handleSaveProfile(e: React.FormEvent) {
        e.preventDefault();
        if (!selectedBrandId) return;
        setSaving(true);
        try {
            const updated = await updateOrganizerBrand(selectedBrandId, {
                displayName,
                slug,
                bio: bio || null,
                supportEmail: supportEmail || null,
                legalName: legalName || null,
                taxId: taxId || null,
                acceptsBankTransfer,
                bankTransferInstructions: bankTransferInstructions || null,
                metaPixelId: metaPixelId.trim() || null,
                gaMeasurementId: gaMeasurementId.trim() || null,
            });
            setBrands((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
            hydrateBrandForm(updated);
            window.dispatchEvent(new Event('simple:tickets-setup-changed'));
            toast('Marca organizadora actualizada', 'success');
        } catch (err) {
            toast(err instanceof Error ? err.message : 'Error guardando perfil', 'error');
        } finally {
            setSaving(false);
        }
    }

    async function handleCreateBrand(e: React.FormEvent) {
        e.preventDefault();
        if (!newBrandName.trim()) return;
        setCreatingBrand(true);
        try {
            const created = await createOrganizerBrand({
                displayName: newBrandName.trim(),
                supportEmail: supportEmail || null,
            });
            setBrands((prev) => [...prev, created]);
            hydrateBrandForm(created);
            setNewBrandName('');
            setShowNewBrand(false);
            toast('Nueva marca organizadora creada', 'success');
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No se pudo crear la marca', 'error');
        } finally {
            setCreatingBrand(false);
        }
    }

    function handleConnectMp() {
        const returnTo = `${window.location.origin}/panel/configuracion?s=pagos`;
        window.location.href = `/api/integrations/mercadopago/connect?vertical=tickets&returnTo=${encodeURIComponent(returnTo)}`;
    }

    async function handleDisconnectMp() {
        const ok = await confirm({
            title: 'Desconectar Mercado Pago',
            message: 'Tus eventos pagados dejarán de poder recibir nuevos cobros hasta volver a conectar una cuenta.',
            confirmLabel: 'Desconectar',
            tone: 'danger',
        });
        if (!ok) return;
        try {
            await disconnectTicketsMercadoPago();
            setMpConnected(false);
            setMpUserId(null);
            window.dispatchEvent(new Event('simple:tickets-setup-changed'));
            toast('Mercado Pago desconectado', 'success');
        } catch (err) {
            toast(err instanceof Error ? err.message : 'Error al desconectar', 'error');
        }
    }

    const saveButton = <div><button type="submit" className="simple-chip simple-chip--ink" disabled={saving}>{saving ? 'Guardando' : 'Guardar'}</button></div>;

    return (
        <PanelMiNegocioShell tabs={businessTabs} activeKey={section} description={SECTION_COPY[section]}>
            {loading ? <SimpleLoading label="Cargando tu negocio" /> : (
                <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
                    {brands.length > 1 ? (
                        <div className="flex flex-wrap gap-2" role="group" aria-label="Marca que editas">
                            {brands.map((b) => <button key={b.id} type="button" className="simple-chip simple-chip--soft" aria-pressed={b.id === selectedBrandId} onClick={() => hydrateBrandForm(b)}>{b.displayName}</button>)}
                        </div>
                    ) : null}

                    {section === 'datos' ? (
                        <>
                            <form onSubmit={handleSaveProfile} className="simple-card grid gap-5 p-6">
                                <div className="grid gap-4 sm:grid-cols-2">
                                    <PanelTextField label="Nombre" required value={displayName} onChange={setDisplayName} />
                                    <PanelTextField label="Correo de contacto" type="email" value={supportEmail} onChange={setSupportEmail} />
                                    <PanelTextField label="Razón social" value={legalName} onChange={setLegalName} />
                                    <PanelTextField label="RUT" value={taxId} onChange={setTaxId} placeholder="76.123.456-7" />
                                </div>
                                {saveButton}
                            </form>
                            <section className="simple-card grid gap-4 p-6">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div>
                                        <h2 className="text-xl font-semibold tracking-tight">Otra marca</h2>
                                        <p className="mt-1 text-(--fg-muted)">Varias marcas vienen en el plan Productora.</p>
                                    </div>
                                    {!showNewBrand ? <button type="button" className="simple-chip simple-chip--soft" onClick={() => setShowNewBrand(true)}><IconPlus size={18} aria-hidden />Agregar marca</button> : null}
                                </div>
                                {showNewBrand ? (
                                    <form onSubmit={handleCreateBrand} className="grid gap-4">
                                        <PanelTextField label="Nombre de la nueva marca" required value={newBrandName} onChange={setNewBrandName} />
                                        <div className="flex flex-wrap gap-2">
                                            <button type="submit" className="simple-chip simple-chip--ink" disabled={creatingBrand}>{creatingBrand ? 'Creando' : 'Crear marca'}</button>
                                            <button type="button" className="simple-chip" onClick={() => setShowNewBrand(false)}>Cancelar</button>
                                        </div>
                                    </form>
                                ) : null}
                            </section>
                            <section className="simple-card grid gap-4 p-6">
                                <div>
                                    <h2 className="text-xl font-semibold tracking-tight">Con qué cuenta trabajas</h2>
                                    <p className="mt-1 text-(--fg-muted)">La tuya o la de una productora que te invitó.</p>
                                </div>
                                <PanelAccountSwitcher userId={user?.id} />
                            </section>
                        </>
                    ) : section === 'apariencia' ? (
                        <>
                            <form onSubmit={handleSaveProfile} className="simple-card grid gap-5 p-6">
                                <PanelTextField label="Dirección de tu página" required hint={`simpletickets.app/organizador/${slug}`} value={slug} onChange={setSlug} />
                                <PanelAreaField label="Sobre ustedes" value={bio} onChange={setBio} />
                                <fieldset className="grid gap-4 sm:grid-cols-2">
                                    <legend className="mb-3 font-semibold">Mide tus visitas</legend>
                                    <PanelTextField label="Pixel de Meta" inputMode="numeric" value={metaPixelId} onChange={setMetaPixelId} placeholder="1234567890" />
                                    <PanelTextField label="Google Analytics" value={gaMeasurementId} onChange={setGaMeasurementId} placeholder="G-XXXXXXX" />
                                    <p className="text-sm text-(--fg-muted) sm:col-span-2">Solo miden si la persona acepta.</p>
                                </fieldset>
                                {saveButton}
                            </form>
                            {slug ? (
                                <PanelQrShareCard
                                    publicUrl={`${typeof window !== 'undefined' ? window.location.origin : ''}/organizador/${slug}`}
                                    displayName={displayName || 'Tu productora'}
                                    subtitle="Comparte tu página o imprime el cartel."
                                    printPillLabel="SimpleTickets"
                                    printSubtitle="Escanea para ver nuestros próximos eventos y comprar tus entradas sin cargo por servicio."
                                    qrHexColor="0B0B0C"
                                    accentHex="#0B0B0C"
                                />
                            ) : null}
                        </>
                    ) : (
                        <>
                            <section className="simple-card grid gap-4 p-6">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <h2 className="text-xl font-semibold tracking-tight">Mercado Pago</h2>
                                    {mpConnected ? <span className="simple-tag simple-tag--ink"><IconCheck size={16} aria-hidden />Conectado</span> : null}
                                </div>
                                <p className="text-(--fg-muted)">Quien compra te paga directo. No cobramos comisión por entrada; Mercado Pago aplica su propia tarifa.{mpConnected && mpUserId ? ` Cuenta ${mpUserId}.` : ''}</p>
                                <div>
                                    {mpConnected
                                        ? <button type="button" className="simple-chip simple-chip--soft" onClick={() => void handleDisconnectMp()}>Desconectar</button>
                                        : <button type="button" className="simple-chip simple-chip--ink" onClick={handleConnectMp}>Conectar Mercado Pago</button>}
                                </div>
                            </section>
                            <form onSubmit={handleSaveProfile} className="simple-card grid gap-5 p-6">
                                <PanelSwitchRow title="Recibir transferencias" detail="Guardamos el cupo 24 horas. Las entradas salen cuando confirmas el pago en Finanzas." checked={acceptsBankTransfer} onChange={setAcceptsBankTransfer}>
                                    <PanelAreaField className="sm:col-span-2" label="Datos para transferir" rows={4} value={bankTransferInstructions} onChange={setBankTransferInstructions} placeholder={'Banco Estado, Cuenta Vista\nN° 123456789, RUT 76.123.456-7\nProductora SpA, pagos@productora.cl'} />
                                </PanelSwitchRow>
                                {saveButton}
                            </form>
                        </>
                    )}
                </div>
            )}
        </PanelMiNegocioShell>
    );
}
