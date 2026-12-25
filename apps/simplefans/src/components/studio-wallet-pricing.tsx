'use client';

import { useEffect, useState } from 'react';
import {
    IconCheck,
    IconDownload,
} from '@tabler/icons-react';
import { SimpleTabs } from '@simple/ui/layout';
import {
    fansFetch,
    convertFansAmount,
    formatBytes,
    formatFansMoney,
    type FansCurrencyCode,
    type FansPlatformBillingConfig,
    type FansUsdcNetworkConfig,
    type FansUsdcNetworkId,
} from '@/lib/fans-api';
import type { CheckoutTarget } from '@/components/checkout-sheet';
import { ManualPaymentMethodsCard, PendingManualPaymentsCard } from '@/components/studio-manual-payments';
import { PanelField } from '@simple/ui/panel';

type Props = {
    profile: any;
    wallet: {
        grossTotal: number;
        simpleFeesTotal: number;
        competitorFeeSaved?: number;
        mercadoPagoTotal: number;
        usdcTotal: number;
        directEntriesCount: number;
        entries: Array<{
            id: string;
            entryType: string;
            recipientRole: string;
            grossAmount: number;
            gatewayFeeAmount: number;
            simpleFeeAmount: number;
            netAmount: number;
            currency: string;
            paymentLane: string;
            paymentMethod: string;
            referenceId?: string | null;
            status: string;
            metadataJson?: Record<string, unknown>;
            createdAt: string;
        }>;
    } | null;
    plans: any[];
    featuredBoosts?: Array<{ id: string; name: string; days: number; priceUsd: number; description: string }>;
    studioCoverage?: {
        active: boolean;
        maxProfiles: number;
        extraProfileSlots: number;
        profilesCount: number;
        sharedStorageUsedBytes: number;
        sharedStorageQuotaBytes: number;
    } | null;
    studioExtraProfileAddon?: {
        id: string;
        name: string;
        priceUsd: number;
        extraProfiles: number;
        description: string;
    } | null;
    platformBilling?: FansPlatformBillingConfig | null;
    usdcNetworks?: FansUsdcNetworkConfig[];
    section?: 'wallet' | 'methods' | 'plan' | 'all';
    displayCurrency?: FansCurrencyCode;
    onGoToProfiles?: () => void;
    onRefresh: () => void;
    onNotice: (msg: string) => void;
    onOpenCheckout: (target: CheckoutTarget) => void;
};

const ENTRY_TYPE_ES: Record<string, string> = {
    subscription: 'Suscripción',
    ppv_post: 'Publicación de pago',
    ppv_dm: 'Archivo en mensaje',
    collection: 'Pack',
    tip: 'Propina',
    tip_menu: 'Propina',
    custom_request: 'Pedido a medida',
    saas_plan: 'Plan SimpleFans',
    capacity_pack: 'Ampliación de capacidad',
    featured_boost: 'Destacado en Explorar',
};

const PAYMENT_METHOD_ES: Record<string, string> = {
    mercadopago: 'Mercado Pago',
    usdc_direct: 'Dólares digitales',
    bank_transfer: 'Transferencia bancaria',
    payment_link: 'Enlace de pago',
};

export function StudioWalletPricing({
    profile,
    wallet,
    plans,
    featuredBoosts = [],
    studioCoverage = null,
    studioExtraProfileAddon = null,
    platformBilling,
    usdcNetworks = [],
    section = 'all',
    displayCurrency,
    onGoToProfiles,
    onRefresh,
    onNotice,
    onOpenCheckout,
}: Props) {
    const [usdcAddress, setUsdcAddress] = useState<string>(profile?.usdcWalletAddress ?? '');
    const [usdcNetwork, setUsdcNetwork] = useState<FansUsdcNetworkId>(profile?.usdcNetwork ?? 'base');
    const [savingUsdc, setSavingUsdc] = useState(false);
    const [disconnectingMp, setDisconnectingMp] = useState(false);
    const [editingUsdc, setEditingUsdc] = useState(false);
    const otherTotal = (wallet?.grossTotal ?? 0) - (wallet?.mercadoPagoTotal ?? 0) - (wallet?.usdcTotal ?? 0);
    const [ledgerFilter, setLedgerFilter] = useState<'all' | 'mercadopago' | 'usdc_direct'>('all');
    const [ledgerSearch, setLedgerSearch] = useState('');

    useEffect(() => {
        setUsdcAddress(profile?.usdcWalletAddress ?? '');
        setUsdcNetwork(profile?.usdcNetwork ?? 'base');
    }, [profile?.id, profile?.usdcWalletAddress, profile?.usdcNetwork]);

    if (!profile) return null;
    const cur = (profile.currency || 'USD') as FansCurrencyCode;
    const fmt = (amt: number) => formatFansMoney(convertFansAmount(amt, cur, displayCurrency ?? cur), displayCurrency ?? cur);
    const isAdultLane = profile.contentLane === 'adult_verified';
    const currentPlan = plans.find((p) => p.id === profile.saasPlan) ?? plans[0];
    const canEditPayouts = !profile.studioRole || profile.studioRole === 'owner';

    const mpConnectHref = `/api/integrations/mercadopago/connect?vertical=fans&profileId=${encodeURIComponent(profile.id)}&returnTo=${encodeURIComponent('/studio?tab=page&s=pagos')}`;

    async function handleDisconnectMp() {
        setDisconnectingMp(true);
        const res = await fansFetch('/api/integrations/mercadopago/disconnect', {
            method: 'POST',
            body: JSON.stringify({ vertical: 'fans', profileId: profile.id }),
        });
        setDisconnectingMp(false);
        if (res.ok) {
            onNotice('Desconectamos Mercado Pago.');
            onRefresh();
        } else {
            onNotice(res.error || 'No pudimos desconectar Mercado Pago.');
        }
    }

    async function handleSaveUsdc(clearWallet = false) {
        setSavingUsdc(true);
        const res = await fansFetch(`/api/fans/studio/profiles/${profile.id}/payments/usdc`, {
            method: 'PATCH',
            body: JSON.stringify({
                usdcWalletAddress: clearWallet ? '' : usdcAddress.trim(),
                usdcNetwork,
            }),
        });
        setSavingUsdc(false);
        if (res.ok) {
            if (clearWallet) setUsdcAddress('');
            setEditingUsdc(false);
            onNotice(clearWallet ? 'Quitamos tu billetera.' : 'Guardamos tu billetera.');
            onRefresh();
        } else {
            onNotice(res.error || 'No se pudo guardar la billetera USDC.');
        }
    }

    const billingState = profile.billingState;
    const isTrialOrActiveOnPlan = (planId: string) =>
        profile.saasPlan === planId
        && billingState?.effectiveStatus !== 'paused'
        && billingState?.effectiveStatus !== 'grace'
        && billingState?.effectiveStatus !== 'suspended';

    const showWallet = section === 'wallet' || section === 'all';
    const showMethods = section === 'methods' || section === 'all';
    const showPlan = section === 'plan' || section === 'all';

    function handleSelectPlan(plan: any) {
        if (isTrialOrActiveOnPlan(plan.id) && billingState?.effectiveStatus === 'active') return;
        onOpenCheckout({
            kind: 'saas_plan',
            profileId: profile.id,
            planId: plan.id,
            planName: plan.name,
            amountUsd: plan.priceMonthlyUsd,
            paymentOptions: platformBilling?.platformPaymentOptions ?? [],
            returnPath: '/cuenta?tab=plan',
        });
    }

    const shortWallet = usdcAddress.length > 16 ? `${usdcAddress.slice(0, 8)}…${usdcAddress.slice(-6)}` : usdcAddress;
    const networks = usdcNetworks.length > 0 ? usdcNetworks : [
        { id: 'base', label: 'Base, recomendada' },
        { id: 'polygon', label: 'Polygon' },
        { id: 'arbitrum', label: 'Arbitrum' },
        { id: 'optimism', label: 'Optimism' },
        { id: 'solana', label: 'Solana' },
    ];
    const status = billingState?.effectiveStatus;
    const daysLeft = billingState?.daysRemaining ?? 0;
    const planNote = status === 'trialing' ? `Estás probando gratis. Te quedan ${billingState?.daysRemaining ?? 14} días.`
        : status === 'pending_verification' ? 'Tus 14 días gratis empiezan cuando verifiquemos tu identidad.'
        : status === 'grace' ? `Tu plan venció. Tienes ${daysLeft} días para renovarlo sin que se pause tu página.`
        : status === 'paused' ? 'Tu página está en pausa. Elige un plan para volver a vender. Tus fans siguen viendo lo que ya compraron.'
        : `Tienes el plan ${currentPlan?.name}.`;
    const isStudioShared = Boolean(profile.saasPlan === 'studio' && studioCoverage);
    const usedBytes = isStudioShared ? Number(studioCoverage!.sharedStorageUsedBytes ?? 0) : Number(profile.vaultUsedBytes ?? 0);
    const quotaBytes = Math.max(1, isStudioShared ? Number(studioCoverage!.sharedStorageQuotaBytes ?? 1) : Number(profile.storageQuotaBytes ?? 1));
    const usedPct = Math.min(100, Math.round((usedBytes / quotaBytes) * 100));
    const featuredUntil = profile.featuredUntil && new Date(profile.featuredUntil).getTime() > Date.now() ? new Date(profile.featuredUntil).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' }) : null;

    return (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
            {showWallet ? (
                <>
                    <section className="simple-card grid gap-5 p-5 lg:p-6">
                        <div>
                            <p className="text-(--fg-muted)">Has recibido</p>
                            <p className="mt-1 text-[2.75rem] leading-none font-semibold tracking-tight">{fmt(wallet?.grossTotal ?? 0)}</p>
                            <p className="mt-2 text-(--fg-muted)">{wallet?.directEntriesCount ?? 0} {wallet?.directEntriesCount === 1 ? 'pago, directo' : 'pagos, directo'} a tus cuentas</p>
                        </div>
                        {(wallet?.grossTotal ?? 0) > 0 ? (
                            <dl className="border-t border-(--border)">
                                <div className="simple-row justify-between"><dt>Por Mercado Pago</dt><dd className="font-semibold">{fmt(wallet?.mercadoPagoTotal ?? 0)}</dd></div>
                                <div className="simple-row justify-between"><dt>En dólares digitales</dt><dd className="font-semibold">{fmt(wallet?.usdcTotal ?? 0)}</dd></div>
                                {otherTotal > 0 ? <div className="simple-row justify-between"><dt>Por transferencia o enlace</dt><dd className="font-semibold">{fmt(otherTotal)}</dd></div> : null}
                                <div className="simple-row justify-between"><dt>Ahorro frente a una comisión del 20%</dt><dd className="font-semibold">{fmt(wallet?.competitorFeeSaved ?? Math.round((wallet?.grossTotal ?? 0) * 0.2))}</dd></div>
                            </dl>
                        ) : null}
                    </section>

                    <PendingManualPaymentsCard profileId={profile.id} displayCurrency={displayCurrency} onRefresh={onRefresh} onNotice={onNotice} />

                    {history()}
                </>
            ) : null}

            {showMethods ? (
                <>
                    <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
                        {section === 'all' ? <h2 className="type-section-title">Cómo te pagan</h2> : null}
                        {!canEditPayouts ? <p className="text-(--fg-muted)">Solo el dueño de la página puede cambiar las cuentas de cobro.</p> : (
                            <div className="simple-card grid grid-cols-[minmax(0,1fr)] divide-y divide-(--border) px-5 lg:px-6">
                                <div className="grid gap-4 py-5">
                                    <div className="flex items-start justify-between gap-4">
                                        <div><h3 className="font-semibold">Mercado Pago</h3><p className="text-sm text-(--fg-muted)">{isAdultLane ? 'No acepta contenido para mayores de 18.' : profile.mpConnected ? `Conectado${profile.mpUserId ? `, cuenta ${profile.mpUserId}` : ''}` : 'Tarjeta y saldo. Mercado Pago descuenta cerca de 3,9%.'}</p></div>
                                        {profile.mpConnected ? <button type="button" disabled={disconnectingMp} onClick={() => void handleDisconnectMp()} className="simple-chip simple-chip--soft shrink-0">{disconnectingMp ? 'Quitando…' : 'Desconectar'}</button>
                                            : isAdultLane ? null : <a href={mpConnectHref} className="simple-chip simple-chip--ink shrink-0">Conectar</a>}
                                    </div>
                                </div>
                                <ManualPaymentMethodsCard profile={profile} onRefresh={onRefresh} onNotice={onNotice} />
                                <div className="grid gap-4 py-5">
                                    <div className="flex items-start justify-between gap-4">
                                        <div className="min-w-0"><h3 className="font-semibold">Dólares digitales</h3><p className="text-sm break-words text-(--fg-muted)">{profile.usdcConnected ? `Billetera ${shortWallet}` : 'USDC desde cualquier país, sin comisión.'}</p></div>
                                        <button type="button" onClick={() => setEditingUsdc((open) => !open)} aria-expanded={editingUsdc} className="simple-chip simple-chip--soft shrink-0">{editingUsdc ? 'Cerrar' : profile.usdcConnected ? 'Editar' : 'Agregar'}</button>
                                    </div>
                                    {editingUsdc ? (
                                        <div className="animate-slide-down grid gap-4">
                                            <PanelField label="Red"><select value={usdcNetwork} onChange={(e) => setUsdcNetwork(e.target.value as FansUsdcNetworkId)} className="form-select">{networks.map((network) => <option key={network.id} value={network.id}>{network.label}</option>)}</select></PanelField>
                                            <PanelField label="Dirección de tu billetera"><input type="text" value={usdcAddress} onChange={(e) => setUsdcAddress(e.target.value)} placeholder={usdcNetwork === 'solana' ? '' : '0x…'} className="form-input" /></PanelField>
                                            <div className="flex flex-wrap gap-2">
                                                <button type="button" disabled={savingUsdc || !usdcAddress.trim()} onClick={() => void handleSaveUsdc(false)} className="simple-chip simple-chip--ink">{savingUsdc ? 'Guardando…' : 'Guardar'}</button>
                                                {profile.usdcConnected ? <button type="button" disabled={savingUsdc} onClick={() => void handleSaveUsdc(true)} className="simple-chip simple-chip--soft">Quitar</button> : null}
                                            </div>
                                        </div>
                                    ) : null}
                                </div>
                            </div>
                        )}
                    </section>
                </>
            ) : null}

            {showPlan ? (
                <>
                    <section className="grid grid-cols-[minmax(0,1fr)] gap-4">
                        <div><h2 className="type-section-title">Tu plan</h2><p className="mt-1 text-(--fg-muted)">{planNote}</p></div>
                        <div className="grid gap-4 md:grid-cols-3">
                            {plans.map((plan) => {
                                const active = profile.saasPlan === plan.id && status === 'active';
                                const current = profile.saasPlan === plan.id;
                                return (
                                    <article key={plan.id} className={`simple-card flex flex-col gap-5 p-6 ${current ? 'simple-card--signal' : ''}`}>
                                        <div>
                                            <h3 className="font-semibold">{plan.name}</h3>
                                            <p className="mt-3 text-[2.75rem] leading-none font-semibold tracking-tight">US${plan.priceMonthlyUsd}</p>
                                            <p className={current ? '' : 'text-(--fg-muted)'}>al mes</p>
                                        </div>
                                        <ul className="grid gap-2">{plan.features.map((feature: string) => <li key={feature} className="flex gap-2"><IconCheck size={20} className="mt-0.5 shrink-0" aria-hidden />{feature}</li>)}</ul>
                                        <button type="button" disabled={active} onClick={() => handleSelectPlan(plan)} className={`mt-auto ${current ? 'simple-card__button' : 'simple-chip simple-chip--soft w-full'}`}>{active ? 'Es tu plan' : current && status === 'trialing' ? 'Activar' : 'Elegir'}</button>
                                    </article>
                                );
                            })}
                        </div>
                    </section>

                    <section className="simple-card grid gap-4 p-5 lg:p-6">
                        <div className="flex items-baseline justify-between gap-4"><h2 className="text-xl font-semibold tracking-tight">Espacio</h2><p>{formatBytes(usedBytes)} de {formatBytes(quotaBytes)}</p></div>
                        <progress className="simple-progress" max={100} value={usedPct} aria-label="Espacio usado" />
                        {usedPct >= 100 ? <p>Llegaste al límite de tu plan. Tus fans siguen viendo todo lo que compraron.</p> : null}
                        {isStudioShared ? (
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <p className="text-(--fg-muted)">Lo comparten {studioCoverage!.profilesCount} de {studioCoverage!.maxProfiles} páginas.</p>
                                <div className="flex flex-wrap gap-2">
                                    {onGoToProfiles ? <button type="button" onClick={onGoToProfiles} className="simple-chip simple-chip--soft">Ver páginas</button> : null}
                                    {studioExtraProfileAddon ? (
                                        <button
                                            type="button"
                                            onClick={() => onOpenCheckout({
                                                kind: 'capacity_pack',
                                                profileId: profile.id,
                                                packId: studioExtraProfileAddon.id,
                                                addonId: studioExtraProfileAddon.id,
                                                packName: studioExtraProfileAddon.name,
                                                amountUsd: studioExtraProfileAddon.priceUsd,
                                                paymentOptions: platformBilling?.platformPaymentOptions ?? [],
                                                returnPath: '/cuenta?tab=plan',
                                            })}
                                            className="simple-chip simple-chip--soft"
                                        >
                                            Otra página por US${studioExtraProfileAddon.priceUsd} al mes
                                        </button>
                                    ) : null}
                                </div>
                            </div>
                        ) : null}
                    </section>

                    {featuredBoosts.length > 0 ? (
                        <section className="grid gap-3">
                            <div><h2 className="type-section-title">Aparece primero en Explorar</h2>{featuredUntil ? <p className="mt-1 text-(--fg-muted)">Estás destacado hasta el {featuredUntil}.</p> : null}</div>
                            <ul className="simple-card px-5 py-2">
                                {featuredBoosts.map((boost) => (
                                    <li key={boost.id} className="simple-row justify-between">
                                        <span className="min-w-0"><span className="simple-row__title simple-row__title--wrap">{boost.name}</span><span className="block text-sm text-(--fg-muted)">{boost.description}</span></span>
                                        <button
                                            type="button"
                                            onClick={() => onOpenCheckout({
                                                kind: 'featured_boost',
                                                profileId: profile.id,
                                                boostId: boost.id,
                                                boostName: boost.name,
                                                amountUsd: boost.priceUsd,
                                                paymentOptions: platformBilling?.platformPaymentOptions ?? [],
                                                returnPath: '/cuenta?tab=plan',
                                            })}
                                            className="simple-chip simple-chip--ink shrink-0"
                                        >
                                            US${boost.priceUsd}
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ) : null}
                </>
            ) : null}
        </div>
    );

    function history() {
        const baseEntries = (wallet?.entries ?? []).filter((entry) => entry.entryType !== 'saas_plan' && entry.entryType !== 'capacity_pack' && entry.entryType !== 'featured_boost');
        const query = ledgerSearch.trim().toLowerCase();
        const entries = baseEntries.filter((entry) => {
            if (ledgerFilter !== 'all' && entry.paymentMethod !== ledgerFilter) return false;
            return !query || [ENTRY_TYPE_ES[entry.entryType] ?? entry.entryType, PAYMENT_METHOD_ES[entry.paymentMethod] ?? entry.paymentMethod, entry.referenceId ?? ''].some((text) => text.toLowerCase().includes(query));
        });

        const exportCsv = () => {
            const quote = (text: string) => `"${text.replace(/"/g, '""')}"`;
            const rows = entries.map((entry) => [
                quote(entry.createdAt ? new Date(entry.createdAt).toISOString() : ''),
                quote(ENTRY_TYPE_ES[entry.entryType] ?? entry.entryType),
                quote(PAYMENT_METHOD_ES[entry.paymentMethod] ?? entry.paymentMethod),
                quote(entry.referenceId ?? ''),
                entry.grossAmount,
                quote(entry.currency),
                0,
            ].join(','));
            const blob = new Blob([`\uFEFFFecha,Concepto,Metodo,Referencia,Monto,Moneda,ComisionSimple\n${rows.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `finanzas-${profile.handle || 'simplefans'}.csv`;
            link.click();
            URL.revokeObjectURL(url);
        };

        return (
            <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
                <div className="flex items-center justify-between gap-4">
                    <h2 className="type-section-title">Pagos recibidos</h2>
                    {entries.length > 0 ? <button type="button" onClick={exportCsv} className="simple-chip"><IconDownload size={18} aria-hidden /> Descargar</button> : null}
                </div>
                {baseEntries.length === 0 ? <p className="text-(--fg-muted)">Aquí verás cada pago que te hagan.</p> : (
                    <>
                        {baseEntries.length > 5 ? (
                            <>
                                <SimpleTabs filter label="Filtrar pagos" items={[{ id: 'all', label: 'Todos' }, { id: 'mercadopago', label: 'Mercado Pago' }, { id: 'usdc_direct', label: 'Dólares digitales' }]} value={ledgerFilter} onChange={setLedgerFilter} />
                                <input type="search" value={ledgerSearch} onChange={(e) => setLedgerSearch(e.target.value)} aria-label="Buscar un pago" placeholder="Buscar un pago" className="form-input bg-(--surface)!" />
                            </>
                        ) : null}
                        {entries.length === 0 ? <p className="text-(--fg-muted)">Ningún pago coincide.</p> : (
                            <ul className="simple-card px-5 py-2">
                                {entries.slice(0, 20).map((entry) => (
                                    <li key={entry.id} className="simple-row justify-between">
                                        <span className="min-w-0"><span className="simple-row__title">{ENTRY_TYPE_ES[entry.entryType] ?? entry.entryType}</span><span className="block text-sm text-(--fg-muted)">{[entry.createdAt ? new Date(entry.createdAt).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }) : null, PAYMENT_METHOD_ES[entry.paymentMethod] ?? entry.paymentMethod].filter(Boolean).join(', ')}</span></span>
                                        <span className="simple-row__end font-semibold">{formatFansMoney(convertFansAmount(entry.grossAmount, (entry.currency as FansCurrencyCode) || cur, displayCurrency ?? cur), displayCurrency ?? cur)}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </>
                )}
            </section>
        );
    }
}
