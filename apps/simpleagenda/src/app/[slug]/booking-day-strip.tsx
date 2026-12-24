type BookingDayStripProps = {
    year: number;
    month: number;
    selected: string | null;
    isAvailable: (day: number) => boolean;
    onSelect: (date: string) => void;
};

/** Días con horas libres, en fila, para elegir con el pulgar. En pantallas grandes se usa el calendario. */
export function BookingDayStrip({ year, month, selected, isAvailable, onSelect }: BookingDayStripProps) {
    const total = new Date(year, month + 1, 0).getDate();
    const days = Array.from({ length: total }, (_, index) => index + 1).filter(isAvailable);

    return (
        <div className="simple-scroll-row -mx-5 px-5 sm:hidden" role="group" aria-label="Elegir día">
            {days.map((day) => {
                const date = new Date(year, month, day);
                const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                return (
                    <button
                        key={key}
                        type="button"
                        className="simple-day simple-day--strip"
                        aria-pressed={key === selected}
                        aria-label={date.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' })}
                        onClick={() => onSelect(key)}
                    >
                        {date.toLocaleDateString('es-CL', { weekday: 'short' }).replace('.', '')}
                        <strong>{day}</strong>
                    </button>
                );
            })}
        </div>
    );
}
