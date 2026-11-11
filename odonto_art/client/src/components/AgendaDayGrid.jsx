import {
  buildHorasGrid,
  colorDeCita,
  citaOcupaHora,
  bloquesDe,
  horaFinDe,
  PROCEDIMIENTOS,
  resolveDuracion,
  SLOT_MINUTES
} from '../agenda/timeGrid';

const ROW_PX = 28;

/**
 * Calendario diario en cuadrícula de 10 min.
 * Arrastrar una tarjeta encaja la hora de inicio al bloque sobre el que se suelta.
 */
export default function AgendaDayGrid({
  fecha,
  citas = [],
  horaSeleccionada,
  citaSeleccionadaId,
  onPickHora,
  onMoveCita,
  allowDrag = true
}) {
  const horas = buildHorasGrid();
  const activas = (citas || []).filter((c) => !['cancelada', 'no_asistio'].includes(c.estado));

  function onDropHora(horaDestino, ev) {
    ev.preventDefault();
    const id = ev.dataTransfer.getData('text/cita-id');
    if (!id || !onMoveCita) return;
    const cita = activas.find((c) => String(c.id) === String(id));
    if (!cita) return;
    onMoveCita(cita, horaDestino);
  }

  return (
    <div className="agenda-day">
      <div className="agenda-day-legend">
        {Object.entries(PROCEDIMIENTOS)
          .filter(([k]) => k !== 'colchon')
          .map(([key, meta]) => {
            const color = colorDeCita({ tipo_procedimiento: key });
            return (
              <span key={key} className="agenda-chip" style={{ background: color.bg, color: color.fg }}>
                {meta.label} · {meta.bloques * SLOT_MINUTES} min
              </span>
            );
          })}
        <span className="agenda-chip" style={{ background: '#F2F2F2', color: '#595959' }}>
          Emergencia / colchón
        </span>
      </div>

      <div className="agenda-day-grid" style={{ '--agenda-row': `${ROW_PX}px` }}>
        {horas.map((hora, idx) => {
          const prev = horas[idx - 1];
          const esTarde = hora === '14:00';
          const citasAqui = activas.filter((c) => citaOcupaHora(c, hora) && (!prev || !citaOcupaHora(c, prev)));
          const ocupada = activas.some((c) => citaOcupaHora(c, hora));
          const selected = horaSeleccionada === hora;

          return (
            <div key={hora}>
              {esTarde && (
                <div className="agenda-lunch">Almuerzo · 12:00 – 14:00</div>
              )}
              <div
                className={`agenda-slot ${ocupada ? 'is-busy' : ''} ${selected ? 'is-selected' : ''}`}
                data-hora={hora}
                onClick={() => onPickHora?.(hora)}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = allowDrag ? 'move' : 'none';
                }}
                onDrop={(e) => onDropHora(hora, e)}
              >
                <span className="agenda-slot-time">{hora}</span>
                <div className="agenda-slot-body">
                  {citasAqui.map((c) => {
                    const color = colorDeCita(c);
                    const bloques = bloquesDe(resolveDuracion(c));
                    return (
                      <article
                        key={c.id}
                        className={`agenda-card ${String(citaSeleccionadaId) === String(c.id) ? 'is-active' : ''}`}
                        style={{
                          background: color.bg,
                          color: color.fg,
                          height: `calc(${bloques} * var(--agenda-row) - 4px)`,
                          borderColor: color.fg
                        }}
                        draggable={allowDrag}
                        title="Arrastre para reprogramar en otro bloque de 10 min"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPickHora?.(c.hora, c);
                        }}
                        onDragStart={(e) => {
                          e.dataTransfer.setData('text/cita-id', String(c.id));
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                      >
                        <strong>{c.paciente_nombre || 'Cita'}</strong>
                        <span>
                          {c.hora}–{horaFinDe(c)} · {resolveDuracion(c)} min
                        </span>
                        <span>{(PROCEDIMIENTOS[c.tipo_procedimiento] || PROCEDIMIENTOS.evaluacion).label}</span>
                        {c.motivo ? <em>{c.motivo}</em> : null}
                      </article>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <p className="agenda-day-hint">
        {fecha ? `Día ${fecha}. ` : ''}
        Cada fila es un bloque de {SLOT_MINUTES} minutos. Arrastre una cita para moverla;
        encaja sola en la cuadrícula. Una cirugía (60 min) no puede solaparse con otro bloque ocupado.
      </p>
    </div>
  );
}
