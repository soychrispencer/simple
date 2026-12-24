import { IconSearch, IconX } from '@tabler/icons-react';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';

type AgendaFiltersProps = {
    open: boolean;
    query: string;
    status: string;
    filtersActive: boolean;
    resultCount: number;
    onQueryChange: (query: string) => void;
    onStatusChange: (status: string) => void;
    onClear: () => void;
};

export function AgendaFilters({ open, query, status, filtersActive, resultCount, onQueryChange, onStatusChange, onClear }: AgendaFiltersProps) {
    const vocab = useAgendaVocab();
    if (!open && !filtersActive) return null;
    if (!open) {
        return (
            <div
                className="rounded-xl border px-3 py-2 mb-3 flex items-center justify-between gap-2 text-xs agenda-panel-accent-soft"
            >
                <span className="truncate">
                    {resultCount} {resultCount === 1 ? 'cita' : 'citas'} con filtros activos
                </span>
                <button
                    type="button"
                    onClick={() => onClear()}
                    className="px-2 py-0.5 rounded-button text-xs font-medium transition-opacity hover:opacity-70"
                >
                    Limpiar
                </button>
            </div>
        );
    }
    return (
        <div
            className="agenda-panel-surface rounded-2xl border p-3 mb-3 flex flex-col sm:flex-row gap-2"
        >
            <div className="relative flex-1">
                <IconSearch
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                    type="text"
                    value={query}
                    onChange={(e) => onQueryChange(e.target.value)}
                    placeholder={`Buscar por ${vocab.client}, email, teléfono o servicio…`}
                    className="field-input field-input-with-leading-icon field-input-with-trailing-icon"
                    autoFocus
                />
                {query && (
                    <button
                        type="button"
                        onClick={() => onQueryChange('')}
                        aria-label="Limpiar búsqueda"
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md flex items-center justify-center transition-colors hover:bg-(--bg-subtle)"
                    >
                        <IconX size={13} />
                    </button>
                )}
            </div>
            <select
                value={status}
                onChange={(e) => onStatusChange(e.target.value)}
                className="field-input sm:w-44"
                aria-label="Filtrar por estado"
            >
                <option value="all">Todos los estados</option>
                <option value="pending">Pendiente</option>
                <option value="confirmed">Confirmada</option>
                <option value="completed">Completada</option>
                <option value="cancelled">Cancelada</option>
                <option value="no_show">No asistió</option>
            </select>
            {filtersActive && (
                <button
                    type="button"
                    onClick={() => onClear()}
                    className="px-3 border transition-colors hover:bg-(--bg-subtle) self-stretch sm:self-auto agenda-panel-btn-outline inline-flex items-center justify-center h-9 rounded-button text-sm font-medium"
                >
                    Limpiar
                </button>
            )}
        </div>
    );
}
