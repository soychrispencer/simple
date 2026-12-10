'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
    IconBrandInstagram,
    IconBrandFacebook,
    IconLoader2,
    IconPhoto,
    IconPlayerPause,
    IconPlayerPlay,
    IconSparkles,
    IconSpeakerphone,
} from '@tabler/icons-react';
import {
    PanelButton,
    PanelCard,
    PanelField,
    PanelNotice,
    PanelPageHeader,
    PanelSelect,
    PanelStatCard,
} from '@simple/ui/panel';
import { confirmCheckout } from '@/lib/payments';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { fmtCLP, fmtDateShort } from '@/lib/format';
import {
    createMetaAdCampaign,
    fetchMetaAdsOverview,
    setMetaAdCampaignRunning,
    startMetaAdsCheckout,
    suggestMetaAdCopy,
    uploadAvatar,
    type MetaAdCampaignStatus,
    type MetaAdCampaignView,
    type MetaAdsOverview,
} from '@/lib/agenda-api';

const DAILY_OPTIONS = [3000, 5000, 8000, 12000, 20000];
const DAY_OPTIONS = [7, 14, 30];
const RADIUS_OPTIONS = [17, 25, 40, 80];
const AGE_OPTIONS = [18, 21, 25, 30, 35, 40, 45, 50, 55, 60, 65];

const STATUS_LABEL: Record<MetaAdCampaignStatus, string> = {
    draft: 'Borrador',
    pending_payment: 'Esperando pago',
    paid: 'Pagada · preparando',
    launching: 'Publicando',
    in_review: 'En revisión de Meta',
    active: 'Activa',
    paused: 'Pausada',
    completed: 'Terminada',
    rejected: 'Rechazada por Meta',
    failed: 'No se pudo publicar',
    cancelled: 'Cancelada',
};

function statusTone(status: MetaAdCampaignStatus): string {
    if (status === 'active') return 'var(--color-success-text)';
    if (status === 'rejected' || status === 'failed') return 'var(--color-error-text, #b42318)';
    return 'var(--fg-muted)';
}

function AdPreview({ name, imageUrl, headline, primaryText }: { name: string; imageUrl: string | null; headline: string; primaryText: string }) {
    return (
        <div className="overflow-hidden rounded-2xl border" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
            <div className="flex items-center gap-2 px-3 py-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold" style={{ background: 'var(--fg)', color: 'var(--bg)' }}>S</span>
                <div className="min-w-0">
                    <p className="text-xs font-semibold" style={{ color: 'var(--fg)' }}>Simple</p>
                    <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>Publicidad</p>
                </div>
            </div>
            <p className="whitespace-pre-line px-3 pb-2 text-sm" style={{ color: 'var(--fg)' }}>{primaryText || 'El texto del anuncio aparecerá aquí.'}</p>
            <div className="aspect-[1.91/1] w-full" style={{ background: 'var(--bg-subtle)' }}>
                {imageUrl
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={imageUrl} alt="" className="h-full w-full object-cover" />
                    : <div className="flex h-full items-center justify-center text-xs" style={{ color: 'var(--fg-muted)' }}>Sube una portada en Mi página</div>}
            </div>
            <div className="flex items-center justify-between gap-3 px-3 py-2.5" style={{ background: 'var(--bg-subtle)' }}>
                <div className="min-w-0">
                    <p className="text-[11px] uppercase" style={{ color: 'var(--fg-muted)' }}>simpleagenda.app</p>
                    <p className="truncate text-sm font-semibold" style={{ color: 'var(--fg)' }}>{headline || name}</p>
                </div>
                <span className="shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold" style={{ background: 'var(--surface)', color: 'var(--fg)', border: '1px solid var(--border)' }}>Reservar</span>
            </div>
        </div>
    );
}

function CampaignRow({ campaign, onChanged }: { campaign: MetaAdCampaignView; onChanged: () => void }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const canToggle = campaign.status === 'active' || campaign.status === 'paused';
    const toggle = async () => {
        setBusy(true);
        setError('');
        const result = await setMetaAdCampaignRunning(campaign.id, campaign.status === 'active' ? 'pause' : 'resume');
        setBusy(false);
        if (!result.ok) setError(result.error ?? 'No pudimos cambiar la campaña.');
        else onChanged();
    };
    return (
        <PanelCard size="sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="truncate text-sm font-semibold" style={{ color: 'var(--fg)' }}>{campaign.headline}</p>
                    <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                        <span style={{ color: statusTone(campaign.status) }}>{STATUS_LABEL[campaign.status] ?? campaign.status}</span>
                        {' · '}{fmtCLP(campaign.dailyBudgetClp)} al día · {campaign.durationDays} días
                        {campaign.startAt ? ` · desde ${fmtDateShort(campaign.startAt)}` : ''}
                        {campaign.endAt ? ` hasta ${fmtDateShort(campaign.endAt)}` : ''}
                    </p>
                </div>
                {canToggle ? (
                    <PanelButton size="sm" variant="secondary" disabled={busy} onClick={() => void toggle()}>
                        {campaign.status === 'active' ? <><IconPlayerPause size={14} /> Pausar</> : <><IconPlayerPlay size={14} /> Reanudar</>}
                    </PanelButton>
                ) : null}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Metric label="Personas que lo vieron" value={campaign.impressions.toLocaleString('es-CL')} />
                <Metric label="Visitas a tu página" value={campaign.clicks.toLocaleString('es-CL')} />
                <Metric label="Reservas" value={String(campaign.bookings)} strong />
                <Metric label="Invertido" value={`${fmtCLP(campaign.spendClp)} de ${fmtCLP(campaign.budgetClp)}`} />
            </div>
            {campaign.lastError ? <p className="mt-2 text-xs" style={{ color: 'var(--color-error-text, #b42318)' }}>{campaign.lastError} Te contactaremos para resolverlo o devolverte el dinero.</p> : null}
            {error ? <p className="mt-2 text-xs" style={{ color: 'var(--color-error-text, #b42318)' }}>{error}</p> : null}
        </PanelCard>
    );
}

function Metric({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
    return (
        <div className="rounded-xl px-3 py-2" style={{ background: 'var(--bg-subtle)' }}>
            <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>{label}</p>
            <p className={strong ? 'text-base font-bold' : 'text-sm font-semibold'} style={{ color: 'var(--fg)' }}>{value}</p>
        </div>
    );
}

function PublicidadPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const [overview, setOverview] = useState<MetaAdsOverview | null>(null);
    const [loadError, setLoadError] = useState('');
    const [creating, setCreating] = useState(false);
    const [services, setServices] = useState<Array<{ id: string; name: string }>>([]);
    const [serviceId, setServiceId] = useState('');
    const [headline, setHeadline] = useState('');
    const [primaryText, setPrimaryText] = useState('');
    const [suggesting, setSuggesting] = useState(false);
    const [daily, setDaily] = useState(5000);
    const [days, setDays] = useState(7);
    const vocab = useAgendaVocab();
    const [audienceMode, setAudienceMode] = useState<'local' | 'country'>('country');
    const [city, setCity] = useState('');
    const [radiusKm, setRadiusKm] = useState(17);
    const [ageMin, setAgeMin] = useState(18);
    const [ageMax, setAgeMax] = useState(65);
    const [customImageUrl, setCustomImageUrl] = useState<string | null>(null);
    const [uploadingImage, setUploadingImage] = useState(false);
    const imageInputRef = useRef<HTMLInputElement>(null);
    const audienceInitialized = useRef(false);
    const [paying, setPaying] = useState(false);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');

    const load = useCallback(async () => {
        try {
            setOverview(await fetchMetaAdsOverview());
            setLoadError('');
        } catch (e) {
            setLoadError(e instanceof Error ? e.message : 'No pudimos cargar tu publicidad.');
        }
    }, []);

    useEffect(() => { void load(); }, [load]);

    // Por defecto: cerca de su comuna si atiende presencial; si no, todo Chile.
    useEffect(() => {
        if (!overview || audienceInitialized.current) return;
        audienceInitialized.current = true;
        setCity(overview.profile.city ?? '');
        setAudienceMode(overview.profile.servesPresential && overview.profile.city ? 'local' : 'country');
    }, [overview]);

    const pickImage = async (file: File | undefined) => {
        if (!file) return;
        setUploadingImage(true);
        setError('');
        const result = await uploadAvatar(file, 'cover');
        setUploadingImage(false);
        if (!result.ok || !result.url) setError(result.error ?? 'No pudimos subir la imagen.');
        else setCustomImageUrl(result.url);
    };

    // Vuelta desde Mercado Pago.
    useEffect(() => {
        const purchaseId = searchParams.get('purchaseId');
        if (!purchaseId || searchParams.get('kind') !== 'meta_ads') return;
        const outcome = searchParams.get('checkout');
        void (async () => {
            if (outcome === 'failure') {
                setError('El pago no se completó. Puedes intentarlo de nuevo cuando quieras.');
            } else {
                const result = await confirmCheckout({ orderId: purchaseId, paymentId: searchParams.get('payment_id') ?? searchParams.get('collection_id') });
                if (result.ok && (result.status === 'approved' || result.status === 'authorized')) {
                    setMessage('¡Listo! Pagaste tu campaña. Meta revisa el anuncio (suele tardar unas horas) y luego empieza a mostrarse.');
                } else if (result.ok && result.status === 'pending') {
                    setMessage('Tu pago quedó pendiente en Mercado Pago. Apenas se confirme, publicamos tu anuncio.');
                } else {
                    setError(result.error ?? 'No pudimos confirmar el pago.');
                }
            }
            router.replace('/panel/publicidad');
            void load();
        })();
    }, [searchParams, router, load]);

    const suggest = useCallback(async (nextServiceId?: string) => {
        setSuggesting(true);
        setError('');
        const result = await suggestMetaAdCopy(nextServiceId ?? (serviceId || null));
        setSuggesting(false);
        if (!result.ok || !result.copy) {
            setError(result.error ?? 'No pudimos sugerir un texto. Escríbelo tú.');
            return;
        }
        setHeadline(result.copy.headline);
        setPrimaryText(result.copy.primaryText);
        if (result.services) {
            setServices(result.services);
            if (!nextServiceId && !serviceId && result.services[0]) setServiceId(result.services[0].id);
        }
    }, [serviceId]);

    const startCreating = () => {
        setCreating(true);
        setMessage('');
        if (!headline) void suggest();
    };

    const pricing = overview?.pricing;
    const quote = useMemo(() => {
        const budget = daily * days;
        const fee = Math.round((budget * (pricing?.feePercent ?? 20)) / 100 / 10) * 10;
        return { budget, fee, total: budget + fee };
    }, [daily, days, pricing?.feePercent]);

    const pay = async () => {
        setPaying(true);
        setError('');
        const created = await createMetaAdCampaign({ headline, primaryText, dailyBudgetClp: daily, durationDays: days, imageUrl: customImageUrl,
            audience: { mode: audienceMode, city: city.trim() || null, radiusKm, ageMin, ageMax },
        });
        if (!created.ok || !created.campaign) {
            setPaying(false);
            setError(created.error ?? 'No pudimos crear la campaña.');
            return;
        }
        const returnUrl = `${window.location.origin}/panel/publicidad`;
        const checkout = await startMetaAdsCheckout(created.campaign.id, returnUrl);
        if (!checkout.ok || !checkout.checkoutUrl) {
            setPaying(false);
            setError(checkout.error ?? 'No pudimos abrir el pago.');
            return;
        }
        window.location.href = checkout.checkoutUrl;
    };

    if (loadError) return <div className="container-app panel-page py-4 lg:py-8"><PanelNotice tone="error">{loadError}</PanelNotice></div>;
    if (!overview) {
        return <div className="container-app panel-page flex items-center gap-2 py-8 text-sm" style={{ color: 'var(--fg-muted)' }}><IconLoader2 size={16} className="animate-spin" /> Cargando…</div>;
    }

    const campaigns = overview.campaigns;
    const totals = campaigns.reduce((acc, item) => ({
        clicks: acc.clicks + item.clicks,
        bookings: acc.bookings + item.bookings,
        spend: acc.spend + item.spendClp,
    }), { clicks: 0, bookings: 0, spend: 0 });
    const name = overview.profile.displayName ?? overview.profile.slug;
    const imageUrl = customImageUrl ?? overview.profile.imageUrl;
    const ready = headline.trim().length > 0 && primaryText.trim().length > 0 && (audienceMode === 'country' || city.trim().length > 1);

    return (
        <div className="container-app panel-page flex flex-col gap-4 py-4 lg:py-8">
            <PanelPageHeader
                title="Publicidad"
                description={`Consigue más ${vocab.clients} con anuncios en Instagram y Facebook. Tú eliges cuánto invertir; nosotros creamos y gestionamos el anuncio.`}
                actions={!creating && overview.canPromote ? <PanelButton variant="primary" onClick={startCreating}><IconSpeakerphone size={16} /> Crear campaña</PanelButton> : null}
            />

            {message ? <PanelNotice tone="success">{message}</PanelNotice> : null}
            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            {!overview.canPromote ? (
                <PanelNotice tone="warning">Para promocionarte, primero publica tu página en <Link href="/panel/mi-pagina" className="underline">Mi página</Link>.</PanelNotice>
            ) : null}

            {creating ? (
                <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
                    <PanelCard>
                        <div className="flex flex-col gap-5">
                            <section className="flex flex-col gap-3">
                                <p className="text-sm font-semibold" style={{ color: 'var(--fg)' }}>1. Tu anuncio</p>
                                {services.length > 1 ? (
                                    <PanelField label="¿Qué quieres promocionar?">
                                        <PanelSelect value={serviceId} aria-label="Servicio" onChange={(event) => { setServiceId(event.target.value); void suggest(event.target.value); }}>
                                            {services.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                                        </PanelSelect>
                                    </PanelField>
                                ) : null}
                                <PanelField label="Imagen" hint={customImageUrl ? 'Imagen propia' : 'Usamos la portada de tu página'}>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <input ref={imageInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => { void pickImage(event.target.files?.[0]); event.target.value = ''; }} />
                                        <PanelButton size="sm" variant="secondary" disabled={uploadingImage} onClick={() => imageInputRef.current?.click()}>
                                            {uploadingImage ? <IconLoader2 size={14} className="animate-spin" /> : <IconPhoto size={14} />} {customImageUrl ? 'Cambiar imagen' : 'Subir otra imagen'}
                                        </PanelButton>
                                        {customImageUrl ? <PanelButton size="sm" variant="ghost" onClick={() => setCustomImageUrl(null)}>Usar mi portada</PanelButton> : null}
                                    </div>
                                </PanelField>
                                <PanelField label="Título" hint={`${headline.length}/40`}>
                                    <input className="form-input" value={headline} maxLength={40} onChange={(event) => setHeadline(event.target.value)} />
                                </PanelField>
                                <PanelField label="Texto" hint={`${primaryText.length}/300`}>
                                    <textarea className="form-input min-h-28" value={primaryText} maxLength={300} onChange={(event) => setPrimaryText(event.target.value)} />
                                </PanelField>
                                <div>
                                    <PanelButton size="sm" variant="ghost" disabled={suggesting} onClick={() => void suggest()}>
                                        {suggesting ? <IconLoader2 size={14} className="animate-spin" /> : <IconSparkles size={14} />} Sugerir otro texto
                                    </PanelButton>
                                </div>
                                <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Meta no permite anuncios que hablen de la condición o salud de quien lo lee («¿Tienes ansiedad?») ni prometer resultados.</p>
                            </section>

                            <section className="flex flex-col gap-3">
                                <p className="text-sm font-semibold" style={{ color: 'var(--fg)' }}>2. A quién se muestra</p>
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <PanelField label="Dónde">
                                        <PanelSelect value={audienceMode} aria-label="Dónde se muestra" onChange={(event) => setAudienceMode(event.target.value as 'local' | 'country')}>
                                            <option value="local">Cerca de una comuna</option>
                                            <option value="country">Todo Chile</option>
                                        </PanelSelect>
                                    </PanelField>
                                    {audienceMode === 'local' ? (
                                        <PanelField label="Comuna o ciudad">
                                            <input className="form-input" value={city} maxLength={80} placeholder="Ej. Providencia" onChange={(event) => setCity(event.target.value)} />
                                        </PanelField>
                                    ) : null}
                                    {audienceMode === 'local' ? (
                                        <PanelField label="Distancia">
                                            <PanelSelect value={String(radiusKm)} aria-label="Distancia" onChange={(event) => setRadiusKm(Number(event.target.value))}>
                                                {RADIUS_OPTIONS.map((value) => <option key={value} value={value}>Hasta {value} km a la redonda</option>)}
                                            </PanelSelect>
                                        </PanelField>
                                    ) : null}
                                    <PanelField label="Edades">
                                        <div className="flex items-center gap-2">
                                            <PanelSelect value={String(ageMin)} aria-label="Edad mínima" onChange={(event) => { const next = Number(event.target.value); setAgeMin(next); if (ageMax < next) setAgeMax(next); }}>
                                                {AGE_OPTIONS.map((value) => <option key={value} value={value}>{value}</option>)}
                                            </PanelSelect>
                                            <span className="text-sm" style={{ color: 'var(--fg-muted)' }}>a</span>
                                            <PanelSelect value={String(ageMax)} aria-label="Edad máxima" onChange={(event) => setAgeMax(Number(event.target.value))}>
                                                {AGE_OPTIONS.filter((value) => value >= ageMin).map((value) => <option key={value} value={value}>{value === 65 ? '65 o más' : value}</option>)}
                                            </PanelSelect>
                                        </div>
                                    </PanelField>
                                </div>
                                <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                                    {audienceMode === 'local' ? 'Ideal si atiendes presencial.' : 'Ideal si atiendes online.'} Meta muestra el anuncio a quienes tienen más probabilidad de visitar tu página.
                                </p>
                            </section>

                            <section className="flex flex-col gap-3">
                                <p className="text-sm font-semibold" style={{ color: 'var(--fg)' }}>3. Presupuesto</p>
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <PanelField label="Al día">
                                        <PanelSelect value={String(daily)} aria-label="Presupuesto diario" onChange={(event) => setDaily(Number(event.target.value))}>
                                            {DAILY_OPTIONS.map((value) => <option key={value} value={value}>{fmtCLP(value)}</option>)}
                                        </PanelSelect>
                                    </PanelField>
                                    <PanelField label="Durante">
                                        <PanelSelect value={String(days)} aria-label="Duración" onChange={(event) => setDays(Number(event.target.value))}>
                                            {DAY_OPTIONS.map((value) => <option key={value} value={value}>{value} días</option>)}
                                        </PanelSelect>
                                    </PanelField>
                                </div>
                                <div className="flex flex-col gap-1 rounded-xl px-3 py-2.5 text-sm" style={{ background: 'var(--bg-subtle)', color: 'var(--fg)' }}>
                                    <div className="flex justify-between"><span>Publicidad en Meta</span><span>{fmtCLP(quote.budget)}</span></div>
                                    <div className="flex justify-between" style={{ color: 'var(--fg-muted)' }}><span>Gastos operacionales</span><span>{fmtCLP(quote.fee)}</span></div>
                                    <div className="mt-1 flex justify-between border-t pt-1.5 font-semibold" style={{ borderColor: 'var(--border)' }}><span>Total</span><span>{fmtCLP(quote.total)}</span></div>
                                </div>
                                <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Pagas una sola vez, sin suscripción. Puedes pausar cuando quieras. Si Meta rechaza el anuncio, te devolvemos el dinero.</p>
                            </section>

                            <div className="flex flex-wrap justify-end gap-2">
                                <PanelButton variant="ghost" disabled={paying} onClick={() => setCreating(false)}>Cancelar</PanelButton>
                                <PanelButton variant="primary" disabled={!ready || paying} loading={paying} onClick={() => void pay()}>Pagar {fmtCLP(quote.total)}</PanelButton>
                            </div>
                        </div>
                    </PanelCard>
                    <div className="flex flex-col gap-2">
                        <p className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--fg-muted)' }}>
                            <IconBrandInstagram size={14} /><IconBrandFacebook size={14} /> Así se verá
                        </p>
                        <AdPreview name={name} imageUrl={imageUrl} headline={headline} primaryText={primaryText} />
                    </div>
                </div>
            ) : null}

            {campaigns.length > 0 ? (
                <>
                    <div className="grid gap-3 sm:grid-cols-3">
                        <PanelStatCard label="Visitas desde anuncios" value={totals.clicks.toLocaleString('es-CL')} />
                        <PanelStatCard label="Reservas desde anuncios" value={String(totals.bookings)} accent />
                        <PanelStatCard label="Invertido" value={fmtCLP(totals.spend)} />
                    </div>
                    <div className="flex flex-col gap-3">
                        {campaigns.map((campaign) => <CampaignRow key={campaign.id} campaign={campaign} onChanged={() => void load()} />)}
                    </div>
                </>
            ) : !creating ? (
                <PanelCard>
                    <div className="flex flex-col gap-2 text-sm" style={{ color: 'var(--fg-muted)' }}>
                        <p className="text-base font-semibold" style={{ color: 'var(--fg)' }}>Consigue más {vocab.clients}, sin saber de Meta</p>
                        <p>1. Revisa el anuncio que preparamos con tus servicios.</p>
                        <p>2. Elige cuánto invertir, desde {fmtCLP(pricing?.minDailyClp ?? 3000)} al día.</p>
                        <p>3. Paga con Mercado Pago. Las reservas llegan directo a tu agenda y aquí ves cuántas vinieron del anuncio.</p>
                    </div>
                </PanelCard>
            ) : null}
        </div>
    );
}

export default function Page() {
    return (
        <Suspense fallback={null}>
            <PublicidadPage />
        </Suspense>
    );
}
