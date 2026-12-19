'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
    IconAlertTriangle,
    IconBolt,
    IconCamera,
    IconCameraOff,
    IconCameraRotate,
    IconCheck,
    IconPlus,
    IconQrcode,
    IconSearch,
    IconVolume,
    IconVolumeOff,
    IconWifiOff,
    IconX,
} from '@tabler/icons-react';
import type { TicketAccessOverviewResponse, TicketAttendeeView, TicketCheckinView, TicketEventView } from '@simple/types';
import { PanelButton, PanelCard, PanelPageHeader, PanelSelect, useToast } from '@simple/ui/panel';
import {
    createAccessPoint,
    fetchAccessOverview,
    fetchEventAttendees,
    fetchOrganizerEvents,
    submitTicketCheckin,
} from '@/lib/tickets-api';
import { formatShortDate, getOrCreateScannerDeviceId } from '@/lib/format';

type ScanBannerState =
    | { kind: 'result'; view: TicketCheckinView }
    | { kind: 'offline'; message: string }
    | null;

function playScanTone(kind: 'admitted' | 'rejected') {
    if (typeof window === 'undefined') return;
    try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        const freqs = kind === 'admitted' ? [880, 1175] : [310, 220];
        freqs.forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = kind === 'admitted' ? 'sine' : 'triangle';
            osc.frequency.setValueAtTime(freq, now + idx * 0.09);
            gain.gain.setValueAtTime(0.14, now + idx * 0.09);
            gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.12);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + idx * 0.09);
            osc.stop(now + idx * 0.09 + 0.13);
        });
        window.setTimeout(() => { void ctx.close().catch(() => {}); }, 400);
    } catch {
        // Audio feedback is best-effort
    }
}

export default function AccessControlScannerPage() {
    return (
        <Suspense fallback={<div className="p-6 text-sm text-(--fg-muted)">Cargando scanner…</div>}>
            <AccessControlScannerInner />
        </Suspense>
    );
}

function AccessControlScannerInner() {
    const { toast } = useToast();
    const searchParams = useSearchParams();
    const initialEventId = searchParams.get('eventId') ?? '';

    const [events, setEvents] = useState<TicketEventView[]>([]);
    const [eventId, setEventId] = useState(initialEventId);
    const [overview, setOverview] = useState<TicketAccessOverviewResponse | null>(null);
    const [accessPointId, setAccessPointId] = useState<string>('');
    const [newDoorName, setNewDoorName] = useState('');

    const [cameraActive, setCameraActive] = useState(false);
    const [cameraError, setCameraError] = useState<string | null>(null);
    const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
    const [torchSupported, setTorchSupported] = useState(false);
    const [torchOn, setTorchOn] = useState(false);
    const [soundEnabled, setSoundEnabled] = useState(true);
    const [manualCode, setManualCode] = useState('');
    const [lookupQuery, setLookupQuery] = useState('');
    const [lookupResults, setLookupResults] = useState<TicketAttendeeView[]>([]);
    const [lookupBusy, setLookupBusy] = useState(false);
    const [validating, setValidating] = useState(false);
    const [banner, setBanner] = useState<ScanBannerState>(null);
    const [isOnline, setIsOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));

    const videoRef = useRef<HTMLVideoElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const lastScannedRef = useRef<{ value: string; at: number } | null>(null);

    useEffect(() => {
        const onOnline = () => setIsOnline(true);
        const onOffline = () => setIsOnline(false);
        window.addEventListener('online', onOnline);
        window.addEventListener('offline', onOffline);
        return () => {
            window.removeEventListener('online', onOnline);
            window.removeEventListener('offline', onOffline);
        };
    }, []);

    useEffect(() => {
        void fetchOrganizerEvents()
            .then((list) => {
                setEvents(list);
                setEventId((curr) => curr || list[0]?.id || '');
            })
            .catch((err) => toast(err instanceof Error ? err.message : 'Error cargando eventos', 'error'));
    }, [toast]);

    const loadOverview = useCallback(async () => {
        if (!eventId) return;
        try {
            const data = await fetchAccessOverview(eventId);
            setOverview(data);
            setAccessPointId((curr) => curr || data.accessPoints[0]?.id || '');
        } catch (err) {
            toast(err instanceof Error ? err.message : 'Error cargando resumen de accesos', 'error');
        }
    }, [eventId, toast]);

    useEffect(() => {
        void loadOverview();
    }, [loadOverview]);

    const stopCamera = useCallback(() => {
        if (streamRef.current) {
            for (const track of streamRef.current.getTracks()) {
                track.stop();
            }
            streamRef.current = null;
        }
        setTorchOn(false);
        setTorchSupported(false);
        setCameraActive(false);
    }, []);

    useEffect(() => () => stopCamera(), [stopCamera]);

    useEffect(() => {
        if (!eventId || lookupQuery.trim().length < 2) {
            setLookupResults([]);
            return;
        }
        const timer = setTimeout(() => {
            setLookupBusy(true);
            void fetchEventAttendees(eventId, { q: lookupQuery.trim(), status: 'pending' })
                .then((res) => setLookupResults(res.attendees.slice(0, 8)))
                .catch(() => setLookupResults([]))
                .finally(() => setLookupBusy(false));
        }, 220);
        return () => clearTimeout(timer);
    }, [eventId, lookupQuery]);

    const validatePayload = useCallback(async (qrPayload: string, source: 'camera' | 'manual' | 'attendee_list') => {
        const trimmed = qrPayload.trim();
        if (!trimmed || !eventId || validating) return;

        // Regla obligatoria v1: nunca autorizar acceso sin conexión real al servidor
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
            setBanner({
                kind: 'offline',
                message: 'SIN CONEXIÓN: No se puede validar el acceso sin conexión al servidor.',
            });
            return;
        }

        setValidating(true);
        try {
            const view = await submitTicketCheckin(eventId, {
                qrPayload: trimmed,
                deviceId: getOrCreateScannerDeviceId(),
                accessPointId: accessPointId || null,
                idempotencyKey: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                scannedAt: new Date().toISOString(),
                source,
            });
            setBanner({ kind: 'result', view });
            if (soundEnabled) {
                playScanTone(view.result === 'admitted' ? 'admitted' : 'rejected');
            }
            if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                navigator.vibrate(view.result === 'admitted' ? [80] : [120, 60, 120]);
            }
            await loadOverview();
            if (source === 'attendee_list') {
                setLookupResults((prev) => prev.filter((item) => item.code !== trimmed));
            }
        } catch {
            setBanner({
                kind: 'offline',
                message: 'SIN CONEXIÓN: No pudimos confirmar el ticket con el servidor.',
            });
        } finally {
            setValidating(false);
        }
    }, [eventId, accessPointId, validating, soundEnabled, loadOverview]);

    async function startCamera(nextFacing: 'environment' | 'user' = facingMode) {
        setCameraError(null);
        stopCamera();
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: { ideal: nextFacing } },
                audio: false,
            });
            streamRef.current = stream;
            const [videoTrack] = stream.getVideoTracks();
            const caps = videoTrack?.getCapabilities?.() as { torch?: boolean } | undefined;
            setTorchSupported(Boolean(caps?.torch));
            setTorchOn(false);
            setCameraActive(true);
            requestAnimationFrame(() => {
                if (videoRef.current) {
                    videoRef.current.srcObject = stream;
                    void videoRef.current.play().catch(() => {});
                }
            });
        } catch {
            setCameraError('No pudimos acceder a la cámara. Verifica los permisos del navegador o usa el ingreso manual.');
            stopCamera();
        }
    }

    async function toggleTorch() {
        const track = streamRef.current?.getVideoTracks()[0];
        if (!track || !torchSupported) return;
        const next = !torchOn;
        try {
            await track.applyConstraints({
                advanced: [{ torch: next } as MediaTrackConstraintSet],
            });
            setTorchOn(next);
        } catch {
            setTorchSupported(false);
        }
    }

    function handleFlipCamera() {
        const next = facingMode === 'environment' ? 'user' : 'environment';
        setFacingMode(next);
        if (cameraActive) {
            void startCamera(next);
        }
    }

    useEffect(() => {
        if (!cameraActive) return;
        let rafId = 0;
        let cancelled = false;

        const scanFrame = () => {
            if (cancelled) return;
            const video = videoRef.current;
            const canvas = canvasRef.current;
            if (video && canvas && video.readyState >= 2 && video.videoWidth > 0) {
                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
                    const decoded = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
                    if (decoded?.data) {
                        const now = Date.now();
                        const prev = lastScannedRef.current;
                        if (!prev || prev.value !== decoded.data || now - prev.at > 2500) {
                            lastScannedRef.current = { value: decoded.data, at: now };
                            void validatePayload(decoded.data, 'camera');
                        }
                    }
                }
            }
            rafId = requestAnimationFrame(scanFrame);
        };

        rafId = requestAnimationFrame(scanFrame);
        return () => {
            cancelled = true;
            cancelAnimationFrame(rafId);
        };
    }, [cameraActive, validatePayload]);

    async function handleAddDoor(e: React.FormEvent) {
        e.preventDefault();
        if (!eventId || !newDoorName.trim()) return;
        try {
            const created = await createAccessPoint(eventId, newDoorName.trim());
            setNewDoorName('');
            setAccessPointId(created.id);
            await loadOverview();
            toast('Puerta creada', 'success');
        } catch (err) {
            toast(err instanceof Error ? err.message : 'Error creando puerta', 'error');
        }
    }

    return (
        <div className="space-y-6">
            <PanelPageHeader
                title="Control de acceso (Scanner PWA)"
                description="Validación atómica en línea: una misma entrada nunca puede ser aceptada en dos dispositivos."
                actions={
                    <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                            isOnline
                                ? 'bg-(--color-success-bg) text-(--color-success-text)'
                                : 'bg-(--color-error-bg) text-(--color-error-text)'
                        }`}
                    >
                        {isOnline ? <IconCheck size={14} /> : <IconWifiOff size={14} />}
                        {isOnline ? 'En línea' : 'Sin conexión'}
                    </span>
                }
            />

            {/* Event & Access Point selector */}
            <div className="grid gap-3 sm:grid-cols-2">
                <PanelCard className="p-4">
                    <label className="mb-1 block text-xs font-semibold text-(--fg-muted)">Evento activo</label>
                    <PanelSelect
                        value={eventId}
                        onChange={(e) => {
                            setEventId(e.target.value);
                            setAccessPointId('');
                            setBanner(null);
                        }}
                    >
                        {events.map((ev) => (
                            <option key={ev.id} value={ev.id}>{ev.title}</option>
                        ))}
                    </PanelSelect>
                </PanelCard>

                <PanelCard className="p-4">
                    <label className="mb-1 block text-xs font-semibold text-(--fg-muted)">Puerta / Punto de acceso</label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                        <div className="min-w-0 flex-1">
                            <PanelSelect
                                value={accessPointId}
                                onChange={(e) => setAccessPointId(e.target.value)}
                            >
                                {overview?.accessPoints.map((ap) => (
                                    <option key={ap.id} value={ap.id}>{ap.name}</option>
                                ))}
                            </PanelSelect>
                        </div>
                        <form onSubmit={handleAddDoor} className="flex gap-1.5">
                            <input
                                type="text"
                                value={newDoorName}
                                onChange={(e) => setNewDoorName(e.target.value)}
                                placeholder="Nueva puerta"
                                className="form-input h-10 w-28 rounded-[10px] border border-(--border) bg-(--bg-subtle) px-2.5 text-xs"
                            />
                            <PanelButton type="submit" variant="secondary" size="sm" aria-label="Agregar puerta">
                                <IconPlus size={15} />
                            </PanelButton>
                        </form>
                    </div>
                </PanelCard>
            </div>

            {/* Live Counters */}
            {overview ? (
                <div className="grid grid-cols-3 gap-3">
                    <PanelCard className="p-4 text-center">
                        <p className="text-xs text-(--fg-muted)">Emitidas</p>
                        <p className="mt-1 text-2xl font-semibold text-(--fg)">{overview.totals.issued}</p>
                    </PanelCard>
                    <PanelCard className="p-4 text-center">
                        <p className="text-xs text-(--fg-muted)">Ingresadas</p>
                        <p className="mt-1 text-2xl font-semibold text-(--accent)">{overview.totals.admitted}</p>
                    </PanelCard>
                    <PanelCard className="p-4 text-center">
                        <p className="text-xs text-(--fg-muted)">Restantes</p>
                        <p className="mt-1 text-2xl font-semibold text-(--fg)">{overview.totals.remaining}</p>
                    </PanelCard>
                </div>
            ) : null}

            {/* Validation visual feedback */}
            {banner ? (
                banner.kind === 'offline' ? (
                    <div className="rounded-2xl border-2 border-neutral-400 bg-neutral-900 p-6 text-white">
                        <div className="flex items-center gap-3">
                            <IconWifiOff size={28} />
                            <div>
                                <p className="text-lg font-bold">SIN CONEXIÓN</p>
                                <p className="text-sm text-neutral-300">{banner.message}</p>
                            </div>
                        </div>
                    </div>
                ) : (
                    <div
                        className={`rounded-2xl border-2 p-6 text-white ${
                            banner.view.result === 'admitted'
                                ? 'border-emerald-400 bg-emerald-700'
                                : banner.view.result === 'already_used'
                                    ? 'border-amber-300 bg-amber-700'
                                    : 'border-rose-400 bg-rose-700'
                        }`}
                    >
                        <div className="flex items-start justify-between gap-4">
                            <div className="flex items-center gap-3">
                                {banner.view.result === 'admitted' ? (
                                    <IconCheck size={32} stroke={2.5} />
                                ) : banner.view.result === 'already_used' ? (
                                    <IconAlertTriangle size={32} />
                                ) : (
                                    <IconX size={32} />
                                )}
                                <div>
                                    <p className="text-xl font-bold tracking-tight">
                                        {banner.view.result === 'admitted'
                                            ? 'ENTRADA VÁLIDA — Acceso autorizado'
                                            : banner.view.result === 'already_used'
                                                ? 'YA UTILIZADA — Acceso rechazado'
                                                : banner.view.result === 'wrong_event'
                                                    ? 'OTRO EVENTO — No corresponde a esta puerta'
                                                    : 'NO VÁLIDA — Entrada inexistente o anulada'}
                                    </p>
                                    {banner.view.ticket ? (
                                        <p className="mt-1 text-sm text-white/90">
                                            {banner.view.ticket.ticketTypeName} · {banner.view.ticket.attendeeName ?? 'Asistente'} ·{' '}
                                            <span className="font-mono">{banner.view.ticket.code}</span>
                                        </p>
                                    ) : null}
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setBanner(null)}
                                className="rounded-lg bg-black/20 p-1.5 text-white hover:bg-black/30"
                            >
                                <IconX size={18} />
                            </button>
                        </div>
                    </div>
                )
            ) : null}

            {/* Camera + Manual Scanner */}
            <div className="grid gap-6 lg:grid-cols-2">
                <PanelCard className="p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-base font-semibold text-(--fg)">Escáner de cámara</h2>
                        <div className="flex flex-wrap items-center gap-1.5">
                            <PanelButton
                                variant="secondary"
                                size="sm"
                                onClick={() => setSoundEnabled((v) => !v)}
                                aria-label={soundEnabled ? 'Silenciar sonidos' : 'Activar sonidos'}
                            >
                                {soundEnabled ? <IconVolume size={15} /> : <IconVolumeOff size={15} />}
                            </PanelButton>
                            {cameraActive ? (
                                <>
                                    <PanelButton variant="secondary" size="sm" onClick={handleFlipCamera} aria-label="Cambiar cámara">
                                        <IconCameraRotate size={15} />
                                    </PanelButton>
                                    {torchSupported ? (
                                        <PanelButton
                                            variant={torchOn ? 'accent' : 'secondary'}
                                            size="sm"
                                            onClick={() => void toggleTorch()}
                                            aria-label="Linterna"
                                        >
                                            <IconBolt size={15} />
                                        </PanelButton>
                                    ) : null}
                                    <PanelButton variant="secondary" size="sm" onClick={stopCamera}>
                                        <IconCameraOff size={15} />
                                        Detener
                                    </PanelButton>
                                </>
                            ) : (
                                <PanelButton variant="accent" size="sm" disabled={!eventId} onClick={() => void startCamera()}>
                                    <IconCamera size={15} />
                                    Activar cámara
                                </PanelButton>
                            )}
                        </div>
                    </div>

                    {cameraError ? (
                        <p className="text-xs text-(--color-error-text)">{cameraError}</p>
                    ) : null}

                    <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-xl border border-(--border) bg-[#111111]">
                        {cameraActive ? (
                            <video ref={videoRef} className="h-full w-full object-cover" playsInline muted />
                        ) : (
                            <div className="text-center text-neutral-400">
                                <IconQrcode size={44} className="mx-auto mb-2 opacity-60" />
                                <p className="text-xs">Presiona &ldquo;Activar cámara&rdquo; para escanear códigos QR</p>
                            </div>
                        )}
                        <canvas ref={canvasRef} className="hidden" />
                    </div>

                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            void validatePayload(manualCode, 'manual');
                            setManualCode('');
                        }}
                        className="flex gap-2"
                    >
                        <input
                            type="text"
                            value={manualCode}
                            onChange={(e) => setManualCode(e.target.value)}
                            placeholder="Ingreso manual: código ST-... o payload QR"
                            className="form-input h-10 flex-1 rounded-[10px] border border-(--border) bg-(--bg-subtle) px-3 text-sm"
                        />
                        <PanelButton type="submit" variant="primary" size="sm" disabled={!manualCode.trim() || validating}>
                            Validar
                        </PanelButton>
                    </form>

                    {/* Quick attendee search fallback in door */}
                    <div className="border-t border-(--border) pt-4 space-y-2.5">
                        <p className="text-xs font-semibold text-(--fg)">
                            Plan B en puerta · Buscar asistente por nombre o correo
                        </p>
                        <div className="relative">
                            <IconSearch size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-(--fg-muted)" />
                            <input
                                type="search"
                                value={lookupQuery}
                                onChange={(e) => setLookupQuery(e.target.value)}
                                placeholder="Escribe al menos 2 letras del nombre o correo…"
                                className="form-input form-input-has-leading-icon h-10 w-full rounded-[10px]"
                            />
                        </div>
                        {lookupBusy ? (
                            <p className="text-xs text-(--fg-muted)">Buscando asistentes pendientes…</p>
                        ) : lookupResults.length > 0 ? (
                            <div className="divide-y divide-(--border) rounded-xl border border-(--border) bg-(--bg-subtle)">
                                {lookupResults.map((att) => (
                                    <div key={att.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                                        <div className="min-w-0">
                                            <p className="truncate font-semibold text-(--fg)">{att.attendeeName ?? 'Asistente'}</p>
                                            <p className="truncate text-[11px] text-(--fg-muted)">
                                                {att.ticketTypeName} · <span className="font-mono">{att.code}</span>
                                            </p>
                                        </div>
                                        <PanelButton
                                            variant="accent"
                                            size="sm"
                                            disabled={validating}
                                            onClick={() => void validatePayload(att.code, 'attendee_list')}
                                        >
                                            <IconCheck size={14} />
                                            Admitir
                                        </PanelButton>
                                    </div>
                                ))}
                            </div>
                        ) : lookupQuery.trim().length >= 2 ? (
                            <p className="text-xs text-(--fg-muted)">No hay entradas pendientes con ese criterio.</p>
                        ) : null}
                    </div>
                </PanelCard>

                {/* Recent scans */}
                <PanelCard className="p-5">
                    <h2 className="mb-3 text-base font-semibold text-(--fg)">Actividad reciente en puerta</h2>
                    {!overview?.recent.length ? (
                        <p className="text-xs text-(--fg-muted)">Todavía no hay validaciones registradas para este evento.</p>
                    ) : (
                        <div className="divide-y divide-(--border)">
                            {overview.recent.map((item) => (
                                <div key={item.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                                    <div>
                                        <p className="font-semibold text-(--fg)">
                                            {item.result === 'admitted'
                                                ? 'Admitida'
                                                : item.result === 'already_used'
                                                    ? 'Ya utilizada'
                                                    : item.result === 'wrong_event'
                                                        ? 'Otro evento'
                                                        : 'No válida'}
                                            {item.code ? ` · ${item.code}` : ''}
                                        </p>
                                        <p className="text-[11px] text-(--fg-muted)">
                                            {item.attendeeName ?? 'Sin identificar'}
                                            {item.ticketTypeName ? ` · ${item.ticketTypeName}` : ''}
                                            {item.accessPointName ? ` · ${item.accessPointName}` : ''}
                                        </p>
                                    </div>
                                    <span className="shrink-0 text-[11px] text-(--fg-muted)">
                                        {formatShortDate(item.receivedAt)}
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </PanelCard>
            </div>
        </div>
    );
}
