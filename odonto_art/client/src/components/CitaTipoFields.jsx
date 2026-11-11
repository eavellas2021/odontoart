import ComboBox from './ComboBox';
import {
  PROCEDIMIENTOS,
  addMinutes,
  duracionPorTipo,
  snapToGrid,
  SLOT_MINUTES
} from '../agenda/timeGrid';

/** Selector de procedimiento: fija bloques y calcula hora de fin. */
export default function CitaTipoFields({ value, onChange, showHora = true }) {
  const tipo = value.tipo_procedimiento || 'evaluacion';
  const duracion = duracionPorTipo(tipo, value.duracion_minutos);
  const hora = value.hora ? snapToGrid(value.hora) : '';
  const fin = hora ? addMinutes(hora, duracion) : '—';
  const meta = PROCEDIMIENTOS[tipo] || PROCEDIMIENTOS.evaluacion;

  function setTipo(next) {
    onChange({
      ...value,
      tipo_procedimiento: next,
      duracion_minutos: duracionPorTipo(next)
    });
  }

  return (
    <>
      <div className="field full">
        <label>Tipo de procedimiento</label>
        <ComboBox value={tipo} onChange={(e) => setTipo(e.target.value)}>
          {Object.entries(PROCEDIMIENTOS).map(([key, p]) => (
            <option key={key} value={key}>
              {p.label} ({p.bloques * SLOT_MINUTES} min
              {p.bloquesOpcionales ? ' o más' : ''})
            </option>
          ))}
        </ComboBox>
      </div>
      {meta.bloquesOpcionales && (
        <div className="field">
          <label>Duración del tratamiento</label>
          <ComboBox
            value={String(duracion)}
            onChange={(e) =>
              onChange({ ...value, duracion_minutos: Number(e.target.value) })
            }
          >
            {meta.bloquesOpcionales.map((b) => (
              <option key={b} value={b * SLOT_MINUTES}>
                {b} bloques · {b * SLOT_MINUTES} min
              </option>
            ))}
          </ComboBox>
        </div>
      )}
      {showHora && (
        <div className="field">
          <label>Hora de inicio (cuadrícula {SLOT_MINUTES} min)</label>
        <input
          type="time"
          required={showHora}
          step={SLOT_MINUTES * 60}
          value={hora}
            onChange={(e) =>
              onChange({ ...value, hora: snapToGrid(e.target.value) })
            }
          />
        </div>
      )}
      <div className="field">
        <label>Hora de finalización (automática)</label>
        <input type="text" readOnly value={fin} />
      </div>
    </>
  );
}
