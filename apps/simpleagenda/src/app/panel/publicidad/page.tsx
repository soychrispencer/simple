'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
    IconArrowLeft,
    IconArrowRight,
    IconBrandFacebook,
    IconBrandGoogle,
    IconBrandInstagram,
    IconCheck,
    IconChevronDown,
    IconLoader2,
    IconPencil,
    IconPhoto,
    IconPlayerPause,
    IconPlayerPlay,
    IconPlus,
    IconRepeat,
    IconSearch,
    IconSparkles,
    IconX,
} from '@tabler/icons-react';
import {
    PanelButton,
    PanelCard,
    PanelField,
    PanelNotice,
    PanelPageHeader,
    PanelSelect,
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
    discardMetaAdCampaign,
    fetchMetaAdBilling,
    requestMetaAdRefund,
    type MetaAdBilling,
} from '@/lib/agenda-api';

const MIN_DAILY = 3000;
const MIN_DAILY_BOTH = 5000;
const MAX_DAILY = 50000;
const DAILY_STEP = 1000;
const MIN_DAYS = 3;
const MAX_DAYS = 30;
const START_DAYS = 7;
const minDailyFor = (channels: AdChannel[]) => (channels.length > 1 ? MIN_DAILY_BOTH : MIN_DAILY);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const CHANNEL_NAME: Record<AdChannel, string> = { meta: 'Instagram y Facebook', google: 'Google' };
const CHANNEL_STATUS: Record<string, string> = { waiting_account: 'Preparando tu cuenta', in_review: 'En revisión', active: 'Mostrándose', paused: 'Pausado', rejected: 'No aprobado', failed: 'No se publicó' };
/** Cada canal se mide distinto: en redes te descubren; en Google te buscan. */
const CHANNEL_METRICS: Record<AdChannel, { impressions: string; clicks: string }> = {
    meta: { impressions: 'Veces que se mostró', clicks: 'Visitas a tu página' },
    google: { impressions: 'Veces que apareciste al buscar', clicks: 'Clics desde Google' },
};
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

/** Color del estado: verde mostrándose, ámbar en pausa o en espera, rojo con problemas. */
function statusColor(status: MetaAdCampaignStatus): string {
    if (status === 'active') return '#16a34a';
    if (status === 'rejected' || status === 'failed') return '#dc2626';
    if (status === 'completed' || status === 'cancelled') return 'var(--fg-muted)';
    return '#d97706';
}

const sameChannels = (a: AdChannel[], b: AdChannel[]) => a.length === b.length && a.every((channel) => b.includes(channel));
const WIZARD_STEPS = ['Dónde', 'Tu anuncio', 'Inversión'] as const;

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
        : <div className="flex h-full items-center justify-center p-4 text-center text-xs text-fg-muted">Sube una imagen o una portada en Mi página</div>;
    if (format === 'story') {
        return (
            <div className="relative mx-auto aspect-[9/16] w-full max-w-[260px] overflow-hidden rounded-2xl bg-[#111]">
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
        <div className="overflow-hidden rounded-2xl border border-border bg-surface">
            <div className="flex items-center gap-2 px-3 py-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold bg-fg text-(--bg)">S</span>
                <div className="min-w-0">
                    <p className="text-xs font-semibold text-fg">Simple</p>
                    <p className="text-[11px] text-fg-muted">Publicidad</p>
                </div>
            </div>
            <p className="whitespace-pre-line px-3 pb-2 text-sm text-fg">{primaryText || 'El texto del anuncio aparecerá aquí.'}</p>
            <div className="aspect-square w-full bg-bg-subtle">{image}</div>
            <div className="flex items-center justify-between gap-3 px-3 py-2.5 bg-bg-subtle">
                <div className="min-w-0">
                    <p className="text-[11px] uppercase text-fg-muted">simpleagenda.app</p>
                    <p className="truncate text-sm font-semibold text-fg">{headline || name}</p>
                </div>
                <span className="shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold border border-border bg-surface text-fg">Reservar</span>
            </div>
        </div>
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
            <p className="text-xs font-semibold text-fg">
                {CHANNEL_NAME[result.channel]}
                {result.status ? <span className="font-normal text-fg-muted"> · {CHANNEL_STATUS[result.status] ?? result.status}</span> : null}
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
        <div className="rounded-xl px-3 py-2 bg-bg-subtle">
            <p className="text-[11px] text-fg-muted">{label}</p>
            <p className={`${strong ? 'text-base font-bold' : 'text-sm font-semibold'} text-fg`}>{value}</p>
        </div>
    );
}

/** Las tres formas de aparecer, con el anuncio del propio profesional. */
function ChannelCards({ name, slug, imageUrl, profession, city, disabled, selected, action, onPick }: {
    name: string; slug: string; imageUrl: string | null; profession: string | null; city: string | null;
    disabled?: boolean; selected?: AdChannel[]; action: string; onPick: (channels: AdChannel[]) => void;
}) {
    const activity = profession?.replace(/\/(as|os|a|o)(?![a-záéíóúñ])/gi, '').trim() || null;
    const search = activity ? [activity, city ? `en ${city}` : 'online'].join(' ').toLowerCase() : `reservar con ${name}`.toLowerCase();

    const socialMock = (
        <div className="w-full max-w-56 overflow-hidden rounded-xl border shadow-sm border-border bg-surface">
            <div className="flex items-center gap-2 px-2.5 py-2">
                <span className="size-6 shrink-0 rounded-full bg-[linear-gradient(45deg,#f09433,#dc2743,#bc1888)]" />
                <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold text-fg">{name}</span>
                    <span className="block text-[10px] text-fg-muted">Publicidad</span>
                </span>
            </div>
            {imageUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={imageUrl} alt="" className="h-24 w-full object-cover" />
                : <div className="flex h-24 items-center justify-center px-3 text-center text-sm font-semibold text-white bg-[linear-gradient(135deg,#405de6,#833ab4,#e1306c)]">{activity ?? name}</div>}
            <div className="flex items-center justify-between px-2.5 py-2 text-xs font-semibold text-fg">
                Reservar <IconArrowRight size={14} />
            </div>
        </div>
    );
    const searchMock = (
        <div className="w-full max-w-56 rounded-xl p-2.5 shadow-sm bg-[#ffffff] border border-[#dadce0] text-[#4d5156]">
            <p className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] border-[#dadce0] text-[#202124]">
                <IconSearch size={12} className="shrink-0" /> <span className="truncate">{search}</span>
            </p>
            <p className="mt-2 text-[10px]"><strong className="text-[#202124]">Patrocinado</strong> · simpleagenda.app/{slug}</p>
            <p className="truncate text-sm font-medium text-[#1a0dab]">{[activity, name].filter(Boolean).join(' · ')}</p>
            <p className="text-[11px]">Reserva tu hora en línea.</p>
        </div>
    );
    const options: Array<{ title: string; hint: string; channels: AdChannel[]; visual: ReactNode }> = [
        { title: 'Instagram y Facebook', hint: 'Te descubren mientras miran sus redes.', channels: ['meta'], visual: socialMock },
        { title: 'Google', hint: 'Te encuentran cuando ya te están buscando.', channels: ['google'], visual: searchMock },
        {
            title: 'Ambos', hint: 'Más alcance. La inversión se reparte en partes iguales.', channels: ['meta', 'google'],
            visual: (
                <div className="relative h-full w-full max-w-56">
                    <div className="absolute left-0 top-0 w-3/5 -rotate-6 opacity-90">{socialMock}</div>
                    <div className="absolute bottom-2 right-0 w-4/5 rotate-3 shadow-xl">{searchMock}</div>
                </div>
            ),
        },
    ];

    return (
        <div className="flex flex-wrap gap-4">
            {options.map((option) => {
                const isSelected = selected ? sameChannels(selected, option.channels) : false;
                return (
                    <button
                        key={option.title}
                        type="button"
                        disabled={disabled}
                        aria-pressed={selected ? isSelected : undefined}
                        onClick={() => onPick(option.channels)}
                        className={`group flex flex-[1_1_230px] flex-col overflow-hidden rounded-2xl border text-left transition hover:-translate-y-0.5 hover:shadow-lg disabled:pointer-events-none disabled:opacity-50 bg-surface ${isSelected ? 'border-fg ring-1 ring-fg' : 'border-border'}`}
                    >
                        <div aria-hidden className="flex h-52 items-center justify-center overflow-hidden p-4 bg-bg-subtle">{option.visual}</div>
                        <div className="flex flex-1 flex-col gap-1 p-4">
                            <p className="flex items-center gap-2 text-base font-semibold text-fg">
                                {option.title}
                                {isSelected ? <IconCheck size={16} /> : null}
                            </p>
                            <p className="text-sm text-fg-muted">{option.hint}</p>
                            <p className="mt-auto flex items-center gap-1.5 pt-3 text-sm font-semibold text-fg">
                                {action} <IconArrowRight size={16} className="transition group-hover:translate-x-1" />
                            </p>
                        </div>
                    </button>
                );
            })}
        </div>
    );
}

function ExampleResults() {
    return (
        <div className="rounded-2xl border p-4 border-border bg-surface">
            <p className="text-sm text-fg">Invertiste $70.000 y te trajo 8 reservas por $280.000. Cada reserva te costó $8.750.</p>
            <ChannelResults result={{ channel: 'meta', status: null, spendClp: 35000, impressions: 12400, clicks: 210 }} />
            <ChannelResults result={{ channel: 'google', status: null, spendClp: 35000, impressions: 1800, clicks: 100 }} />
            <p className="mt-3 text-xs text-fg-muted">Cifras ilustrativas. No son una promesa de resultados.</p>
        </div>
    );
}

function StatusPill({ campaign }: { campaign: MetaAdCampaignView }) {
    const color = statusColor(campaign.status);
    const label = campaign.waitingGoogleAccount && campaign.status === 'paid' ? 'Preparando tu cuenta' : STATUS_LABEL[campaign.status] ?? campaign.status;
    return (
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium border-border text-fg">
            <span className={campaign.status === 'active' ? 'size-2 animate-pulse rounded-full' : 'size-2 rounded-full'} style={{ background: color }} />
            {label}
        </span>
    );
}

function ChannelIcons({ channels, size = 16 }: { channels: AdChannel[]; size?: number }) {
    return (
        <span className="flex items-center gap-1 text-fg-muted">
            {channels.includes('meta') ? <><IconBrandInstagram size={size} /><IconBrandFacebook size={size} /></> : null}
            {channels.includes('google') ? <IconBrandGoogle size={size} /> : null}
        </span>
    );
}

function CampaignThumb({ src, channels, className }: { src: string | null; channels: AdChannel[]; className: string }) {
    return (
        <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-bg-subtle text-fg-muted ${className}`}>
            {src
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={src} alt="" className="h-full w-full object-cover" />
                : <ChannelIcons channels={channels} />}
        </div>
    );
}

const channelsOf = (campaign: MetaAdCampaignView): AdChannel[] => (campaign.channels?.length ? campaign.channels : ['meta']);
const costPerBooking = (spend: number, bookings: number) => (bookings > 0 ? fmtCLP(Math.round(spend / bookings)) : null);

/** Vieron → visitaron → reservaron: muestra dónde se pierde la gente. */
function Funnel({ campaign }: { campaign: MetaAdCampaignView }) {
    const stages = [
        { label: 'Vieron tu anuncio', value: compact(campaign.impressions) },
        { label: 'Visitaron tu página', value: compact(campaign.clicks) },
        { label: 'Reservaron', value: compact(campaign.bookings) },
    ];
    return (
        <dl className="grid grid-cols-3 gap-2">
            {stages.map((stage, index) => (
                <div key={stage.label} className={`rounded-xl px-3 py-2.5 ${index === 2 ? 'bg-fg text-(--bg)' : 'bg-bg-subtle text-fg'}`}>
                    <dt className="text-[11px] opacity-70">{stage.label}</dt>
                    <dd className="text-2xl font-semibold tabular-nums">{stage.value}</dd>
                </div>
            ))}
        </dl>
    );
}

function CampaignDetail({ campaign }: { campaign: MetaAdCampaignView }) {
    const cost = costPerBooking(campaign.spendClp, campaign.bookings);
    return (
        <div className="flex flex-col gap-2">
            <p className="text-xs text-fg-muted">
                {fmtCLP(campaign.dailyBudgetClp)} al día · {campaign.durationDays} días · Invertido {fmtCLP(campaign.spendClp)}
                {campaign.bookedAmountClp > 0 ? ` · ${fmtCLP(campaign.bookedAmountClp)} en reservas` : ''}
                {cost ? ` · ${cost} por reserva` : ''}
            </p>
            <div>{channelResultsOf(campaign).map((result) => <ChannelResults key={result.channel} result={result} />)}</div>
        </div>
    );
}

function CampaignCard({ campaign, fallbackImage, clientsWord, onChanged, onRepeat }: { campaign: MetaAdCampaignView; fallbackImage: string | null; clientsWord: string; onChanged: () => void; onRepeat: (campaign: MetaAdCampaignView) => void }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [open, setOpen] = useState(false);
    const canToggle = campaign.status === 'active' || campaign.status === 'paused';
    const channels = channelsOf(campaign);
    const daysLeft = canToggle && campaign.endAt ? Math.max(0, Math.ceil((new Date(campaign.endAt).getTime() - Date.now()) / 86_400_000)) : null;
    const toggle = async () => {
        setBusy(true);
        setError('');
        const result = await setMetaAdCampaignRunning(campaign.id, campaign.status === 'active' ? 'pause' : 'resume');
        setBusy(false);
        if (!result.ok) setError(result.error ?? 'No pudimos cambiar la campaña.');
        else onChanged();
    };
    return (
        <article className="flex flex-col gap-4 rounded-2xl border p-4 sm:p-5 border-border bg-surface">
            <div className="flex items-start gap-4">
                <CampaignThumb src={campaign.imageUrl ?? fallbackImage} channels={channels} className="size-20 sm:size-28" />
                <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
                    <StatusPill campaign={campaign} />
                    <p className="line-clamp-2 text-base font-semibold text-fg">{campaign.headline}</p>
                    <div className="flex items-center gap-2 text-xs text-fg-muted">
                        <ChannelIcons channels={channels} />
                        {campaign.startAt ? <span>{fmtDateShort(campaign.startAt)}{campaign.endAt ? ` – ${fmtDateShort(campaign.endAt)}` : ''}</span> : <span>{campaign.durationDays} días</span>}
                    </div>
                </div>
            </div>

            <Funnel campaign={campaign} />

            <div className="flex flex-col gap-1.5">
                <div className="flex justify-between gap-2 text-xs text-fg-muted">
                    <span>Invertido {fmtCLP(campaign.spendClp)} de {fmtCLP(campaign.budgetClp)}</span>
                    {daysLeft !== null ? <span>{daysLeft === 0 ? 'Termina hoy' : `Quedan ${daysLeft} ${daysLeft === 1 ? 'día' : 'días'}`}</span> : null}
                </div>
                <progress
                    aria-label="Presupuesto usado"
                    value={Math.min(campaign.spendClp, campaign.budgetClp)}
                    max={campaign.budgetClp || 1}
                    className="h-1.5 w-full appearance-none overflow-hidden rounded-full bg-bg-subtle [&::-moz-progress-bar]:bg-fg [&::-webkit-progress-bar]:bg-bg-subtle [&::-webkit-progress-value]:bg-fg"
                />
            </div>

            {campaign.bookings === 0 && campaign.clicks > 0 ? (
                <p className="text-xs text-fg-muted">Aún no hay {clientsWord} que hayan reservado desde el anuncio. Suele tomar unos días.</p>
            ) : null}
            {error ? <p className="text-xs text-(--color-error,#dc2626)">{error}</p> : null}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 border-border">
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
                <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex items-center gap-1 text-xs font-medium text-fg-muted">
                    Detalle <IconChevronDown size={14} className={open ? 'rotate-180 transition' : 'transition'} />
                </button>
            </div>
            {open ? <CampaignDetail campaign={campaign} /> : null}
        </article>
    );
}

/** Una campaña que ya no corre: una fila con lo que logró y el botón para repetirla. */
function HistoryRow({ campaign, fallbackImage, onRepeat }: { campaign: MetaAdCampaignView; fallbackImage: string | null; onRepeat: (campaign: MetaAdCampaignView) => void }) {
    const [open, setOpen] = useState(false);
    const rejected = campaign.status === 'rejected' || campaign.status === 'failed';
    return (
        <li className="flex flex-col gap-2 p-3">
            <div className="flex items-center gap-3">
                <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                    <CampaignThumb src={campaign.imageUrl ?? fallbackImage} channels={channelsOf(campaign)} className="size-11" />
                    <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-fg">{campaign.headline}</span>
                        <span className="block truncate text-xs text-fg-muted">
                            {campaign.startAt ? `${fmtDateShort(campaign.startAt)}${campaign.endAt ? ` – ${fmtDateShort(campaign.endAt)}` : ''} · ` : ''}
                            {rejected || campaign.status === 'cancelled' ? STATUS_LABEL[campaign.status] : `${campaign.bookings} ${campaign.bookings === 1 ? 'reserva' : 'reservas'}`}
                        </span>
                    </span>
                    <IconChevronDown size={14} className={`shrink-0 text-fg-muted transition ${open ? 'rotate-180' : ''}`} />
                </button>
                <PanelButton size="sm" variant="ghost" onClick={() => onRepeat(campaign)}><IconRepeat size={14} /> Repetir</PanelButton>
            </div>
            {open ? <CampaignDetail campaign={campaign} /> : null}
        </li>
    );
}

/** Anuncio que Meta o Google no aceptaron: se explica y se corrige. */
function RejectedCard({ campaign, onRepeat }: { campaign: MetaAdCampaignView; onRepeat: (campaign: MetaAdCampaignView) => void }) {
    return (
        <article className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 border-[#dc2626] bg-surface">
            <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-fg">{campaign.status === 'rejected' ? 'No aprobado' : 'No se pudo publicar'}: {campaign.headline}</p>
                <p className="text-xs text-fg-muted">{campaign.lastError ? `Motivo: ${campaign.lastError}. ` : ''}Lo no gastado quedó como saldo a favor.</p>
            </div>
            <PanelButton size="sm" variant="secondary" onClick={() => onRepeat(campaign)}><IconRepeat size={14} /> Corregir y repetir</PanelButton>
        </article>
    );
}

const LIVE_STATUSES: MetaAdCampaignStatus[] = ['paid', 'launching', 'in_review', 'active', 'paused'];
const PAST_STATUSES: MetaAdCampaignStatus[] = ['completed', 'cancelled', 'rejected', 'failed'];
/** Un rechazo se muestra arriba por dos semanas; después queda solo en el historial. */
const REJECTED_ALERT_MS = 14 * 86_400_000;

const fmtSigned = (value: number) => `${value > 0 ? '+' : '−'}${fmtCLP(Math.abs(value))}`;

const MOVEMENT_LABEL: Record<string, string> = {
    unspent: 'Presupuesto que no se gastó',
    rejected: 'Devolución por anuncio no aprobado',
    failed: 'Devolución: no se pudo publicar',
    used: 'Usado en una campaña',
    refund_requested: 'Pediste el reembolso',
    refunded: 'Reembolso devuelto',
    adjustment: 'Ajuste',
};

/** Campaña que quedó sin pagar: se paga o se descarta. */
function PendingCard({ campaign, onChanged, onPay }: { campaign: MetaAdCampaignView; onChanged: () => void; onPay: (campaign: MetaAdCampaignView) => Promise<string | null> }) {
    const [busy, setBusy] = useState<'pay' | 'discard' | null>(null);
    const [error, setError] = useState('');
    const pay = async () => {
        setBusy('pay');
        setError('');
        const failure = await onPay(campaign);
        if (failure) { setError(failure); setBusy(null); }
    };
    const discard = async () => {
        setBusy('discard');
        setError('');
        const result = await discardMetaAdCampaign(campaign.id);
        setBusy(null);
        if (!result.ok) setError(result.error ?? 'No pudimos descartarla.');
        else onChanged();
    };
    return (
        <article className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed p-4 border-[#d97706] bg-surface">
            <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-fg">{campaign.headline}</p>
                <p className="text-xs text-fg-muted">Falta el pago · {fmtCLP(campaign.chargeClp)}{campaign.creditAppliedClp ? ` (${fmtCLP(campaign.creditAppliedClp)} con tu saldo)` : ''} · {fmtCLP(campaign.dailyBudgetClp)} al día, {campaign.durationDays} días</p>
                {error ? <p className="mt-1 text-xs text-(--color-error,#dc2626)">{error}</p> : null}
            </div>
            <div className="flex gap-2">
                <PanelButton size="sm" variant="ghost" disabled={busy !== null} loading={busy === 'discard'} onClick={() => void discard()}>Descartar</PanelButton>
                <PanelButton size="sm" variant="primary" disabled={busy !== null} loading={busy === 'pay'} onClick={() => void pay()}>Pagar</PanelButton>
            </div>
        </article>
    );
}

function BillingPanel({ onNewCampaign }: { onNewCampaign: (() => void) | null }) {
    const [billing, setBilling] = useState<MetaAdBilling | null>(null);
    const [error, setError] = useState('');
    const [asking, setAsking] = useState(false);

    const load = useCallback(async () => {
        try {
            setBilling(await fetchMetaAdBilling());
            setError('');
        } catch (e) {
            setError(e instanceof Error ? e.message : 'No pudimos cargar tu saldo.');
        }
    }, []);
    useEffect(() => { void load(); }, [load]);

    const askRefund = async () => {
        setAsking(true);
        setError('');
        const result = await requestMetaAdRefund();
        setAsking(false);
        if (!result.ok) setError(result.error ?? 'No pudimos enviar tu solicitud.');
        else void load();
    };

    if (!billing) {
        return error
            ? <PanelNotice tone="error">{error}</PanelNotice>
            : <div className="flex items-center gap-2 py-4 text-sm text-fg-muted"><IconLoader2 size={16} className="animate-spin" /> Cargando…</div>;
    }
    return (
        <div className="flex flex-col gap-5">
            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5 border-border bg-surface">
                <div>
                    <p className="text-sm text-fg-muted">Saldo a favor</p>
                    <p className={`text-4xl font-semibold tabular-nums ${billing.balanceClp > 0 ? 'text-(--color-success,#16a34a)' : 'text-fg'}`}>{fmtCLP(billing.balanceClp)}</p>
                    <p className="text-xs text-fg-muted">
                        {billing.refundRequestedAt
                            ? `Pediste el reembolso el ${fmtDateShort(billing.refundRequestedAt)}. Te escribiremos pronto.`
                            : billing.balanceClp > 0 ? 'Se descuenta solo en tu próxima campaña.' : 'Lo que no se gaste de una campaña aparece aquí.'}
                    </p>
                </div>
                {billing.balanceClp > 0 ? (
                    <div className="flex flex-wrap gap-2">
                        {!billing.refundRequestedAt ? <PanelButton variant="ghost" disabled={asking} loading={asking} onClick={() => void askRefund()}>Pedir reembolso</PanelButton> : null}
                        {onNewCampaign ? <PanelButton variant="primary" onClick={onNewCampaign}>Usar en una campaña</PanelButton> : null}
                    </div>
                ) : null}
            </section>

            {billing.movements.length > 0 ? (
                <section className="flex flex-col gap-2">
                    <p className="text-sm font-semibold text-fg">Movimientos del saldo</p>
                    <ul className="overflow-hidden rounded-2xl border border-border bg-surface">
                        {billing.movements.map((item, index) => (
                            <li key={item.id} className={`${index ? 'flex items-center justify-between gap-3 border-t px-4 py-3' : 'flex items-center justify-between gap-3 px-4 py-3'} border-border`}>
                                <div className="min-w-0">
                                    <p className="text-sm text-fg">{MOVEMENT_LABEL[item.reason] ?? 'Movimiento'}</p>
                                    <p className="truncate text-xs text-fg-muted">{fmtDateShort(item.createdAt)}{item.campaignHeadline ? ` · ${item.campaignHeadline}` : ''}</p>
                                </div>
                                {item.amountClp !== 0 ? (
                                    <span className={`shrink-0 text-sm font-semibold tabular-nums ${item.amountClp > 0 ? 'text-(--color-success,#16a34a)' : 'text-fg'}`}>{fmtSigned(item.amountClp)}</span>
                                ) : null}
                            </li>
                        ))}
                    </ul>
                </section>
            ) : null}

            <section className="flex flex-col gap-2">
                <p className="text-sm font-semibold text-fg">Tus pagos</p>
                {billing.payments.length === 0 ? (
                    <p className="text-sm text-fg-muted">Todavía no has pagado ninguna campaña.</p>
                ) : (
                    <ul className="overflow-hidden rounded-2xl border border-border bg-surface">
                        {billing.payments.map((item, index) => (
                            <li key={item.campaignId} className={`${index ? 'border-t' : ''} border-border`}>
                                <details className="group">
                                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
                                        <span className="min-w-0">
                                            <span className="block truncate text-sm text-fg">{item.headline}</span>
                                            <span className="block text-xs text-fg-muted">{fmtDateShort(item.paidAt)} · {item.channels.map((channel) => CHANNEL_NAME[channel]).join(' y ')}</span>
                                        </span>
                                        <span className="flex shrink-0 items-center gap-2 text-sm font-semibold tabular-nums text-fg">
                                            {fmtCLP(item.chargeClp)} <IconChevronDown size={14} className="transition group-open:rotate-180" />
                                        </span>
                                    </summary>
                                    <dl className="flex flex-col gap-1 px-4 pb-3 text-xs text-fg-muted">
                                        <div className="flex justify-between"><dt>Presupuesto de anuncios</dt><dd className="tabular-nums">{fmtCLP(item.budgetClp)}</dd></div>
                                        <div className="flex justify-between"><dt>Tarifa de servicio</dt><dd className="tabular-nums">{fmtCLP(item.feeClp)}</dd></div>
                                        <div className="flex justify-between"><dt>IVA</dt><dd className="tabular-nums">{fmtCLP(item.vatClp)}</dd></div>
                                        {item.creditAppliedClp > 0 ? <div className="flex justify-between"><dt>Pagado con saldo</dt><dd className="tabular-nums">−{fmtCLP(item.creditAppliedClp)}</dd></div> : null}
                                        <div className="flex justify-between font-semibold text-fg"><dt>Pagado con Mercado Pago</dt><dd className="tabular-nums">{fmtCLP(item.paidClp)}</dd></div>
                                    </dl>
                                </details>
                            </li>
                        ))}
                    </ul>
                )}
                <p className="text-xs text-fg-muted">Cobra Artestudio SpA (RUT 77.780.123-6).</p>
            </section>
        </div>
    );
}

function Stepper({ step, onBack }: { step: 1 | 2 | 3; onBack: (step: 1 | 2 | 3) => void }) {
    return (
        <ol className="grid grid-cols-3 gap-2">
            {WIZARD_STEPS.map((label, index) => {
                const number = (index + 1) as 1 | 2 | 3;
                const done = number < step;
                const current = number === step;
                return (
                    <li key={label}>
                        <button type="button" disabled={!done} onClick={() => onBack(number)} className="w-full text-left disabled:cursor-default">
                            <span className={`block h-1 rounded-full ${done || current ? 'bg-fg' : 'bg-(--border)'}`} />
                            <span className={`mt-2 flex items-center gap-1.5 text-xs font-medium ${current ? 'text-fg' : 'text-fg-muted'}`}>
                                {done ? <IconCheck size={13} /> : <span className="tabular-nums">{number}.</span>} {label}
                            </span>
                        </button>
                    </li>
                );
            })}
        </ol>
    );
}

/** Un control deslizante con el valor grande arriba. */
function RangeField({ label, value, display, min, max, step, minLabel, maxLabel, onChange, big = false }: {
    big?: boolean; label: string; value: number; display: string; min: number; max: number; step: number; minLabel: string; maxLabel: string; onChange: (value: number) => void;
}) {
    const percent = max > min ? ((value - min) / (max - min)) * 100 : 0;
    return (
        <div className="flex flex-col gap-2">
            <div className={big ? 'flex flex-col items-center' : 'flex items-baseline justify-between gap-3'}>
                <span className="text-sm text-fg-muted">{label}</span>
                <span className={`font-semibold tabular-nums text-fg ${big ? 'text-6xl tracking-tight' : 'text-2xl'}`}>{display}</span>
            </div>
            <input
                type="range"
                aria-label={label}
                min={min}
                max={max}
                step={step}
                value={value}
                onChange={(event) => onChange(Number(event.target.value))}
                className="h-2 w-full cursor-pointer appearance-none rounded-full"
                style={{ accentColor: 'var(--fg)', background: `linear-gradient(to right, var(--fg) ${percent}%, var(--border) ${percent}%)` }}
            />
            <div className="flex justify-between text-xs text-fg-muted">
                <span>{minLabel}</span>
                <span>{maxLabel}</span>
            </div>
        </div>
    );
}

function StepHeading({ title, hint }: { title: string; hint: string }) {
    return (
        <div>
            <h2 className="text-2xl font-semibold tracking-tight text-fg sm:text-3xl">{title}</h2>
            <p className="mt-1 text-sm text-fg-muted">{hint}</p>
        </div>
    );
}

function SectionTitle({ title, hint, action }: { title: string; hint?: ReactNode; action?: ReactNode }) {
    return (
        <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
                <p className="text-sm font-semibold text-fg">{title}</p>
                {hint ? <p className="text-xs text-fg-muted">{hint}</p> : null}
            </div>
            {action}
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
    const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
    const [audienceOpen, setAudienceOpen] = useState(false);
    const [previewChannel, setPreviewChannel] = useState<AdChannel>('meta');
    const [tab, setTab] = useState<'campaigns' | 'billing'>('campaigns');
    const [channels, setChannels] = useState<AdChannel[]>([]);
    const [googlePreview, setGooglePreview] = useState<GoogleAdPreview | null>(null);
    const [serviceId, setServiceId] = useState('');
    const [headline, setHeadline] = useState('');
    const [primaryText, setPrimaryText] = useState('');
    const [suggesting, setSuggesting] = useState(false);
    const [offerPercent, setOfferPercent] = useState(0);
    const [daily, setDaily] = useState(MIN_DAILY);
    const [days, setDays] = useState(START_DAYS);
    const [audienceMode, setAudienceMode] = useState<'local' | 'country'>('country');
    const [city, setCity] = useState('');
    const [radiusKm, setRadiusKm] = useState(17);
    const [ageMin, setAgeMin] = useState(18);
    const [ageMax, setAgeMax] = useState(65);
    const [customImageUrl, setCustomImageUrl] = useState<string | null>(null);
    const [creativeMode, setCreativeMode] = useState<'page' | 'reel'>('page');
    const [instagramReelUrl, setInstagramReelUrl] = useState('');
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
                    setMessage('¡Listo! Pagaste tu campaña. Tu anuncio pasa una revisión (suele tardar unas horas) y te avisaremos por correo cuando empiece a mostrarse.');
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
        setWizardStep(preset.length ? 2 : 1);
        setPreviewChannel(preset[0] ?? 'meta');
        setAudienceOpen(false);
        setDaily(minDailyFor(preset));
        setDays(START_DAYS);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        setPaymentNotice(false);
        setMessage('');
        setError('');
        if (!headline) void suggest();
    };

    const repeatCampaign = useCallback((campaign: MetaAdCampaignView) => {
        if (overview?.canAdvertise === false) { setError('La publicidad está disponible en los planes Pro y Negocios.'); return; }
        setHeadline(campaign.headline);
        setPrimaryText(campaign.primaryText.replace(OFFER_LINE, ''));
        setServiceId(campaign.serviceId ?? '');
        setOfferPercent(campaign.offerPercent ?? 0);
        setDaily(clamp(campaign.dailyBudgetClp, MIN_DAILY, MAX_DAILY));
        setDays(clamp(campaign.durationDays, MIN_DAYS, MAX_DAYS));
        const geo = campaign.geo ?? {};
        audienceInitialized.current = true;
        setAudienceMode(geo.mode === 'local' ? 'local' : 'country');
        if (geo.city) setCity(geo.city);
        if (geo.radiusKm && RADIUS_OPTIONS.includes(geo.radiusKm)) setRadiusKm(geo.radiusKm);
        setAgeMin(geo.ageMin ?? 18);
        setAgeMax(geo.ageMax ?? 65);
        setCustomImageUrl(campaign.imageUrl && campaign.imageUrl !== overview?.profile.imageUrl ? campaign.imageUrl : null);
        setAdvanced(false);
        setChannels(campaign.channels?.length ? campaign.channels : ['meta']);
        setPreviewChannel(campaign.channels?.[0] ?? 'meta');
        setWizardStep(2);
        setCreating(true);
        setMessage('');
        setError('');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }, [overview?.profile.imageUrl, overview?.canAdvertise]);

    // «Repetir campaña» desde el correo de resultados.
    useEffect(() => {
        const repeatId = searchParams.get('repetir');
        if (!repeatId || !overview || repeatHandled.current) return;
        repeatHandled.current = true;
        const campaign = overview.campaigns.find((item) => item.id === repeatId);
        if (campaign && overview.canAdvertise !== false) repeatCampaign(campaign);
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
        const credit = Math.min(Math.max(0, (overview?.creditBalanceClp ?? 0) - (overview?.creditReservedClp ?? 0)), total);
        const ads = budget + Math.round((budget * vatPercent) / 100);
        return { budget, ads, fee, vat, total, credit, due: total - credit };
    }, [daily, days, feePercent, vatPercent, overview?.creditBalanceClp, overview?.creditReservedClp]);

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
            instagramReelUrl: creativeMode === 'reel' ? (instagramReelUrl.trim() || null) : null,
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
            setMessage('¡Listo! Pagaste la campaña con tu saldo a favor. Tu anuncio pasa una revisión y te avisaremos por correo cuando empiece a mostrarse.');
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

    /** Paga una campaña que quedó pendiente. Devuelve el error, si lo hay. */
    const payPending = async (campaign: MetaAdCampaignView): Promise<string | null> => {
        const checkout = await startMetaAdsCheckout(campaign.id, `${window.location.origin}/panel/publicidad`);
        if (checkout.ok && checkout.paidWithCredit) {
            setMessage('¡Listo! Pagaste la campaña con tu saldo a favor.');
            await load();
            return null;
        }
        if (!checkout.ok || !checkout.checkoutUrl) return checkout.error ?? 'No pudimos abrir el pago.';
        window.location.href = checkout.checkoutUrl;
        return null;
    };

    if (loadError) return <div className="container-app panel-page py-4 lg:py-8"><PanelNotice tone="error">{loadError}</PanelNotice></div>;
    if (!overview) {
        return <div className="container-app panel-page flex items-center gap-2 py-8 text-sm text-fg-muted"><IconLoader2 size={16} className="animate-spin" /> Cargando…</div>;
    }

    const campaigns = overview.campaigns;
    const pending = campaigns.filter((item) => item.status === 'pending_payment');
    const hasHistory = campaigns.length > 0 || overview.creditBalanceClp > 0;
    const live = campaigns.filter((item) => LIVE_STATUSES.includes(item.status));
    const rejectedRecent = campaigns.filter((item) => (item.status === 'rejected' || item.status === 'failed') && item.createdAt && Date.now() - new Date(item.createdAt).getTime() < REJECTED_ALERT_MS);
    const past = campaigns.filter((item) => PAST_STATUSES.includes(item.status) && !rejectedRecent.includes(item));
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
    const needsPlan = overview.canAdvertise === false;
    const canCreate = overview.canPromote && !needsPlan;
    const withMeta = channels.includes('meta');
    const withGoogle = channels.includes('google');
    const whereLabel = withMeta && withGoogle ? 'Instagram, Facebook y Google' : withGoogle ? 'Google' : 'Instagram y Facebook';
    const chosen = channels.length > 0;
    const both = withMeta && withGoogle;
    const chooseChannels = (next: AdChannel[]) => {
        setPaymentNotice(false);
        setChannels(next);
        setPreviewChannel(next[0] ?? 'meta');
        setWizardStep(2);
        setDaily((current) => Math.max(current, minDailyFor(next)));
    };
    const googleTitle = googlePreview?.headlines.slice(0, 3).join(' · ')
        ?? [overview.profile.profession?.replace(/\/(as|os|a|o)(?![a-záéíóúñ])/gi, ''), name].filter(Boolean).join(' · ');
    const serviceName = overview.services.find((item) => item.id === serviceId)?.name ?? null;
    const audienceSummary = [
        audienceMode === 'local' ? `Cerca de ${city.trim() || 'tu comuna'}, hasta ${radiusKm} km` : 'Todo Chile',
        withMeta ? `${ageMin} a ${ageMax === 65 ? '65+' : ageMax} años` : null,
    ].filter(Boolean).join(' · ');
    const showGooglePreview = withGoogle && (!withMeta || previewChannel === 'google');
    const dailyMin = minDailyFor(channels);
    const cancelCreating = () => { setCreating(false); setPaymentNotice(false); };
    const card = { borderColor: 'var(--border)', background: 'var(--surface)' };

    const preview = (
        <div className="order-first mx-auto flex min-w-0 max-w-md flex-[1_1_300px] flex-col gap-3">
            {both ? (
                <div className="flex rounded-xl p-1 text-xs bg-bg-subtle">
                    {(['meta', 'google'] as const).map((channel) => (
                        <button
                            key={channel}
                            type="button"
                            onClick={() => setPreviewChannel(channel)}
                            className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 font-medium ${previewChannel === channel ? 'bg-surface text-fg' : 'text-fg-muted'}`}
                        >
                            <ChannelIcons channels={[channel]} size={14} /> {CHANNEL_NAME[channel]}
                        </button>
                    ))}
                </div>
            ) : null}
            {showGooglePreview ? (
                <>
                    <div className="flex flex-col gap-1 rounded-2xl border px-4 py-3 bg-[#ffffff] border-[#dadce0] text-[#4d5156]">
                        <p className="text-xs"><strong className="text-[#202124]">Patrocinado</strong> · simpleagenda.app/{overview.profile.slug}</p>
                        <p className="text-base font-medium text-[#1a0dab]">{googleTitle}</p>
                        <p className="text-sm">{googlePreview?.descriptions.slice(0, 2).join(' ') ?? primaryText}</p>
                    </div>
                    {googlePreview?.keywords.length ? (
                        <div className="flex flex-col gap-2">
                            <p className="text-xs text-fg-muted">Apareces cuando alguien busca, por ejemplo:</p>
                            <div className="flex flex-wrap gap-1.5">
                                {googlePreview.keywords.slice(0, 6).map((keyword) => (
                                    <span key={keyword} className="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs bg-bg-subtle text-fg"><IconSearch size={11} /> {keyword}</span>
                                ))}
                            </div>
                        </div>
                    ) : null}
                </>
            ) : (
                <>
                    {creativeMode === 'reel' ? (() => {
                        const trimmedUrl = instagramReelUrl.trim();
                        const match = trimmedUrl.match(/instagram\.com\/(reel|p)\/([A-Za-z0-9_-]+)/i);
                        const isReel = match?.[1]?.toLowerCase() === 'reel';
                        const embedUrl = match ? `https://www.instagram.com/${match[1].toLowerCase()}/${match[2]}/embed` : null;
                        const badgeLabel = isReel ? 'Reel de Instagram' : 'Publicación / Carrusel de Instagram';
                        return (
                        <div className="mx-auto flex w-full max-w-[320px] flex-col gap-2">
                            {embedUrl ? (
                                <div className="overflow-hidden rounded-2xl border border-border bg-white shadow-md">
                                    <iframe
                                        src={embedUrl}
                                        title={badgeLabel}
                                        className="h-[460px] w-full border-0"
                                        loading="lazy"
                                        allow="encrypted-media"
                                    />
                                </div>
                            ) : (
                                <div className="overflow-hidden rounded-2xl border border-border bg-black text-white shadow-md">
                                    <div className="relative flex aspect-[9/16] flex-col justify-between p-4" style={{ background: 'linear-gradient(160deg, #1f2937 0%, #0f172a 60%, #020617 100%)' }}>
                                        <span className="inline-flex w-fit items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold backdrop-blur">
                                            <IconBrandInstagram size={13} /> {badgeLabel}
                                        </span>
                                        <div className="my-auto flex flex-col items-center gap-2 text-center">
                                            <span className="flex size-12 items-center justify-center rounded-full bg-white/15">
                                                <IconPhoto size={22} />
                                            </span>
                                            <p className="text-sm font-semibold">{name}</p>
                                            <p className="text-xs text-white/70">Pega el enlace de tu publicación, Reel o carrusel para ver la vista previa aquí.</p>
                                        </div>
                                        <p className="text-[10px] text-white/70">
                                            Se promocionará tu contenido publicado conservando likes y comentarios.
                                        </p>
                                    </div>
                                </div>
                            )}
                            {embedUrl && (
                                <a
                                    href={trimmedUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-center text-xs font-medium text-fg-muted hover:underline"
                                >
                                    Abrir en Instagram
                                </a>
                            )}
                        </div>
                        );
                    })() : (
                        <>
                            <AdPreview name={name} imageUrl={imageUrl} headline={headline} primaryText={previewText} format={previewFormat} />
                            <div className="flex justify-center">
                                <div className="flex rounded-lg p-0.5 text-xs bg-bg-subtle">
                                    {(['feed', 'story'] as const).map((format) => (
                                        <button
                                            key={format}
                                            type="button"
                                    onClick={() => setPreviewFormat(format)}
                                    className={`rounded-md px-3 py-1 font-medium ${previewFormat === format ? 'bg-surface text-fg' : 'text-fg-muted'}`}
                                >
                                    {format === 'feed' ? 'Publicación' : 'Historia'}
                                </button>
                            ))}
                        </div>
                    </div>
                        </>
                    )}
                </>
            )}
        </div>
    );

    const wizard = (
        <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between gap-3">
                    <p className="text-lg font-semibold text-fg">Nueva campaña</p>
                    <PanelButton size="sm" variant="ghost" disabled={paying} onClick={cancelCreating}><IconX size={14} /> Cancelar</PanelButton>
                </div>
                <Stepper step={wizardStep} onBack={setWizardStep} />
            </div>

            {wizardStep === 1 ? (
                <div className="flex flex-col gap-3">
                    <StepHeading title="Elige dónde mostrar tu anuncio" hint="Puedes cambiarlo cuando repitas la campaña." />
                    <ChannelCards
                        name={name}
                        slug={overview.profile.slug}
                        imageUrl={overview.profile.imageUrl}
                        profession={overview.profile.profession ?? null}
                        city={overview.profile.city ?? null}
                        selected={channels}
                        action="Elegir"
                        onPick={chooseChannels}
                    />
                </div>
            ) : null}

            {wizardStep === 2 ? <StepHeading title="El anuncio lo escribimos por ti" hint="Revísalo. Solo edítalo si quieres cambiar algo." /> : null}
            {wizardStep === 2 ? (
                <div className="flex flex-wrap items-start gap-6">
                    <div className="flex min-w-0 flex-[999_1_380px] flex-col gap-4">
                        <section className="flex flex-col gap-4 rounded-2xl border p-4 sm:p-5 border-border bg-surface">
                            {overview.services.length > 0 ? (
                                <PanelField label="¿A dónde llegan las personas?" hint="El botón «Reservar» del anuncio llevará a este destino.">
                                    <PanelSelect value={serviceId} aria-label="Destino del anuncio" onChange={(event) => { setServiceId(event.target.value); void suggest(event.target.value); }}>
                                        <option value="">A mi página completa</option>
                                        {overview.services.map((item) => <option key={item.id} value={item.id}>Al servicio: {item.name}</option>)}
                                    </PanelSelect>
                                </PanelField>
                            ) : null}
                            {withMeta ? (
                                <div className="flex flex-col gap-2.5 border-t border-(--border) pt-4">
                                    <p className="text-xs font-semibold text-fg">¿Qué mostramos en el anuncio?</p>
                                    <div className="flex flex-wrap gap-2">
                                        {([
                                            { id: 'page', label: 'Imagen automática' },
                                            { id: 'reel', label: 'Post, Reel o Carrusel de Instagram' },
                                        ] as const).map((opt) => {
                                            const active = creativeMode === opt.id;
                                            return (
                                                <button
                                                    key={opt.id}
                                                    type="button"
                                                    aria-pressed={active}
                                                    onClick={() => setCreativeMode(opt.id)}
                                                    className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors"
                                                    style={{
                                                        borderColor: active ? 'var(--accent)' : 'var(--border)',
                                                        background: active ? 'var(--accent-soft)' : 'var(--surface)',
                                                        color: active ? 'var(--accent-ink)' : 'var(--fg-secondary)',
                                                    }}
                                                >
                                                    {opt.id === 'reel' ? <IconBrandInstagram size={13} /> : <IconPhoto size={13} />}
                                                    {opt.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    {creativeMode === 'reel' ? (
                                        <PanelField label="Enlace de tu publicación, Reel o carrusel" hint="Pega un enlace /p/... o /reel/... de tu Instagram.">
                                            <input
                                                className="form-input"
                                                type="url"
                                                value={instagramReelUrl}
                                                onChange={(event) => setInstagramReelUrl(event.target.value)}
                                                placeholder="https://www.instagram.com/reel/... o /p/..."
                                            />
                                            <p className="mt-1.5 text-[11px] text-fg-muted">
                                                Requiere cuenta <strong>Business/Creator</strong> con permisos de anuncios en Meta.
                                            </p>
                                        </PanelField>
                                    ) : null}
                                </div>
                            ) : null}
                            <div className="flex flex-col gap-3 border-t border-(--border) pt-4">
                            <SectionTitle
                                title="El anuncio"
                                hint={suggesting ? <span className="flex items-center gap-1.5"><IconLoader2 size={12} className="animate-spin" /> Escribiendo tu anuncio…</span> : 'Escrito con tu página y tus servicios.'}
                                action={(
                                    <div className="flex shrink-0 gap-1">
                                        <PanelButton size="sm" variant="ghost" disabled={suggesting} onClick={() => void suggest()}><IconSparkles size={14} /> Otro</PanelButton>
                                        <PanelButton size="sm" variant="secondary" onClick={() => setAdvanced(!advanced)}>{advanced ? <><IconCheck size={14} /> Listo</> : <><IconPencil size={14} /> Editar</>}</PanelButton>
                                    </div>
                                )}
                            />
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[11px] font-medium text-fg-muted">Ángulo rápido:</span>
                                {([
                                    {
                                        label: 'Primera sesión',
                                        headline: serviceName ? `Agenda tu primera ${serviceName}` : 'Agenda tu primera sesión',
                                        text: `¿Buscas ${serviceName ? serviceName.toLowerCase() : 'atención profesional'} con ${name}? Reserva tu primera hora online en menos de un minuto, sin llamadas ni esperas.`,
                                    },
                                    {
                                        label: 'Horas esta semana',
                                        headline: 'Horas disponibles esta semana',
                                        text: `Ya abrimos nuevos cupos esta semana con ${name}${city.trim() ? ` en ${city.trim()}` : ''}. Elige tu día y horario directo en nuestra agenda online.`,
                                    },
                                    {
                                        label: 'Servicio destacado',
                                        headline: serviceName ? serviceName.slice(0, 40) : `${name}`.slice(0, 40),
                                        text: `Conoce ${serviceName ? serviceName : `los servicios de ${name}`} y agenda tu cita online de forma rápida y segura. Atención personalizada.`,
                                    },
                                ] as const).map((preset) => (
                                    <button
                                        key={preset.label}
                                        type="button"
                                        onClick={() => {
                                            setHeadline(preset.headline.slice(0, 40));
                                            setPrimaryText(preset.text.slice(0, 300));
                                        }}
                                        className="rounded-full border border-border bg-bg-subtle px-2.5 py-1 text-[11px] font-medium text-fg-secondary transition-colors hover:border-(--accent) hover:text-fg"
                                    >
                                        {preset.label}
                                    </button>
                                ))}
                            </div>
                            {advanced ? (
                                <div className="flex flex-col gap-3">
                                    <PanelField label="Texto" hint={`${primaryText.length}/300`}>
                                        <textarea className="form-input min-h-28" value={primaryText} maxLength={300} onChange={(event) => setPrimaryText(event.target.value)} />
                                    </PanelField>
                                    {withMeta ? (
                                        <>
                                            <PanelField label="Título" hint={`${headline.length}/40`}>
                                                <input className="form-input" value={headline} maxLength={40} onChange={(event) => setHeadline(event.target.value)} />
                                            </PanelField>
                                            <PanelField label="Imagen" hint={customImageUrl ? 'Imagen propia, recortada en cuadrado' : 'Usamos la portada de tu página'}>
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <input ref={imageInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => { void pickImage(event.target.files?.[0]); event.target.value = ''; }} />
                                                    <PanelButton size="sm" variant="secondary" disabled={uploadingImage} onClick={() => imageInputRef.current?.click()}>
                                                        {uploadingImage ? <IconLoader2 size={14} className="animate-spin" /> : <IconPhoto size={14} />} {customImageUrl ? 'Cambiar imagen' : 'Subir otra imagen'}
                                                    </PanelButton>
                                                    {customImageUrl ? <PanelButton size="sm" variant="ghost" onClick={() => setCustomImageUrl(null)}>Usar mi portada</PanelButton> : null}
                                                </div>
                                            </PanelField>
                                        </>
                                    ) : null}
                                    <PanelField label="Oferta (opcional)" hint="Un cupón solo para quienes reservan desde el anuncio.">
                                        <PanelSelect value={String(offerPercent)} aria-label="Oferta" onChange={(event) => setOfferPercent(Number(event.target.value))}>
                                            <option value="0">Sin oferta</option>
                                            {overview.pricing.offerOptions.map((value) => <option key={value} value={value}>{value}% de descuento</option>)}
                                        </PanelSelect>
                                    </PanelField>
                                    {withMeta ? <p className="text-xs text-fg-muted">Meta no permite hablar de la salud de quien lee ni prometer resultados.</p> : null}
                                </div>
                            ) : null}
                        </section>

                        <section className="flex flex-col gap-3 rounded-2xl border p-4 sm:p-5 border-border bg-surface">
                            <SectionTitle
                                title="¿A quién se lo mostramos?"
                                hint={audienceSummary}
                                action={<PanelButton size="sm" variant="secondary" onClick={() => setAudienceOpen(!audienceOpen)}>{audienceOpen ? <><IconCheck size={14} /> Listo</> : 'Cambiar'}</PanelButton>}
                            />
                            {withMeta && overview.profile.adInterests ? (
                                <p className="text-sm text-fg-muted">
                                    Según tu rubro ({overview.profile.adInterests.label.toLowerCase()}), se lo mostramos a personas interesadas en {overview.profile.adInterests.interests.map((item) => item.name.toLowerCase()).join(', ')}.
                                </p>
                            ) : null}
                            {audienceOpen ? (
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
                                    {withMeta ? (
                                        <PanelField label="Edades">
                                            <div className="flex items-center gap-2">
                                                <PanelSelect value={String(ageMin)} aria-label="Edad mínima" onChange={(event) => { const next = Number(event.target.value); setAgeMin(next); if (ageMax < next) setAgeMax(next); }}>
                                                    {AGE_OPTIONS.map((value) => <option key={value} value={value}>{value}</option>)}
                                                </PanelSelect>
                                                <span className="text-sm text-fg-muted">a</span>
                                                <PanelSelect value={String(ageMax)} aria-label="Edad máxima" onChange={(event) => setAgeMax(Number(event.target.value))}>
                                                    {AGE_OPTIONS.filter((value) => value >= ageMin).map((value) => <option key={value} value={value}>{value === 65 ? '65 o más' : value}</option>)}
                                                </PanelSelect>
                                            </div>
                                        </PanelField>
                                    ) : null}
                                </div>
                            ) : null}
                        </section>

                        <div className="flex justify-between gap-2">
                            <PanelButton variant="ghost" onClick={() => setWizardStep(1)}><IconArrowLeft size={16} /> Atrás</PanelButton>
                            <PanelButton variant="primary" disabled={!ready} onClick={() => { setWizardStep(3); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Continuar <IconArrowRight size={16} /></PanelButton>
                        </div>
                    </div>
                    {preview}
                </div>
            ) : null}

            {wizardStep === 3 ? (
                <div className="flex flex-wrap items-start gap-6">
                    <div className="flex min-w-0 flex-[999_1_380px] flex-col gap-4">
                        <StepHeading title="Tú decides cuánto invertir" hint="Pago único. Lo que no se gaste queda como saldo a favor." />
                        <div className="flex flex-col gap-6 rounded-2xl border p-5 border-border bg-surface">
                            <RangeField
                                big
                                label="Al día"
                                value={daily}
                                display={fmtCLP(daily)}
                                min={dailyMin}
                                max={MAX_DAILY}
                                step={DAILY_STEP}
                                minLabel={fmtCLP(dailyMin)}
                                maxLabel={fmtCLP(MAX_DAILY)}
                                onChange={setDaily}
                            />
                            <RangeField
                                label="Durante"
                                value={days}
                                display={`${days} días`}
                                min={MIN_DAYS}
                                max={MAX_DAYS}
                                step={1}
                                minLabel={`${MIN_DAYS} días`}
                                maxLabel={`${MAX_DAYS} días`}
                                onChange={setDays}
                            />
                            <div className="flex items-baseline justify-between gap-3 border-t pt-4 border-border">
                                <span className="text-sm text-fg-muted">Inversión en anuncios</span>
                                <span className="text-base font-semibold tabular-nums text-fg">{fmtCLP(daily * days)}</span>
                            </div>
                        </div>
                        <p className="text-xs text-fg-muted">Puedes empezar con poco y repetir la campaña cuando veas resultados.</p>
                        {both ? <p className="text-xs text-fg-muted">Se reparte en partes iguales: {fmtCLP(Math.floor(daily / 2))} al día en Instagram y Facebook y {fmtCLP(daily - Math.floor(daily / 2))} en Google.</p> : null}
                        {withMeta && !withGoogle && (estimating || estimate) ? (
                            <div className="rounded-2xl px-4 py-3 text-sm bg-bg-subtle text-fg">
                                {estimating && !estimate ? (
                                    <span className="flex items-center gap-2 text-fg-muted"><IconLoader2 size={14} className="animate-spin" /> Calculando alcance…</span>
                                ) : estimate?.dailyReach ? (
                                    <p>Lo verían unas <strong>{compact(estimate.dailyReach)} personas al día</strong>{estimate.dailyClicks ? <> y unas <strong>{compact(estimate.dailyClicks)} visitarían tu página</strong></> : null}. <span className="text-fg-muted">Estimación de Meta.</span></p>
                                ) : null}
                            </div>
                        ) : null}
                        <div>
                            <PanelButton variant="ghost" disabled={paying} onClick={() => setWizardStep(2)}><IconArrowLeft size={16} /> Atrás</PanelButton>
                        </div>
                    </div>

                    <aside className="flex min-w-0 max-w-md flex-[1_1_300px] flex-col gap-4 rounded-2xl border p-5 lg:sticky lg:top-4 border-border bg-surface">
                        <p className="text-base font-semibold text-fg">Resumen</p>
                        <dl className="flex flex-col gap-2 text-sm">
                            {[
                                ['Dónde', whereLabel],
                                ['Promociona', serviceName ?? 'Tu página completa'],
                                ['Público', audienceSummary],
                                ['Duración', `${days} días · ${fmtCLP(daily)} al día`],
                            ].map(([label, value]) => (
                                <div key={label} className="flex justify-between gap-3">
                                    <dt className="text-fg-muted">{label}</dt>
                                    <dd className="text-right text-fg">{value}</dd>
                                </div>
                            ))}
                        </dl>
                        <div className="flex flex-col gap-1.5 border-t pt-3 text-sm border-border text-fg">
                            <div className="flex justify-between"><span>Anuncios</span><span className="tabular-nums">{fmtCLP(quote.ads)}</span></div>
                            <div className="flex justify-between text-fg-muted"><span>Tarifa de servicio ({feePercent} %)</span><span className="tabular-nums">{fmtCLP(quote.total - quote.ads)}</span></div>
                            {quote.credit > 0 ? <div className="flex justify-between text-(--color-success,#16a34a)"><span>Saldo a favor</span><span className="tabular-nums">−{fmtCLP(quote.credit)}</span></div> : null}
                            <div className="mt-1 flex items-baseline justify-between border-t pt-2 border-border">
                                <span className="font-semibold">Total</span>
                                <span className="text-2xl font-semibold tabular-nums">{fmtCLP(quote.due)}</span>
                            </div>
                            <p className="text-right text-xs text-fg-muted">IVA incluido</p>
                        </div>
                        <PanelButton variant="primary" disabled={!ready || paying} loading={paying} onClick={() => void pay()}>
                            {quote.due > 0 ? `Pagar ${fmtCLP(quote.due)}` : 'Publicar con mi saldo'}
                        </PanelButton>
                        {paymentNotice ? (
                            <PanelNotice tone="warning">Tu anuncio está listo. Los pagos para {whereLabel} se activan cuando terminemos de conectar la cuenta; todavía no se hace ningún cobro.</PanelNotice>
                        ) : null}
                        <p className="text-xs text-fg-muted">
                            Pagas con Mercado Pago. Factura Artestudio SpA (RUT 77.780.123-6).
                            {!overview.pricing.paidPlan ? <> Con <Link href="/panel/mi-cuenta/suscripcion" className="underline">Pro o Negocios</Link> la tarifa baja a {overview.pricing.paidPlanFeePercent} %.</> : null}
                        </p>
                    </aside>
                </div>
            ) : null}
        </div>
    );

    return (
        <div className="container-app panel-page flex flex-col gap-5 py-4 lg:py-8">
            {!creating ? (
                <PanelPageHeader
                    title="Publicidad"
                    description={`Creamos y gestionamos tus anuncios para traerte más ${vocab.clients}.`}
                    actions={canCreate && hasHistory ? <PanelButton variant="primary" className="whitespace-nowrap" onClick={() => startCreating()}><IconPlus size={16} /> Nueva campaña</PanelButton> : null}
                />
            ) : null}

            {message ? <PanelNotice tone="success">{message}</PanelNotice> : null}
            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            {needsPlan ? (
                <PanelNotice tone="warning">La publicidad está disponible en los planes Pro y Negocios. <Link href="/panel/configuracion/plan" className="underline">Ver planes</Link></PanelNotice>
            ) : !overview.canPromote ? (
                <PanelNotice tone="warning">Para promocionarte, primero publica tu página en <Link href="/panel/mi-pagina" className="underline">Mi página</Link>.</PanelNotice>
            ) : null}
            {hasHistory && !creating ? (
                <div role="tablist" className="flex gap-6 border-b border-border">
                    {([['campaigns', 'Campañas'], ['billing', 'Saldo y pagos']] as const).map(([id, label]) => (
                        <button
                            key={id}
                            type="button"
                            role="tab"
                            aria-selected={tab === id}
                            onClick={() => setTab(id)}
                            className={`-mb-px flex items-center gap-2 border-b-2 pb-2.5 text-sm font-semibold ${tab === id ? 'border-fg text-fg' : 'border-transparent text-fg-muted'}`}
                        >
                            {label}
                            {id === 'billing' && overview.creditBalanceClp > 0 ? (
                                <span className="rounded-full px-2 py-0.5 text-xs tabular-nums bg-bg-subtle text-(--color-success,#16a34a)">{fmtCLP(overview.creditBalanceClp)}</span>
                            ) : null}
                        </button>
                    ))}
                </div>
            ) : null}

            {creating ? wizard : hasHistory && tab === 'billing' ? (
                <BillingPanel onNewCampaign={canCreate ? () => startCreating() : null} />
            ) : campaigns.length > 0 ? (
                <>
                    {totals.bookings > 0 || totals.clicks > 0 ? (
                        <section className="flex flex-col gap-1">
                            <h2 className="text-2xl font-semibold tracking-tight text-fg sm:text-3xl">
                                {totals.bookings > 0
                                    ? `Tus anuncios te trajeron ${totals.bookings} ${totals.bookings === 1 ? 'reserva' : 'reservas'}`
                                    : `Tus anuncios llevaron ${compact(totals.clicks)} visitas a tu página`}
                            </h2>
                            <p className="text-sm text-fg-muted">
                                {totals.bookings > 0
                                    ? [totals.booked > 0 ? `${fmtCLP(totals.booked)} en reservas` : null, `invertiste ${fmtCLP(totals.spend)}`, `cada reserva te costó ${costPerBooking(totals.spend, totals.bookings)}`].filter(Boolean).join(' · ')
                                    : `Invertiste ${fmtCLP(totals.spend)}. Las reservas suelen tomar unos días.`}
                            </p>
                        </section>
                    ) : null}
                    {pending.length > 0 || rejectedRecent.length > 0 ? (
                        <div className="flex flex-col gap-2">
                            {pending.map((campaign) => <PendingCard key={campaign.id} campaign={campaign} onChanged={() => void load()} onPay={payPending} />)}
                            {rejectedRecent.map((campaign) => <RejectedCard key={campaign.id} campaign={campaign} onRepeat={repeatCampaign} />)}
                        </div>
                    ) : null}
                    {live.length > 0 ? (
                        <section className="flex flex-col gap-3">
                            <h3 className="text-sm font-semibold text-fg">En curso</h3>
                            {live.map((campaign) => (
                                <CampaignCard key={campaign.id} campaign={campaign} fallbackImage={overview.profile.imageUrl} clientsWord={vocab.clients} onChanged={() => void load()} onRepeat={repeatCampaign} />
                            ))}
                        </section>
                    ) : null}
                    {past.length > 0 ? (
                        <section className="flex flex-col gap-3">
                            <h3 className="text-sm font-semibold text-fg">Anteriores</h3>
                            <ul className="divide-y divide-(--border) rounded-2xl border border-border bg-surface">
                                {past.map((campaign) => <HistoryRow key={campaign.id} campaign={campaign} fallbackImage={overview.profile.imageUrl} onRepeat={repeatCampaign} />)}
                            </ul>
                        </section>
                    ) : null}
                </>
            ) : (
                <div className="flex flex-col gap-4">
                    <section className="flex flex-col items-center gap-6 rounded-3xl border px-5 py-10 text-center sm:py-14 border-border bg-surface">
                        <div className="flex max-w-xl flex-col gap-3">
                            <h2 className="text-3xl font-semibold tracking-tight text-fg sm:text-4xl">¿Te gustaría que tu agenda se llene sola?</h2>
                            <p className="text-base text-fg-muted">Promociona tu página o un servicio específico en Instagram, Facebook o Google y tus {vocab.clients} reservan directo contigo.</p>
                        </div>
                        {needsPlan ? (
                            <Link href="/panel/configuracion/plan"><PanelButton variant="primary">Activar Pro para anunciar <IconArrowRight size={16} /></PanelButton></Link>
                        ) : (
                            <PanelButton variant="primary" disabled={!canCreate} onClick={() => startCreating()}>Crear mi anuncio <IconArrowRight size={16} /></PanelButton>
                        )}
                        <ol className="grid w-full max-w-2xl grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-2 text-left">
                            {['Eliges dónde mostrarlo', 'Lo escribimos por ti', 'Decides cuánto invertir'].map((step, index) => (
                                <li key={step} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium bg-bg-subtle text-fg">
                                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-fg text-xs font-semibold text-(--bg)">{index + 1}</span>
                                    {step}
                                </li>
                            ))}
                        </ol>
                        <p className="text-xs text-fg-muted">Desde {fmtCLP(pricing?.minDailyClp ?? 3000)} al día · Pago único con Mercado Pago · Sin permanencia · Si no se aprueba, te queda el saldo a favor</p>
                        <p className="text-[11px] text-fg-muted">Tras pagar, Meta o Google revisan tu anuncio (generalmente 24–48 h) antes de empezar a mostrarse.</p>
                    </section>
                    <details className="group text-center text-sm">
                        <summary className="cursor-pointer list-none text-xs text-fg-muted underline">Ver ejemplo de resultados</summary>
                        <div className="mt-3 text-left"><ExampleResults /></div>
                    </details>
                </div>
            )}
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
