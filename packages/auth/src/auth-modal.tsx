'use client';

import { createPortal } from 'react-dom';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IconX } from '@tabler/icons-react';
import { API_BASE } from '@simple/config';
import { BrandIcon, GoogleMark } from '@simple/ui/brand';
import { PanelButton, PanelNotice } from '@simple/ui/panel';
import { AuthField } from './auth-field';
import GoogleLoginButton from './google-login-button';
import { useAuth } from './auth-context';
import { AUTH_PASSWORD_MIN_LENGTH, resolveSafeInternalPath } from './core';
import { PasswordInput } from './password-input';

type Mode = 'login' | 'register' | 'recovery' | 'verify-email';

declare global {
    interface Window {
        grecaptcha?: {
            ready: (callback: () => void) => void;
            execute: (siteKey: string, options: { action: string }) => Promise<string>;
        };
    }
}

type AuthModalProps = {
    allowRegister?: boolean;
    registerIntro?: ReactNode;
    canSubmitRegister?: boolean;
    registerDisabledMessage?: string;
    /** Documentos que se aceptan al crear la cuenta, después de «los». Por defecto, los de la app. */
    registerTerms?: ReactNode;
    /** Edad mínima que se declara al crear la cuenta. */
    registerMinAge?: number;
    /** Reemplaza el texto bajo «Crear tu cuenta». */
    registerSubtitle?: ReactNode;
};

const BTN_CLASS = 'auth-button w-full';

const BUILD_RECAPTCHA_SITE_KEY = (process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY ?? '').trim();
let cachedRuntimeSiteKey: string | null | undefined;
let runtimeSiteKeyPromise: Promise<string | null> | null = null;

async function resolveRecaptchaSiteKey(): Promise<string | null> {
    if (BUILD_RECAPTCHA_SITE_KEY) return BUILD_RECAPTCHA_SITE_KEY;
    if (cachedRuntimeSiteKey !== undefined) return cachedRuntimeSiteKey;
    if (!runtimeSiteKeyPromise) {
        runtimeSiteKeyPromise = fetch(`${API_BASE}/api/auth/captcha-config`, {
            method: 'GET',
            credentials: 'include',
        })
            .then(async (res) => {
                if (!res.ok) return null;
                const data = (await res.json().catch(() => null)) as { ok?: boolean; siteKey?: string | null } | null;
                const key = typeof data?.siteKey === 'string' ? data.siteKey.trim() : '';
                cachedRuntimeSiteKey = key || null;
                return cachedRuntimeSiteKey;
            })
            .catch(() => null)
            .finally(() => {
                runtimeSiteKeyPromise = null;
            });
    }
    return runtimeSiteKeyPromise;
}

function ensureRecaptchaScript(siteKey: string): HTMLScriptElement {
    const existing = document.querySelector<HTMLScriptElement>('script[data-simple-recaptcha="true"]');
    if (existing) {
        const failed = existing.dataset.simpleRecaptchaState === 'error';
        const wrongKey = existing.dataset.simpleRecaptchaKey && existing.dataset.simpleRecaptchaKey !== siteKey;
        if (!failed && !wrongKey) return existing;
        existing.remove();
    }
    const script = document.createElement('script');
    script.src = `https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(siteKey)}`;
    script.async = true;
    script.defer = true;
    script.dataset.simpleRecaptcha = 'true';
    script.dataset.simpleRecaptchaKey = siteKey;
    script.dataset.simpleRecaptchaState = 'loading';
    script.addEventListener('load', () => {
        script.dataset.simpleRecaptchaState = 'loaded';
    }, { once: true });
    script.addEventListener('error', () => {
        script.dataset.simpleRecaptchaState = 'error';
    }, { once: true });
    document.head.appendChild(script);
    return script;
}

function getPanelReturnTo(currentApp?: string | null): string | undefined {
    if (typeof window === 'undefined') return undefined;
    const { pathname, search, hash } = window.location;
    if (pathname === '/panel' || pathname.startsWith('/panel/')) return `${pathname}${search}${hash}`;
    if (currentApp === 'simplepropiedades') return '/panel';
    if (currentApp === 'simplefans') return '/studio';
    if (['simpleagenda', 'simpleautos', 'simpleserenatas'].includes(currentApp ?? '')) return '/panel';
    return undefined;
}

/** Panel de cada app para el ingreso general desde su portada. */
function getAppPanelHome(currentApp?: string | null): string | undefined {
    return ['simpleagenda', 'simpleautos', 'simplepropiedades', 'simpleserenatas'].includes(currentApp ?? '') ? '/panel' : undefined;
}

export function AuthModal({
    allowRegister = true,
    registerIntro,
    canSubmitRegister = true,
    registerDisabledMessage = 'Completa los datos requeridos para crear tu cuenta.',
    registerTerms,
    registerMinAge,
    registerSubtitle,
}: AuthModalProps = {}) {
    const { authOpen, authInitialMode, authOpenOptions, closeAuth, currentApp, login, register, logout } = useAuth();
    const continuation = resolveSafeInternalPath(authOpenOptions?.returnTo, '')
        || (authOpenOptions?.goToPanel ? getAppPanelHome(currentApp) : undefined);
    const contextLabel = authOpenOptions?.contextLabel;
    const [portalElement, setPortalElement] = useState<HTMLDivElement | null>(null);
    const dialogRef = useRef<HTMLDivElement>(null);
    const [mode, setMode] = useState<Mode>('login');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [name, setName] = useState('');
    const [ageConfirmed, setAgeConfirmed] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [registeredEmail, setRegisteredEmail] = useState('');
    const [recoveryCooldown, setRecoveryCooldown] = useState(0);
    const [suggestGoogleLogin, setSuggestGoogleLogin] = useState(false);
    const [recaptchaSiteKey, setRecaptchaSiteKey] = useState<string>(BUILD_RECAPTCHA_SITE_KEY);

    const resetLocalState = () => {
        setMode('login');
        setEmail('');
        setPassword('');
        setName('');
        setAgeConfirmed(false);
        setError('');
        setSuccess('');
        setSubmitting(false);
        setRegisteredEmail('');
        setRecoveryCooldown(0);
        setSuggestGoogleLogin(false);
    };

    const handleClose = () => {
        if (submitting) return;
        resetLocalState();
        closeAuth();
    };

    useEffect(() => {
        const el = document.createElement('div');
        document.body.appendChild(el);
        setPortalElement(el);

        const recaptchaStyle = document.createElement('style');
        recaptchaStyle.dataset.simpleRecaptchaStyle = 'true';
        recaptchaStyle.textContent = '.grecaptcha-badge{visibility:hidden!important;}';
        document.head.appendChild(recaptchaStyle);

        return () => {
            document.body.removeChild(el);
            document.head.removeChild(recaptchaStyle);
            setPortalElement(null);
        };
    }, []);

    useEffect(() => {
        if (!authOpen) return;
        const previouslyFocused = document.activeElement;
        setMode(allowRegister ? authInitialMode : 'login');
        const timeoutId = window.setTimeout(() => {
            dialogRef.current?.focus();
        }, 0);
        return () => {
            window.clearTimeout(timeoutId);
            if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) {
                previouslyFocused.focus({ preventScroll: true });
            }
        };
    }, [allowRegister, authInitialMode, authOpen]);

    useEffect(() => {
        if (!authOpen) return;
        let cancelled = false;
        void resolveRecaptchaSiteKey().then((siteKey) => {
            if (cancelled || !siteKey) return;
            setRecaptchaSiteKey(siteKey);
            ensureRecaptchaScript(siteKey);
        });
        return () => {
            cancelled = true;
        };
    }, [authOpen]);

    useEffect(() => {
        if (!authOpen) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                if (!submitting) handleClose();
                return;
            }
            if (event.key !== 'Tab') return;
            const root = dialogRef.current;
            if (!root) return;
            const focusable = root.querySelectorAll<HTMLElement>(
                'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
            );
            if (focusable.length === 0) return;
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            const active = document.activeElement as HTMLElement | null;
            if ((!active || !root.contains(active) || active === root)) {
                event.preventDefault();
                (event.shiftKey ? last : first).focus();
            } else if (event.shiftKey && active === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && active === last) {
                event.preventDefault();
                first.focus();
            }
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [authOpen, submitting]);

    useEffect(() => {
        if (!recoveryCooldown) return;
        const intervalId = window.setInterval(() => {
            setRecoveryCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
        }, 1000);
        return () => window.clearInterval(intervalId);
    }, [recoveryCooldown]);

    const getCaptchaToken = async () => {
        const siteKey = recaptchaSiteKey || (await resolveRecaptchaSiteKey()) || '';
        if (!siteKey) return null;
        if (siteKey !== recaptchaSiteKey) setRecaptchaSiteKey(siteKey);
        if (!window.grecaptcha) {
            await new Promise<void>((resolve) => {
                const script = ensureRecaptchaScript(siteKey);
                if (window.grecaptcha || script.dataset.simpleRecaptchaState === 'loaded') {
                    resolve();
                    return;
                }
                const timeoutId = window.setTimeout(() => resolve(), 4500);
                const finish = () => {
                    window.clearTimeout(timeoutId);
                    resolve();
                };
                script.addEventListener('load', finish, { once: true });
                script.addEventListener('error', finish, { once: true });
            });
        }
        if (!window.grecaptcha) return null;
        // ready()/execute() pueden no resolver nunca (navegadores in-app de Instagram/WhatsApp,
        // bloqueadores, red lenta): sin este límite el registro queda cargando indefinidamente.
        return new Promise<string | null>((resolve) => {
            const timeoutId = window.setTimeout(() => resolve(null), 8000);
            const done = (token: string | null) => {
                window.clearTimeout(timeoutId);
                resolve(token);
            };
            try {
                window.grecaptcha?.ready(() => {
                    try {
                        window.grecaptcha?.execute(siteKey, { action: 'register' })
                            .then(done)
                            .catch(() => done(null));
                    } catch {
                        done(null);
                    }
                });
            } catch {
                done(null);
            }
        });
    };

    if (!authOpen || !portalElement) return null;

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setSuggestGoogleLogin(false);
        setSubmitting(true);
        const result = await login(email, password);
        setSubmitting(false);
        if (!result.ok || !result.user) {
            if (result.code === 'google_only') {
                setSuggestGoogleLogin(true);
                setPassword('');
                setError('');
                return;
            }
            setError(result.error || 'Correo electrónico o contraseña incorrectos.');
            return;
        }
        if (result.user.status !== 'verified') {
            setRegisteredEmail(result.user.email);
            setSuccess('');
            setMode('verify-email');
        }
        if (result.user.status === 'verified' && continuation) window.location.assign(continuation);
    };

    const handleRegister = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        if (!canSubmitRegister) {
            setError(registerDisabledMessage);
            return;
        }
        if (password.length < AUTH_PASSWORD_MIN_LENGTH) {
            setError(`La contraseña debe tener al menos ${AUTH_PASSWORD_MIN_LENGTH} caracteres.`);
            return;
        }
        if (registerMinAge && !ageConfirmed) {
            setError(`Confirma que tienes ${registerMinAge} años o más.`);
            return;
        }
        setSubmitting(true);
        const returnTo = continuation ?? getPanelReturnTo(currentApp);
        let result: Awaited<ReturnType<typeof register>>;
        try {
            const captchaToken = await getCaptchaToken();
            result = await register({
                name,
                email,
                password,
                // Se aceptan al crear la cuenta, como dice el texto bajo el botón.
                termsAccepted: true,
                captchaToken,
                returnTo,
            });
        } catch {
            result = { ok: false, error: 'No pudimos completar el registro. Inténtalo nuevamente.' };
        } finally {
            setSubmitting(false);
        }
        if (!result.ok || !result.user) {
            setError(result.error || 'No pudimos completar el registro.');
        } else {
            if (result.user.status === 'verified') {
                handleClose();
                if (returnTo) window.location.assign(returnTo);
                return;
            }
            setRegisteredEmail(result.user.email);
            setSuccess('');
            setMode('verify-email');
            setEmail('');
            setPassword('');
            setName('');
            setAgeConfirmed(false);
        }
    };

    const handleRecovery = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setSuccess('');
        setSubmitting(true);
        try {
            const response = await fetch(`${API_BASE}/api/auth/password-reset/request`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, returnTo: continuation }),
            });
            const data = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
            if (!response.ok || !data?.ok) {
                if (response.status === 429) {
                    setError('Demasiados intentos. Espera un momento y vuelve a intentarlo.');
                    return;
                }
                setError(data?.error || 'No pudimos iniciar la recuperación. Inténtalo más tarde.');
                return;
            }
            setSuccess('Si el correo existe, te enviaremos instrucciones para restablecer tu contraseña.');
            setRecoveryCooldown(30);
        } catch {
            setError('No pudimos iniciar la recuperación. Inténtalo más tarde.');
        } finally {
            setSubmitting(false);
        }
    };

    const handleResendVerificationEmail = async () => {
        setError('');
        setSuccess('');
        setSubmitting(true);
        try {
            const response = await fetch(`${API_BASE}/api/auth/email-verification/request`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: registeredEmail, returnTo: continuation ?? getPanelReturnTo(currentApp) }),
            });
            const data = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
            if (!response.ok || !data?.ok) {
                if (response.status === 429) {
                    setError('Demasiados reenvíos. Espera unos minutos e inténtalo de nuevo. Mientras, revisa Spam o Promociones.');
                    return;
                }
                setError(data?.error || 'No pudimos enviar el correo. Inténtalo más tarde.');
                return;
            }
            setSuccess('Te enviamos el correo otra vez. Revisa bandeja de entrada, Spam y Promociones.');
        } catch {
            setError('No pudimos enviar el correo. Inténtalo más tarde.');
        } finally {
            setSubmitting(false);
        }
    };

    // SimpleSerenatas y los sitios con dominio propio usan los documentos generales de Simple.
    const legalOrigin = !currentApp || currentApp === 'simpleserenatas' ? 'https://simpleplataforma.app' : '';
    const terms = registerTerms ?? (
        <>
            <a href={`${legalOrigin}/terminos`} target="_blank" rel="noreferrer" className="auth-link">Términos</a>
            {' '}y la{' '}
            <a href={`${legalOrigin}/privacidad`} target="_blank" rel="noreferrer" className="auth-link">Política de privacidad</a>
        </>
    );
    const isRegister = allowRegister && mode === 'register';
    const isEntry = mode === 'login' || isRegister;
    const googleBlocked = submitting || (isRegister && !canSubmitRegister);
    const goTo = (next: Mode) => {
        setMode(next);
        setPassword('');
        setError('');
        setSuccess('');
        setSuggestGoogleLogin(false);
    };
    const heading = {
        login: { title: 'Inicia sesión', text: null },
        register: {
            title: 'Crea tu cuenta',
            text: registerSubtitle
                ?? (contextLabel
                    ? 'Crea tu cuenta para continuar a la contratación. Podrás revisar el plan antes de pagar.'
                    : 'Gratis y en un minuto. La misma cuenta te sirve en todas las apps de Simple.'),
        },
        recovery: { title: 'Recupera tu contraseña', text: 'Te enviaremos un enlace para crear una nueva.' },
        'verify-email': {
            title: 'Revisa tu correo',
            text: (
                <>
                    Enviamos un enlace a <strong className="font-semibold text-(--fg)">{registeredEmail}</strong>. Ábrelo para{' '}
                    {contextLabel ? `continuar con ${contextLabel}` : 'activar tu cuenta'}. Si no lo ves, busca en Spam o Promociones.
                </>
            ),
        },
    }[mode];

    return createPortal(
        <div
            className="modal-overlay fixed inset-0 z-50 flex items-center justify-center p-5 sm:p-6"
            onClick={handleClose}
            role="presentation"
        >
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="auth-modal-title"
                tabIndex={-1}
                className="auth-card animate-scale-in"
                onClick={(e) => e.stopPropagation()}
            >
                <button type="button" onClick={handleClose} aria-label="Cerrar" disabled={submitting} className="simple-round simple-round--quiet auth-card__close">
                    <IconX size={20} aria-hidden="true" />
                </button>

                <header className="grid gap-2">
                    {currentApp ? <BrandIcon appId={currentApp} size="lg" className="mb-2" /> : null}
                    <h2 id="auth-modal-title" className="text-2xl font-semibold tracking-tight text-(--fg)">{heading.title}</h2>
                    {heading.text ? <p className="text-sm leading-relaxed text-(--fg-muted)">{heading.text}</p> : null}
                </header>

                {isEntry && contextLabel ? <PanelNotice tone="info">{contextLabel}</PanelNotice> : null}
                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                {success ? <PanelNotice tone="success">{success}</PanelNotice> : null}
                {suggestGoogleLogin ? <PanelNotice tone="info">Esta cuenta usa Google. Continúa con el botón de abajo.</PanelNotice> : null}
                {isRegister ? registerIntro : null}

                {isEntry ? (
                    <>
                        <GoogleLoginButton
                            disabled={googleBlocked}
                            highlighted={suggestGoogleLogin}
                            returnTo={isRegister ? continuation ?? getPanelReturnTo(currentApp) : continuation}
                            onError={setError}
                        >
                            <PanelButton variant="secondary" className={BTN_CLASS} disabled={googleBlocked}>
                                <GoogleMark /> Continuar con Google
                            </PanelButton>
                        </GoogleLoginButton>
                        <p className="auth-divider">o con tu correo</p>
                    </>
                ) : null}

                {mode === 'login' ? (
                    <form onSubmit={handleLogin} className="grid gap-3" aria-label="Iniciar sesión">
                        <AuthField id="auth-login-email" label="Correo" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                        <PasswordInput id="auth-login-password" label="Contraseña" value={password} onChange={setPassword} autoComplete="current-password" required />
                        <button type="button" onClick={() => goTo('recovery')} className="justify-self-end text-sm text-(--fg-secondary) hover:text-(--fg)" disabled={submitting}>
                            ¿Olvidaste tu contraseña?
                        </button>
                        <PanelButton type="submit" variant="primary" className={BTN_CLASS} disabled={submitting}>
                            {submitting ? 'Entrando…' : 'Entrar'}
                        </PanelButton>
                    </form>
                ) : null}

                {isRegister ? (
                    <form onSubmit={handleRegister} className="grid gap-3" aria-label="Crear cuenta">
                        <AuthField id="auth-register-name" label="Nombre y apellido" type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
                        <AuthField id="auth-register-email" label="Correo" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                        <PasswordInput id="auth-register-password" label={`Contraseña (mínimo ${AUTH_PASSWORD_MIN_LENGTH} caracteres)`} value={password} onChange={setPassword} autoComplete="new-password" minLength={AUTH_PASSWORD_MIN_LENGTH} required />
                        {registerMinAge ? (
                            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-(--fg)">
                                <input type="checkbox" checked={ageConfirmed} onChange={(event) => setAgeConfirmed(event.target.checked)} className="size-4 shrink-0" required />
                                Tengo {registerMinAge} años o más
                            </label>
                        ) : null}
                        <PanelButton type="submit" variant="primary" className={BTN_CLASS} disabled={submitting || !canSubmitRegister}>
                            {submitting ? 'Creando tu cuenta…' : 'Crear cuenta'}
                        </PanelButton>
                    </form>
                ) : null}

                {isEntry && allowRegister ? (
                    <>
                        <p className="text-center text-sm text-(--fg-muted)">
                            {isRegister ? '¿Ya tienes cuenta?' : '¿No tienes cuenta?'}{' '}
                            <button type="button" onClick={() => goTo(isRegister ? 'login' : 'register')} className="font-semibold text-(--fg)" disabled={submitting}>
                                {isRegister ? 'Inicia sesión' : 'Créala gratis'}
                            </button>
                        </p>
                        <p className="text-center text-xs leading-relaxed text-(--fg-muted)">
                            Al continuar {registerMinAge ? `confirmas que tienes ${registerMinAge} años o más y ` : ''}aceptas los {terms}.
                            {isRegister && recaptchaSiteKey ? ' Protegido por reCAPTCHA.' : ''}
                        </p>
                    </>
                ) : null}

                {mode === 'recovery' ? (
                    <>
                        <form onSubmit={handleRecovery} className="grid gap-3" aria-label="Recuperar contraseña">
                            <AuthField id="auth-recovery-email" label="Correo" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                            <PanelButton type="submit" variant="primary" className={BTN_CLASS} disabled={submitting || recoveryCooldown > 0}>
                                {recoveryCooldown > 0 ? `Puedes pedir otro en ${recoveryCooldown} s` : 'Enviar enlace'}
                            </PanelButton>
                        </form>
                        <button type="button" onClick={() => goTo('login')} className="justify-self-center text-sm font-semibold text-(--fg)" disabled={submitting}>
                            Volver a iniciar sesión
                        </button>
                    </>
                ) : null}

                {mode === 'verify-email' ? (
                    <div className="grid gap-3">
                        <PanelButton variant="primary" className={BTN_CLASS} onClick={handleResendVerificationEmail} disabled={submitting}>
                            {submitting ? 'Enviando…' : 'Enviar de nuevo'}
                        </PanelButton>
                        <PanelButton variant="secondary" className={BTN_CLASS} onClick={() => void logout().finally(() => handleClose())} disabled={submitting}>
                            Usar otra cuenta
                        </PanelButton>
                    </div>
                ) : null}
            </div>
        </div>,
        portalElement
    );
}
