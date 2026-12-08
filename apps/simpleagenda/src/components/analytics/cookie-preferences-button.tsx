'use client';

import { CONSENT_RESET_EVENT } from './marketing-analytics';

/** Vuelve a mostrar el aviso de cookies para cambiar la elección. */
export function CookiePreferencesButton() {
    return (
        <button
            type="button"
            className="underline underline-offset-2"
            onClick={() => {
                window.dispatchEvent(new Event(CONSENT_RESET_EVENT));
                window.location.assign('/');
            }}
        >
            Cambiar mis preferencias de cookies
        </button>
    );
}
