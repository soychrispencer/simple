'use client';

import { useState } from 'react';
import { ModernSelect } from '@simple/ui';
import { PanelButton, PanelField, PanelNotice, PanelScrollModal } from '@simple/ui/panel';
import {
    sendAdminBulkEmail,
    sendAdminUserEmail,
    type AdminUserSnapshot,
} from '@/lib/api';
import { EMAIL_TEMPLATES } from './email-templates';
import {
    verticalLabel,
} from './user-domain';

type DialogProps = { onClose: () => void; onCompleted: () => void };

export function EmailUserDialog({ user, userIds, onClose, onCompleted }: DialogProps & { user?: AdminUserSnapshot; userIds?: string[] }) {
    const [templateId, setTemplateId] = useState('custom');
    const [subject, setSubject] = useState('');
    const [message, setMessage] = useState('');
    const [actionLabel, setActionLabel] = useState('');
    const [actionUrl, setActionUrl] = useState('');
    const [sending, setSending] = useState(false);
    const [error, setError] = useState('');
    const brandVertical = user?.likelySignupVertical ?? user?.primaryVertical ?? null;

    const applyTemplate = (id: string) => {
        setTemplateId(id);
        const template = EMAIL_TEMPLATES.find((item) => item.id === id);
        if (!template || template.id === 'custom') return;
        setSubject(template.subject);
        setMessage(user ? template.message.replaceAll('{{name}}', user.name || 'tu cuenta') : template.message);
        setActionLabel(template.actionLabel);
        setActionUrl(template.actionUrl);
    };

    const send = async () => {
        setSending(true);
        setError('');
        try {
            const payload = {
                subject: subject.trim(),
                message: message.trim(),
                actionLabel: actionLabel.trim() || undefined,
                actionUrl: actionUrl.trim() || undefined,
                brandVertical,
            };
            if (user) await sendAdminUserEmail(user.id, payload);
            else await sendAdminBulkEmail({ userIds: userIds ?? [], ...payload });
            onCompleted();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo enviar el correo.');
        } finally {
            setSending(false);
        }
    };

    return (
        <PanelScrollModal
            title={user ? `Correo a ${user.name}` : 'Correo masivo'}
            subtitle={user?.email ?? `${userIds?.length ?? 0} usuarios seleccionados`}
            onClose={onClose}
            size="lg"
            height="tall"
            footer={(
                <div className="modal-actions">
                    <PanelButton variant="secondary" onClick={onClose} disabled={sending}>Cancelar</PanelButton>
                    <PanelButton onClick={() => void send()} loading={sending} disabled={sending || subject.trim().length < 3 || message.trim().length < 5}>Enviar</PanelButton>
                </div>
            )}
        >
            <div className="space-y-4 p-5">
                <PanelField label="Plantilla"><ModernSelect value={templateId} onChange={applyTemplate} options={EMAIL_TEMPLATES.map((template) => ({ value: template.id, label: template.label }))} /></PanelField>
                <PanelField label="Asunto"><input className="form-input" value={subject} onChange={(event) => setSubject(event.target.value)} /></PanelField>
                <PanelField label="Mensaje"><textarea className="form-input min-h-40 resize-y py-2" value={message} onChange={(event) => setMessage(event.target.value)} /></PanelField>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[0.8fr_1.2fr]">
                    <PanelField label="Texto del botón"><input className="form-input" value={actionLabel} onChange={(event) => setActionLabel(event.target.value)} placeholder="Abrir panel" /></PanelField>
                    <PanelField label="Enlace"><input className="form-input" value={actionUrl} onChange={(event) => setActionUrl(event.target.value)} placeholder="https://..." /></PanelField>
                </div>
                <p className="text-sm text-(--fg-muted)">Marca: {brandVertical ? verticalLabel(brandVertical) : 'Simple'}</p>
                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            </div>
        </PanelScrollModal>
    );
}
