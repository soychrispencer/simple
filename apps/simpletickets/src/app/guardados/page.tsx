'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { IconChevronRight } from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { MediaImage } from '@simple/ui/content';
import { SimpleLoading } from '@simple/ui/layout';
import { TicketsPage } from '@/components/layout/tickets-page';
import { EventGrid } from '@/components/public/event-card';
import { fetchCommunity, type CommunityState } from '@/lib/tickets-public-api';

export default function SavedPage() {
    const { isLoggedIn, authLoading, openAuth } = useAuth();
    const [state, setState] = useState<CommunityState | null>(null);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        if (!isLoggedIn) return;
        void fetchCommunity().then(setState).catch(() => setFailed(true));
    }, [isLoggedIn]);

    return (
        <TicketsPage>
            <div className="container-app simple-enter grid grid-cols-[minmax(0,1fr)] gap-6 pt-3 pb-12 lg:pt-8 lg:pb-16">
                <h1 className="type-page-title">Guardados</h1>
                {authLoading || (isLoggedIn && !state && !failed) ? <SimpleLoading /> : !isLoggedIn ? (
                    <div className="simple-card grid justify-items-start gap-2 p-6">
                        <p className="text-xl font-semibold tracking-tight">Guarda lo que quieres ver</p>
                        <p className="text-(--fg-muted)">Ingresa para guardar eventos y seguir a quienes los organizan.</p>
                        <button type="button" className="simple-chip simple-chip--ink mt-2" onClick={() => openAuth('login')}>Ingresar</button>
                    </div>
                ) : failed || !state ? (
                    <p className="simple-notice simple-notice--error">No pudimos cargar tus guardados. Recarga la página en un momento.</p>
                ) : (
                    <>
                        {state.favorites.length > 0 ? <EventGrid events={state.favorites} /> : (
                            <div className="simple-card grid justify-items-start gap-2 p-6">
                                <p className="text-xl font-semibold tracking-tight">Aún no guardas eventos</p>
                                <p className="text-(--fg-muted)">Toca el corazón en un evento y lo encontrarás aquí.</p>
                                <Link href="/" className="simple-chip simple-chip--ink mt-2">Ver eventos</Link>
                            </div>
                        )}
                        {state.following.length > 0 ? (
                            <section className="grid gap-4 lg:max-w-xl">
                                <h2 className="type-section-title">Sigues a</h2>
                                <ul className="simple-card px-5 py-2">
                                    {state.following.map((organizer) => (
                                        <li key={organizer.slug} className="simple-row">
                                            <Link href={`/organizador/${encodeURIComponent(organizer.slug)}`} className="simple-row__main">
                                                <span className="simple-row__icon overflow-hidden">{organizer.logoUrl ? <MediaImage src={organizer.logoUrl} alt="" className="size-full object-cover" /> : organizer.displayName.charAt(0)}</span>
                                                <span className="simple-row__title flex-1">{organizer.displayName}</span>
                                                <IconChevronRight size={20} className="shrink-0" aria-hidden />
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        ) : null}
                    </>
                )}
            </div>
        </TicketsPage>
    );
}
