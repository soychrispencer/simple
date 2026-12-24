/** Recuerda de dónde llegó la visita durante la sesión: campaña, promotor o sitio de origen. */
export function resolveTrafficSource(slug: string): string {
    const key = `simpletickets:source:${slug}`;
    try {
        const params = new URLSearchParams(window.location.search);
        const saved = window.sessionStorage.getItem(key);
        const referrer = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : '';
        const source = params.get('utm_source')
            || saved
            || (params.get('ref') ? 'promotor' : '')
            || (params.get('amigo') ? 'referido' : '')
            || (referrer && referrer !== window.location.hostname ? referrer.split('.').slice(-2, -1)[0] : '')
            || 'directo';
        window.sessionStorage.setItem(key, source);
        return source;
    } catch {
        return 'directo';
    }
}
