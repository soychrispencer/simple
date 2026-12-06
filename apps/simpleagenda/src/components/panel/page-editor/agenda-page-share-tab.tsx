'use client';

import { useState } from 'react';
import { IconBrandGoogle, IconCheck, IconCode, IconCopy, IconEyeOff, IconSearch } from '@tabler/icons-react';
import { PanelButton, PanelNotice } from '@simple/ui/panel';
import {
    normalizeGoogleReviewUrl,
    type OperatorSiteLandingContent,
    type OperatorSiteLandingGenerationTarget,
} from '@simple/utils';
import type { AgendaProfile } from '@/lib/agenda-api';
import type { AgendaPageProfileDraft } from '@/lib/agenda-page-draft';
import { AgendaPublicLinkPanel } from '@/components/panel/agenda-public-link-panel';
import { AgendaCustomDomainCard } from '@/components/panel/agenda-custom-domain-card';
import { AiButton, EditorBlock, fieldClassName, ProLockedBlock, TextField } from './page-editor-ui';
import type { AgendaPageAi } from './agenda-page-content-tab';

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://simpleagenda.app').replace(/\/$/, '');

function CopyBox({ label, value, multiline }: { label: string; value: string; multiline?: boolean }) {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1800);
        } catch {
            setCopied(false);
        }
    };
    return (
        <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-fg">{label}</span>
                <button type="button" onClick={() => void copy()} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-accent-ink hover:bg-(--accent-subtle)">
                    {copied ? <IconCheck size={14} aria-hidden /> : <IconCopy size={14} aria-hidden />}
                    {copied ? 'Copiado' : 'Copiar'}
                </button>
            </div>
            {multiline ? (
                <textarea readOnly value={value} rows={4} className={`${fieldClassName} mt-0 font-mono text-xs`} onFocus={(event) => event.currentTarget.select()} />
            ) : (
                <input readOnly value={value} className={`${fieldClassName} mt-0 font-mono text-xs`} onFocus={(event) => event.currentTarget.select()} />
            )}
        </div>
    );
}

export function AgendaPageShareTab({
    profile, isPro, draft, onDraftChange, content, onContentChange, ai, previewUrl, onHidePage, hiding, disabled,
}: {
    profile: AgendaProfile;
    isPro: boolean;
    draft: AgendaPageProfileDraft;
    onDraftChange: (patch: Partial<AgendaPageProfileDraft>) => void;
    content: OperatorSiteLandingContent;
    onContentChange: <K extends keyof OperatorSiteLandingContent>(field: K, value: OperatorSiteLandingContent[K]) => void;
    ai: AgendaPageAi;
    previewUrl: string;
    onHidePage: () => void;
    hiding: boolean;
    disabled?: boolean;
}) {
    const [confirmHide, setConfirmHide] = useState(false);
    const [reviewInput, setReviewInput] = useState(draft.siteExtras.googleReviewUrl);
    const slug = profile.slug || 'tu-link';
    const pageUrl = profile.customDomain && profile.customDomainStatus === 'verified' ? `https://${profile.customDomain}` : `${APP_URL}/${slug}`;
    const embedUrl = `${APP_URL}/${slug}/reservar`;
    const iframeCode = `<iframe src="${embedUrl}" title="Reserva con ${draft.displayName || 'nosotros'}" style="width:100%;min-height:720px;border:0" loading="lazy"></iframe>`;
    const buttonCode = `<a href="${pageUrl}" target="_blank" rel="noopener" style="display:inline-block;padding:12px 20px;border-radius:12px;background:#002E32;color:#fff;font:600 15px/1.2 system-ui,sans-serif;text-decoration:none">Reservar hora</a>`;
    const instagramUrl = `${pageUrl}?utm_source=instagram&utm_medium=bio`;

    const seoTitle = content.seoTitle.trim() || `${draft.displayName || 'Tu negocio'}${profile.profession ? ` — ${profile.profession}` : ''}`;
    const seoDescription = content.seoDescription.trim()
        || (draft.bio ?? '').trim().slice(0, 160)
        || `Reserva tu hora online con ${draft.displayName || 'este profesional'}. Disponibilidad en tiempo real.`;

    const reviewUrl = draft.siteExtras.googleReviewUrl;
    const reviewInvalid = reviewInput.trim() !== '' && !normalizeGoogleReviewUrl(reviewInput);
    const seoError = ai.error?.target === ('seo' as OperatorSiteLandingGenerationTarget) ? ai.error.message : null;

    return (
        <div className="space-y-5">
            <div id="agenda-public-link" className="scroll-mt-24">
                <AgendaPublicLinkPanel previewUrl={previewUrl} />
            </div>
            <AgendaCustomDomainCard profile={profile} />

            {/* Google */}
            {isPro ? (
                <EditorBlock
                    title="Cómo apareces en Google"
                    description="El título y la descripción que se ven al buscarte o al compartir tu link."
                    badge={<AiButton onClick={() => ai.run('seo')} busy={ai.busy === 'seo'} reason={ai.blockedReason} disabled={Boolean(ai.blockedReason) || Boolean(ai.busy) || disabled} />}
                >
                    <div className="space-y-1 rounded-xl border border-(--border) bg-(--bg-subtle) p-3.5">
                        <p className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                            <IconSearch size={12} aria-hidden /> {pageUrl.replace(/^https?:\/\//, '')}
                        </p>
                        <p className="text-sm font-semibold text-blue-700 dark:text-blue-400">{seoTitle}</p>
                        <p className="line-clamp-2 text-xs text-fg-secondary">{seoDescription}</p>
                    </div>
                    <TextField label="Título en Google" value={content.seoTitle} onChange={(value) => onContentChange('seoTitle', value)} maxLength={65} placeholder={seoTitle} disabled={disabled} />
                    <TextField label="Descripción en Google" value={content.seoDescription} onChange={(value) => onContentChange('seoDescription', value)} maxLength={170} rows={2} placeholder={seoDescription} disabled={disabled} />
                    {seoError ? <PanelNotice tone="error">{seoError}</PanelNotice> : null}
                </EditorBlock>
            ) : (
                <ProLockedBlock title="Cómo apareces en Google" description="Elige el título y la descripción que se ven al buscarte." />
            )}

            {/* Insertar en otras webs */}
            {isPro ? (
                <EditorBlock
                    title="Tu reserva en otras webs"
                    description="Para que te reserven desde tu web, tu blog o tu Instagram sin pasar por otra página."
                    badge={<IconCode size={18} className="text-fg-muted" aria-hidden />}
                >
                    <CopyBox label="Calendario de reservas (pégalo en tu web)" value={iframeCode} multiline />
                    <CopyBox label="Botón «Reservar hora»" value={buttonCode} multiline />
                    <CopyBox label="Link para la bio de Instagram" value={instagramUrl} />
                    <p className="text-xs text-fg-muted">
                        Funciona en WordPress, Wix, Squarespace o cualquier web que acepte código HTML. Las reservas llegan a tu agenda igual que las de tu página.
                    </p>
                </EditorBlock>
            ) : (
                <ProLockedBlock title="Tu reserva en otras webs" description="Inserta tu calendario de reservas en tu web o blog." />
            )}

            {/* Reseñas en Google */}
            {isPro ? (
                <EditorBlock
                    title="Reseñas en Google"
                    description="Pega el link para dejarte una reseña en tu ficha de Google. Quien te califique con 5 estrellas en la encuesta verá una invitación a dejarla también en Google."
                    badge={<IconBrandGoogle size={18} className="text-fg-muted" aria-hidden />}
                >
                    <label className="block text-sm font-medium text-fg">
                        Link para dejar una reseña
                        <input
                            className={fieldClassName}
                            value={reviewInput}
                            disabled={disabled}
                            placeholder="https://g.page/r/…/review"
                            onChange={(event) => {
                                const value = event.target.value;
                                setReviewInput(value);
                                const normalized = normalizeGoogleReviewUrl(value);
                                if (normalized || !value.trim()) onDraftChange({ siteExtras: { ...draft.siteExtras, googleReviewUrl: normalized } });
                            }}
                        />
                        <span className="mt-1 block text-xs font-normal text-fg-muted">
                            {reviewInvalid
                                ? 'Pega un link de Google que empiece con https:// (g.page, maps.app.goo.gl o google.com).'
                                : 'Encuéntralo en tu Perfil de Empresa de Google › «Pedir reseñas». Se activa al publicar cambios.'}
                        </span>
                    </label>
                    {reviewUrl ? (
                        <div className="flex flex-wrap items-center gap-4">
                            <img
                                src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&margin=8&data=${encodeURIComponent(reviewUrl)}`}
                                alt="Código QR para dejar una reseña en Google"
                                width={120}
                                height={120}
                                className="rounded-xl border border-(--border) bg-white"
                            />
                            <div className="min-w-0 flex-1">
                                <CopyBox label="Compártelo por WhatsApp o imprímelo en tu consulta" value={reviewUrl} />
                            </div>
                        </div>
                    ) : null}
                </EditorBlock>
            ) : (
                <ProLockedBlock title="Reseñas en Google" description="Invita a tus mejores clientes a dejarte una reseña en Google." />
            )}

            {/* Visibilidad */}
            {profile.isPublished ? (
                <EditorBlock title="Ocultar mi página" description="Nadie podrá ver tu página ni reservar hasta que la vuelvas a publicar. Tus citas no cambian.">
                    {confirmHide ? (
                        <div className="flex flex-wrap items-center gap-2">
                            <PanelButton variant="secondary" disabled={hiding} onClick={() => { setConfirmHide(false); onHidePage(); }}>
                                <IconEyeOff size={15} aria-hidden /> {hiding ? 'Ocultando…' : 'Sí, ocultar'}
                            </PanelButton>
                            <PanelButton variant="ghost" onClick={() => setConfirmHide(false)}>Cancelar</PanelButton>
                        </div>
                    ) : (
                        <div>
                            <PanelButton variant="secondary" disabled={hiding} onClick={() => setConfirmHide(true)}>
                                <IconEyeOff size={15} aria-hidden /> Ocultar mi página
                            </PanelButton>
                        </div>
                    )}
                </EditorBlock>
            ) : null}
        </div>
    );
}
