'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
    IconBrandInstagram,
    IconBrandFacebook,
    IconBrandGoogle,
    IconArrowRight,
    IconSearch,
    IconLoader2,
    IconPhoto,
    IconPlayerPause,
    IconPlayerPlay,
    IconRepeat,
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
    PanelSwitch,
} from '@simple/ui/panel';
import { confirmCheckout } from '@/lib/payments';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { fmtCLP, fmtDateShort } from '@/lib/format';
import {
    createMetaAdCampaign,
    type AdChannel,
    type AdChannelResult,
    type GoogleAdPreview,
    previewGoogleAd,
    estimateMetaAds,
    fetchMetaAdsOverview,
    setMetaAdCampaignRunning,
    startMetaAdsCheckout,
    suggestMetaAdCopy,
    uploadAvatar,
    type MetaAdCampaignStatus,
    type MetaAdCampaignView,
    type MetaAdsEstimate,
    type MetaAdsOverview,
} from '@/lib/agenda-api';

const DAILY_OPTIONS = [3000, 5000, 8000, 12000, 20000];
const DAY_OPTIONS = [7, 14, 30];
const RECOMMENDED_DAILY = 5000;
const RECOMMENDED_DAYS = 14;
const CHANNEL_NAME: Record<AdChannel, string> = { meta: 'Instagram y Facebook', google: 'Google' };
const CHANNEL_STATUS: Record<string, string> = { waiting_account: 'Preparando tu cuenta', in_review: 'En revisión', active: 'Mostrándose', paused: 'Pausado', rejected: 'No aprobado', failed: 'No se publicó' };
/** Cada canal se mide distinto: en redes te descubren; en Google te buscan. */
const CHANNEL_METRICS: Record<AdChannel, { impressions: string; clicks: string }> = {
    meta: { impressions: 'Veces que se mostró', clicks: 'Visitas a tu página' },
    google: { impressions: 'Veces que apareciste al buscar', clicks: 'Clics desde Google' },
};
const DESTINATIONS: Array<{ label: string; channels: AdChannel[]; hint: string }> = [
    { label: 'Instagram y Facebook', channels: ['meta'], hint: 'Te descubren mientras miran sus redes.' },
    { label: 'Google', channels: ['google'], hint: 'Te encuentran cuando ya te están buscando.' },
    { label: 'Ambos', channels: ['meta', 'google'], hint: 'Mitad en cada uno. Desde $5.000 al día.' },
];

/** Opciones listas para elegir: el profesional solo decide cuánto. */
const PLANS = [
    { label: 'Para probar', daily: 3000, days: 7 },
    { label: 'Recomendado', daily: RECOMMENDED_DAILY, days: RECOMMENDED_DAYS },
    { label: 'Más alcance', daily: 8000, days: 14 },
];
const RADIUS_OPTIONS = [17, 25, 40, 80];
const AGE_OPTIONS = [18, 21, 25, 30, 35, 40, 45, 50, 55, 60, 65];
const OFFER_LINE = /\n*🎁 \d+% de descuento reservando desde este anuncio\.\s*$/;

const STATUS_LABEL: Record<MetaAdCampaignStatus, string> = {
    draft: 'Borrador',
    pending_payment: 'Esperando pago',
    paid: 'Pagada · preparando',
    launching: 'Publicando',
    in_review: 'En revisión',
    active: 'Activa',
    paused: 'Pausada',
    completed: 'Terminada',
    rejected: 'No aprobada',
    failed: 'No se pudo publicar',
    cancelled: 'Cancelada',
};

const REPEATABLE: MetaAdCampaignStatus[] = ['completed', 'rejected', 'failed', 'cancelled', 'active', 'paused'];

function statusTone(status: MetaAdCampaignStatus): string {
    if (status === 'active') return 'var(--color-success-text)';
    if (status === 'rejected' || status === 'failed') return 'var(--color-error-text, #b42318)';
    return 'var(--fg-muted)';
}

const compact = (value: number) => new Intl.NumberFormat('es-CL', { notation: value >= 10_000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(value);

/** Recorta al centro en cuadrado (1080 px): el formato que mejor se ve en Instagram y Facebook. */
async function cropToSquare(file: File): Promise<File> {
    try {
        const bitmap = await createImageBitmap(file);
        const side = Math.min(bitmap.width, bitmap.height);
        const size = Math.min(side, 1080);
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext('2d');
        if (!context) return file;
        context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
        return blob ? new File([blob], 'anuncio.jpg', { type: 'image/jpeg' }) : file;
    } catch {
        return file;
    }
}

function AdPreview({ name, imageUrl, headline, primaryText, format }: { name: string; imageUrl: string | null; headline: string; primaryText: string; format: 'feed' | 'story' }) {
    const image = imageUrl
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={imageUrl} alt="" className="h-full w-full object-cover" />
        : <div className="flex h-full items-center justify-center p-4 text-center text-xs" style={{ color: 'var(--fg-muted)' }}>Sube una imagen o una portada en Mi página</div>;
    if (format === 'story') {
        return (
            <div className="relative mx-auto aspect-[9/16] w-full max-w-[260px] overflow-hidden rounded-2xl" style={{ background: '#111' }}>
                <div className="absolute inset-0 flex items-center">
                    <div className="aspect-square w-full">{image}</div>
                </div>
                <div className="absolute inset-x-0 top-0 flex items-center gap-2 p-3">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-[10px] font-bold text-black">S</span>
                    <span className="text-xs font-semibold text-white">Simple · Publicidad</span>
                </div>
                <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 bg-gradient-to-t from-black/80 to-transparent p-4 pt-10">
                    <p className="line-clamp-2 text-center text-xs text-white">{headline || name}</p>
                    <span className="rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-black">Reservar</span>
                </div>
            </div>
        );
    }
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
            <div className="aspect-square w-full" style={{ background: 'var(--bg-subtle)' }}>{image}</div>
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

/** El resultado en palabras simples: cuánto invirtió y qué le trajo. */
function resultSentence(campaign: MetaAdCampaignView, clientsWord: string): string | null {
    if (campaign.spendClp <= 0 && campaign.clicks <= 0) return null;
    const spend = fmtCLP(campaign.spendClp);
    if (campaign.bookings > 0) {
        const perBooking = fmtCLP(Math.round(campaign.spendClp / campaign.bookings));
        const amount = campaign.bookedAmountClp > 0 ? ` por ${fmtCLP(campaign.bookedAmountClp)}` : '';
        return `Invertiste ${spend} y te trajo ${campaign.bookings} ${campaign.bookings === 1 ? 'reserva' : 'reservas'}${amount}. Cada reserva te costó ${perBooking}.`;
    }
    return `Invertiste ${spend}: ${campaign.clicks.toLocaleString('es-CL')} personas visitaron tu página. Aún no hay ${clientsWord} que hayan reservado desde el anuncio.`;
}

function CampaignRow({ campaign, clientsWord, onChanged, onRepeat }: { campaign: MetaAdCampaignView; clientsWord: string; onChanged: () => void; onRepeat: (campaign: MetaAdCampaignView) => void }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const canToggle = campaign.status === 'active' || campaign.status === 'paused';
    const sentence = resultSentence(campaign, clientsWord);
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
                        <span style={{ color: statusTone(campaign.status) }}>{campaign.waitingGoogleAccount && campaign.status === 'paid' ? 'Preparando tu cuenta de Google' : STATUS_LABEL[campaign.status] ?? campaign.status}</span>
                        {' · '}{fmtCLP(campaign.dailyBudgetClp)} al día · {campaign.durationDays} días
                        {campaign.startAt ? ` · desde ${fmtDateShort(campaign.startAt)}` : ''}
                        {campaign.endAt ? ` hasta ${fmtDateShort(campaign.endAt)}` : ''}
                    </p>
                </div>
                <div className="flex gap-2">
                    {canToggle ? (
                        <PanelButton size="sm" variant="secondary" disabled={busy} onClick={() => void toggle()}>
                            {campaign.status === 'active' ? <><IconPlayerPause size={14} /> Pausar</> : <><IconPlayerPlay size={14} /> Reanudar</>}
                        </PanelButton>
                    ) : null}
                    {REPEATABLE.includes(campaign.status) ? (
                        <PanelButton size="sm" variant="ghost" onClick={() => onRepeat(campaign)}><IconRepeat size={14} /> Repetir</PanelButton>
                    ) : null}
                </div>
            </div>
            {sentence ? <p className="mt-3 text-sm" style={{ color: 'var(--fg)' }}>{sentence}</p> : null}
            <div className="mt-3 grid grid-cols-2 gap-2">
                <Metric label="Reservas desde el anuncio" value={String(campaign.bookings)} strong />
                <Metric label="Invertido" value={`${fmtCLP(campaign.spendClp)} de ${fmtCLP(campaign.budgetClp)}`} />
            </div>
            {channelResultsOf(campaign).map((result) => <ChannelResults key={result.channel} result={result} />)}
            {campaign.lastError && (campaign.status === 'failed' || campaign.status === 'rejected') ? (
                <p className="mt-2 text-xs" style={{ color: 'var(--color-error-text, #b42318)' }}>
                    {campaign.status === 'rejected' ? 'Este anuncio no fue aprobado.' : 'No pudimos publicar este anuncio.'} Te devolvimos lo no gastado como saldo a favor; si prefieres el reembolso, escríbenos.
                </p>
            ) : null}
            {error ? <p className="mt-2 text-xs" style={{ color: 'var(--color-error-text, #b42318)' }}>{error}</p> : null}
        </PanelCard>
    );
}

/** Las campañas anteriores a los canales solo tienen los totales de Instagram y Facebook. */
function channelResultsOf(campaign: MetaAdCampaignView): AdChannelResult[] {
    const results = campaign.channelResults ?? [];
    if (results.length > 1 || results[0]?.channel === 'google') return results;
    return [{ channel: 'meta', status: results[0]?.status ?? null, spendClp: campaign.spendClp, impressions: campaign.impressions, clicks: campaign.clicks }];
}

function ChannelResults({ result }: { result: AdChannelResult }) {
    return (
        <div className="mt-3 flex flex-col gap-1.5">
            <p className="text-xs font-semibold" style={{ color: 'var(--fg)' }}>
                {CHANNEL_NAME[result.channel]}
                {result.status ? <span className="font-normal" style={{ color: 'var(--fg-muted)' }}> · {CHANNEL_STATUS[result.status] ?? result.status}</span> : null}
            </p>
            <div className="grid grid-cols-3 gap-2">
                <Metric label={CHANNEL_METRICS[result.channel].impressions} value={result.impressions.toLocaleString('es-CL')} />
                <Metric label={CHANNEL_METRICS[result.channel].clicks} value={result.clicks.toLocaleString('es-CL')} />
                <Metric label="Invertido" value={fmtCLP(result.spendClp)} />
            </div>
        </div>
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

/** Inicio: se empieza eligiendo dónde, viendo cómo quedaría el anuncio propio. */
function AdStart({ name, slug, imageUrl, profession, city, clientsWord, minDaily, disabled, onStart }: {
    name: string; slug: string; imageUrl: string | null; profession: string | null; city: string | null;
    clientsWord: string; minDaily: number; disabled: boolean; onStart: (channels: AdChannel[]) => void;
}) {
    const [showExample, setShowExample] = useState(false);
    const activity = profession?.replace(/\/(as|os|a|o)(?![a-záéíóúñ])/gi, '').trim() || null;
    const search = activity ? [activity, city ? `en ${city}` : 'online'].join(' ').toLowerCase() : `reservar con ${name}`.toLowerCase();

    const socialMock = (
        <div className="w-full max-w-56 overflow-hidden rounded-xl border" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
            <div className="flex items-center gap-2 px-2.5 py-2">
                <span className="size-6 rounded-full" style={{ background: 'linear-gradient(45deg, #f09433, #dc2743, #bc1888)' }} />
                <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold" style={{ color: 'var(--fg)' }}>{name}</span>
                    <span className="block text-[10px]" style={{ color: 'var(--fg-muted)' }}>Publicidad</span>
                </span>
            </div>
            {imageUrl
                ? <img src={imageUrl} alt="" className="h-24 w-full object-cover" />
                : <div className="flex h-24 items-center justify-center px-3 text-center text-sm font-semibold text-white" style={{ background: 'linear-gradient(135deg, #405de6, #833ab4, #e1306c)' }}>{activity ?? name}</div>}
            <div className="flex items-center justify-between px-2.5 py-2 text-xs font-semibold" style={{ color: 'var(--fg)' }}>
                Reservar <IconArrowRight size={14} />
            </div>
        </div>
    );
    const searchMock = (
        <div className="w-full max-w-56 rounded-xl p-2.5" style={{ background: '#ffffff', border: '1px solid #dadce0', color: '#4d5156' }}>
            <p className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px]" style={{ borderColor: '#dadce0', color: '#202124' }}>
                <IconSearch size={12} className="shrink-0" /> <span className="truncate">{search}</span>
            </p>
            <p className="mt-2 text-[10px]"><strong style={{ color: '#202124' }}>Patrocinado</strong> · simpleagenda.app/{slug}</p>
            <p className="truncate text-sm font-medium" style={{ color: '#1a0dab' }}>{[activity, name].filter(Boolean).join(' · ')}</p>
            <p className="text-[11px]">Reserva tu hora en línea.</p>
        </div>
    );
    const options: Array<{ title: string; hint: string; channels: AdChannel[]; visual: ReactNode }> = [
        { title: 'Instagram y Facebook', hint: 'Que te descubran mientras miran sus redes.', channels: ['meta'], visual: socialMock },
        { title: 'Google', hint: 'Que te encuentren cuando ya te están buscando.', channels: ['google'], visual: searchMock },
        {
            title: 'Ambos', hint: 'Más alcance: la inversión se reparte en partes iguales.', channels: ['meta', 'google'],
            visual: (
                <div className="relative h-full w-full max-w-56">
                    <div className="absolute left-0 top-0 w-3/5 -rotate-6 opacity-90">{socialMock}</div>
                    <div className="absolute bottom-2 right-0 w-4/5 rotate-3 shadow-xl">{searchMock}</div>
                </div>
            ),
        },
    ];

    return (
        <div className="flex flex-col gap-4">
            <div>
                <h2 className="text-xl font-semibold" style={{ color: 'var(--fg)' }}>¿Dónde quieres que te encuentren tus {clientsWord}?</h2>
                <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>Elige uno y el anuncio queda listo en un minuto. Desde {fmtCLP(minDaily)} al día.</p>
            </div>
            <div className="flex flex-wrap gap-4">
                {options.map((option) => (
                    <button
                        key={option.title}
                        type="button"
                        disabled={disabled}
                        onClick={() => onStart(option.channels)}
                        className="group flex flex-[1_1_230px] flex-col overflow-hidden rounded-2xl border text-left transition hover:-translate-y-0.5 hover:shadow-lg disabled:pointer-events-none disabled:opacity-50"
                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                    >
                        <div aria-hidden className="flex h-56 items-center justify-center overflow-hidden p-4" style={{ background: 'var(--bg-subtle)' }}>{option.visual}</div>
                        <div className="flex flex-1 flex-col gap-1 p-4">
                            <p className="text-base font-semibold" style={{ color: 'var(--fg)' }}>{option.title}</p>
                            <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>{option.hint}</p>
                            <p className="mt-auto flex items-center gap-1.5 pt-3 text-sm font-semibold" style={{ color: 'var(--fg)' }}>
                                Empezar <IconArrowRight size={16} className="transition group-hover:translate-x-1" />
                            </p>
                        </div>
                    </button>
                ))}
            </div>
            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                Pago único con Mercado Pago. Las reservas llegan directo a tu agenda.{' '}
                <button type="button" className="underline" aria-expanded={showExample} onClick={() => setShowExample(!showExample)}>
                    {showExample ? 'Ocultar ejemplo' : 'Ver ejemplo de resultados'}
                </button>
            </p>
            {showExample ? (
                <PanelCard>
                    <p className="text-sm" style={{ color: 'var(--fg)' }}>Invertiste $70.000 y te trajo 8 reservas por $280.000. Cada reserva te costó $8.750.</p>
                    <ChannelResults result={{ channel: 'meta', status: null, spendClp: 35000, impressions: 12400, clicks: 210 }} />
                    <ChannelResults result={{ channel: 'google', status: null, spendClp: 35000, impressions: 1800, clicks: 100 }} />
                    <p className="mt-3 text-xs" style={{ color: 'var(--fg-muted)' }}>Cifras ilustrativas. No son una promesa de resultados.</p>
                </PanelCard>
            ) : null}
        </div>
    );
}

function PublicidadPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const vocab = useAgendaVocab();
    const [overview, setOverview] = useState<MetaAdsOverview | null>(null);
    const [loadError, setLoadError] = useState('');
    const [creating, setCreating] = useState(false);
    const [advanced, setAdvanced] = useState(false);
    const [channels, setChannels] = useState<AdChannel[]>([]);
    const [googlePreview, setGooglePreview] = useState<GoogleAdPreview | null>(null);
    const [serviceId, setServiceId] = useState('');
    const [headline, setHeadline] = useState('');
    const [primaryText, setPrimaryText] = useState('');
    const [suggesting, setSuggesting] = useState(false);
    const [offerPercent, setOfferPercent] = useState(0);
    const [daily, setDaily] = useState(RECOMMENDED_DAILY);
    const [days, setDays] = useState(RECOMMENDED_DAYS);
    const [audienceMode, setAudienceMode] = useState<'local' | 'country'>('country');
    const [city, setCity] = useState('');
    const [radiusKm, setRadiusKm] = useState(17);
    const [ageMin, setAgeMin] = useState(18);
    const [ageMax, setAgeMax] = useState(65);
    const [customImageUrl, setCustomImageUrl] = useState<string | null>(null);
    const [uploadingImage, setUploadingImage] = useState(false);
    const [previewFormat, setPreviewFormat] = useState<'feed' | 'story'>('feed');
    const [estimate, setEstimate] = useState<MetaAdsEstimate | null>(null);
    const [estimating, setEstimating] = useState(false);
    const [paying, setPaying] = useState(false);
    const [paymentNotice, setPaymentNotice] = useState(false);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const imageInputRef = useRef<HTMLInputElement>(null);
    const audienceInitialized = useRef(false);
    const repeatHandled = useRef(false);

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
                    setMessage('¡Listo! Pagaste tu campaña. Meta revisa el anuncio (suele tardar unas horas) y te avisaremos por correo cuando empiece a mostrarse.');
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
    }, [serviceId]);

    const startCreating = (preset: AdChannel[] = []) => {
        setCreating(true);
        setChannels(preset);
        setAdvanced(false);
        setPaymentNotice(false);
        setMessage('');
        setError('');
        if (!headline) void suggest();
    };

    const repeatCampaign = useCallback((campaign: MetaAdCampaignView) => {
        setHeadline(campaign.headline);
        setPrimaryText(campaign.primaryText.replace(OFFER_LINE, ''));
        setServiceId(campaign.serviceId ?? '');
        setOfferPercent(campaign.offerPercent ?? 0);
        setDaily(DAILY_OPTIONS.includes(campaign.dailyBudgetClp) ? campaign.dailyBudgetClp : RECOMMENDED_DAILY);
        setDays(DAY_OPTIONS.includes(campaign.durationDays) ? campaign.durationDays : RECOMMENDED_DAYS);
        const geo = campaign.geo ?? {};
        audienceInitialized.current = true;
        setAudienceMode(geo.mode === 'local' ? 'local' : 'country');
        if (geo.city) setCity(geo.city);
        if (geo.radiusKm && RADIUS_OPTIONS.includes(geo.radiusKm)) setRadiusKm(geo.radiusKm);
        setAgeMin(geo.ageMin ?? 18);
        setAgeMax(geo.ageMax ?? 65);
        setCustomImageUrl(campaign.imageUrl && campaign.imageUrl !== overview?.profile.imageUrl ? campaign.imageUrl : null);
        setAdvanced(true);
        setChannels(campaign.channels?.length ? campaign.channels : ['meta']);
        setCreating(true);
        setMessage('');
        setError('');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }, [overview?.profile.imageUrl]);

    // «Repetir campaña» desde el correo de resultados.
    useEffect(() => {
        const repeatId = searchParams.get('repetir');
        if (!repeatId || !overview || repeatHandled.current) return;
        repeatHandled.current = true;
        const campaign = overview.campaigns.find((item) => item.id === repeatId);
        if (campaign) repeatCampaign(campaign);
        router.replace('/panel/publicidad');
    }, [searchParams, overview, repeatCampaign, router]);

    // Vista previa de Google: la misma que arma la API al publicar.
    useEffect(() => {
        if (!creating || !channels.includes('google')) return;
        let active = true;
        const timer = window.setTimeout(() => {
            void previewGoogleAd({ serviceId: serviceId || null, primaryText, offerPercent: offerPercent || null })
                .then((result) => { if (active && result.ok && result.assets) setGooglePreview(result.assets); });
        }, 500);
        return () => { active = false; window.clearTimeout(timer); };
    }, [creating, channels, serviceId, primaryText, offerPercent]);

    // Estimación de Meta (solo con Meta configurado), con una pequeña espera al cambiar opciones.
    useEffect(() => {
        if (!creating || !overview?.configured) return;
        if (audienceMode === 'local' && city.trim().length < 2) { setEstimate(null); return; }
        let active = true;
        setEstimating(true);
        const timer = window.setTimeout(() => {
            void estimateMetaAds({ dailyBudgetClp: daily, audience: { mode: audienceMode, city: city.trim() || null, radiusKm, ageMin, ageMax } })
                .then((result) => { if (active) setEstimate(result.ok ? result.estimate ?? null : null); })
                .finally(() => { if (active) setEstimating(false); });
        }, 700);
        return () => { active = false; window.clearTimeout(timer); };
    }, [creating, overview?.configured, daily, audienceMode, city, radiusKm, ageMin, ageMax]);

    const pickImage = async (file: File | undefined) => {
        if (!file) return;
        setUploadingImage(true);
        setError('');
        const result = await uploadAvatar(await cropToSquare(file), 'cover');
        setUploadingImage(false);
        if (!result.ok || !result.url) setError(result.error ?? 'No pudimos subir la imagen.');
        else setCustomImageUrl(result.url);
    };

    const pricing = overview?.pricing;
    const feePercent = pricing?.feePercent ?? 20;
    const vatPercent = pricing?.vatPercent ?? 19;
    // Mismo cálculo que la API (pricing.ts): tarifa redondeada a $10 e IVA sobre presupuesto + tarifa.
    const quote = useMemo(() => {
        const budget = daily * days;
        const fee = Math.round((budget * feePercent) / 100 / 10) * 10;
        const vat = Math.round(((budget + fee) * vatPercent) / 100);
        const total = budget + fee + vat;
        const credit = Math.min(overview?.creditBalanceClp ?? 0, total);
        const ads = budget + Math.round((budget * vatPercent) / 100);
        return { budget, ads, fee, vat, total, credit, due: total - credit };
    }, [daily, days, feePercent, vatPercent, overview?.creditBalanceClp]);

    const pay = async () => {
        // Sin la conexión con Meta no se cobra nada: el anuncio no podría publicarse.
        if (!channels.every((channel) => (channel === 'google' ? overview?.googleConfigured : overview?.configured))) {
            setPaymentNotice(true);
            return;
        }
        setPaying(true);
        setError('');
        const created = await createMetaAdCampaign({
            channels,
            headline,
            primaryText,
            dailyBudgetClp: daily,
            durationDays: days,
            imageUrl: customImageUrl,
            serviceId: serviceId || null,
            offerPercent: offerPercent || null,
            audience: { mode: audienceMode, city: city.trim() || null, radiusKm, ageMin, ageMax },
        });
        if (!created.ok || !created.campaign) {
            setPaying(false);
            setError(created.error ?? 'No pudimos crear la campaña.');
            return;
        }
        const returnUrl = `${window.location.origin}/panel/publicidad`;
        const checkout = await startMetaAdsCheckout(created.campaign.id, returnUrl);
        if (checkout.ok && checkout.paidWithCredit) {
            setPaying(false);
            setCreating(false);
            setMessage('¡Listo! Pagaste la campaña con tu saldo a favor. Meta revisa el anuncio y te avisaremos por correo cuando empiece a mostrarse.');
            void load();
            return;
        }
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
        booked: acc.booked + item.bookedAmountClp,
    }), { clicks: 0, bookings: 0, spend: 0, booked: 0 });
    const name = overview.profile.displayName ?? overview.profile.slug;
    const imageUrl = customImageUrl ?? overview.profile.imageUrl;
    const previewText = offerPercent ? `${primaryText.trim()}\n\n🎁 ${offerPercent}% de descuento reservando desde este anuncio.` : primaryText;
    const ready = headline.trim().length > 0 && primaryText.trim().length > 0 && (audienceMode === 'country' || city.trim().length > 1);
    const canCreate = overview.canPromote;
    const withMeta = channels.includes('meta');
    const withGoogle = channels.includes('google');
    const whereLabel = withMeta && withGoogle ? 'Instagram, Facebook y Google' : withGoogle ? 'Google' : 'Instagram y Facebook';
    const chosen = channels.length > 0;
    const both = withMeta && withGoogle;
    const chooseChannels = (next: AdChannel[]) => {
        setPaymentNotice(false);
        setChannels(next);
        if (next.length > 1 && daily < 5000) { setDaily(RECOMMENDED_DAILY); setDays(RECOMMENDED_DAYS); }
    };
    const googleTitle = googlePreview?.headlines.slice(0, 3).join(' · ')
        ?? [overview.profile.profession?.replace(/\/(as|os|a|o)(?![a-záéíóúñ])/gi, ''), name].filter(Boolean).join(' · ');
    const step = (number: number, title: string) => (
        <p className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--fg)' }}>
            <span className="flex size-6 items-center justify-center rounded-full text-xs" style={{ background: 'var(--bg-subtle)' }}>{number}</span>
            {title}
        </p>
    );
    const channelHeading = (channel: AdChannel) => (
        <p className="border-t pt-4 text-sm font-semibold" style={{ color: 'var(--fg)', borderColor: 'var(--border)' }}>Solo en {CHANNEL_NAME[channel]}</p>
    );

    return (
        <div className="container-app panel-page flex flex-col gap-4 py-4 lg:py-8">
            <PanelPageHeader
                title="Publicidad"
                description={creating || overview.campaigns.length > 0 ? `Consigue más ${vocab.clients} con anuncios en Instagram, Facebook y Google. Tú eliges cuánto invertir; nosotros creamos y gestionamos el anuncio.` : `Creamos y gestionamos tus anuncios para traerte más ${vocab.clients}.`}
                actions={!creating && canCreate && overview.campaigns.length > 0 ? <PanelButton variant="primary" onClick={() => startCreating()}><IconSpeakerphone size={16} /> Crear campaña</PanelButton> : null}
            />

            {message ? <PanelNotice tone="success">{message}</PanelNotice> : null}
            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            {!overview.canPromote ? (
                <PanelNotice tone="warning">Para promocionarte, primero publica tu página en <Link href="/panel/mi-pagina" className="underline">Mi página</Link>.</PanelNotice>
            ) : null}
            {overview.creditBalanceClp > 0 ? (
                <PanelNotice tone="success">Tienes {fmtCLP(overview.creditBalanceClp)} de saldo a favor. Se descuenta solo en tu próxima campaña.</PanelNotice>
            ) : null}

            {creating ? (
                <div className="flex flex-wrap items-start gap-5">
                    <div className="min-w-0 flex-[999_1_400px]">
                    <PanelCard>
                        <div className="flex flex-col gap-6">
                            <section className="flex flex-col gap-3">
                                {step(1, '¿Dónde quieres anunciarte?')}
                                <div className="grid gap-2 sm:grid-cols-3">
                                    {DESTINATIONS.map((option) => {
                                        const selected = option.channels.length === channels.length && option.channels.every((channel) => channels.includes(channel));
                                        return (
                                            <button
                                                key={option.label}
                                                type="button"
                                                aria-pressed={selected}
                                                onClick={() => chooseChannels(option.channels)}
                                                className="rounded-xl border px-3 py-3 text-left"
                                                style={{ borderColor: selected ? 'var(--fg)' : 'var(--border)', boxShadow: selected ? '0 0 0 1px var(--fg)' : 'none', background: 'var(--surface)' }}
                                            >
                                                <span className="mb-1 flex items-center gap-1" style={{ color: 'var(--fg)' }}>
                                                    {option.channels.includes('meta') ? <><IconBrandInstagram size={18} /><IconBrandFacebook size={18} /></> : null}
                                                    {option.channels.includes('google') ? <IconBrandGoogle size={18} /> : null}
                                                </span>
                                                <span className="block text-sm font-semibold" style={{ color: 'var(--fg)' }}>{option.label}</span>
                                                <span className="block text-xs" style={{ color: 'var(--fg-muted)' }}>{option.hint}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </section>

                            {chosen ? (
                                <>
                                    <section className="flex flex-col gap-3">
                                        {step(2, '¿Qué quieres promocionar?')}
                                {overview.services.length > 0 ? (
                                    <PanelField label="¿Qué quieres promocionar?" hint="Con un servicio, el anuncio lleva directo a reservarlo.">
                                        <PanelSelect value={serviceId} aria-label="Qué promocionar" onChange={(event) => { setServiceId(event.target.value); void suggest(event.target.value); }}>
                                            <option value="">Mi página completa</option>
                                            {overview.services.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                                        </PanelSelect>
                                    </PanelField>
                                ) : null}
                                        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Simple escribe el anuncio por ti y lo muestra a las personas indicadas.</p>
                                    </section>

                                    <section className="flex flex-col gap-3">
                                        {step(3, '¿Cuánto quieres invertir?')}
                                <div className="grid gap-2 sm:grid-cols-3">
                                    {PLANS.filter((plan) => !both || plan.daily >= 5000).map((plan) => {
                                        const selected = daily === plan.daily && days === plan.days;
                                        return (
                                            <button
                                                key={plan.label}
                                                type="button"
                                                aria-pressed={selected}
                                                onClick={() => { setDaily(plan.daily); setDays(plan.days); }}
                                                className="rounded-xl border px-3 py-3 text-left"
                                                style={{ borderColor: selected ? 'var(--fg)' : 'var(--border)', boxShadow: selected ? '0 0 0 1px var(--fg)' : 'none', background: 'var(--surface)' }}
                                            >
                                                <span className="block text-sm font-semibold" style={{ color: 'var(--fg)' }}>{plan.label}</span>
                                                <span className="block text-xs" style={{ color: 'var(--fg-muted)' }}>{fmtCLP(plan.daily)} al día · {plan.days} días</span>
                                            </button>
                                        );
                                    })}
                                </div>
                                        {both ? <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Se reparte en partes iguales: {fmtCLP(Math.floor(daily / 2))} al día en Instagram y Facebook y {fmtCLP(daily - Math.floor(daily / 2))} en Google.</p> : null}
                                {withMeta && !withGoogle && (estimating || estimate) ? (
                                    <div className="rounded-xl px-3 py-2.5 text-sm" style={{ background: 'var(--bg-subtle)', color: 'var(--fg)' }}>
                                        {estimating && !estimate ? (
                                            <span className="flex items-center gap-2" style={{ color: 'var(--fg-muted)' }}><IconLoader2 size={14} className="animate-spin" /> Calculando alcance…</span>
                                        ) : estimate ? (
                                            <>
                                                {estimate.dailyReach ? <p>Meta estima que lo verán unas <strong>{compact(estimate.dailyReach)} personas al día</strong>{estimate.dailyClicks ? <> y unas <strong>{compact(estimate.dailyClicks)} visitarán tu página</strong></> : null}.</p> : null}
                                                {estimate.audienceMin && estimate.audienceMax ? <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Público posible: {compact(estimate.audienceMin)}–{compact(estimate.audienceMax)} personas. Es una estimación de Meta, no una garantía.</p> : null}
                                            </>
                                        ) : null}
                                    </div>
                                ) : null}
                                    </section>

                                    <div className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5" style={{ background: 'var(--bg-subtle)' }}>
                                        <div>
                                            <p className="text-sm font-medium" style={{ color: 'var(--fg)' }}>Quiero ajustarlo yo</p>
                                            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Opcional: mensaje, zona, presupuesto y detalles de {both ? 'cada canal' : CHANNEL_NAME[channels[0]!]}.</p>
                                        </div>
                                        <PanelSwitch checked={advanced} onChange={setAdvanced} ariaLabel="Quiero ajustarlo yo" />
                                    </div>

                                    {advanced ? (
                                        <>
                                            <section className="flex flex-col gap-3">
                                                <p className="text-sm font-semibold" style={{ color: 'var(--fg)' }}>{both ? 'Para los dos canales' : 'Tu anuncio'}</p>
                                <PanelField label="Texto" hint={`${primaryText.length}/300`}>
                                    <textarea className="form-input min-h-28" value={primaryText} maxLength={300} onChange={(event) => setPrimaryText(event.target.value)} />
                                </PanelField>
                                <div>
                                    <PanelButton size="sm" variant="ghost" disabled={suggesting} onClick={() => void suggest()}>
                                        {suggesting ? <IconLoader2 size={14} className="animate-spin" /> : <IconSparkles size={14} />} Sugerir otro texto
                                    </PanelButton>
                                </div>
                                <PanelField label="Oferta (opcional)" hint="Creamos un cupón que se aplica solo a quienes reservan desde el anuncio.">
                                    <PanelSelect value={String(offerPercent)} aria-label="Oferta" onChange={(event) => setOfferPercent(Number(event.target.value))}>
                                        <option value="0">Sin oferta</option>
                                        {overview.pricing.offerOptions.map((value) => <option key={value} value={value}>{value}% de descuento</option>)}
                                    </PanelSelect>
                                </PanelField>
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
                                                </div>
                                                <p className="text-sm font-medium" style={{ color: 'var(--fg)' }}>Otro presupuesto</p>
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <PanelField label="Al día">
                                        <PanelSelect value={String(daily)} aria-label="Presupuesto diario" onChange={(event) => setDaily(Number(event.target.value))}>
                                            {DAILY_OPTIONS.map((value) => <option key={value} value={value}>{fmtCLP(value)}{value === RECOMMENDED_DAILY ? ' (recomendado)' : ''}</option>)}
                                        </PanelSelect>
                                    </PanelField>
                                    <PanelField label="Durante">
                                        <PanelSelect value={String(days)} aria-label="Duración" onChange={(event) => setDays(Number(event.target.value))}>
                                            {DAY_OPTIONS.map((value) => <option key={value} value={value}>{value} días{value === RECOMMENDED_DAYS ? ' (recomendado)' : ''}</option>)}
                                        </PanelSelect>
                                    </PanelField>
                                </div>
                                            </section>

                                            {withMeta ? (
                                                <section className="flex flex-col gap-3">
                                                    {channelHeading('meta')}
                                <PanelField label="Imagen" hint={customImageUrl ? 'Imagen propia, recortada en cuadrado' : 'Usamos la portada de tu página'}>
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
                                                    <div className="grid gap-3 sm:grid-cols-2">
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
                                                    <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Meta no permite hablar de la salud de quien lee ni prometer resultados.</p>
                                                </section>
                                            ) : null}

                                            {withGoogle ? (
                                                <section className="flex flex-col gap-3">
                                                    {channelHeading('google')}
                                                    <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Apareces cuando alguien busca algo como esto:</p>
                                                    <div className="flex flex-wrap gap-1.5">
                                                        {(googlePreview?.keywords ?? []).map((keyword) => (
                                                            <span key={keyword} className="rounded-full px-2.5 py-1 text-xs" style={{ background: 'var(--bg-subtle)', color: 'var(--fg)' }}>{keyword}</span>
                                                        ))}
                                                    </div>
                                                    <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Se arman con tu profesión, tu comuna y lo que promocionas. Google muestra las primeras 90 letras del texto.</p>
                                                </section>
                                            ) : null}
                                        </>
                                    ) : null}

                            <section className="flex flex-col gap-2">
                                <div className="flex flex-col gap-1 rounded-xl px-3 py-2.5 text-sm" style={{ background: 'var(--bg-subtle)', color: 'var(--fg)' }}>
                                    <div className="flex justify-between"><span>Anuncios en {whereLabel}</span><span>{fmtCLP(quote.ads)}</span></div>
                                    <div className="flex justify-between" style={{ color: 'var(--fg-muted)' }}><span>Tarifa de servicio ({feePercent} %)</span><span>{fmtCLP(quote.total - quote.ads)}</span></div>
                                    {quote.credit > 0 ? <div className="flex justify-between" style={{ color: 'var(--color-success-text)' }}><span>Saldo a favor</span><span>−{fmtCLP(quote.credit)}</span></div> : null}
                                    <div className="mt-1 flex justify-between border-t pt-1.5 text-base font-semibold" style={{ borderColor: 'var(--border)' }}><span>Total (IVA incluido)</span><span>{fmtCLP(quote.due)}</span></div>
                                </div>
                                <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                                    Pago único. Lo que no se gaste queda como saldo.
                                    {!overview.pricing.paidPlan ? <> Con <Link href="/panel/mi-cuenta/suscripcion" className="underline">Pro o Negocios</Link> la tarifa baja a {overview.pricing.paidPlanFeePercent} %.</> : null}
                                    {' '}Factura Artestudio SpA (RUT 77.780.123-6).
                                </p>
                            </section>

                            <div className="flex flex-wrap justify-end gap-2">
                                <PanelButton variant="ghost" disabled={paying} onClick={() => { setCreating(false); setPaymentNotice(false); }}>Cancelar</PanelButton>
                                <PanelButton variant="primary" disabled={!ready || paying} loading={paying} onClick={() => void pay()}>
                                    {quote.due > 0 ? `Pagar ${fmtCLP(quote.due)}` : 'Publicar con mi saldo'}
                                </PanelButton>
                            </div>
                            {paymentNotice ? (
                                <PanelNotice tone="warning">Tu anuncio está listo. Los pagos para {whereLabel} se activan cuando terminemos de conectar la cuenta publicitaria; todavía no se hace ningún cobro.</PanelNotice>
                            ) : null}
                                </>
                            ) : (
                                <div className="flex justify-end">
                                    <PanelButton variant="ghost" onClick={() => setCreating(false)}>Cancelar</PanelButton>
                                </div>
                            )}
                        </div>
                    </PanelCard>
                    </div>
                    {chosen ? (
                        <div className="flex min-w-0 max-w-md flex-[1_1_300px] flex-col gap-3">
                            {withGoogle ? (
                                <div className="flex flex-col gap-2">
                                    <p className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--fg-muted)' }}><IconBrandGoogle size={14} /> Así se verá en Google</p>
                                    <div className="flex flex-col gap-1 rounded-xl border px-4 py-3" style={{ background: '#ffffff', borderColor: '#dadce0', color: '#4d5156' }}>
                                        <p className="text-xs"><strong style={{ color: '#202124' }}>Patrocinado</strong> · simpleagenda.app/{overview.profile.slug}</p>
                                        <p className="text-base font-medium" style={{ color: '#1a0dab' }}>{googleTitle}</p>
                                        <p className="text-sm">{googlePreview?.descriptions.slice(0, 2).join(' ') ?? primaryText}</p>
                                    </div>
                                </div>
                            ) : null}
                            {withMeta ? (
                                <>
                        <div className="flex items-center justify-between gap-2">
                            <p className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--fg-muted)' }}>
                                <IconBrandInstagram size={14} /><IconBrandFacebook size={14} /> Así se verá
                            </p>
                            <div className="flex rounded-lg p-0.5 text-xs" style={{ background: 'var(--bg-subtle)' }}>
                                {(['feed', 'story'] as const).map((format) => (
                                    <button
                                        key={format}
                                        type="button"
                                        onClick={() => setPreviewFormat(format)}
                                        className="rounded-md px-2.5 py-1 font-medium"
                                        style={previewFormat === format ? { background: 'var(--surface)', color: 'var(--fg)' } : { color: 'var(--fg-muted)' }}
                                    >
                                        {format === 'feed' ? 'Publicación' : 'Historia'}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <AdPreview name={name} imageUrl={imageUrl} headline={headline} primaryText={previewText} format={previewFormat} />
                                </>
                            ) : null}
                        </div>
                    ) : null}
                </div>
            ) : null}

            {campaigns.length > 0 && !creating ? (
                <>
                    <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3">
                        <PanelStatCard label="Invertido" value={fmtCLP(totals.spend)} />
                        <PanelStatCard label="Reservas desde anuncios" value={String(totals.bookings)} accent />
                        <PanelStatCard label="Costo por reserva" value={totals.bookings > 0 ? fmtCLP(Math.round(totals.spend / totals.bookings)) : '—'} />
                        <PanelStatCard label="Ingresos por reservas" value={fmtCLP(totals.booked)} />
                    </div>
                    <div className="flex flex-col gap-3">
                        {campaigns.map((campaign) => (
                            <CampaignRow
                                key={campaign.id}
                                campaign={campaign}
                                clientsWord={vocab.clients}
                                onChanged={() => void load()}
                                onRepeat={repeatCampaign}
                            />
                        ))}
                    </div>
                </>
            ) : !creating ? (
                <AdStart
                    name={name}
                    slug={overview.profile.slug}
                    imageUrl={overview.profile.imageUrl}
                    profession={overview.profile.profession ?? null}
                    city={overview.profile.city ?? null}
                    clientsWord={vocab.clients}
                    minDaily={pricing?.minDailyClp ?? 3000}
                    disabled={!canCreate}
                    onStart={startCreating}
                />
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
