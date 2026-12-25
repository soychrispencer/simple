'use client';

/** Mi cuenta — pestañas horizontales compartidas. Sin hub de configuración legacy ni pantalla overview. */
import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { resolveAvatarDisplayUrl } from '@/lib/resolve-avatar-url';
import { PanelAccountHelp, PanelAccountPersonalDataSection, PanelAccountLocationContent, PanelAccountPlatforms, PanelAccountShell, PanelBlockHeader } from '@simple/ui/panel';
import { MercadoPagoIntegrationCard } from '@simple/ui/integrations';
import { AccountThemePreferenceSection } from '@simple/ui/theme';
import { PanelButton, PanelCard, PanelField, PanelNotice, PanelSwitch, usePanelConfirm } from '@simple/ui/panel';
import {
    type ActiveProfile,
    type Profiles as ApiProfiles,
    type SerenatasUser,
    serenatasApi,
} from '@/lib/serenatas-api';
import type { AppMode } from '@/lib/app-mode';
import type { Section } from '@/context/serenata-context';
import {
    type AccountTab,
    accountTabDescription,
    getAccountPillItems,
    isAccountTab,
    isAccountTabVisible,
    profileSectionHref,
    resolveAccountTab,
    storeAccountTab,
} from '@/lib/account-tab';
import {
    validateChileMobilePhone,
} from '@/lib/chile-phone';
import { FieldInput, FieldTextarea, FormFeedback, InstrumentSelect, type FormStatus } from './shared';
import { RegionCommuneFields } from './region-commune-fields';
import { SubscriptionSection } from './subscription-section';
import { useLogoutAndGoHome } from '@/hooks/use-logout-and-go-home';
import { SerenatasPersonalNotificationsSection } from './serenatas-personal-notifications-section';
import { SerenatasGoogleCalendarIntegrationCard } from './serenatas-google-calendar-integration-card';
import { syncAccountTabUrl } from '@/lib/sync-account-tab-url';

type AccountSubsection = AccountTab;


function splitDisplayName(name: string | null | undefined) {
    const parts = (name || '').trim().split(/\s+/).filter(Boolean);
    return { firstName: parts[0] || '', lastName: parts.slice(1).join(' ') };
}

const EXPERIENCE_YEARS_MIN = 0;
const EXPERIENCE_YEARS_MAX = 80;

function experienceYearsValidation(value: number): string | null {
    if (!Number.isFinite(value)) return 'Indica un número válido.';
    if (value < EXPERIENCE_YEARS_MIN) return `Mínimo ${EXPERIENCE_YEARS_MIN} años.`;
    if (value > EXPERIENCE_YEARS_MAX) return `Máximo ${EXPERIENCE_YEARS_MAX} años.`;
    return null;
}

function resolveProfile(profiles: ApiProfiles): ActiveProfile {
    if (profiles.owner) return 'owner';
    if (profiles.musician) return 'musician';
    return 'client';
}

type ProfileViewProps = {
    profiles: ApiProfiles;
    mode?: AppMode;
    profile?: ActiveProfile;
    accountUser: SerenatasUser | null;
    refresh: () => Promise<void>;
    setSection?: (section: Section) => void;
};

export function ProfileView({
    profiles: apiProfiles,
    mode,
    profile: profileProp,
    accountUser,
    refresh,
    setSection,
}: ProfileViewProps) {
    const profiles = apiProfiles;
    const profile = profileProp ?? resolveProfile(apiProfiles);
    const router = useRouter();
    const searchParams = useSearchParams();
    const [subsection, setSubsection] = useState<AccountSubsection>(() =>
        resolveAccountTab(searchParams.get('account_tab'), accountUser?.id, profile),
    );
    const [notificationPrefsDirty, setNotificationPrefsDirty] = useState(false);
    const [googleNotice, setGoogleNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
    const { confirm } = usePanelConfirm();
    const logoutAndGoHome = useLogoutAndGoHome();

    const selectSubsection = async (tab: AccountTab) => {
        if (
            subsection === 'notifications'
            && tab !== 'notifications'
            && notificationPrefsDirty
        ) {
            const leave = await confirm({
                title: 'Cambios sin guardar',
                message: 'Tienes cambios sin guardar en Notificaciones. ¿Salir sin guardar?',
                confirmLabel: 'Salir sin guardar',
                tone: 'danger',
            });
            if (!leave) return;
            setNotificationPrefsDirty(false);
        }
        setSubsection(tab);
        storeAccountTab(tab, accountUser?.id, profile);
        syncAccountTabUrl(tab);
    };

    useEffect(() => {
        setSubsection(resolveAccountTab(searchParams.get('account_tab'), accountUser?.id, profile));
    }, [accountUser?.id, profile, searchParams]);

    const [status, setStatus] = useState<FormStatus>({ loading: false, error: null, ok: null });
    const [avatarUrl, setAvatarUrl] = useState('');
    const [firstName, setFirstName] = useState('');
    const [lastName, setLastName] = useState('');
    const [phone, setPhone] = useState('');
    const [musicianBio, setMusicianBio] = useState('');
    const [musicianRegion, setMusicianRegion] = useState('');
    const [musicianComuna, setMusicianComuna] = useState('');
    const [instrument, setInstrument] = useState('');
    const [secondInstrument, setSecondInstrument] = useState('');
    const [hasInstrument, setHasInstrument] = useState(false);
    const [hasMariachiAttire, setHasMariachiAttire] = useState(false);
    const [experienceYears, setExperienceYears] = useState(0);
    const [saving, setSaving] = useState(false);
    const appMode: AppMode = mode ?? (profile === 'client' ? 'client' : 'work');
    const subscriptionProfileActive = appMode === 'work'
        && (profile === 'owner' ? Boolean(profiles.owner) : profile === 'musician' && Boolean(profiles.musician));
    const accountPillItems = useMemo(
        () => getAccountPillItems(appMode, profiles, profile),
        [appMode, profiles, profile],
    );
    const accountSectionTabs = useMemo(
        () =>
            accountPillItems.map((item) => ({
                key: item.key,
                label: item.label,
                href: profileSectionHref(item.key),
            })),
        [accountPillItems],
    );

    useEffect(() => {
        if (isAccountTabVisible(subsection, appMode, profiles, profile)) return;
        const fallback = accountPillItems[0]?.key ?? 'data';
        setSubsection(fallback);
        syncAccountTabUrl(fallback);
    }, [subsection, appMode, profiles, profile, accountPillItems]);

    const showMusicianProfileTab = appMode === 'work' && profile === 'musician' && Boolean(profiles.musician);

    const experienceYearsError = useMemo(
        () => (showMusicianProfileTab ? experienceYearsValidation(experienceYears) : null),
        [showMusicianProfileTab, experienceYears],
    );

    useEffect(() => {
        const { firstName: nextFirst, lastName: nextLast } = splitDisplayName(accountUser?.name);
        setFirstName(nextFirst);
        setLastName(nextLast);
        const preferredPhone =
            appMode === 'client'
                ? (profiles.client?.phone?.trim() || accountUser?.phone?.trim() || '')
                : (accountUser?.phone?.trim() || profiles.client?.phone?.trim() || '');
        setPhone(preferredPhone);
        setAvatarUrl(resolveAvatarDisplayUrl(accountUser?.avatarUrl ?? accountUser?.avatar ?? '') ?? '');
        const musicianInstruments = profiles.musician?.instruments ?? [];
        const primaryInstrument = profiles.musician?.instrument?.trim()
            || musicianInstruments[0]?.trim()
            || '';
        setInstrument(primaryInstrument);
        setSecondInstrument(
            musicianInstruments[1]?.trim()
            && musicianInstruments[1]?.trim() !== primaryInstrument
                ? musicianInstruments[1].trim()
                : '',
        );
        setHasInstrument(
            profiles.musician?.hasInstrument
            ?? Boolean(primaryInstrument || musicianInstruments.length > 0),
        );
        setHasMariachiAttire(profiles.musician?.hasMariachiAttire ?? false);
        setExperienceYears(profiles.musician?.experienceYears ?? 0);
        setMusicianRegion(profiles.musician?.region ?? '');
        setMusicianComuna(profiles.musician?.comuna ?? '');
        setMusicianBio(profiles.musician?.bio ?? '');
    }, [accountUser, profiles, appMode]);

    const saveUserBasics = async () => {
        const fullName = `${firstName} ${lastName}`.trim();
        const userResponse = await serenatasApi.updateUser({
            name: fullName,
            phone,
            avatarUrl: avatarUrl || null,
        });
        if (!userResponse.ok) {
            setStatus({ loading: false, error: userResponse.error ?? 'No pudimos guardar tus datos.', ok: null });
            return false;
        }
        return true;
    };


    const handleSaveMusicianProfile = async () => {
        if (experienceYearsError) {
            setStatus({ loading: false, error: experienceYearsError, ok: null });
            return;
        }
        const phoneError = phone.trim() ? validateChileMobilePhone(phone) : null;
        if (phoneError) {
            setStatus({ loading: false, error: phoneError, ok: null });
            return;
        }
        setSaving(true);
        setStatus({ loading: true, error: null, ok: null });
        if (!(await saveUserBasics())) {
            setSaving(false);
            return;
        }
        const trimmedPrimary = instrument.trim();
        const trimmedSecond = secondInstrument.trim();
        if (hasInstrument && !trimmedPrimary) {
            setStatus({ loading: false, error: 'Indica tu instrumento principal.', ok: null });
            setSaving(false);
            return;
        }
        const instruments = hasInstrument
            ? [trimmedPrimary, trimmedSecond].filter((value, index, list) => value && list.indexOf(value) === index)
            : [];
        const musicianResponse = await serenatasApi.saveMusicianProfile({
            bio: musicianBio.trim() || null,
            hasInstrument,
            hasMariachiAttire,
            instrument: instruments[0] ?? null,
            instruments,
            experienceYears,
            region: musicianRegion.trim() || null,
            comuna: musicianComuna.trim() || null,
            workZones: [],
        });
        if (!musicianResponse.ok) {
            setStatus({ loading: false, error: musicianResponse.error ?? 'No pudimos guardar el perfil músico.', ok: null });
            setSaving(false);
            return;
        }
        await refresh();
        setSaving(false);
        setStatus({ loading: false, error: null, ok: 'Perfil de músico guardado.' });
    };

    useEffect(() => {
        const googleError = searchParams.get('google_error');
        const googleLinked = searchParams.get('google_linked');
        const oauthParams = ['google_error', 'google_error_message', 'google_linked'] as const;
        const hasOauthQuery = oauthParams.some((key) => searchParams.has(key));
        if (!hasOauthQuery) return;

        const cleanOauthParams = () => {
            const params = new URLSearchParams(searchParams.toString());
            for (const key of oauthParams) params.delete(key);
            const rawTab = params.get('account_tab');
            const tab: AccountTab = isAccountTab(rawTab) ? rawTab : 'data';
            const qs = params.toString();
            const base = profileSectionHref(tab);
            router.replace(qs ? `${base.split('?')[0]}?${qs}` : base, { scroll: false });
        };

        if (googleError === 'email_mismatch') {
            setGoogleNotice({
                tone: 'error',
                text: `El Google que elegiste usa otro correo. Usa la misma cuenta que ${accountUser?.email || 'tu cuenta'} o inicia sesión con Google desde Acceso.`,
            });
            if (subsection !== 'data') setSubsection('data');
            cleanOauthParams();
            return;
        }

        if (googleError) {
            const detail = searchParams.get('google_error_message');
            setGoogleNotice({ tone: 'error', text: detail ? decodeURIComponent(detail) : 'No pudimos vincular Google.' });
            cleanOauthParams();
            return;
        }

        if (googleLinked === '1') {
            setGoogleNotice({ tone: 'success', text: 'Google vinculado correctamente.' });
            void refresh();
            cleanOauthParams();
        }
    }, [searchParams, accountUser?.email, refresh, router, subsection]);

    const saveSharedAccountProfile = async (input: { name: string; phone: string; avatarUrl?: string | null }) => {
        const response = await serenatasApi.updateUser({
            name: input.name,
            phone: input.phone || null,
            avatarUrl: input.avatarUrl ?? null,
        });
        if (!response.ok) return response;
        if (appMode === 'client') {
            const profileResponse = await serenatasApi.saveClientProfile({
                phone: input.phone.trim() || null,
            });
            if (!profileResponse.ok) {
                return { ok: false, error: profileResponse.error ?? 'No pudimos guardar tu contacto.' };
            }
        }
        return response;
    };

    const uploadSharedAccountAvatar = async (file: File) => {
        const uploadResult = await serenatasApi.uploadAvatar(file, file.name || 'avatar.webp');
        if (!uploadResult.ok || !uploadResult.url) return uploadResult;
        const updateResult = await serenatasApi.updateUser({ avatarUrl: uploadResult.url });
        if (!updateResult.ok) return { ok: false, error: updateResult.error ?? 'No pudimos guardar tu foto.' };
        return { ok: true, url: uploadResult.url };
    };


    return (
        <PanelAccountShell
            activeKey={subsection}
            tabs={accountSectionTabs}
            description={accountTabDescription(subsection)}
            onTabChange={(key) => {
                if (isAccountTab(key)) void selectSubsection(key);
            }}
        >
                {googleNotice ? <PanelNotice tone={googleNotice.tone} className="mb-4">{googleNotice.text}</PanelNotice> : null}
                {subsection === 'notifications' ? (
                    <SerenatasPersonalNotificationsSection
                        accountUser={accountUser}
                        appMode={appMode}
                        activeRole={profile}
                        profiles={profiles}
                        phone={phone}
                        onSaved={refresh}
                        onDirtyChange={setNotificationPrefsDirty}
                    />
                ) : null}

                {subsection === 'appearance' ? (
                    <AccountThemePreferenceSection />
                ) : null}

                {subsection === 'integrations' ? (
            <div className="flex flex-col gap-4">
                {profile === 'owner' ? (
                    <MercadoPagoIntegrationCard
                        vertical="serenatas"
                        subscriptionHref="/panel/mi-cuenta?account_tab=subscription"
                        lockedHint="Mercado Pago requiere plan Pro o periodo de prueba activo en Simple Serenatas."
                    />
                ) : null}
                <SerenatasGoogleCalendarIntegrationCard />
            </div>
            ) : null}

                {subsection === 'platforms' ? <PanelAccountPlatforms current="serenatas" /> : null}
                {subsection === 'help' ? <PanelAccountHelp appLabel="SimpleSerenatas" /> : null}

                {subsection === 'subscription' && subscriptionProfileActive ? (
                <SubscriptionSection billingProfileType={profile === 'owner' ? 'provider' : 'musician'} />
            ) : null}

                {subsection === 'data' || subsection === 'security' ? (
                <>
                    <span className="sr-only">Tu perfil</span>
                    <span className="sr-only">Inicio de sesión</span>
                    <PanelAccountPersonalDataSection
                        activeSection={subsection === 'security' ? 'security' : 'personal'}
                        user={accountUser}
                        appLabel="Simple Serenatas"
                        onSave={saveSharedAccountProfile}
                        onUploadAvatar={uploadSharedAccountAvatar}
                        onRequestEmailChange={serenatasApi.requestEmailChange}
                        onCancelEmailChange={serenatasApi.cancelEmailChange}
                        onChangePassword={serenatasApi.changePassword}
                        onDisconnectGoogle={serenatasApi.disconnectGoogle}
                        onActivatePlatform={serenatasApi.activatePlatformAccess}
                        onDeleteAccount={serenatasApi.deleteAccount}
                        onSaved={refresh}
                        onAfterDelete={logoutAndGoHome}
                        onUnauthorized={logoutAndGoHome}
                        onEditEmail={() => void selectSubsection('security')}
                    />
                </>
            ) : null}

                {subsection === 'musician' && showMusicianProfileTab ? (
            <PanelCard>
                <PanelBlockHeader
                    title="Perfil público"
                    description="Lo que ven los dueños de mariachi al invitarte o revisar tu ficha. Tu nombre y foto salen de Datos personales."
                />
                <div className="mt-4 grid gap-5">
                    <div className="grid gap-4">
                        <p className="text-2xs font-semibold uppercase tracking-wide text-(--fg-muted)">
                            Quién eres
                        </p>
                        <PanelField label="Presentación pública (opcional)">
                            <FieldTextarea
                                rows={3}
                                value={musicianBio}
                                onChange={(e) => setMusicianBio(e.target.value)}
                                placeholder="Estilo, repertorio y experiencia que verán al revisar tu perfil."
                                disabled={saving}
                            />
                        </PanelField>
                        <PanelField label="Años de experiencia (opcional)">
                            <FieldInput
                                type="number"
                                min={EXPERIENCE_YEARS_MIN}
                                max={EXPERIENCE_YEARS_MAX}
                                value={experienceYears}
                                onChange={(e) => setExperienceYears(Number(e.target.value))}
                                disabled={saving}
                            />
                            {experienceYearsError ? (
                                <p className="mt-1 text-xs text-(--danger)">{experienceYearsError}</p>
                            ) : null}
                        </PanelField>
                    </div>

                    <div className="grid gap-3 border-t border-(--border) pt-5">
                        <p className="text-2xs font-semibold uppercase tracking-wide text-(--fg-muted)">
                            Dónde te ubican
                        </p>
                        <RegionCommuneFields
                            region={musicianRegion}
                            comuna={musicianComuna}
                            onRegionChange={setMusicianRegion}
                            onComunaChange={setMusicianComuna}
                            disabled={saving}
                            optional
                        />
                        <p className="text-xs text-(--fg-muted)">
                            La comuna base aparece en el directorio de músicos. La cobertura del mariachi se configura en
                            Mi negocio.
                        </p>
                    </div>

                    <div className="grid gap-3 border-t border-(--border) pt-5">
                        <p className="text-2xs font-semibold uppercase tracking-wide text-(--fg-muted)">
                            Para integrar grupos
                        </p>
                        <div className="flex items-center justify-between gap-4 rounded-xl border border-(--border) px-4 py-3">
                            <div className="min-w-0">
                                <p className="text-sm font-medium text-(--fg)">¿Cuentas con instrumento propio?</p>
                                <p className="mt-0.5 text-xs text-(--fg-muted)">
                                    Los dueños ven qué instrumentos aportas al armar el grupo.
                                </p>
                            </div>
                            <PanelSwitch
                                checked={hasInstrument}
                                onChange={(value) => {
                                    setHasInstrument(value);
                                    if (!value) {
                                        setInstrument('');
                                        setSecondInstrument('');
                                    }
                                }}
                                size="sm"
                                ariaLabel="Cuenta con instrumento propio"
                                disabled={saving}
                            />
                        </div>
                        {hasInstrument ? (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <PanelField label="Instrumento principal">
                                    <InstrumentSelect value={instrument} onChange={setInstrument} />
                                </PanelField>
                                <PanelField label="Segundo instrumento (opcional)">
                                    <InstrumentSelect
                                        value={secondInstrument}
                                        onChange={setSecondInstrument}
                                        placeholder="Sin segundo instrumento"
                                    />
                                </PanelField>
                            </div>
                        ) : null}
                        <div className="flex items-center justify-between gap-4 rounded-xl border border-(--border) px-4 py-3">
                            <div className="min-w-0">
                                <p className="text-sm font-medium text-(--fg)">¿Cuentas con tenida de mariachi?</p>
                                <p className="mt-0.5 text-xs text-(--fg-muted)">
                                    Traje o vestimenta típica para presentaciones formales.
                                </p>
                            </div>
                            <PanelSwitch
                                checked={hasMariachiAttire}
                                onChange={setHasMariachiAttire}
                                size="sm"
                                ariaLabel="Cuenta con tenida de mariachi"
                                disabled={saving}
                            />
                        </div>
                    </div>
                    <FormFeedback status={status} />
                    <PanelButton
                        onClick={() => void handleSaveMusicianProfile()}
                        disabled={saving || Boolean(experienceYearsError)}
                    >
                        {saving ? 'Guardando…' : 'Guardar perfil público'}
                    </PanelButton>
                </div>
            </PanelCard>
            ) : null}

                {subsection === 'ubicacion' ? (
                    <PanelAccountLocationContent
                        user={accountUser}
                        appLabel="Simple Serenatas"
                        addressesAppMode={appMode}
                        onSaved={refresh}
                        onUnauthorized={logoutAndGoHome}
                    />
                ) : null}
        </PanelAccountShell>
    );
}
