'use client';

import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { IconCircle, IconMinus, IconPlus, IconSquare } from '@tabler/icons-react';
import { PanelButton, PanelNotice } from '@simple/ui/panel';
import { shortElapsedLabel } from '@/components/orders/use-now';
import { arrangeZone, fits, FLOOR_COLUMNS, rowsOf, type FloorPlace } from '@/lib/floor';
import { createIdempotencyKey, restoOrderingApi, type RestoTable, type RestoTableCall } from '@/lib/resto-api';
import { TABLE_STATE_LABEL } from './table-detail-modal';

/** Unidades del dibujo por casilla. */
const U = 10;
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

type Drag = { id: string; from: FloorPlace; startX: number; startY: number; at: FloorPlace };

/** El salón dibujado como es. Al editar, las mesas se arrastran o se mueven con las flechas. */
export function FloorPlan({ locationId, zones, calls, now, money, editing, onSelect, onSaved, onCancel }: {
    locationId: string;
    zones: Array<[string, RestoTable[]]>;
    calls: RestoTableCall[];
    now: number;
    money: (table: RestoTable) => string;
    editing: boolean;
    onSelect: (tableId: string) => void;
    onSaved: (tables: RestoTable[]) => void;
    onCancel: () => void;
}) {
    const initial = useMemo(() => zones.flatMap(([, tables]) => arrangeZone(tables)), [zones]);
    const [draft, setDraft] = useState<FloorPlace[] | null>(null);
    const [chosen, setChosen] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // Una mesa creada o borrada en otro dispositivo mientras se edita no rompe el borrador.
    const places = new Map(initial.map((place) => [place.id, editing ? draft?.find((item) => item.id === place.id) ?? place : place]));
    const change = (place: FloorPlace) => setDraft([...places.values()].map((item) => (item.id === place.id ? place : item)));
    const names = new Map(zones.flatMap(([, tables]) => tables.map((table) => [table.id, table.name])));
    const picked = editing && chosen ? places.get(chosen) ?? null : null;
    const zoneOf = (id: string) => (zones.find(([, tables]) => tables.some((table) => table.id === id))?.[1] ?? []).map((table) => places.get(table.id)!);

    function resize(patch: Partial<FloorPlace>) {
        if (!picked) return;
        const next = { ...picked, ...patch };
        if (fits(next, zoneOf(picked.id))) {
            change(next);
            setError(null);
        } else setError('No cabe ahí. Muévela primero a un espacio más amplio.');
    }

    function leave() {
        setDraft(null);
        setChosen(null);
        setError(null);
        onCancel();
    }

    async function save() {
        setSaving(true);
        const result = await restoOrderingApi.arrangeTables(locationId, [...places.values()], createIdempotencyKey('arrange-tables'));
        setSaving(false);
        if (!result.ok) return setError(result.error.message);
        onSaved(result.data);
        leave();
    }

    return (
        <div className="grid grid-cols-1 gap-8">
            {editing ? (
                <div className="rf-toolbar">
                    {picked ? (
                        <div className="flex flex-wrap items-center gap-3">
                            <strong className="text-sm font-semibold">{names.get(picked.id)}</strong>
                            <div className="ro-segment" role="group" aria-label="Forma">
                                <button type="button" aria-label="Cuadrada" aria-pressed={picked.shape === 'square'} onClick={() => resize({ shape: 'square' })}><IconSquare size={17} stroke={1.8} aria-hidden /></button>
                                <button type="button" aria-label="Redonda" aria-pressed={picked.shape === 'round'} onClick={() => resize({ shape: 'round' })}><IconCircle size={17} stroke={1.8} aria-hidden /></button>
                            </div>
                            <Size label="Ancho" value={picked.w} onChange={(w) => resize({ w })} />
                            <Size label="Largo" value={picked.h} onChange={(h) => resize({ h })} />
                        </div>
                    ) : <p className="text-sm text-fg-secondary">Arrastra las mesas a su lugar. Toca una para cambiar su forma o tamaño.</p>}
                    <div className="ml-auto flex gap-2">
                        <PanelButton variant="secondary" className="h-10 px-4" disabled={saving} onClick={leave}>Cancelar</PanelButton>
                        <PanelButton variant="primary" className="h-10 px-5" loading={saving} onClick={() => void save()}>Guardar plano</PanelButton>
                    </div>
                </div>
            ) : null}
            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
            {zones.map(([zone, tables]) => (
                <section key={zone || 'sin-zona'} aria-label={zone || 'Mesas'}>
                    {zones.length > 1 || zone ? <h2 className="mb-3 font-display text-lg font-semibold tracking-tight">{zone || 'Sin zona'}</h2> : null}
                    <Zone
                        tables={tables}
                        places={tables.map((table) => places.get(table.id)!)}
                        calls={calls}
                        now={now}
                        money={money}
                        editing={editing && !saving}
                        chosen={chosen}
                        onChoose={setChosen}
                        onSelect={onSelect}
                        onMove={(place) => { change(place); setError(null); }}
                    />
                </section>
            ))}
        </div>
    );
}

function Size({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
    return (
        <div className="flex items-center gap-1 text-sm" role="group" aria-label={label}>
            <span className="text-fg-muted">{label}</span>
            <button type="button" className="rf-step" aria-label={`Menos ${label.toLowerCase()}`} disabled={value <= 3} onClick={() => onChange(value - 1)}><IconMinus size={15} stroke={2} aria-hidden /></button>
            <button type="button" className="rf-step" aria-label={`Más ${label.toLowerCase()}`} disabled={value >= 12} onClick={() => onChange(value + 1)}><IconPlus size={15} stroke={2} aria-hidden /></button>
        </div>
    );
}

function Zone({ tables, places, calls, now, money, editing, chosen, onChoose, onSelect, onMove }: {
    tables: RestoTable[];
    places: FloorPlace[];
    calls: RestoTableCall[];
    now: number;
    money: (table: RestoTable) => string;
    editing: boolean;
    chosen: string | null;
    onChoose: (id: string) => void;
    onSelect: (id: string) => void;
    onMove: (place: FloorPlace) => void;
}) {
    const svg = useRef<SVGSVGElement>(null);
    const [drag, setDrag] = useState<Drag | null>(null);
    const rows = rowsOf(places) + (editing ? 5 : 0);

    function start(event: PointerEvent<SVGGElement>, place: FloorPlace) {
        if (!editing || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        onChoose(place.id);
        setDrag({ id: place.id, from: place, startX: event.clientX, startY: event.clientY, at: place });
    }
    function move(event: PointerEvent<SVGGElement>) {
        if (!drag || !svg.current) return;
        const cell = svg.current.getBoundingClientRect().width / FLOOR_COLUMNS;
        const x = Math.min(FLOOR_COLUMNS - drag.from.w, Math.max(0, drag.from.x + Math.round((event.clientX - drag.startX) / cell)));
        const y = Math.min(rows - drag.from.h, Math.max(0, drag.from.y + Math.round((event.clientY - drag.startY) / cell)));
        if (x !== drag.at.x || y !== drag.at.y) setDrag({ ...drag, at: { ...drag.from, x, y } });
    }
    function drop() {
        if (!drag) return;
        // Encima de otra mesa vuelve a donde estaba.
        if (fits(drag.at, places)) onMove(drag.at);
        setDrag(null);
    }
    function press(event: KeyboardEvent<SVGGElement>, place: FloorPlace) {
        const arrow = ARROWS[event.key];
        if (editing && arrow) {
            event.preventDefault();
            onChoose(place.id);
            const next = { ...place, x: place.x + arrow[0], y: place.y + arrow[1] };
            if (fits(next, places)) onMove(next);
        } else if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            if (editing) onChoose(place.id); else onSelect(place.id);
        }
    }

    return (
        <div className="rf-frame" data-editing={editing}>
            <svg ref={svg} viewBox={`0 0 ${FLOOR_COLUMNS * U} ${rows * U}`} className="rf-plan" role="group" aria-label="Plano">
                {editing ? <g className="rf-grid" aria-hidden>
                    {Array.from({ length: FLOOR_COLUMNS - 1 }, (_, i) => <line key={`x${i}`} x1={(i + 1) * U} x2={(i + 1) * U} y1={0} y2={rows * U} />)}
                    {Array.from({ length: rows - 1 }, (_, i) => <line key={`y${i}`} y1={(i + 1) * U} y2={(i + 1) * U} x1={0} x2={FLOOR_COLUMNS * U} />)}
                </g> : null}
                {tables.map((table, index) => {
                    const place = drag?.id === table.id ? drag.at : places[index];
                    const width = place.w * U;
                    const height = place.h * U;
                    const call = calls.find((item) => item.tableId === table.id);
                    const busy = table.state !== 'free';
                    const name = table.name.length > width / 3.4 ? `${table.name.slice(0, Math.floor(width / 3.4) - 1)}…` : table.name;
                    return (
                        <g
                            key={table.id}
                            className="rf-table"
                            role="button"
                            tabIndex={0}
                            transform={`translate(${place.x * U} ${place.y * U})`}
                            data-state={table.state}
                            data-chosen={editing && chosen === table.id}
                            data-blocked={drag?.id === table.id && !fits(drag.at, places)}
                            aria-label={`${table.name}, ${TABLE_STATE_LABEL[table.state]}${call ? ', está llamando' : ''}`}
                            onClick={() => (editing ? onChoose(table.id) : onSelect(table.id))}
                            onKeyDown={(event) => press(event, place)}
                            onPointerDown={(event) => start(event, place)}
                            onPointerMove={move}
                            onPointerUp={drop}
                            onPointerCancel={() => setDrag(null)}
                        >
                            <rect x={1} y={1} width={width - 2} height={height - 2} rx={place.shape === 'round' ? Math.min(width, height) / 2 - 1 : 4} />
                            <text x={width / 2} y={height / 2 - (editing ? 0 : 3)} className="rf-name">{name}</text>
                            {editing ? null : <text x={width / 2} y={height / 2 + 4} className="rf-meta">{busy ? table.openSince ? shortElapsedLabel(table.openSince, now) : TABLE_STATE_LABEL[table.state] : table.capacity ? `${table.capacity} pers.` : 'Libre'}</text>}
                            {editing || !busy || place.h < 4 ? null : <text x={width / 2} y={height / 2 + 10} className="rf-meta">{money(table)}</text>}
                            {call && !editing ? <circle className="rf-call" cx={width - 5} cy={5} r={3.2} /> : null}
                        </g>
                    );
                })}
            </svg>
        </div>
    );
}
