'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { IconBrandInstagram, IconCheck, IconLoader2, IconUnlink } from '@tabler/icons-react';
import { API_BASE } from '@simple/config';
import { PanelBlockHeader, PanelButton, PanelCard } from '@simple/ui/panel';

type InstagramStatus = {
    ok: boolean;
    configured?: boolean;
    eligible?: boolean;
    canManageIntegration?: boolean;
    connectUrl?: string | null;
    account?: {
        username?: string | null;
        displayName?: string | null;
        status?: string | null;
    } | null;
};

export function AgendaInstagramIntegrationCard() {
    const [status, setStatus] = useState<InstagramStatus | null>(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const res = await fetch(`${API_BASE}/api/integrations/instagram?vertical=agenda`, {
                credentials: 'include',
            });
            const data = (await res.json().catch(() => null)) as InstagramStatus | null;
            setStatus(data);
        } catch {
            setError('No pudimos comprobar el estado de Instagram.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const handleConnect = () => {
        const returnTo = typeof window !== 'undefined'
            ? `${window.location.origin}/panel/configuracion/integraciones`
            : 'https://simpleagenda.app/panel/configuracion/integraciones';
        window.location.href = `${API_BASE}/api/integrations/instagram/connect?vertical=agenda&returnTo=${encodeURIComponent(returnTo)}`;
    };

    const handleDisconnect = async () => {
        setBusy(true);
        setError('');
        try {
            const res = await fetch(`${API_BASE}/api/integrations/instagram/disconnect`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ vertical: 'agenda' }),
            });
            const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
            if (!res.ok || !data?.ok) {
                setError(data?.error ?? 'No pudimos desconectar Instagram.');
                return;
            }
            await load();
        } catch {
            setError('No pudimos desconectar Instagram.');
        } finally {
            setBusy(false);
        }
    };

    const connected = Boolean(status?.account);
    const username = status?.account?.username ? `@${status.account.username.replace(/^@/, '')}` : status?.account?.displayName ?? 'Instagram';

    return (
        <PanelCard size="lg" className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-(--bg-subtle) text-fg-secondary">
                        <IconBrandInstagram size={20} aria-hidden />
                    </span>
                    <div>
                        <PanelBlockHeader
                            title="Instagram"
                            description="Conecta tu cuenta profesional para promocionar tus Reels/posts y mostrarlos en tu página."
                            className="mb-0"
                        />
                        {loading ? (
                            <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-fg-muted">
                                <IconLoader2 size={13} className="animate-spin" /> Comprobando conexión…
                            </p>
                        ) : connected ? (
                            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-(--accent-soft) px-2.5 py-0.5 text-xs font-semibold text-(--accent-ink)">
                                <IconCheck size={13} /> Conectado como {username}
                            </p>
                        ) : status && status.eligible === false ? (
                            <p className="mt-2 text-xs text-fg-muted">
                                Disponible en planes Pro y Negocios.{' '}
                                <Link href="/panel/configuracion/plan" className="font-semibold underline">
                                    Ver planes
                                </Link>
                            </p>
                        ) : (
                            <p className="mt-2 text-xs text-fg-muted">
                                Requiere cuenta <strong>Business/Creator</strong> de Instagram.
                            </p>
                        )}
                    </div>
                </div>

                {!loading && status?.canManageIntegration !== false && (
                    connected ? (
                        <PanelButton
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={busy}
                            onClick={() => void handleDisconnect()}
                        >
                            {busy ? <IconLoader2 size={14} className="animate-spin" /> : <IconUnlink size={14} />}
                            Desconectar
                        </PanelButton>
                    ) : status?.configured !== false && status?.eligible !== false ? (
                        <PanelButton
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={handleConnect}
                        >
                            <IconBrandInstagram size={15} />
                            Conectar Instagram
                        </PanelButton>
                    ) : null
                )}
            </div>

            {error && (
                <p role="alert" className="text-xs" style={{ color: 'var(--color-error)' }}>
                    {error}
                </p>
            )}
        </PanelCard>
    );
}
