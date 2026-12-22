'use client';

import { IconHelpCircle } from '@tabler/icons-react';
import { BusinessCatalogAgendaPreconsultFields, PanelButton } from '@simple/ui/panel';
import { createAgendaPreconsultField, type AgendaPreconsultField } from '@simple/utils';

/** Preguntas al reservar: una fila a la vista que se abre al agregar la primera. */
export function ServicePreconsultRow({ fields, onChange }: {
    fields: AgendaPreconsultField[];
    onChange: (fields: AgendaPreconsultField[]) => void;
}) {
    return (
        <div className="space-y-3 rounded-2xl border border-border p-3">
            <div className="flex items-center gap-3">
                <IconHelpCircle size={18} className="shrink-0 text-fg-muted" aria-hidden />
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-fg">Preguntas antes de la cita</p>
                    <p className="text-xs text-fg-muted">
                        {fields.length === 0 ? 'Por ejemplo, el motivo de consulta.' : 'Se responden al reservar y las verás en la reserva.'}
                    </p>
                </div>
                {fields.length === 0 ? (
                    <PanelButton variant="secondary" size="sm" onClick={() => onChange([createAgendaPreconsultField()])}>Agregar</PanelButton>
                ) : null}
            </div>
            {fields.length > 0 ? (
                <BusinessCatalogAgendaPreconsultFields fields={fields} onChange={onChange} label="" hint="" className="" />
            ) : null}
        </div>
    );
}
