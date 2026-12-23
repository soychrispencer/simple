'use client';

import { useEffect, useRef, useState } from 'react';
import { IconBuildingStore, IconShieldCheck } from '@tabler/icons-react';
import { fansFetch } from '@/lib/fans-api';

type InviteAgency = { id: string; agencyId?: string; name: string; logoUrl?: string | null; isSelf?: boolean };

function AgencyMark({ name, logoUrl, size = 32 }: { name: string; logoUrl?: string | null; size?: number }) {
    if (logoUrl) {
        return <img src={logoUrl} alt={`Logo de ${name}`} width={size} height={size} className="rounded-xl object-cover shrink-0" style={{ width: size, height: size }} />;
    }
    return (
        <span className="rounded-xl inline-flex items-center justify-center text-[11px] font-bold shrink-0" style={{ width: size, height: size, background: 'var(--bg)', color: 'var(--accent-ink)' }} aria-hidden>
            {(name || 'A').slice(0, 1).toUpperCase()}
        </span>
    );
}

type AuditLog = { id: string; actorName: string; actorRole: string; summary: string; createdAt?: string };

const ROLE_ES: Record<string, string> = {
    owner: 'Titular',
    manager: 'Manager',
    chatter: 'Mensajes',
    editor: 'Editor',
    accounting: 'Finanzas',
};

/**
 * Lo que ve la persona dueña del perfil: qué agencia lo gestiona, cómo autorizar una
 * (por link de invitación o por correo) y la actividad reciente del equipo.
 * Disponible en cualquier plan; solo la titular legal puede cambiarlo.
 */
export function StudioAgencyAccess({
    activeProfile,
    auditLogs,
    inviteAgencyId,
    onInviteHandled,
    onRefresh,
    onNotice,
}: {
    activeProfile: any;
    auditLogs: AuditLog[];
    inviteAgencyId: string | null;
    onInviteHandled: () => void;
    onRefresh: () => void;
    onNotice: (msg: string) => void;
}) {
    const [emailDraft, setEmailDraft] = useState('');
    const [saving, setSaving] = useState(false);
    const cardRef = useRef<HTMLDivElement>(null);
    const [inviteAgency, setInviteAgency] = useState<InviteAgency | null>(null);

    useEffect(() => {
        if (!inviteAgencyId) {
            setInviteAgency(null);
            return;
        }
        let active = true;
        void fansFetch<{ agency?: InviteAgency }>(`/api/fans/studio/agency/invite/${encodeURIComponent(inviteAgencyId)}`)
            .then((res) => {
                if (!active) return;
                if (res.ok && res.agency) setInviteAgency(res.agency);
                else {
                    onNotice(res.error || 'El link de invitación no es válido.');
                    onInviteHandled();
                }
            });
        return () => {
            active = false;
        };
    }, [inviteAgencyId, onInviteHandled, onNotice]);

    // Si llega desde un link de invitación, llevar la vista directo a esta tarjeta.
    useEffect(() => {
        if (inviteAgency) cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, [inviteAgency]);

    const isManaged = Boolean(activeProfile?.operatorEmail);
    const managerLabel = activeProfile?.operatorName || activeProfile?.operatorEmail;

    async function save(payload: { operatorEmail?: string; operatorUserId?: string }) {
        if (!activeProfile) return;
        setSaving(true);
        const res = await fansFetch<{ message?: string }>(`/api/fans/studio/profiles/${activeProfile.id}/operator`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
        });
        setSaving(false);
        onNotice(res.ok ? (res.message || 'Listo.') : (res.error || 'No se pudo guardar el cambio.'));
        if (res.ok) {
            setEmailDraft('');
            if (payload.operatorUserId) onInviteHandled();
            onRefresh();
        }
    }

    if (!activeProfile?.isLegalOwner) return null;

    return (
        <div ref={cardRef} className="scroll-mt-20 rounded-(--radius-card) border p-4 sm:p-5 space-y-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
            <div className="flex items-start gap-3">
                <span className="h-9 w-9 rounded-full flex items-center justify-center shrink-0" style={{ background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}>
                    <IconBuildingStore size={18} />
                </span>
                <div className="space-y-0.5">
                    <h3 className="text-sm font-bold">Agencia que gestiona tu perfil</h3>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                        Si trabajas con una agencia, puedes darle acceso para que publique y responda por ti. Sigues siendo la dueña o el dueño:
                        ves todo lo que se vende y puedes quitar el acceso cuando quieras.
                    </p>
                </div>
            </div>

            {inviteAgency?.isSelf ? (
                <div className="rounded-2xl border p-3 text-[11px] leading-relaxed" style={{ borderColor: 'var(--border)', background: 'var(--bg-subtle)', color: 'var(--fg-muted)' }}>
                    Este es tu propio link de agencia. Compártelo con los creadores que quieras gestionar.
                </div>
            ) : null}

            {inviteAgency && !inviteAgency.isSelf && !isManaged ? (
                <div className="rounded-2xl border p-3.5 space-y-2.5" style={{ borderColor: 'var(--accent)', background: 'var(--accent-subtle)' }}>
                    <div className="flex items-center gap-2.5">
                        <AgencyMark name={inviteAgency.name} logoUrl={inviteAgency.logoUrl} />
                        <div className="text-xs font-bold">
                            {inviteAgency.name} quiere gestionar @{activeProfile.handle}
                        </div>
                    </div>
                    <p className="text-[11px] leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                        Podrá publicar, responder mensajes y armar su equipo para este perfil. Tus ingresos siguen llegando a tus cuentas de cobro.
                    </p>
                    <div className="flex flex-wrap gap-2">
                        <button
                            type="button"
                            disabled={saving}
                            onClick={() => void save({ operatorUserId: inviteAgency.id })}
                            className="h-9 rounded-(--radius-button) px-4 text-xs font-semibold disabled:opacity-50"
                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                        >
                            Dar acceso
                        </button>
                        <button
                            type="button"
                            onClick={onInviteHandled}
                            className="h-9 rounded-(--radius-button) border px-4 text-xs font-semibold"
                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                        >
                            Ahora no
                        </button>
                    </div>
                </div>
            ) : null}

            {isManaged ? (
                <div className="rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 bg-(--bg-subtle)">
                    <div className="flex items-center gap-2.5 min-w-0">
                        {activeProfile?.operatorLogoUrl ? (
                            <AgencyMark name={managerLabel} logoUrl={activeProfile.operatorLogoUrl} />
                        ) : (
                            <IconShieldCheck size={16} className="shrink-0 text-emerald-500" />
                        )}
                        <div className="text-xs min-w-0">
                            Gestionado por <strong className="break-all">{managerLabel}</strong>
                        </div>
                    </div>
                    <button
                        type="button"
                        disabled={saving}
                        onClick={() => void save({ operatorEmail: '' })}
                        className="h-8 rounded-(--radius-button) border px-3.5 text-[11px] font-semibold text-rose-500 disabled:opacity-50"
                        style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                    >
                        Quitar acceso
                    </button>
                </div>
            ) : (
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (emailDraft.trim()) void save({ operatorEmail: emailDraft.trim() });
                    }}
                    className="space-y-1.5"
                >
                    <label className="text-[11px] font-bold block" style={{ color: 'var(--fg-muted)' }}>
                        Correo de la cuenta de la agencia en Simple
                    </label>
                    <div className="flex gap-2">
                        <input
                            type="email"
                            value={emailDraft}
                            onChange={(e) => setEmailDraft(e.target.value)}
                            placeholder="agencia@correo.com"
                            className="flex-1 min-w-0 h-9 rounded-(--radius-button) border px-3 text-xs"
                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                        />
                        <button
                            type="submit"
                            disabled={saving || !emailDraft.trim()}
                            className="h-9 rounded-(--radius-button) px-3.5 text-xs font-semibold disabled:opacity-50"
                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                        >
                            Dar acceso
                        </button>
                    </div>
                    <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                        ¿Tu agencia te mandó un link? Ábrelo y solo tendrás que confirmar.
                    </p>
                </form>
            )}

            {auditLogs.length > 0 ? (
                <div className="pt-3 border-t space-y-1.5" style={{ borderColor: 'var(--border)' }}>
                    <h4 className="text-xs font-bold">Actividad reciente en tu perfil</h4>
                    <div className="space-y-1 max-h-36 overflow-y-auto text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                        {auditLogs.slice(0, 8).map((log) => (
                            <div key={log.id} className="truncate">
                                <strong style={{ color: 'var(--fg)' }}>{log.actorName}</strong> ({ROLE_ES[log.actorRole] ?? log.actorRole}): {log.summary}
                            </div>
                        ))}
                    </div>
                </div>
            ) : null}
        </div>
    );
}
