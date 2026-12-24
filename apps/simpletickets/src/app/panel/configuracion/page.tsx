'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconCheck, IconLink, IconPlus, IconUnlink } from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import type { TicketOrganizerView } from '@simple/types';
import { PanelAccountSwitcher, PanelButton, PanelCard, PanelQrShareCard, SkeletonCard, usePanelConfirm, useToast } from '@simple/ui/panel';
import { Field } from '@/components/panel/fields';
import { TicketsSettingsShell } from '@/components/panel/tickets-settings-shell';
import {
    createOrganizerBrand,
    disconnectTicketsMercadoPago,
    fetchOrganizerBrands,
    fetchTicketsOverview,
    updateOrganizerBrand,
} from '@/lib/tickets-api';

export default function OrganizerSettingsPage() {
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
        const returnTo = `${window.location.origin}/panel/configuracion`;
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

    return (
        <TicketsSettingsShell
            activeKey="organizador"
            description="Configura tu identidad pública, datos legales y la cuenta Mercado Pago donde recibes tu recaudación."
        >
            {loading ? (
                <div className="space-y-4">
                    <SkeletonCard />
                    <SkeletonCard />
                </div>
            ) : (
            <div className="space-y-6">

            <PanelCard className="p-5 space-y-3">
                <h2 className="text-sm font-semibold text-(--fg)">Espacio de trabajo Simple</h2>
                <p className="text-xs text-(--fg-muted)">
                    Puedes operar con tu cuenta personal o cambiar a una organización / productora compartida.
                </p>
                <PanelAccountSwitcher userId={user?.id} />
            </PanelCard>

            <div id="pagos">
                <PanelCard className="p-5 space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h2 className="text-base font-semibold text-(--fg)">Pasarela de pagos — Mercado Pago</h2>
                        <p className="mt-1 text-xs text-(--fg-muted)">
                            SimpleTickets cobra $0 de comisión por entrada. El comprador paga directo a tu cuenta Mercado Pago (sujeto a las tarifas de procesamiento de Mercado Pago).
                        </p>
                    </div>
                    {mpConnected ? (
                        <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full bg-(--color-success-bg) px-3 py-1 text-xs font-semibold text-(--color-success-text)">
                                <IconCheck size={14} />
                                Conectada {mpUserId ? `(#${mpUserId})` : ''}
                            </span>
                            <PanelButton variant="secondary" size="sm" onClick={() => void handleDisconnectMp()}>
                                <IconUnlink size={14} />
                                Desconectar
                            </PanelButton>
                        </div>
                    ) : (
                        <PanelButton variant="accent" size="sm" className="shrink-0 whitespace-nowrap" onClick={handleConnectMp}>
                            <IconLink size={15} />
                            Conectar Mercado Pago
                        </PanelButton>
                    )}
                </div>
                </PanelCard>
            </div>

            <PanelCard className="p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className="text-base font-semibold text-(--fg)">Marcas organizadoras</h2>
                        <p className="text-xs text-(--fg-muted)">
                            Edita tu marca principal o gestiona múltiples productoras bajo tu espacio (Plan Productora).
                        </p>
                    </div>
                    <PanelButton variant="secondary" size="sm" onClick={() => setShowNewBrand((v) => !v)}>
                        <IconPlus size={14} />
                        Nueva marca
                    </PanelButton>
                </div>

                {brands.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                        {brands.map((b) => (
                            <button
                                key={b.id}
                                type="button"
                                onClick={() => hydrateBrandForm(b)}
                                className={`rounded-button border px-3 py-1.5 text-xs font-semibold transition ${
                                    b.id === selectedBrandId
                                        ? 'border-(--accent) bg-(--accent-soft) text-(--accent)'
                                        : 'border-(--border) bg-(--bg-subtle) text-(--fg-secondary)'
                                }`}
                            >
                                {b.displayName} {b.isDefault ? '(Principal)' : ''}
                            </button>
                        ))}
                    </div>
                ) : null}

                {showNewBrand ? (
                    <form onSubmit={handleCreateBrand} className="flex flex-wrap gap-2 rounded-xl border border-(--border) bg-(--bg-subtle) p-3">
                        <input
                            type="text"
                            required
                            value={newBrandName}
                            onChange={(e) => setNewBrandName(e.target.value)}
                            placeholder="Nombre de la nueva marca / productora"
                            className="form-input h-9 flex-1 rounded-button border border-(--border) bg-(--surface) px-3 text-sm"
                        />
                        <PanelButton type="submit" size="sm" disabled={creatingBrand}>
                            {creatingBrand ? 'Creando…' : 'Crear marca'}
                        </PanelButton>
                    </form>
                ) : null}

                <form onSubmit={handleSaveProfile} className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                            <label htmlFor="tickets-configuracion-nombre-publico" className="mb-1 block text-xs font-semibold text-(--fg-secondary)">Nombre público *</label>
                            <input id="tickets-configuracion-nombre-publico"
                                type="text"
                                required
                                value={displayName}
                                onChange={(e) => setDisplayName(e.target.value)}
                                className="form-input h-10 w-full rounded-button border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                            />
                        </div>
                        <div>
                            <label htmlFor="tickets-configuracion-url-publica-organizador" className="mb-1 block text-xs font-semibold text-(--fg-secondary)">URL pública (/organizador/...)</label>
                            <input id="tickets-configuracion-url-publica-organizador"
                                type="text"
                                required
                                value={slug}
                                onChange={(e) => setSlug(e.target.value)}
                                className="form-input h-10 w-full rounded-button border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                            />
                        </div>
                    </div>

                    <div>
                        <label htmlFor="tickets-configuracion-descripcion-breve" className="mb-1 block text-xs font-semibold text-(--fg-secondary)">Descripción breve</label>
                        <textarea id="tickets-configuracion-descripcion-breve"
                            rows={3}
                            value={bio}
                            onChange={(e) => setBio(e.target.value)}
                            className="form-input w-full rounded-button border border-(--border) bg-(--bg-subtle) p-3 text-sm"
                        />
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <div>
                            <label htmlFor="tickets-configuracion-email-de-soporte" className="mb-1 block text-xs font-semibold text-(--fg-secondary)">Email de soporte</label>
                            <input id="tickets-configuracion-email-de-soporte"
                                type="email"
                                value={supportEmail}
                                onChange={(e) => setSupportEmail(e.target.value)}
                                className="form-input h-10 w-full rounded-button border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                            />
                        </div>
                        <div>
                            <label htmlFor="tickets-configuracion-razon-social-sernac" className="mb-1 block text-xs font-semibold text-(--fg-secondary)">Razón social (SERNAC)</label>
                            <input id="tickets-configuracion-razon-social-sernac"
                                type="text"
                                value={legalName}
                                onChange={(e) => setLegalName(e.target.value)}
                                className="form-input h-10 w-full rounded-button border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                            />
                        </div>
                        <div>
                            <label htmlFor="tickets-configuracion-rut-organizador" className="mb-1 block text-xs font-semibold text-(--fg-secondary)">RUT organizador</label>
                            <input id="tickets-configuracion-rut-organizador"
                                type="text"
                                value={taxId}
                                onChange={(e) => setTaxId(e.target.value)}
                                placeholder="76.123.456-7"
                                className="form-input h-10 w-full rounded-button border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                            />
                        </div>
                    </div>

                    <div className="rounded-xl border border-(--border) bg-(--bg-subtle) p-4 space-y-3">
                        <label className="flex items-start gap-2.5 text-sm font-medium text-(--fg) cursor-pointer">
                            <input
                                type="checkbox"
                                checked={acceptsBankTransfer}
                                onChange={(e) => setAcceptsBankTransfer(e.target.checked)}
                                className="mt-1"
                            />
                            <span>
                                Aceptar pago por transferencia bancaria manual
                                <span className="mt-0.5 block text-xs font-normal text-(--fg-muted)">
                                    Reserva el cupo por 24 horas y emite los QRs automáticamente cuando confirmes la recepción en Ventas.
                                </span>
                            </span>
                        </label>
                        {acceptsBankTransfer ? (
                            <div>
                                <label htmlFor="tickets-configuracion-datos-bancarios-e-instrucciones-para-el" className="mb-1 block text-xs font-semibold text-(--fg-secondary)">
                                    Datos bancarios e instrucciones para el comprador
                                </label>
                                <textarea id="tickets-configuracion-datos-bancarios-e-instrucciones-para-el"
                                    rows={4}
                                    value={bankTransferInstructions}
                                    onChange={(e) => setBankTransferInstructions(e.target.value)}
                                    placeholder={'Banco Estado · Cuenta Vista\nN° 123456789 · RUT 76.123.456-7\nTitular: Productora SpA · pagos@productora.cl\nIndica el código de orden (ORD-...) en el comentario.'}
                                    className="form-input w-full rounded-button border border-(--border) bg-(--surface) p-3 text-sm"
                                />
                            </div>
                        ) : null}
                    </div>

                    <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <legend className="mb-2 text-sm font-semibold text-(--fg)">Mide tu publicidad</legend>
                        <Field label="Pixel de Meta" inputMode="numeric" value={metaPixelId} onChange={setMetaPixelId} placeholder="1234567890" />
                        <Field label="Google Analytics" value={gaMeasurementId} onChange={setGaMeasurementId} placeholder="G-XXXXXXX" />
                        <p className="tk-hint sm:col-span-2">Se activan en tus eventos solo si la persona acepta la medición.</p>
                    </fieldset>
                    <div className="flex justify-end">
                        <PanelButton type="submit" variant="primary" size="sm" disabled={saving}>
                            {saving ? 'Guardando…' : 'Guardar cambios'}
                        </PanelButton>
                    </div>
                </form>
            </PanelCard>

            {slug ? (
                <PanelQrShareCard
                    publicUrl={`${typeof window !== 'undefined' ? window.location.origin : ''}/organizador/${slug}`}
                    displayName={displayName || 'Tu productora'}
                    subtitle="Comparte tu cartelera pública o imprime el cartel QR para boletería, afiches o redes sociales."
                    printPillLabel="SIMPLETICKETS · CARTELERA OFICIAL"
                    printSubtitle="Escanea para ver nuestros próximos eventos y comprar entradas directas con 0% comisión."
                    qrHexColor="0E7490"
                    accentHex="#0E7490"
                />
            ) : null}
            </div>
            )}
        </TicketsSettingsShell>
    );
}
