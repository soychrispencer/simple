/** Nombre del servicio de videollamada según el enlace (Meet, Zoom, Teams, Jitsi…). */
export function meetingProviderLabel(url: string | null | undefined): string {
    if (!url) return 'Videollamada';
    let host: string;
    try {
        host = new URL(url).hostname.toLowerCase();
    } catch {
        return 'Videollamada';
    }
    if (host === 'meet.google.com') return 'Google Meet';
    if (host === 'zoom.us' || host.endsWith('.zoom.us')) return 'Zoom';
    if (host.endsWith('teams.microsoft.com') || host.endsWith('teams.live.com')) return 'Microsoft Teams';
    if (host === 'meet.jit.si' || host.endsWith('.jit.si')) return 'Jitsi';
    if (host.endsWith('whereby.com')) return 'Whereby';
    return 'Videollamada';
}
