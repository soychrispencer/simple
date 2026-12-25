'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { IconBrandWhatsapp, IconFlag, IconMail, IconPhone } from '@tabler/icons-react';
import { submitListingConversation } from '@simple/utils';
import { SimpleAction } from '../layout/simple-action';
import { ListingReportDialog } from './listing-report-dialog';

export type ListingContactUser = { name?: string | null } | null;

/** Mensaje y accesos directos para contactar a quien publica un aviso. */
export function PublicListingContactCard(props: {
    vertical: 'autos' | 'propiedades';
    /** Persona con sesión iniciada; sin sesión no puede enviar mensajes. */
    user: ListingContactUser;
    onLogin: () => void;
    listingId: string;
    listingTitle: string;
    seller?: {
        email: string;
        phone: string | null;
        whatsapp?: string | null;
    } | null;
}) {
    const router = useRouter();
    const { user } = props;
    const isLoggedIn = Boolean(user);
    const [message, setMessage] = useState(`Hola, me interesa ${props.listingTitle}. ¿Sigue disponible?`);
    const [submitting, setSubmitting] = useState(false);
    const [feedback, setFeedback] = useState<string | null>(null);
    const [reportOpen, setReportOpen] = useState(false);
    const [threadId, setThreadId] = useState<string | null>(null);

    const whatsappNumber = props.seller?.whatsapp?.trim() || props.seller?.phone?.trim() || null;
    const phoneNumber = props.seller?.phone?.trim() || null;
    const emailAddress = props.seller?.email?.trim() || null;

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!isLoggedIn) {
            props.onLogin();
            return;
        }

        setSubmitting(true);
        setFeedback(null);
        setThreadId(null);

        const result = await submitListingConversation(props.vertical, {
            listingId: props.listingId,
            message,
            contactName: user?.name?.trim() || undefined,
        });

        setSubmitting(false);
        if (!result.ok || !result.thread) {
            setFeedback(result.error || 'No pudimos enviar tu consulta.');
            return;
        }

        setThreadId(result.thread.id);
        setFeedback('Mensaje enviado. La respuesta te llega al chat.');
    }

    function handleQuickAction(source: 'whatsapp' | 'phone_call' | 'email') {
        if (source === 'whatsapp' && whatsappNumber) {
            const target = whatsappNumber.replace(/\D/g, '');
            window.open(`https://wa.me/${target}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
            setFeedback('Abriendo WhatsApp.');
            return;
        }

        if (source === 'phone_call' && phoneNumber) {
            window.location.href = `tel:${phoneNumber}`;
            setFeedback('Iniciando llamada.');
            return;
        }

        if (source === 'email' && emailAddress) {
            const subject = encodeURIComponent(`Consulta por ${props.listingTitle}`);
            const body = encodeURIComponent(message);
            window.location.href = `mailto:${emailAddress}?subject=${subject}&body=${body}`;
            setFeedback('Abriendo correo.');
        }
    }

    const templates = [
        { label: '¿Sigue disponible?', text: `Hola, me interesa ${props.listingTitle}. ¿Sigue disponible?` },
        { label: 'Quiero verlo', text: `Hola, me gustaría coordinar una visita por ${props.listingTitle}. ¿Qué días puedes?` },
    ];
    const channels = [
        { key: 'whatsapp' as const, available: whatsappNumber, label: 'Escribir por WhatsApp', icon: IconBrandWhatsapp },
        { key: 'phone_call' as const, available: phoneNumber, label: 'Llamar', icon: IconPhone },
        { key: 'email' as const, available: emailAddress, label: 'Enviar un correo', icon: IconMail },
    ].filter((channel) => channel.available);
    const failed = /no pudimos/i.test(feedback ?? '');

    return (
        <section className="simple-card grid gap-4 p-5" aria-label="Contacto">
            <form className="grid gap-3" onSubmit={(event) => void handleSubmit(event)}>
                <h2 className="text-xl font-semibold tracking-tight">Escríbele</h2>
                <div className="simple-scroll-row -mx-5 px-5">
                    {templates.map((template) => (
                        <button key={template.label} type="button" className="simple-chip simple-chip--soft" aria-pressed={message === template.text} onClick={() => setMessage(template.text)}>
                            {template.label}
                        </button>
                    ))}
                </div>
                <textarea className="form-textarea min-h-28" value={message} onChange={(event) => setMessage(event.target.value)} aria-label="Mensaje" required />
                <SimpleAction type="submit" disabled={!message.trim()} loading={submitting}>
                    {isLoggedIn ? 'Enviar mensaje' : 'Entrar y enviar'}
                </SimpleAction>
            </form>

            {channels.length > 0 ? (
                <div className="flex items-center gap-2">
                    <span className="mr-auto text-sm text-(--fg-muted)">O contáctale por</span>
                    {channels.map(({ key, label, icon: Icon }) => (
                        <button key={key} type="button" className="simple-round simple-round--muted" aria-label={label} title={label} onClick={() => handleQuickAction(key)}>
                            <Icon size={20} aria-hidden />
                        </button>
                    ))}
                </div>
            ) : null}

            {feedback ? <p role="status" className={failed ? 'text-sm text-(--color-error)' : 'text-sm text-(--fg-muted)'}>{feedback}</p> : null}
            {threadId && isLoggedIn ? (
                <button type="button" className="simple-link justify-self-start" onClick={() => router.push(`/panel/mensajes?thread=${encodeURIComponent(threadId)}`)}>Abrir el chat</button>
            ) : null}

            <button type="button" onClick={() => setReportOpen(true)} className="inline-flex min-h-11 items-center gap-1.5 justify-self-start text-sm text-(--fg-muted) hover:text-(--fg)">
                <IconFlag size={16} aria-hidden /> Reportar publicación
            </button>
            <ListingReportDialog open={reportOpen} listingId={props.listingId} title={props.listingTitle} onClose={() => setReportOpen(false)} />
        </section>
    );
}
