'use client';

import { fmtDateMedium } from '@simple/utils';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconLoader2 } from '@tabler/icons-react';
import { SimpleTabs } from '@simple/ui/layout';
import { countTitle, PanelCard, PanelEmptyState, PanelPeopleList, PanelPersonHeader, PanelSearchField, PanelSectionPage, PanelTimeline, RelationshipNotesPanel } from '@simple/ui/panel';
import {
    serenatasApi,
    type OwnerContact,
    type OwnerContactDetail,
    type Serenata,
} from '@/lib/serenatas-api';
import { panelSectionHref } from '@/lib/panel-routes';
import { money, serenataStatusLabel } from '@/components/panel/shared';

const TIMELINE_LABELS: Record<string, string> = {
    'relationship.created': 'Primer contacto',
    'serenata.requested': 'Solicitud por Simple',
    'serenata.created': 'Serenata registrada',
    'serenata.offer_sent': 'Oferta enviada',
    'serenata.offer_accepted': 'Oferta aceptada',
    'serenata.status_changed': 'Cambio de estado',
    'serenata.reviewed': 'Reseña del cliente',
    'serenata.setlist_confirmed': 'Repertorio confirmado',
    'payment.paid': 'Pago recibido',
    'payment.recorded': 'Pago registrado',
    'payment.refunded': 'Pago devuelto',
    'conversation.started': 'Conversación iniciada',
    'conversation.message_sent': 'Mensaje enviado',
    'note.written': 'Nota interna',
};

function sourceLabel(sources: string[]) {
    const own = sources.includes('own_lead');
    const app = sources.includes('platform_lead');
    if (own && app) return 'Tuyo y por Simple';
    if (own) return 'Tuyo';
    return app ? 'Por Simple' : null;
}

function serenataCount(contact: { serenataCount: number }) {
    return `${contact.serenataCount} ${contact.serenataCount === 1 ? 'serenata' : 'serenatas'}`;
}

function statusLabel(status: string) {
    return serenataStatusLabel(status as Serenata['status']);
}

function timelineLabel(type: string) {
    return TIMELINE_LABELS[type] ?? type;
}

function timelineSecondary(event: OwnerContactDetail['events'][number]) {
    const payload = event.payload ?? {};
    const parts: string[] = [];
    if (typeof payload.fromStatus === 'string' && typeof payload.toStatus === 'string') {
        parts.push(`${statusLabel(payload.fromStatus)} a ${statusLabel(payload.toStatus)}`);
    } else if (typeof payload.toStatus === 'string') {
        parts.push(statusLabel(payload.toStatus));
    }
    if (typeof payload.rating === 'number') parts.push(`${payload.rating}★`);
    if (typeof payload.reason === 'string' && payload.reason.trim()) {
        parts.push(payload.reason.trim());
    }
    return parts.join(' · ');
}

function formatOccurredAt(value: string) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat('es-CL', {
        dateStyle: 'medium',
        timeStyle: 'short',
    }).format(date);
}

function ContactDetail({
    contactId,
    onBack,
}: {
    contactId: string;
    onBack: () => void;
}) {
    const [detail, setDetail] = useState<OwnerContactDetail | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [tab, setTab] = useState<'serenatas' | 'historial' | 'notas'>('serenatas');

    useEffect(() => {
        let cancelled = false;
        void (async () => {
            setLoading(true);
            setError(null);
            const response = await serenatasApi.ownerContactDetail(contactId);
            if (cancelled) return;
            if (!response.ok || !response.contact) {
                setError(response.error || 'No encontramos este contacto.');
                setDetail(null);
            } else {
                setDetail({
                    contact: response.contact,
                    serenatas: response.serenatas ?? [],
                    events: response.events ?? [],
                });
            }
            setLoading(false);
        })();
        return () => {
            cancelled = true;
        };
    }, [contactId]);

    if (loading) {
        return (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-fg-muted">
                <IconLoader2 size={18} className="animate-spin" />
                Cargando contacto…
            </div>
        );
    }

    if (error || !detail) {
        return (
            <PanelPersonHeader back="Clientes" onBack={onBack} name="No encontramos a esta persona" detail={error} />
        );
    }

    const { contact, serenatas, events } = detail;

    return (
        <div className="space-y-5">
            <PanelPersonHeader
                back="Clientes"
                onBack={onBack}
                name={contact.displayName}
                phone={contact.phone}
                detail={[contact.phone, contact.email, sourceLabel(contact.sources), serenataCount(contact)].filter(Boolean).join(', ')}
            />

            <SimpleTabs
                label={`Ficha de ${contact.displayName}`}
                value={tab}
                onChange={setTab}
                items={[
                    { id: 'serenatas', label: 'Serenatas', count: serenatas.length || null },
                    { id: 'historial', label: 'Historial' },
                    { id: 'notas', label: 'Notas' },
                ]}
            />

            {tab === 'notas' ? (
                <RelationshipNotesPanel vertical="serenatas" personId={contactId} />
            ) : tab === 'serenatas' ? (
                serenatas.length === 0 ? (
                    <PanelCard className="p-6 text-sm text-fg-muted">Sin serenatas asociadas.</PanelCard>
                ) : (
                    <ul className="simple-card px-5 py-2">
                        {serenatas.map((item) => (
                            <li key={item.id} className="simple-row">
                                <div className="min-w-0 flex-1">
                                    <p className="simple-row__title">{[item.recipientName, item.comuna].filter(Boolean).join(', ')}</p>
                                    <p className="simple-row__detail">
                                        {[
                                            statusLabel(item.status),
                                            item.eventDate ? `${fmtDateMedium(`${item.eventDate.slice(0, 10)}T12:00:00`)}${item.eventTime ? ` ${item.eventTime.slice(0, 5)}` : ''}` : null,
                                            item.price != null ? money(item.price) : null,
                                        ].filter(Boolean).join(', ')}
                                    </p>
                                </div>
                                <Link
                                    href={panelSectionHref(
                                        item.status === 'scheduled' || item.status === 'completed' ? 'agenda' : 'solicitudes',
                                        { serenata: item.id },
                                    )}
                                    className="simple-chip simple-chip--soft shrink-0"
                                >
                                    Abrir
                                </Link>
                            </li>
                        ))}
                    </ul>
                )
            ) : events.length === 0 ? (
                <PanelCard className="p-6 text-sm text-fg-muted">
                    Aquí queda cada solicitud, pago y cambio.
                </PanelCard>
            ) : (
                <PanelTimeline
                    items={events.map((event) => ({
                        key: event.id,
                        title: timelineLabel(event.type),
                        detail: timelineSecondary(event) || undefined,
                        when: formatOccurredAt(event.occurredAt),
                        dateTime: event.occurredAt,
                    }))}
                />
            )}
        </div>
    );
}

export function ContactosView() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const selectedId = searchParams.get('contacto');

    const [items, setItems] = useState<OwnerContact[]>([]);
    const [loading, setLoading] = useState(true);
    const [query, setQuery] = useState('');

    useEffect(() => {
        let cancelled = false;
        void (async () => {
            setLoading(true);
            const response = await serenatasApi.ownerContacts();
            if (!cancelled) {
                setItems(response.ok ? response.items : []);
                setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    const filtered = useMemo(() => {
        const needle = query.trim().toLowerCase();
        if (!needle) return items;
        return items.filter((item) => {
            const hay = [item.displayName, item.phone ?? '', item.email ?? ''].join(' ').toLowerCase();
            return hay.includes(needle);
        });
    }, [items, query]);

    const openContact = (id: string) => {
        router.push(panelSectionHref('contactos', { contacto: id }));
    };

    const clearContact = () => {
        router.push(panelSectionHref('contactos'));
    };

    if (selectedId) {
        return <ContactDetail contactId={selectedId} onBack={clearContact} />;
    }

    return (
        <PanelSectionPage title={countTitle(items.length, 'cliente', 'clientes')}>
            {loading ? (
                <div className="flex items-center justify-center gap-2 py-16 text-sm text-fg-muted">
                    <IconLoader2 size={18} className="animate-spin" />
                    Cargando clientes…
                </div>
            ) : items.length === 0 ? (
                <PanelCard><PanelEmptyState title="Aún no hay nadie" description="Quien te contrate o a quien le registres una serenata aparecerá aquí." /></PanelCard>
            ) : (
                <div className="space-y-4">
                    <PanelSearchField className="sm:w-80" label="Buscar clientes" placeholder="Nombre, teléfono o correo" value={query} onChange={setQuery} />
                    {filtered.length === 0 ? (
                        <PanelCard><PanelEmptyState title="Sin resultados" description={`Nadie coincide con «${query}».`} /></PanelCard>
                    ) : (
                        <PanelPeopleList
                            label="Clientes"
                            people={filtered.map((contact) => ({
                                key: contact.id,
                                name: contact.displayName,
                                detail: [contact.phone ?? contact.email, sourceLabel(contact.sources)].filter(Boolean).join(', '),
                                phone: contact.phone,
                                value: serenataCount(contact),
                                valueDetail: contact.lastEventDate ? `${statusLabel(contact.lastStatus)}, ${fmtDateMedium(`${contact.lastEventDate.slice(0, 10)}T12:00:00`)}` : statusLabel(contact.lastStatus),
                                onOpen: () => openContact(contact.id),
                            }))}
                        />
                    )}
                </div>
            )}
        </PanelSectionPage>
    );
}
