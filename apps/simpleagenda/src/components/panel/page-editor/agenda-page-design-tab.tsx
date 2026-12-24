'use client';

import {
    IconCheck,
    IconDeviceDesktop,
    IconMoon,
    IconSun,
} from '@tabler/icons-react';
import { PanelCard } from '@simple/ui/panel';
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

function LayoutSchematic({ layout, accent }: { layout: OperatorSiteLayout; accent: string }) {
    if (layout === 'booking') {
        return (
            <div className="grid h-20 w-full grid-cols-[1.2fr_1fr] gap-2 rounded-lg border border-black/10 bg-white p-2 dark:border-white/10 dark:bg-zinc-900">
                <div className="flex flex-col justify-center gap-1.5">
                    <div className="h-3 w-3 rounded-full" style={{ background: accent }} />
                    <div className="h-2 w-4/5 rounded bg-zinc-200 dark:bg-zinc-700" />
                    <div className="h-1.5 w-3/5 rounded bg-zinc-100 dark:bg-zinc-800" />
                </div>
                <div className="flex flex-col justify-between rounded-md border border-zinc-200 p-1.5 dark:border-zinc-700">
                    <div className="h-1.5 w-2/3 rounded bg-zinc-200 dark:bg-zinc-700" />
                    <div className="space-y-1">
                        <div className="h-2 rounded bg-zinc-100 dark:bg-zinc-800" />
                        <div className="h-2 rounded" style={{ background: accent, opacity: 0.85 }} />
                    </div>
                </div>
            </div>
        );
    }
    if (layout === 'portfolio') {
        return (
            <div className="flex h-20 w-full flex-col justify-between rounded-lg border border-black/10 bg-white p-2 dark:border-white/10 dark:bg-zinc-900">
                <div className="flex h-9 items-end justify-between rounded-md p-1.5" style={{ background: `${accent}22` }}>
                    <div className="space-y-1">
                        <div className="h-2 w-16 rounded bg-zinc-800/80 dark:bg-white/80" />
                        <div className="h-1 w-10 rounded bg-zinc-500/60 dark:bg-white/50" />
                    </div>
                    <div className="h-3 w-8 rounded-full" style={{ background: accent }} />
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                    <div className="h-5 rounded bg-zinc-100 dark:bg-zinc-800" />
                    <div className="h-5 rounded bg-zinc-100 dark:bg-zinc-800" />
                    <div className="h-5 rounded bg-zinc-100 dark:bg-zinc-800" />
                </div>
            </div>
        );
    }
    return (
        <div className="flex h-20 w-full flex-col justify-between rounded-lg border border-black/10 bg-white p-2 dark:border-white/10 dark:bg-zinc-900">
            <div className="flex items-center gap-2 rounded-md border border-zinc-200 px-2 py-1.5 dark:border-zinc-700">
                <div className="h-4 w-4 shrink-0 rounded-full" style={{ background: accent }} />
                <div className="flex-1 space-y-1">
                    <div className="h-1.5 w-14 rounded bg-zinc-300 dark:bg-zinc-600" />
                    <div className="h-1 w-9 rounded bg-zinc-200 dark:bg-zinc-700" />
                </div>
                <div className="h-2.5 w-7 rounded-full" style={{ background: accent }} />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
                <div className="h-6 rounded bg-zinc-100 dark:bg-zinc-800" />
                <div className="h-6 rounded bg-zinc-100 dark:bg-zinc-800" />
            </div>
        </div>
    );
}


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
    const currentAccentHex = accentSelection === 'auto' ? '#6D9F32' : operatorSiteAccentCssValue(appearance.accentColor);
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
                                                <LayoutSchematic layout={option.id} accent={currentAccentHex} />
                                                <div className="w-full">
                                                    <div className="flex items-center justify-between gap-1.5">
                                                        <span className="text-xs font-semibold text-fg">{option.name}</span>
                                                        {selected ? (
                                                            <IconCheck size={14} className="shrink-0 text-accent-ink" />
                                                        ) : null}
                                                    </div>
                                                    {isRecommended ? (
                                                        <span className="mt-1 inline-block rounded-full bg-(--accent-subtle) px-2 py-0.5 text-[10px] font-semibold text-accent-ink">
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
                                        className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition ${
                                            accentSelection === 'auto'
                                                ? 'border-(--accent) bg-(--accent-subtle) text-accent-ink'
                                                : 'border-(--border) text-fg-secondary hover:text-fg'
                                        }`}
                                    >
                                        <span className="size-3 rounded-full bg-[#6D9F32]" />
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
                                                className={`relative flex size-8 items-center justify-center rounded-full transition-transform hover:scale-110 ${
                                                    selected ? 'ring-2 ring-(--fg) ring-offset-2 ring-offset-(--surface)' : ''
                                                }`}
                                                style={{ background: opt.value }}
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
