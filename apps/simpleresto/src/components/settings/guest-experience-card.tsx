'use client';

import { useEffect, useState } from 'react';
import { PanelButton, PanelSwitch } from '@simple/ui/panel';
import { SettingsRow, SettingsSection } from '@/components/ui/settings-section';
import type { RestoLocation } from '@/lib/resto-api';
import { useLocationPatch } from '@/lib/use-location-patch';

const LANGUAGES = [{ id: 'en', label: 'Inglés' }, { id: 'pt', label: 'Portugués' }] as const;

/** Lo que el cliente puede hacer desde su teléfono. */
export function GuestExperienceCard({ location, canManage, onUpdated }: { location: RestoLocation; canManage: boolean; onUpdated: (location: RestoLocation) => void }) {
    const { saving, patch } = useLocationPatch(location, onUpdated);
    const { pickup, guestPayments, tableCalls, menuLanguages, publicMenu, openingHours } = location.settings;
    const [minutes, setMinutes] = useState(String(pickup.prepMinutes));
    useEffect(() => setMinutes(String(pickup.prepMinutes)), [pickup.prepMinutes]);
    const disabled = !canManage || saving;
    const parsed = Number(minutes);
    const minutesValid = Number.isInteger(parsed) && parsed >= 5 && parsed <= 180;

    return (
        <SettingsSection id="telefono-del-cliente" title="Desde el teléfono del cliente" description="Tus clientes piden, llaman y pagan sin descargar nada ni crear una cuenta.">
            <ul className="rp-settings-list grid">
                <li className="grid gap-4">
                    <SettingsRow
                        title="Pedidos para retirar"
                        description={publicMenu ? 'Se piden desde tu menú público, con nombre y teléfono.' : 'Publica tu menú para que se pueda pedir.'}
                        control={<PanelSwitch checked={pickup.enabled} onChange={(enabled) => void patch({ pickup: { ...pickup, enabled } })} disabled={disabled} ariaLabel="Pedidos para retirar" />}
                    />
                    {pickup.enabled ? (
                        <div className="grid gap-4 rounded-2xl border border-border p-4">
                            <form className="flex flex-wrap items-center justify-between gap-3" onSubmit={(event) => { event.preventDefault(); if (minutesValid) void patch({ pickup: { ...pickup, prepMinutes: parsed } }, 'Tiempo guardado.'); }}>
                                <label htmlFor="pickup-minutes" className="text-sm font-medium">Minutos para preparar</label>
                                <span className="flex gap-2">
                                    <input id="pickup-minutes" className="form-input h-10 w-20 tabular-nums" inputMode="numeric" maxLength={3} value={minutes} disabled={disabled} onChange={(event) => setMinutes(event.target.value.replace(/\D/g, ''))} aria-invalid={!minutesValid} />
                                    {parsed !== pickup.prepMinutes ? <PanelButton type="submit" variant="secondary" className="h-10" disabled={!minutesValid} loading={saving}>Guardar</PanelButton> : null}
                                </span>
                                {!minutesValid ? <p className="w-full text-sm text-(--color-error)">Escribe entre 5 y 180 minutos.</p> : null}
                            </form>
                            <SettingsRow
                                title="Elegir la hora de retiro"
                                description={openingHours ? 'Hasta tres días antes, dentro de tu horario.' : 'Publica tu horario de atención para ofrecer horas.'}
                                control={<PanelSwitch checked={pickup.scheduling} onChange={(scheduling) => void patch({ pickup: { ...pickup, scheduling } })} disabled={disabled} ariaLabel="Elegir la hora de retiro" />}
                            />
                        </div>
                    ) : null}
                </li>
                {location.flags.settlement ? (
                    <li>
                        <SettingsRow
                            title="Pagar la cuenta desde el teléfono"
                            description="Todo o por partes, con Mercado Pago. Necesita tu cuenta conectada."
                            control={<PanelSwitch checked={guestPayments} onChange={(next) => void patch({ guestPayments: next })} disabled={disabled} ariaLabel="Pagar la cuenta desde el teléfono" />}
                        />
                    </li>
                ) : null}
                <li>
                    <SettingsRow
                        title="Llamar al garzón y pedir la cuenta"
                        description="El aviso aparece en Mesas y en los teléfonos con avisos activados."
                        control={<PanelSwitch checked={tableCalls} onChange={(next) => void patch({ tableCalls: next })} disabled={disabled} ariaLabel="Llamar al garzón y pedir la cuenta" />}
                    />
                </li>
                <li className="grid gap-3">
                    <div>
                        <p className="text-sm font-medium">Idiomas de la carta</p>
                        <p className="mt-0.5 text-[13px] text-fg-muted">Además del español. Traduces cada producto en Menú; lo que falte se muestra en español.</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {LANGUAGES.map(({ id, label }) => (
                            <button key={id} type="button" className="rt-chip" aria-pressed={menuLanguages.includes(id)} disabled={disabled} onClick={() => void patch({ menuLanguages: menuLanguages.includes(id) ? menuLanguages.filter((item) => item !== id) : [...menuLanguages, id] })}>{label}</button>
                        ))}
                    </div>
                </li>
            </ul>
        </SettingsSection>
    );
}
