'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { IconDeviceMobile, IconShare2, IconX } from '@tabler/icons-react';

/**
 * Invitar a instalar el panel como app en el celular o el computador.
 * - Chrome, Edge y Android: usa el aviso nativo de instalación.
 * - iPhone y iPad (Safari): no hay aviso nativo; se explica cómo agregarla a inicio.
 * Si ya está instalada o la persona dijo «Ahora no», no se muestra por un tiempo.
 */

type InstallPromptEvent = Event & {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

type InstallState = {
    /** 'prompt': hay aviso nativo; 'ios': hay que explicar los pasos; null: no se ofrece. */
    mode: 'prompt' | 'ios' | null;
    install: () => Promise<boolean>;
};

const PanelInstallContext = createContext<InstallState>({ mode: null, install: async () => false });

function isStandalone(): boolean {
    if (typeof window === 'undefined') return false;
    return window.matchMedia?.('(display-mode: standalone)').matches
        || (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function isIosSafari(): boolean {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    // Chrome, Firefox y otras apps en iOS no permiten agregar a inicio de la misma forma.
    return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
}

/** Va en el layout del panel: el aviso nativo llega una sola vez, apenas carga la página. */
export function PanelInstallAppProvider({ children }: { children: ReactNode }) {
    const [deferred, setDeferred] = useState<InstallPromptEvent | null>(null);
    const [ios, setIos] = useState(false);
    const [installed, setInstalled] = useState(false);

    useEffect(() => {
        if (isStandalone()) {
            setInstalled(true);
            return;
        }
        setIos(isIosSafari());
        const onPrompt = (event: Event) => {
            event.preventDefault();
            setDeferred(event as InstallPromptEvent);
        };
        const onInstalled = () => {
            setInstalled(true);
            setDeferred(null);
        };
        window.addEventListener('beforeinstallprompt', onPrompt);
        window.addEventListener('appinstalled', onInstalled);
        return () => {
            window.removeEventListener('beforeinstallprompt', onPrompt);
            window.removeEventListener('appinstalled', onInstalled);
        };
    }, []);

    const install = useCallback(async () => {
        if (!deferred) return false;
        await deferred.prompt();
        const choice = await deferred.userChoice.catch(() => ({ outcome: 'dismissed' as const }));
        setDeferred(null);
        if (choice.outcome === 'accepted') setInstalled(true);
        return choice.outcome === 'accepted';
    }, [deferred]);

    const value = useMemo<InstallState>(() => ({
        mode: installed ? null : deferred ? 'prompt' : ios ? 'ios' : null,
        install,
    }), [installed, deferred, ios, install]);

    return <PanelInstallContext.Provider value={value}>{children}</PanelInstallContext.Provider>;
}

const SNOOZE_DAYS = 30;

/** Tarjeta corta para Inicio. No muestra nada si no se puede instalar o ya se descartó. */
export function PanelInstallAppCard({ appName, storageKey, className }: { appName: string; storageKey: string; className?: string }) {
    const { mode, install } = useContext(PanelInstallContext);
    const [snoozed, setSnoozed] = useState(true);
    const [showIosSteps, setShowIosSteps] = useState(false);

    useEffect(() => {
        try {
            const until = Number(window.localStorage.getItem(storageKey) ?? 0);
            setSnoozed(until > Date.now());
        } catch {
            setSnoozed(false);
        }
    }, [storageKey]);

    if (!mode || snoozed) return null;

    const dismiss = () => {
        setSnoozed(true);
        try {
            window.localStorage.setItem(storageKey, String(Date.now() + SNOOZE_DAYS * 86_400_000));
        } catch {
            // Sin almacenamiento local: solo se oculta por ahora.
        }
    };

    return (
        <section
            className={`relative flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3 ${className ?? ''}`.trim()}
            style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
            aria-label={`Instalar ${appName}`}
        >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl" style={{ background: 'var(--accent-soft)', color: 'var(--accent-ink)' }}>
                <IconDeviceMobile size={18} aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold" style={{ color: 'var(--fg)' }}>Ten {appName} a un toque</p>
                {showIosSteps ? (
                    <p className="text-xs" style={{ color: 'var(--fg-secondary)' }}>
                        En Safari toca <IconShare2 size={13} className="inline -mt-0.5" aria-label="Compartir" /> <strong>Compartir</strong> y luego <strong>Agregar a inicio</strong>.
                    </p>
                ) : (
                    <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Instálala como app: se abre directo en tu panel y recibes los avisos.</p>
                )}
            </div>
            {!showIosSteps ? (
                <button
                    type="button"
                    onClick={() => {
                        if (mode === 'ios') setShowIosSteps(true);
                        else void install().then((accepted) => { if (!accepted) dismiss(); });
                    }}
                    className="inline-flex min-h-9 shrink-0 items-center rounded-lg px-3 text-xs font-semibold"
                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                >
                    {mode === 'ios' ? 'Ver cómo' : 'Instalar'}
                </button>
            ) : null}
            <button
                type="button"
                onClick={dismiss}
                className="shrink-0 rounded-full p-1 opacity-60 hover:opacity-100"
                style={{ color: 'var(--fg-muted)' }}
                aria-label="Ahora no"
                title="Ahora no"
            >
                <IconX size={14} aria-hidden />
            </button>
        </section>
    );
}
