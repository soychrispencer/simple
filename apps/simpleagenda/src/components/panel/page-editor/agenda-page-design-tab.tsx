'use client';

import type { CSSProperties } from 'react';
import {
    IconCheck,
    IconDeviceDesktop,
    IconMoon,
    IconSun,
} from '@tabler/icons-react';
import { OperatorSiteLayoutPreview, PanelCard } from '@simple/ui/panel';
import {
    normalizeOperatorSiteAccentHex,
    OPERATOR_SITE_ACCENT_OPTIONS,
    operatorSiteAccentCssValue,
    resolveOperatorSiteIndustry,
    type OperatorSiteLandingAppearance,
    type OperatorSiteLayout,
} from '@simple/utils';
import type { AgendaProfile } from '@/lib/agenda-api';

const LAYOUT_OPTIONS: Array<{
    id: OperatorSiteLayout;
    name: string;
    description: string;
}> = [
    {
        id: 'booking',
        name: 'Reserva directa',
        description: 'Portada con tus servicios listos para agendar al instante.',
    },
    {
        id: 'portfolio',
        name: 'Portada visual',
        description: 'Banner amplio, vitrina horizontal y enfoque editorial.',
    },
    {
        id: 'studio',
        name: 'Perfil compacto',
        description: 'Encabezado limpio y grilla moderna tipo tarjeta.',
    },
];

/** Verde con que nace la página si no se elige otro color. */
const AUTO_ACCENT = '#6D9F32';

/** Estilo, color y tema de la página (Pro). Portada y logo se editan en Contenido › Portada. */
export function AgendaPageDesignTab({ profile, appearance, onChange, disabled }: {
    profile: AgendaProfile;
    appearance: OperatorSiteLandingAppearance;
    onChange: <K extends keyof OperatorSiteLandingAppearance>(field: K, value: OperatorSiteLandingAppearance[K]) => void;
    disabled?: boolean;
}) {
    const operation = disabled;
    const changeAppearance = onChange;
    const customColor = normalizeOperatorSiteAccentHex(appearance.accentColor);
    const accentOption = OPERATOR_SITE_ACCENT_OPTIONS.find((option) => option.id === appearance.accentColor);
    const accentSelection = customColor ? 'custom' : accentOption && accentOption.id !== 'teal' ? accentOption.id : 'auto';
    const currentAccentHex = accentSelection === 'auto' ? AUTO_ACCENT : operatorSiteAccentCssValue(appearance.accentColor);
    const industry = resolveOperatorSiteIndustry(`${profile.operatorSubtype ?? ''} ${profile.profession ?? ''}`).id;
    const recommendedLayout: OperatorSiteLayout = industry === 'beauty' ? 'portfolio' : industry === 'fitness' || industry === 'education' ? 'studio' : 'booking';

    return (
        <PanelCard size="lg" className="space-y-6">
                            {/* Composición visual */}
                            <div>
                                <div className="mb-3">
                                    <h2 className="text-sm font-semibold text-fg">Estilo de página</h2>
                                    <p className="text-xs text-fg-muted">Elige cómo se presenta tu portada y tus servicios.</p>
                                </div>
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                    {LAYOUT_OPTIONS.map((option) => {
                                        const selected = appearance.layout === option.id;
                                        const isRecommended = recommendedLayout === option.id;
                                        return (
                                            <button
                                                key={option.id}
                                                type="button"
                                                disabled={!!operation}
                                                onClick={() => changeAppearance('layout', option.id)}
                                                className={`flex flex-col items-start gap-2.5 rounded-2xl border p-3 text-left transition ${
                                                    selected
                                                        ? 'border-(--accent) bg-(--accent-subtle)/40 ring-2 ring-(--accent-subtle)'
                                                        : 'border-(--border) bg-(--surface) hover:border-(--fg-muted)/40'
                                                }`}
                                            >
                                                <div className="w-full">
                                                    <OperatorSiteLayoutPreview layout={option.id} imageUrl={profile.coverUrl ?? profile.avatarUrl ?? undefined} name={profile.displayName ?? undefined} profession={profile.profession ?? undefined} accentColor={currentAccentHex} />
                                                </div>
                                                <div className="w-full">
                                                    <div className="flex items-center justify-between gap-1.5">
                                                        <span className="text-xs font-semibold text-fg">{option.name}</span>
                                                        {selected ? (
                                                            <IconCheck size={14} className="shrink-0 text-accent-ink" />
                                                        ) : null}
                                                    </div>
                                                    {isRecommended ? (
                                                        <span className="mt-1 inline-block rounded-full bg-(--accent-subtle) px-2 py-0.5 text-2xs font-semibold text-accent-ink">
                                                            Recomendado
                                                        </span>
                                                    ) : null}
                                                    <p className="mt-1 text-2xs leading-snug text-fg-muted">{option.description}</p>
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Paleta de color visual */}
                            <div className="border-t border-(--border) pt-5">
                                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h2 className="text-sm font-semibold text-fg">Color principal</h2>
                                        <p className="text-xs text-fg-muted">Personaliza botones, enlaces y acentos visuales.</p>
                                    </div>
                                    <button
                                        type="button"
                                        disabled={!!operation}
                                        onClick={() => changeAppearance('accentColor', 'auto')}
                                        className={`inline-flex items-center gap-2 rounded-button border px-3 py-1 text-xs font-medium transition ${
                                            accentSelection === 'auto'
                                                ? 'border-(--accent) bg-(--accent-subtle) text-accent-ink'
                                                : 'border-(--border) text-fg-secondary hover:text-fg'
                                        }`}
                                    >
                                        <span className="size-3 rounded-full bg-(--swatch)" style={{ '--swatch': AUTO_ACCENT } as CSSProperties} />
                                        Original SimpleAgenda
                                    </button>
                                </div>

                                <div className="flex flex-wrap items-center gap-2.5">
                                    {OPERATOR_SITE_ACCENT_OPTIONS.filter((opt) => opt.id !== 'teal').map((opt) => {
                                        const selected = accentSelection === opt.id;
                                        return (
                                            <button
                                                key={opt.id}
                                                type="button"
                                                disabled={!!operation}
                                                title={opt.label}
                                                aria-label={opt.label}
                                                aria-pressed={selected}
                                                onClick={() => changeAppearance('accentColor', opt.id)}
                                                className={`relative flex size-8 items-center justify-center rounded-full bg-(--swatch) transition-transform hover:scale-110 ${
                                                    selected ? 'ring-2 ring-(--fg) ring-offset-2 ring-offset-(--surface)' : ''
                                                }`}
                                                style={{ '--swatch': opt.value } as CSSProperties}
                                            >
                                                {selected ? <IconCheck size={14} color="#FFFFFF" stroke={2.5} /> : null}
                                            </button>
                                        );
                                    })}

                                    {/* Color personalizado */}
                                    <label
                                        className={`inline-flex h-8 cursor-pointer items-center gap-2 rounded-full border px-2.5 text-xs font-medium transition ${
                                            customColor
                                                ? 'border-(--fg) bg-(--bg-subtle) text-fg'
                                                : 'border-(--border) text-fg-secondary hover:text-fg'
                                        }`}
                                    >
                                        <input
                                            aria-label="Color personalizado"
                                            type="color"
                                            disabled={!!operation}
                                            className="size-4 cursor-pointer rounded-full border-0 bg-transparent p-0"
                                            value={customColor ?? '#0F766E'}
                                            onChange={(event) => changeAppearance('accentColor', event.target.value.toUpperCase())}
                                        />
                                        <span>{customColor ?? 'Otro'}</span>
                                    </label>
                                </div>
                            </div>

                            {/* Modo de color */}
                            <div className="border-t border-(--border) pt-5">
                                <h2 className="mb-2.5 text-sm font-semibold text-fg">Tema de la página</h2>
                                <div className="inline-flex flex-wrap gap-1.5 rounded-xl border border-(--border) bg-(--bg-subtle) p-1">
                                    {([
                                        { id: 'system', label: 'Automático', icon: IconDeviceDesktop },
                                        { id: 'light', label: 'Claro', icon: IconSun },
                                        { id: 'dark', label: 'Oscuro', icon: IconMoon },
                                    ] as const).map(({ id, label, icon: Icon }) => {
                                        const selected = appearance.colorMode === id;
                                        return (
                                            <button
                                                key={id}
                                                type="button"
                                                disabled={!!operation}
                                                onClick={() => changeAppearance('colorMode', id)}
                                                className={`inline-flex items-center gap-1.5 rounded-button px-3 py-1.5 text-xs font-semibold transition ${
                                                    selected ? 'bg-(--surface) text-fg shadow-xs' : 'text-fg-muted hover:text-fg'
                                                }`}
                                            >
                                                <Icon size={14} /> {label}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
        </PanelCard>
    );
}
