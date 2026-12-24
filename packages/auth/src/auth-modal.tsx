'use client';

import { createPortal } from 'react-dom';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { IconX, IconBrandGoogle, IconMail, IconUser, IconMailCheck, IconPhone, IconShieldCheck } from '@tabler/icons-react';
import { API_BASE } from '@simple/config';
import { PanelButton } from '@simple/ui/panel';
import { PanelNotice } from '@simple/ui/panel';
import GoogleLoginButton from './google-login-button';
import { useAuth } from './auth-context';
import { resolveSafeInternalPath } from './core';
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
    /** Oculta el WhatsApp (+569) del registro: para apps que no lo usan o que no son solo de Chile. */
    hideRegisterPhone?: boolean;
    /** Para qué sirve el WhatsApp en esta app. */
    registerPhoneHint?: string;
    /** Reemplaza el texto bajo «Crear tu cuenta». */
    registerSubtitle?: ReactNode;
};

const INPUT_CLASS = 'form-input form-input-has-leading-icon w-full';
const INPUT_STYLE: CSSProperties = {
    background: 'var(--surface)',
    color: 'var(--fg)',
    borderColor: 'var(--border)',
    height: '44px',
};
const ICON_STYLE: CSSProperties = { color: 'var(--fg-muted)', left: '14px', top: '50%', transform: 'translateY(-50%)' };
const LABEL_CLASS = 'text-xs font-medium';
const LABEL_STYLE: CSSProperties = { color: 'var(--fg-muted)' };
const BTN_CLASS = 'h-11 w-full';
const FORM_STACK_STYLE: CSSProperties = { display: 'flex', flexDirection: 'column', gap: '16px' };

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

function Field({ label, htmlFor, icon, children }: { label: string; htmlFor: string; icon: ReactNode; children: ReactNode }) {
    return (
        <div className="grid gap-1.5">
            <label htmlFor={htmlFor} className={LABEL_CLASS} style={LABEL_STYLE}>
                {label}
            </label>
            <div className="relative w-full">
                <span className="pointer-events-none absolute flex" style={ICON_STYLE}>
                    {icon}
                </span>
                {children}
            </div>
        </div>
    );
}

export function AuthModal({
    allowRegister = true,
    registerIntro,
    canSubmitRegister = true,
    registerDisabledMessage = 'Completa los datos requeridos para crear tu cuenta.',
    registerTerms,
    registerMinAge,
    hideRegisterPhone = false,
    registerPhoneHint = 'Para avisos de tu cuenta. Puedes agregarlo después.',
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
    const [phone, setPhone] = useState('');
    const [termsAccepted, setTermsAccepted] = useState(false);
    const [rememberEmail, setRememberEmail] = useState(false);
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
        setPhone('');
        setTermsAccepted(false);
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
        try {
            const savedEmail = window.localStorage.getItem('simple:auth:remembered-email') ?? '';
            if (savedEmail) {
                setEmail(savedEmail);
                setRememberEmail(true);
            }
        } catch {
            // ignore storage errors
        }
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

    const passwordStrength = useMemo(() => {
        if (!password) return '';
        let score = 0;
        if (password.length >= 8) score += 1;
        if (/[A-Z]/.test(password)) score += 1;
        if (/[0-9]/.test(password)) score += 1;
        if (/[^A-Za-z0-9]/.test(password)) score += 1;
        if (score <= 1) return 'Débil';
        if (score <= 3) return 'Media';
        return 'Fuerte';
    }, [password]);

    const phoneDigits = useMemo(() => phone.replace(/\D/g, '').slice(0, 8), [phone]);
    const normalizedPhone = useMemo(() => (phoneDigits.length === 8 ? `+569${phoneDigits}` : ''), [phoneDigits]);

    const handlePhoneChange = (value: string) => {
        const digits = value.replace(/\D/g, '');
        const withoutPrefix = digits.startsWith('569') ? digits.slice(3) : digits;
        setPhone(withoutPrefix.slice(0, 8));
    };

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
        try {
            if (rememberEmail) window.localStorage.setItem('simple:auth:remembered-email', email.trim().toLowerCase());
            else window.localStorage.removeItem('simple:auth:remembered-email');
        } catch {
            // ignore storage errors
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
        if (password.length < 8) {
            setError('La contraseña debe tener al menos 8 caracteres.');
            return;
        }
        if (!hideRegisterPhone && phoneDigits && !normalizedPhone) {
            setError('Completa los 8 dígitos de tu WhatsApp o deja el campo vacío.');
            return;
        }
        if (!termsAccepted) {
            setError('Debes aceptar los términos y condiciones para registrarte.');
            return;
        }
        setSubmitting(true);
        const returnTo = continuation ?? getPanelReturnTo(currentApp);
        let result: Awaited<ReturnType<typeof register>>;
        try {
            const captchaToken = await getCaptchaToken();
            result = await register({
                name,
                phone: hideRegisterPhone ? '' : normalizedPhone,
                email,
                password,
                termsAccepted,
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
            setPhone('');
            setTermsAccepted(false);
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
                setError(data?.error || 'No pudimos reenviar el email. Inténtalo más tarde.');
                return;
            }
            setSuccess('Te hemos reenviado el email de confirmación. Revisa bandeja de entrada, Spam y Promociones.');
        } catch {
            setError('No pudimos reenviar el email. Inténtalo más tarde.');
        } finally {
            setSubmitting(false);
        }
    };

    // SimpleSerenatas y los sitios con dominio propio usan los documentos generales de Simple.
    const legalOrigin = !currentApp || currentApp === 'simpleserenatas' ? 'https://simpleplataforma.app' : '';
    const terms = registerTerms ?? (
        <>
            <a href={`${legalOrigin}/terminos`} target="_blank" rel="noreferrer" className="font-medium underline text-(--fg)">Términos</a>
            {' '}y la{' '}
            <a href={`${legalOrigin}/privacidad`} target="_blank" rel="noreferrer" className="font-medium underline text-(--fg)">Política de privacidad</a>
        </>
    );
    const ageText = registerMinAge ? `tienes ${registerMinAge} años o más` : '';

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
                className="relative w-full max-w-[26rem] max-h-[92dvh] overflow-y-auto rounded-3xl shadow-2xl animate-scale-in bg-(--surface) border border-(--border)"
                onClick={(e) => e.stopPropagation()}
            >
                <button
                    onClick={handleClose}
                    aria-label="Cerrar modal"
                    disabled={submitting}
                    type="button"
                    className="absolute top-4 right-4 z-10 flex items-center justify-center w-9 h-9 rounded-button bg-transparent border-none transition-colors hover:bg-(--bg-subtle) text-(--fg-muted)"
                    style={{ cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.5 : 1 }}
                >
                    <IconX size={18} />
                </button>

                <div className="p-6 sm:p-7">
                {mode === 'login' && (
                    <>
                        <div className="pr-10 mb-5">
                            <h2 id="auth-modal-title" className="text-lg font-semibold leading-snug text-(--fg)">
                                Iniciar sesión
                            </h2>
                            <p className="mt-2 text-xs leading-relaxed text-(--fg-muted)">
                                Si ya tienes cuenta en Simple, usa el mismo correo o Google.
                            </p>
                        </div>
                        {contextLabel ? <PanelNotice tone="info" className="mb-4">{contextLabel}</PanelNotice> : null}
                        {error ? (
                            <PanelNotice tone="error" className="mb-4">
                                {error}
                            </PanelNotice>
                        ) : null}
                        <GoogleLoginButton
                            disabled={submitting}
                            highlighted={suggestGoogleLogin}
                            returnTo={continuation}
                            onError={(message) => setError(message)}
                        >
                            <PanelButton variant="primary" className={BTN_CLASS} disabled={submitting}>
                                <IconBrandGoogle size={16} /> Continuar con Google
                            </PanelButton>
                        </GoogleLoginButton>
                        {suggestGoogleLogin ? (
                            <PanelNotice tone="info" className="mt-4 mb-1">
                                <p>Esta cuenta usa Google. Pulsa el botón de arriba para continuar.</p>
                            </PanelNotice>
                        ) : null}
                        <div className="flex items-center gap-3 my-6">
                            <div className="h-px flex-1 bg-(--border)" />
                            <span className="text-xs shrink-0 px-1 text-(--fg-muted)">
                                o con correo
                            </span>
                            <div className="h-px flex-1 bg-(--border)" />
                        </div>
                        <form onSubmit={handleLogin} style={FORM_STACK_STYLE} aria-label="Formulario de inicio de sesión">
                            <div className="relative w-full">
                                <label htmlFor="auth-login-email" className="sr-only">Correo electrónico</label>
                                <IconMail size={16} className="pointer-events-none absolute" style={ICON_STYLE} />
                                <input
                                    id="auth-login-email"
                                    type="email"
                                    autoComplete="email"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    className={INPUT_CLASS}
                                    placeholder="Correo electrónico"
                                    required
                                    style={INPUT_STYLE}
                                />
                            </div>
                            <label htmlFor="auth-login-password" className="sr-only">Contraseña</label>
                            <PasswordInput
                                id="auth-login-password"
                                value={password}
                                onChange={setPassword}
                                autoComplete="current-password"
                                placeholder="Contraseña"
                                required
                            />
                            <div className="flex items-center justify-between gap-3 pt-0.5">
                                <label className="inline-flex items-center gap-2 text-xs cursor-pointer text-(--fg-muted)">
                                    <input
                                        type="checkbox"
                                        checked={rememberEmail}
                                        onChange={(event) => setRememberEmail(event.target.checked)}
                                        className="h-4 w-4 rounded"
                                    />
                                    Recordar cuenta
                                </label>
                                <button type="button" onClick={() => { setMode('recovery'); setError(''); setSuccess(''); setSuggestGoogleLogin(false); }} className="text-xs font-medium text-(--fg)" disabled={submitting}>
                                    ¿Olvidaste tu contraseña?
                                </button>
                            </div>
                            <PanelButton type="submit" variant="secondary" className={BTN_CLASS} disabled={submitting}>
                                {submitting ? 'Ingresando...' : 'Iniciar sesión con correo'}
                            </PanelButton>
                        </form>
                        {allowRegister ? (
                            <p className="mt-4 text-center text-xs leading-relaxed text-(--fg-muted)">
                                Si es tu primera vez con Google, creamos tu cuenta: {ageText ? `confirmas que ${ageText} y ` : ''}aceptas los {terms}.
                            </p>
                        ) : null}
                        {allowRegister ? (
                            <div className="mt-5 flex items-center justify-between gap-3 border-t pt-4 text-sm border-(--border)">
                                <span className="text-(--fg-muted)">¿No tienes cuenta?</span>
                                <button onClick={() => { setMode('register'); setError(''); setSuggestGoogleLogin(false); }} className="font-semibold text-(--fg)" disabled={submitting}>
                                    Crear cuenta
                                </button>
                            </div>
                        ) : null}
                    </>
                )}

                {allowRegister && mode === 'register' && (
                    <>
                        <div className="pr-10 mb-7">
                            <h2 id="auth-modal-title" className="text-xl font-semibold leading-tight text-(--fg)">
                                Crear tu cuenta
                            </h2>
                            <p className="mt-2 text-sm leading-relaxed text-(--fg-muted)">
                                {registerSubtitle
                                    ?? (contextLabel
                                        ? 'Crea tu cuenta para continuar a la contratación. Podrás revisar el plan antes de pagar.'
                                        : 'Gratis y en un minuto. La misma cuenta te sirve en todas las apps de Simple.')}
                            </p>
                        </div>
                        {contextLabel ? <PanelNotice tone="info" className="mb-5">{contextLabel}</PanelNotice> : null}
                        {error ? (
                            <PanelNotice tone="error" className="mb-5">
                                {error}
                            </PanelNotice>
                        ) : null}
                        {registerIntro ? <div className="mb-5">{registerIntro}</div> : null}
                        <GoogleLoginButton
                            disabled={submitting || !canSubmitRegister}
                            returnTo={continuation ?? getPanelReturnTo(currentApp)}
                            onError={(message) => setError(message)}
                        >
                            <PanelButton variant="primary" className={BTN_CLASS} disabled={submitting || !canSubmitRegister}>
                                <IconBrandGoogle size={16} /> Registrarme con Google
                            </PanelButton>
                        </GoogleLoginButton>
                        <p className="mt-3 text-center text-xs leading-relaxed text-(--fg-muted)">
                            Al registrarte con Google {ageText ? `confirmas que ${ageText} y ` : ''}aceptas los {terms}.
                        </p>
                        <div className="my-6 flex items-center gap-3">
                            <div className="h-px flex-1 bg-(--border)" />
                            <span className="shrink-0 px-1 text-xs text-(--fg-muted)">o con correo</span>
                            <div className="h-px flex-1 bg-(--border)" />
                        </div>
                        <form onSubmit={handleRegister} className="grid gap-4" aria-label="Formulario de registro">
                            <Field label="Nombre completo" htmlFor="auth-register-name" icon={<IconUser size={16} />}>
                                <input id="auth-register-name" type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={INPUT_CLASS} placeholder="Tu nombre y apellido" required style={INPUT_STYLE} />
                            </Field>
                            <Field label="Correo electrónico" htmlFor="auth-register-email" icon={<IconMail size={16} />}>
                                <input id="auth-register-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={INPUT_CLASS} placeholder="tucorreo@ejemplo.com" required style={INPUT_STYLE} />
                            </Field>
                            <div className="grid gap-1.5">
                                <label htmlFor="auth-register-password" className={LABEL_CLASS} style={LABEL_STYLE}>
                                    Contraseña
                                </label>
                                <PasswordInput
                                    id="auth-register-password"
                                    value={password}
                                    onChange={setPassword}
                                    autoComplete="new-password"
                                    minLength={8}
                                    placeholder="Mínimo 8 caracteres"
                                    required
                                />
                                {password ? (
                                    <p className="text-xs" style={{ color: passwordStrength === 'Débil' ? 'var(--color-error)' : 'var(--fg-muted)' }}>
                                        Fortaleza: {passwordStrength}
                                    </p>
                                ) : null}
                            </div>
                            {hideRegisterPhone ? null : (
                            <div className="grid gap-1.5">
                                <label htmlFor="auth-register-phone" className={LABEL_CLASS} style={LABEL_STYLE}>
                                    WhatsApp <span className="font-normal">(opcional)</span>
                                </label>
                                <div className="relative flex items-center">
                                    <span className="pointer-events-none absolute flex" style={ICON_STYLE}>
                                        <IconPhone size={16} />
                                    </span>
                                    <span className="pointer-events-none absolute text-sm font-medium text-(--fg)" style={{ left: '42px' }}>
                                        +569
                                    </span>
                                    <input
                                        id="auth-register-phone"
                                        type="tel"
                                        inputMode="numeric"
                                        value={phoneDigits}
                                        onChange={(e) => handlePhoneChange(e.target.value)}
                                        className="form-input"
                                        placeholder="12345678"
                                        pattern="[0-9]{8}"
                                        maxLength={8}
                                        autoComplete="tel-national"
                                        aria-describedby={registerPhoneHint ? 'auth-register-phone-hint' : undefined}
                                        style={{ ...INPUT_STYLE, paddingLeft: '84px' }}
                                    />
                                </div>
                                {registerPhoneHint ? <p id="auth-register-phone-hint" className="text-xs text-(--fg-muted)">{registerPhoneHint}</p> : null}
                            </div>
                            )}
                            <label className="mt-2 flex items-start gap-2.5 text-xs leading-relaxed cursor-pointer text-(--fg-muted)">
                                <input
                                    type="checkbox"
                                    checked={termsAccepted}
                                    onChange={(event) => setTermsAccepted(event.target.checked)}
                                    className="mt-0.5 h-4 w-4 rounded shrink-0"
                                    required
                                />
                                <span>
                                    {registerMinAge ? `Tengo ${registerMinAge} años o más y acepto los ` : 'Acepto los '}{terms}.
                                </span>
                            </label>
                            {recaptchaSiteKey ? (
                                <p className="flex items-center gap-1.5 text-2xs text-(--fg-muted)">
                                    <IconShieldCheck size={13} aria-hidden="true" />
                                    Protegido por reCAPTCHA.
                                </p>
                            ) : null}
                            <PanelButton type="submit" variant="secondary" className={`mt-2 ${BTN_CLASS}`} disabled={submitting || !canSubmitRegister}>
                                {submitting ? 'Creando...' : 'Crear cuenta con correo'}
                            </PanelButton>
                        </form>
                        <div className="mt-7 flex items-center justify-center gap-1.5 border-t pt-5 text-sm border-(--border)">
                            <span className="text-(--fg-muted)">¿Ya tienes cuenta?</span>
                            <button onClick={() => { setMode('login'); setError(''); }} className="font-semibold text-(--fg)" disabled={submitting}>
                                Iniciar sesión
                            </button>
                        </div>
                    </>
                )}

                {mode === 'recovery' && (
                    <>
                        <div className="pr-10 mb-7">
                            <h2 id="auth-modal-title" className="text-xl font-semibold leading-tight text-(--fg)">
                                Recuperar contraseña
                            </h2>
                            <p className="mt-2 text-sm leading-relaxed text-(--fg-muted)">
                                Te enviaremos un enlace para restablecer tu contraseña.
                            </p>
                        </div>
                        {error ? (
                            <PanelNotice tone="error" className="mb-5">
                                {error}
                            </PanelNotice>
                        ) : null}
                        {success ? (
                            <PanelNotice tone="success" className="mb-5">
                                {success}
                            </PanelNotice>
                        ) : null}
                        <form onSubmit={handleRecovery} className="grid gap-4" aria-label="Formulario de recuperación de contraseña">
                            <Field label="Correo electrónico" htmlFor="auth-recovery-email" icon={<IconMail size={16} />}>
                                <input id="auth-recovery-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={INPUT_CLASS} placeholder="tucorreo@ejemplo.com" required style={INPUT_STYLE} />
                            </Field>
                            <PanelButton type="submit" variant="primary" className={`mt-1 ${BTN_CLASS}`} disabled={submitting || recoveryCooldown > 0}>
                                {recoveryCooldown > 0 ? `Reintenta en ${recoveryCooldown}s` : 'Enviar enlace'}
                            </PanelButton>
                        </form>
                        <div className="mt-7 flex justify-center border-t pt-5 text-sm border-(--border)">
                            <button onClick={() => { setMode('login'); setError(''); setSuccess(''); }} className="font-medium text-(--fg)" disabled={submitting}>
                                Volver al inicio de sesión
                            </button>
                        </div>
                    </>
                )}

                {mode === 'verify-email' && (
                    <>
                        <div className="text-center mb-7">
                            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full mb-5" style={{ background: 'rgba(34, 197, 94, 0.1)' }}>
                                <IconMailCheck size={32} style={{ color: 'rgb(34, 197, 94)' }} />
                            </div>
                            <h2 id="auth-modal-title" className="text-xl font-semibold leading-tight text-(--fg)">
                                Verifica tu email
                            </h2>
                            <p className="mt-2 text-sm leading-relaxed text-(--fg-muted)">
                                Te hemos enviado un email a<br />
                                <span className="font-semibold text-(--fg)">{registeredEmail}</span>
                            </p>
                        </div>

                        <div className="p-4 rounded-xl mb-5" style={{ background: 'rgba(59, 130, 246, 0.08)', border: '1px solid rgba(59, 130, 246, 0.15)' }}>
                            <p className="text-sm leading-relaxed text-(--fg)">
                                <strong>¿Qué hacer ahora?</strong><br />
                                1. Revisa tu bandeja de entrada (y Spam / Promociones)<br />
                                2. Abre el correo de Simple y pulsa «Confirmar correo»<br />
                                3. {contextLabel ? `Continuarás con ${contextLabel}.` : 'Volverás a Simple para continuar donde empezaste'}
                            </p>
                        </div>

                        {error ? (
                            <PanelNotice tone="error" className="mb-5">
                                {error}
                            </PanelNotice>
                        ) : null}
                        {success ? (
                            <PanelNotice tone="success" className="mb-5">
                                {success}
                            </PanelNotice>
                        ) : null}

                        <div className="grid gap-3">
                            <PanelButton variant="secondary" className={BTN_CLASS} onClick={handleResendVerificationEmail} disabled={submitting}>
                                {submitting ? 'Reenviando...' : 'Reenviar email de confirmación'}
                            </PanelButton>
                            <PanelButton
                                variant="ghost"
                                className={BTN_CLASS}
                                onClick={() => void logout().finally(() => handleClose())}
                                disabled={submitting}
                            >
                                Cerrar sesión
                            </PanelButton>
                        </div>

                        <div className="mt-7 flex items-center justify-center gap-1.5 border-t pt-5 text-sm border-(--border)">
                            <span className="text-(--fg-muted)">¿Problemas?</span>
                            <button
                                onClick={() => { setMode('login'); setError(''); setSuccess(''); setRegisteredEmail(''); }}
                                className="font-semibold text-(--fg)"
                                disabled={submitting}
                            >
                                Volver al inicio de sesión
                            </button>
                        </div>
                    </>
                )}
                </div>
            </div>
        </div>,
        portalElement
    );
}
