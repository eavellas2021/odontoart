import { useMemo, useState } from 'react';

const emptyTooth = (n) => ({
  numero_diente: n,
  pv_md: '',
  pv_c: '',
  pv_di: '',
  pl_md: '',
  pl_c: '',
  pl_di: '',
  sangrado: '',
  placa: '',
  recesion: '',
  movilidad: '',
  furca: '',
  observaciones: ''
});

function numOrEmpty(v) {
  if (v === '' || v == null) return '';
  return v;
}

/**
 * Periodontograma simplificado FDI: profundidades (V/L), sangrado, placa, recesión, movilidad, furca.
 */
export default function Periodontograma({ dientesCatalogo = [], value = [], onChange }) {
  const map = useMemo(() => {
    const m = new Map();
    for (const d of value || []) m.set(String(d.numero_diente), d);
    return m;
  }, [value]);

  const [sel, setSel] = useState(dientesCatalogo[0] || '16');
  const current = { ...emptyTooth(sel), ...(map.get(String(sel)) || {}) };

  function update(patch) {
    const next = { ...current, ...patch, numero_diente: String(sel) };
    const hasData = [
      'pv_md', 'pv_c', 'pv_di', 'pl_md', 'pl_c', 'pl_di',
      'sangrado', 'placa', 'recesion', 'movilidad', 'furca', 'observaciones'
    ].some((k) => next[k] !== '' && next[k] != null);

    const rest = (value || []).filter((d) => String(d.numero_diente) !== String(sel));
    if (hasData) {
      onChange?.([
        ...rest,
        {
          ...next,
          pv_md: next.pv_md === '' ? null : Number(next.pv_md),
          pv_c: next.pv_c === '' ? null : Number(next.pv_c),
          pv_di: next.pv_di === '' ? null : Number(next.pv_di),
          pl_md: next.pl_md === '' ? null : Number(next.pl_md),
          pl_c: next.pl_c === '' ? null : Number(next.pl_c),
          pl_di: next.pl_di === '' ? null : Number(next.pl_di),
          recesion: next.recesion === '' ? null : Number(next.recesion),
          movilidad: next.movilidad === '' ? null : Number(next.movilidad),
          furca: next.furca === '' ? null : Number(next.furca)
        }
      ]);
    } else {
      onChange?.(rest);
    }
  }

  function probingColor(v) {
    const n = Number(v);
    if (!n && n !== 0) return undefined;
    if (n >= 5) return '#c45c3e';
    if (n >= 4) return '#b8860b';
    return undefined;
  }

  return (
    <div className="periodonto">
      <p className="muted" style={{ marginTop: 0 }}>
        Seleccione un diente e registre profundidades de sondaje (mm) vestibular y lingual/palatina
        (mesial · centro · distal), sangrado, placa, recesión, movilidad y furca.
      </p>
      <div className="odontograma">
        <div className="arcada">
          {dientesCatalogo.map((n) => {
            const marked = map.has(String(n));
            return (
              <button
                key={n}
                type="button"
                className={`diente ${sel === n ? 'selected' : ''} ${marked ? 'marcado' : ''}`}
                onClick={() => setSel(n)}
              >
                <span className="num">{n}</span>
                {marked && <span className="cond">●</span>}
              </button>
            );
          })}
        </div>
      </div>

      <div className="card" style={{ marginTop: 12, background: '#f7fbfb' }}>
        <h3 style={{ fontSize: '1.05rem' }}>Diente {sel}</h3>
        <div className="form-grid" style={{ marginTop: 8 }}>
          <div className="field full">
            <label>Profundidad vestibular (mm) — M · C · D</label>
            <div className="periodonto-triple">
              {['pv_md', 'pv_c', 'pv_di'].map((k) => (
                <input
                  key={k}
                  type="number"
                  min="0"
                  max="15"
                  style={{ color: probingColor(current[k]) }}
                  value={numOrEmpty(current[k])}
                  onChange={(e) => update({ [k]: e.target.value })}
                />
              ))}
            </div>
          </div>
          <div className="field full">
            <label>Profundidad lingual / palatina (mm) — M · C · D</label>
            <div className="periodonto-triple">
              {['pl_md', 'pl_c', 'pl_di'].map((k) => (
                <input
                  key={k}
                  type="number"
                  min="0"
                  max="15"
                  style={{ color: probingColor(current[k]) }}
                  value={numOrEmpty(current[k])}
                  onChange={(e) => update({ [k]: e.target.value })}
                />
              ))}
            </div>
          </div>
          <div className="field">
            <label>Sangrado (ej. 1-0-1)</label>
            <input
              value={current.sangrado || ''}
              onChange={(e) => update({ sangrado: e.target.value })}
              placeholder="V: 1-0-0"
            />
          </div>
          <div className="field">
            <label>Placa (ej. 0-1-0)</label>
            <input
              value={current.placa || ''}
              onChange={(e) => update({ placa: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Recesión (mm)</label>
            <input
              type="number"
              min="0"
              value={numOrEmpty(current.recesion)}
              onChange={(e) => update({ recesion: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Movilidad (0–3)</label>
            <input
              type="number"
              min="0"
              max="3"
              value={numOrEmpty(current.movilidad)}
              onChange={(e) => update({ movilidad: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Furca (0–3)</label>
            <input
              type="number"
              min="0"
              max="3"
              value={numOrEmpty(current.furca)}
              onChange={(e) => update({ furca: e.target.value })}
            />
          </div>
          <div className="field full">
            <label>Observaciones</label>
            <input
              value={current.observaciones || ''}
              onChange={(e) => update({ observaciones: e.target.value })}
            />
          </div>
        </div>
      </div>

      {(value || []).length > 0 && (
        <div className="table-wrap" style={{ marginTop: 14 }}>
          <table>
            <thead>
              <tr>
                <th>Diente</th>
                <th>Vest. M-C-D</th>
                <th>Ling. M-C-D</th>
                <th>Sangrado</th>
                <th>Placa</th>
                <th>Rec.</th>
                <th>Mov.</th>
                <th>Furca</th>
              </tr>
            </thead>
            <tbody>
              {[...(value || [])]
                .sort((a, b) => String(a.numero_diente).localeCompare(String(b.numero_diente)))
                .map((d) => (
                  <tr key={d.numero_diente} onClick={() => setSel(d.numero_diente)} style={{ cursor: 'pointer' }}>
                    <td>{d.numero_diente}</td>
                    <td>
                      {[d.pv_md, d.pv_c, d.pv_di].map((x) => x ?? '—').join('-')}
                    </td>
                    <td>
                      {[d.pl_md, d.pl_c, d.pl_di].map((x) => x ?? '—').join('-')}
                    </td>
                    <td>{d.sangrado || '—'}</td>
                    <td>{d.placa || '—'}</td>
                    <td>{d.recesion ?? '—'}</td>
                    <td>{d.movilidad ?? '—'}</td>
                    <td>{d.furca ?? '—'}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
