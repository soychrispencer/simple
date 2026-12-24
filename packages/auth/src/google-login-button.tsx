'use client';

import { useState, cloneElement, type ReactElement } from 'react';
import { startGoogleOAuthLogin } from './google-oauth';

type GoogleLoginChildProps = {
    onClick?: () => void;
    disabled?: boolean;
};

type GoogleLoginButtonProps = {
    children: ReactElement<GoogleLoginChildProps>;
    disabled?: boolean;
    highlighted?: boolean;
    returnTo?: string;
    onError?: (message: string) => void;
};

export default function GoogleLoginButton({
    children,
    disabled = false,
    highlighted = false,
    returnTo,
    onError,
}: GoogleLoginButtonProps) {
    const [loading, setLoading] = useState(false);

    const handleGoogleLogin = async () => {
        if (disabled || loading) return;

        try {
            setLoading(true);
            await startGoogleOAuthLogin(returnTo);
        } catch (error) {
            const message = error instanceof Error ? error.message : 'No pudimos iniciar el acceso con Google.';
            onError?.(message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div
            className={`rounded-xl transition-shadow ${highlighted ? 'shadow-[0_0_0_2px_var(--surface),0_0_0_4px_color-mix(in_srgb,var(--accent)_65%,transparent)]' : ''}`}
        >
            {cloneElement(children, {
                onClick: handleGoogleLogin,
                disabled: disabled || loading,
            })}
        </div>
    );
}
