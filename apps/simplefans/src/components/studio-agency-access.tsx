'use client';

import { useEffect, useRef, useState } from 'react';
import { fansFetch } from '@/lib/fans-api';

type InviteAgency = { id: string; agencyId?: string; name: string; logoUrl?: string | null; isSelf?: boolean };

function AgencyMark({ name, logoUrl }: { name: string; logoUrl?: string | null }) {
    if (logoUrl) return <img src={logoUrl} alt="" className="size-11 shrink-0 rounded-full object-cover" />;
    return <span className="grid size-11 shrink-0 place-items-center rounded-full bg-(--bg-muted) font-semibold" aria-hidden>{(name || 'A').slice(0, 1).toUpperCase()}</span>;
}

type AuditLog = { id: string; actorName: string; actorRole: string; summary: string; createdAt?: string };

const ROLE_ES: Record<string, string> = {
    owner: 'dueño',
    manager: 'encargado',
    chatter: 'mensajes',
    editor: 'publicaciones',
    accounting: 'finanzas',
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
    const cardRef = useRef<HTMLElement>(null);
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
        <section ref={cardRef} className="simple-card grid scroll-mt-20 gap-4 p-5 lg:p-6">
            <div><h2 className="type-section-title">Tu agencia</h2><p className="mt-1 text-(--fg-muted)">{isManaged ? 'Publica y responde por ti. La página y la plata siguen siendo tuyas.' : 'Si trabajas con una, dale acceso para que publique y responda por ti. Puedes quitárselo cuando quieras.'}</p></div>

            {inviteAgency?.isSelf ? <p className="rounded-[1.25rem] bg-(--bg-subtle) p-4">Este enlace es tuyo. Mándaselo a los creadores que quieras llevar.</p> : null}

            {inviteAgency && !inviteAgency.isSelf && !isManaged ? (
                <div className="grid gap-4 rounded-[1.25rem] bg-(--bg-subtle) p-5">
                    <div className="flex items-center gap-3"><AgencyMark name={inviteAgency.name} logoUrl={inviteAgency.logoUrl} /><p className="font-semibold">{inviteAgency.name} quiere llevar tu página</p></div>
                    <div className="flex flex-wrap gap-2">
                        <button type="button" disabled={saving} onClick={() => void save({ operatorUserId: inviteAgency.id })} className="simple-chip simple-chip--ink">Dar acceso</button>
                        <button type="button" onClick={onInviteHandled} className="simple-chip">Ahora no</button>
                    </div>
                </div>
            ) : null}

            {isManaged ? (
                <div className="flex items-center gap-3">
                    <AgencyMark name={managerLabel} logoUrl={activeProfile?.operatorLogoUrl} />
                    <p className="min-w-0 flex-1 font-semibold break-words">{managerLabel}</p>
                    <button type="button" disabled={saving} onClick={() => void save({ operatorEmail: '' })} className="simple-chip simple-chip--soft">Quitar acceso</button>
                </div>
            ) : (
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (emailDraft.trim()) void save({ operatorEmail: emailDraft.trim() });
                    }}
                    className="flex flex-wrap gap-2"
                >
                    <input type="email" value={emailDraft} onChange={(e) => setEmailDraft(e.target.value)} aria-label="Correo de tu agencia" placeholder="Correo de tu agencia" className="form-input min-w-56 flex-1" />
                    <button type="submit" disabled={saving || !emailDraft.trim()} className="simple-chip simple-chip--ink">Dar acceso</button>
                </form>
            )}

            {auditLogs.length > 0 ? (
                <details>
                    <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Lo que ha hecho tu equipo</summary>
                    <ul className="grid gap-2 pt-2 text-sm text-(--fg-muted)">{auditLogs.slice(0, 8).map((log) => <li key={log.id}><span className="text-(--fg)">{log.actorName}</span>, {ROLE_ES[log.actorRole] ?? log.actorRole}: {log.summary}</li>)}</ul>
                </details>
            ) : null}
        </section>
    );
}
