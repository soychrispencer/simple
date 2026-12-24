'use client';

import { useState } from 'react';
import { ModernSelect } from '@simple/ui';
import { PanelButton, PanelNotice, PanelScrollModal } from '@simple/ui/panel';
import {
    sendAdminBulkEmail,
    sendAdminUserEmail,
    updateAdminUser,
    updateAdminUserSubscriptions,
    type AdminUserRole,
    type AdminUserSnapshot,
    type AdminUserStatus,
} from '@/lib/api';
import { EMAIL_TEMPLATES } from './email-templates';
import {
    dateInputToIso,
    getSubscriptionSummary,
    PLAN_OPTIONS,
    PRIMARY_VERTICAL_OPTIONS,
    ROLE_OPTIONS,
    STATUS_OPTIONS,
    SUBSCRIPTION_STATUS_OPTIONS,
    toDateInputValue,
    verticalLabel,
    type PrimaryVerticalValue,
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
                <div className="flex justify-end gap-2 px-5 py-4">
                    <PanelButton variant="secondary" onClick={onClose} disabled={sending}>Cancelar</PanelButton>
                    <PanelButton onClick={() => void send()} loading={sending} disabled={sending || subject.trim().length < 3 || message.trim().length < 5}>Enviar</PanelButton>
                </div>
            )}
        >
            <div className="space-y-4 p-5">
                <Field label="Plantilla"><ModernSelect value={templateId} onChange={applyTemplate} options={EMAIL_TEMPLATES.map((template) => ({ value: template.id, label: template.label }))} /></Field>
                <Field label="Asunto"><input className="form-input" value={subject} onChange={(event) => setSubject(event.target.value)} /></Field>
                <Field label="Mensaje"><textarea className="form-input min-h-40 resize-y py-2" value={message} onChange={(event) => setMessage(event.target.value)} /></Field>
                <div className="grid gap-3 sm:grid-cols-[0.8fr_1.2fr]">
                    <Field label="Texto del botón"><input className="form-input" value={actionLabel} onChange={(event) => setActionLabel(event.target.value)} placeholder="Abrir panel" /></Field>
                    <Field label="Enlace"><input className="form-input" value={actionUrl} onChange={(event) => setActionUrl(event.target.value)} placeholder="https://..." /></Field>
                </div>
                <p className="text-xs text-[var(--fg-muted)]">Marca: {brandVertical ? verticalLabel(brandVertical) : 'SimplePlataforma'}</p>
                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            </div>
        </PanelScrollModal>
    );
}

type SubscriptionFields = { plan: string; status: string; expiresAt: string; trialEndsAt: string };
type SubscriptionForm = {
    agenda: { plan: string; status: string; expiresAt: string; whatsappExtraCredits: string };
    autos: { plan: string; status: string; expiresAt: string };
    propiedades: { plan: string; status: string; expiresAt: string };
    serenatas: { provider: SubscriptionFields; musician: SubscriptionFields };
};

function subscriptionFormFor(user: AdminUserSnapshot, accountId: string): SubscriptionForm {
    const account = user.accounts.find((item) => item.id === accountId);
    const subscriptions = account?.subscriptions ?? (user.accounts.length === 0 ? user.subscriptions : undefined);
    const personalSubscriptions = user.accounts.find((item) => item.isPersonal)?.subscriptions;
    const serenatasProviderSubscription = personalSubscriptions?.serenatasProvider
        ?? user.subscriptions?.serenatasProvider
        ?? personalSubscriptions?.serenatas
        ?? user.subscriptions?.serenatas;
    const serenatasMusicianSubscription = personalSubscriptions?.serenatasMusician
        ?? user.subscriptions?.serenatasMusician;
    const serenatasFields = (
        subscription: typeof serenatasProviderSubscription,
        trialEndsAt?: string | null,
    ): SubscriptionFields => ({
        plan: subscription?.planId ?? 'free',
        status: subscription?.status ?? 'cancelled',
        expiresAt: toDateInputValue(subscription?.expiresAt),
        trialEndsAt: toDateInputValue(trialEndsAt),
    });
    return {
        agenda: {
            plan: subscriptions?.agenda?.plan === 'pro_plus' ? 'pro' : (subscriptions?.agenda?.plan ?? 'free'),
            status: subscriptions?.agenda?.status ?? 'free',
            expiresAt: toDateInputValue(subscriptions?.agenda?.expiresAt),
            whatsappExtraCredits: String(user.agendaProfile?.whatsappExtraCredits ?? 0),
        },
        autos: { plan: subscriptions?.autos?.planId ?? 'free', status: subscriptions?.autos?.status ?? 'cancelled', expiresAt: toDateInputValue(subscriptions?.autos?.expiresAt) },
        propiedades: { plan: subscriptions?.propiedades?.planId ?? 'free', status: subscriptions?.propiedades?.status ?? 'cancelled', expiresAt: toDateInputValue(subscriptions?.propiedades?.expiresAt) },
        serenatas: {
            provider: serenatasFields(serenatasProviderSubscription, user.serenatas?.trialEndsAt),
            musician: serenatasFields(serenatasMusicianSubscription, user.serenatas?.musicianTrialEndsAt),
        },
    };
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
    return (
        <label className={`block space-y-1.5 ${className ?? ''}`}>
            <span className="text-xs font-medium text-[var(--fg-muted)]">{label}</span>
            {children}
        </label>
    );
}
