import { useMemo, useState } from 'react';
import ComboBox from './ComboBox';

const DIENTES_ADULTO = [
  '18', '17', '16', '15', '14', '13', '12', '11',
  '21', '22', '23', '24', '25', '26', '27', '28',
  '48', '47', '46', '45', '44', '43', '42', '41',
  '31', '32', '33', '34', '35', '36', '37', '38'
];
const DIENTES_NINO = [
  '55', '54', '53', '52', '51',
  '61', '62', '63', '64', '65',
  '85', '84', '83', '82', '81',
  '71', '72', '73', '74', '75'
];

const COLOR = {
  Sano: '#dff5ea',
  Caries: '#f8d4cb',
  Obturado: '#dce9f8',
  Endodoncia: '#f3e0ff',
  Corona: '#fff0c9',
  Ausente: '#e6e6e6',
  'Extracción indicada': '#ffd0d0',
  Fractura: '#ffe0c2',
  default: '#ffffff'
};

export function OdontogramaGrafico({ tipo, dientesCatalogo = [], value = [] }) {
  const map = useMemo(() => {
    const m = {};
    for (const d of value || []) m[d.numero_diente] = d;
    return m;
  }, [value]);

  const catalogo = (dientesCatalogo && dientesCatalogo.length)
    ? dientesCatalogo
    : (tipo === 'nino' ? DIENTES_NINO : DIENTES_ADULTO);
  const superior = catalogo.filter((n) => n.startsWith('1') || n.startsWith('2') || n.startsWith('5') || n.startsWith('6'));
  const inferior = catalogo.filter((n) => n.startsWith('3') || n.startsWith('4') || n.startsWith('7') || n.startsWith('8'));

  return (
    <div className="odontograma odontograma-grafico">
      <div>
        <small style={{ color: 'var(--ink-soft)' }}>
          {tipo === 'nino' ? 'Dentición temporal (FDI)' : 'Dentición permanente (FDI)'}
        </small>
        <div className="arcada" style={{ marginTop: 8 }}>
          {superior.map((n) => (
            <Tooth key={n} n={n} data={map[n]} readOnly />
          ))}
        </div>
      </div>
      <div className="arcada">
        {inferior.map((n) => (
          <Tooth key={n} n={n} data={map[n]} readOnly />
        ))}
      </div>
    </div>
  );
}

export default function Odontograma({ tipo, dientesCatalogo, condiciones, value, onChange }) {
  const [selected, setSelected] = useState(null);
  const map = useMemo(() => {
    const m = {};
    for (const d of value || []) m[d.numero_diente] = d;
    return m;
  }, [value]);

  const superior = dientesCatalogo.filter((n) => n.startsWith('1') || n.startsWith('2') || n.startsWith('5') || n.startsWith('6'));
  const inferior = dientesCatalogo.filter((n) => n.startsWith('3') || n.startsWith('4') || n.startsWith('7') || n.startsWith('8'));

  function upsert(num, patch) {
    const current = map[num] || { numero_diente: num };
    const next = { ...current, ...patch };
    const rest = (value || []).filter((d) => d.numero_diente !== num);
    const cleaned = next.condicion || next.diagnostico || next.tratamiento ? [...rest, next] : rest;
    onChange(cleaned);
  }

  const sel = selected ? map[selected] || { numero_diente: selected } : null;

  return (
    <div>
      <div className="odontograma">
        <div>
          <small style={{ color: 'var(--ink-soft)' }}>
            {tipo === 'nino' ? 'Dentición temporal (FDI)' : 'Dentición permanente (FDI)'}
          </small>
          <div className="arcada" style={{ marginTop: 8 }}>
            {superior.map((n) => (
              <Tooth key={n} n={n} data={map[n]} selected={selected === n} onClick={() => setSelected(n)} />
            ))}
          </div>
        </div>
        <div className="arcada">
          {inferior.map((n) => (
            <Tooth key={n} n={n} data={map[n]} selected={selected === n} onClick={() => setSelected(n)} />
          ))}
        </div>
      </div>

      {sel && (
        <div className="card" style={{ marginTop: '1rem' }}>
          <h3>Diente {sel.numero_diente}</h3>
          <div className="form-grid">
            <div className="field">
              <label>Condición</label>
              <ComboBox
                value={sel.condicion || ''}
                onChange={(e) => upsert(sel.numero_diente, { condicion: e.target.value })}
              >
                <option value="">—</option>
                {condiciones.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </ComboBox>
            </div>
            <div className="field">
              <label>Superficie</label>
              <input
                value={sel.superficie || ''}
                onChange={(e) => upsert(sel.numero_diente, { superficie: e.target.value })}
                placeholder="O, M, D, V, L..."
              />
            </div>
            <div className="field">
              <label>Diagnóstico</label>
              <input
                value={sel.diagnostico || ''}
                onChange={(e) => upsert(sel.numero_diente, { diagnostico: e.target.value })}
              />
            </div>
            <div className="field">
              <label>CIE</label>
              <input
                value={sel.diagnostico_cie || ''}
                onChange={(e) => upsert(sel.numero_diente, { diagnostico_cie: e.target.value })}
                placeholder="K02.1"
              />
            </div>
            <div className="field full">
              <label>Tratamiento / plan</label>
              <input
                value={sel.tratamiento || ''}
                onChange={(e) => upsert(sel.numero_diente, { tratamiento: e.target.value })}
              />
            </div>
            <div className="field full">
              <label>Observaciones</label>
              <textarea
                value={sel.observaciones || ''}
                onChange={(e) => upsert(sel.numero_diente, { observaciones: e.target.value })}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Tooth({ n, data, selected, onClick, readOnly }) {
  const bg = COLOR[data?.condicion] || COLOR.default;
  if (readOnly) {
    return (
      <div
        className={`diente ${data ? 'marcado' : ''}`}
        style={{ background: bg, cursor: 'default' }}
        title={data?.condicion || 'Sin hallazgo'}
      >
        <span className="num">{n}</span>
        {data?.condicion && <span className="cond">{data.condicion}</span>}
      </div>
    );
  }
  return (
    <button
      type="button"
      className={`diente ${selected ? 'selected' : ''} ${data ? 'marcado' : ''}`}
      style={{ background: bg }}
      onClick={onClick}
      title={data?.condicion || 'Sin hallazgo'}
    >
      <span className="num">{n}</span>
      {data?.condicion && <span className="cond">{data.condicion}</span>}
    </button>
  );
}
