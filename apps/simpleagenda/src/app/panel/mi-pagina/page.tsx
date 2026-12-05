'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
    fetchAgendaProfile,
    saveAgendaProfile,
} from '@/lib/agenda-api';
import {
    buildSocialPayload,
    loadSocialLinksFromProfile,
    type SocialLink,
} from '@/lib/agenda-mi-negocio-social';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import {
    emptyAgendaSiteExtras,
    normalizeAgendaSiteExtras,
    type AgendaSiteExtras,
} from '@simple/utils';
import {
    BUSINESS_DESCRIPTION_FIELD,
    BUSINESS_PUBLIC_NAME_FIELD,
    BusinessPublicContactCard,
    PanelCard,
    PanelField,
    PanelSectionSaveFooter,
    businessProfileSaveSuccessMessage,
    type BusinessPublicContactForm,
} from '@simple/ui/panel';
import { AgendaMiNegocioLoading, AgendaMiNegocioShell } from '@/components/panel/agenda-mi-negocio-shell';
import { AgendaCredentialsCard } from '@/components/panel/agenda-site-extras-editor';
import {
    IconNotebook,
    IconSparkles,
    IconUser,
} from '@tabler/icons-react';

export default function PerfilConfigPage() {
    const vocab = useAgendaVocab();

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [error, setError] = useState('');
    const [slug, setSlug] = useState('');

    const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
    const [initialAvatarUrl, setInitialAvatarUrl] = useState<string | null>(null);

    const [form, setForm] = useState({
        displayName: '',
        headline: '',
        bio: '',
    });

    const [contactForm, setContactForm] = useState<BusinessPublicContactForm>({
        publicEmail: '',
        publicPhone: '',
        publicWhatsapp: '',
        websiteUrl: '',
    });
    const [socialLinks, setSocialLinks] = useState<SocialLink[]>([]);
    const [siteExtras, setSiteExtrasState] = useState<AgendaSiteExtras>(() => emptyAgendaSiteExtras());
    const setSiteExtras = (next: AgendaSiteExtras) => {
        setSaved(false);
        setError('');
        setSiteExtrasState(next);
    };

    useEffect(() => {
        const load = async () => {
            const profile = await fetchAgendaProfile();
            if (profile) {
                setSlug(profile.slug ?? '');
                setAvatarUrl(profile.avatarUrl ?? null);
                setInitialAvatarUrl(profile.avatarUrl ?? null);
                setForm({
                    displayName: profile.displayName ?? '',
                    headline: profile.headline ?? '',
                    bio: profile.bio ?? '',
                });
                setContactForm({
                    publicEmail: profile.publicEmail ?? '',
                    publicPhone: profile.publicPhone ?? '',
                    publicWhatsapp: profile.publicWhatsapp ?? '',
                    websiteUrl: profile.websiteUrl ?? '',
                });
                setSocialLinks(loadSocialLinksFromProfile(profile as unknown as Record<string, unknown>));
                setSiteExtrasState(normalizeAgendaSiteExtras(profile.siteExtras));
            }
            setLoading(false);
        };
        void load();
    }, []);

    const set = (key: keyof typeof form, value: string) => {
        setSaved(false);
        setError('');
        setForm((prev) => ({ ...prev, [key]: value }));
    };

    const setContact = (key: keyof BusinessPublicContactForm, value: string) => {
        setSaved(false);
        setError('');
        setContactForm((prev) => ({ ...prev, [key]: value }));
    };

    const handleSaveAll = async () => {
        if (saving) return;
        setError('');
        setSaved(false);

        if (!form.displayName.trim()) {
            setError(`Escribe el nombre público que verán tus ${vocab.clients}.`);
            return;
        }

        setSaving(true);
        try {
            const result = await saveAgendaProfile({
                ...form,
                headline: form.headline.trim() || null,
                ...(avatarUrl !== initialAvatarUrl ? { avatarUrl } : {}),
                ...contactForm,
                ...buildSocialPayload(socialLinks),
                // Solo trayectoria y convenios: las fotos se guardan en Diseño y compartir.
                siteExtras: (({ gallery: _gallery, ...rest }) => rest)(normalizeAgendaSiteExtras(siteExtras)),
            });
            if (!result.ok) {
                setError(result.error ?? 'No pudimos guardar tu perfil.');
                return;
            }
            setInitialAvatarUrl(avatarUrl);
            setSaved(true);
            window.dispatchEvent(new CustomEvent('simple:agenda-profile-changed'));
        } catch {
            setError('No pudimos comprobar el guardado. Revisa tu conexión e inténtalo de nuevo.');
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return (
            <AgendaMiNegocioLoading
                activeKey="informacion"
                title="Mi página"
                description={`Lo que ven tus ${vocab.clients}: quién eres, tu trayectoria y cómo contactarte.`}
                message="Cargando datos de tu perfil..."
            />
        );
    }

    return (
        <AgendaMiNegocioShell
            activeKey="informacion"
            title="Mi página"
            description={`Lo que ven tus ${vocab.clients}: quién eres, tu trayectoria y cómo contactarte.`}
        >
            <div className="grid min-w-0 gap-6">
                {/* 1. Identidad pública */}
                <div id="agenda-public-profile" className="scroll-mt-24">
                    <PanelCard size="lg" className="space-y-6">
                        <div className="flex flex-wrap items-center justify-between gap-4">
                            <div>
                                <h2 className="text-base font-semibold text-fg">Identidad pública</h2>
                                <p className="text-xs text-fg-muted">
                                    Así te verán tus {vocab.clients} en tu ficha y en tus recordatorios.
                                </p>
                                <div className="mt-1.5">
                                    <Link
                                        href="/panel/mi-pagina/diseno"
                                        className="text-xs font-semibold text-accent-ink hover:underline"
                                    >
                                        Logo, portada y fotos se editan en Diseño y compartir →
                                    </Link>
                                </div>
                            </div>

                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                            <PanelField
                                label={BUSINESS_PUBLIC_NAME_FIELD.label}
                                required
                                icon={<IconUser size={14} />}
                            >
                                <input
                                    type="text"
                                    value={form.displayName}
                                    onChange={(e) => set('displayName', e.target.value)}
                                    placeholder="Ej. Daniela Morales"
                                    className="form-input"
                                    disabled={saving}
                                />
                            </PanelField>

                            <PanelField
                                label="Especialidad o título corto"
                                icon={<IconSparkles size={14} />}
                            >
                                <input
                                    type="text"
                                    value={form.headline}
                                    onChange={(e) => set('headline', e.target.value)}
                                    maxLength={120}
                                    placeholder="Ej. Psicóloga Clínica · Terapia Adultos"
                                    className="form-input"
                                    disabled={saving}
                                />
                            </PanelField>

                            <PanelField
                                label={`${BUSINESS_DESCRIPTION_FIELD.label} (opcional)`}
                                hint="Aparecerá en tu ficha pública y página web."
                                icon={<IconNotebook size={14} />}
                                className="sm:col-span-2"
                            >
                                <textarea
                                    value={form.bio}
                                    onChange={(e) => set('bio', e.target.value)}
                                    placeholder={`Cuéntale a tus ${vocab.clients} sobre ti, tu enfoque y experiencia...`}
                                    rows={4}
                                    className="form-textarea"
                                    disabled={saving}
                                />
                            </PanelField>
                        </div>
                    </PanelCard>
                </div>

                {/* 2. Trayectoria y convenios */}
                <div id="trayectoria" className="scroll-mt-24">
                    <AgendaCredentialsCard value={siteExtras} onChange={setSiteExtras} disabled={saving} />
                </div>

                {/* 3. Contacto y redes */}
                <BusinessPublicContactCard
                    form={contactForm}
                    onFormChange={setContact}
                    socialLinks={socialLinks}
                    onSocialLinksChange={(links) => {
                        setSaved(false);
                        setError('');
                        setSocialLinks(links);
                    }}
                    disabled={saving}
                    contactResetKey={slug}
                />


                <PanelSectionSaveFooter
                    saving={saving}
                    saved={saved}
                    saveError={error || null}
                    onSave={() => void handleSaveAll()}
                    saveLabel="Guardar"
                    savedMessage={businessProfileSaveSuccessMessage('datos')}
                />
            </div>
        </AgendaMiNegocioShell>
    );
}
