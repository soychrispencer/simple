import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { agendaNoShowPolicySentence, bookingTermsFromRecord } from '@simple/utils';
import { NotPublishedPage } from '../not-published-page';
import { getProfessionalProfile } from '../profile-data';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
    const { slug } = await params;
    const result = await getProfessionalProfile(slug);
    return {
        title: result.status === 'found' ? `Políticas de ${result.profile.displayName}` : 'Políticas y condiciones',
        robots: { index: false, follow: false },
    };
}

/** Políticas y condiciones del profesional: el enlace que llega en el correo de la reserva. */
export default async function AgendaPoliciesPage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    const result = await getProfessionalProfile(slug);
    if (result.status === 'not_found') return notFound();
    if (result.status === 'not_published') return <NotPublishedPage displayName={result.displayName} />;
    if (result.status === 'unavailable') throw new Error('No se pudo cargar la página.');

    const { profile } = result;
    const hours = Math.max(0, Number(profile.cancellationHours ?? profile.noShowPolicy?.cancellationHours ?? 24));
    const terms = bookingTermsFromRecord(profile);
    const noShow = profile.noShowPolicy
        ? agendaNoShowPolicySentence(profile.noShowPolicy.policy, profile.noShowPolicy.cancellationHours)
        : null;

    return (
        <div className="min-h-screen px-4 py-10" style={{ background: 'var(--bg)', color: 'var(--fg)' }}>
            <div className="mx-auto max-w-2xl">
                <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>{profile.displayName}</p>
                <h1 className="mt-1 text-2xl font-semibold tracking-tight">Políticas y condiciones</h1>

                <section className="mt-6 rounded-2xl border p-5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                    <h2 className="text-base font-semibold">Cambios y cancelaciones</h2>
                    <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed" style={{ color: 'var(--fg-secondary)' }}>
                        <li>
                            {hours > 0
                                ? `Puedes cambiar la hora o cancelar hasta ${hours} h antes, desde el enlace de tu correo de confirmación.`
                                : 'Puedes cambiar la hora o cancelar desde el enlace de tu correo de confirmación.'}
                        </li>
                        {noShow ? <li>{noShow}</li> : null}
                    </ul>
                </section>

                {terms ? (
                    <section className="mt-4 rounded-2xl border p-5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                        <h2 className="text-base font-semibold">Condiciones de {profile.displayName}</h2>
                        <div className="mt-2 whitespace-pre-line text-sm leading-relaxed" style={{ color: 'var(--fg-secondary)' }}>
                            {terms}
                        </div>
                    </section>
                ) : null}

                <Link
                    href={`/${encodeURIComponent(slug)}`}
                    className="mt-6 inline-flex h-11 items-center rounded-xl px-5 text-sm font-semibold"
                    style={{ background: 'var(--button-primary-bg)', color: 'var(--button-primary-color)' }}
                >
                    Ir a la página de reservas
                </Link>
            </div>
        </div>
    );
}
