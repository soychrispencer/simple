'use client';

import { MediaImage } from '@simple/ui/content';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAuth } from '@simple/auth';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { EventCard } from '@/components/public/event-card';
import { fetchCommunity, type CommunityState } from '@/lib/tickets-public-api';

export default function SavedPage() {
    const { isLoggedIn, openAuth } = useAuth();
    const [state, setState] = useState<CommunityState | null>(null);
    useEffect(() => { void fetchCommunity().then(setState).catch(() => setState(null)); }, [isLoggedIn]);
    return (
        <>
            <Header variant="site" />
            <main className="container-app flex-1 space-y-8 py-10">
                <h1 className="type-public-title">Guardados</h1>
                {state?.authenticated ? (
                    <>
                        {state.favorites.length
                            ? <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">{state.favorites.map((e) => <EventCard key={e.id} event={e} />)}</div>
                            : <div className="tickets-card p-8 text-center text-sm text-(--fg-secondary)"><p>Toca “Guardar” en un evento y lo encontrarás aquí.</p><Link href="/#eventos" className="tk-btn mt-4">Ver eventos</Link></div>}
                        {state.following.length ? (
                            <section><h2 className="mb-3 text-lg font-semibold text-(--fg)">Organizadores que sigues</h2>
                                <div className="flex flex-wrap gap-2">{state.following.map((f) => <Link key={f.slug} href={`/organizador/${encodeURIComponent(f.slug)}`} className="tk-btn-ghost">{f.logoUrl ? <MediaImage src={f.logoUrl} alt="" className="h-5 w-5 rounded object-cover" /> : null}{f.displayName}</Link>)}</div>
                            </section>
                        ) : null}
                    </>
                ) : (
                    <div className="tickets-card p-8 text-center text-sm text-(--fg-secondary)"><p>Inicia sesión para guardar eventos y seguir a tus organizadores favoritos.</p><button type="button" className="tk-btn mt-4" onClick={() => openAuth('login')}>Iniciar sesión</button></div>
                )}
            </main>
            <Footer />
        </>
    );
}
