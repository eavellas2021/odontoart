import { useEffect, useState } from 'react';
import { api } from '../api';
import { BuilderPad, useBuilderWindow } from './BuilderList';

export default function EspecialidadesAdmin({ onChange }) {
  const [rows, setRows] = useState([]);
  const [nombre, setNombre] = useState('');
  const [codigo, setCodigo] = useState('');
  const [editId, setEditId] = useState(null);
  const [editNombre, setEditNombre] = useState('');
  const [editCodigo, setEditCodigo] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  async function load() {
    const data = await api.get('/especialidades');
    setRows(data);
    onChange?.(data.filter((r) => r.activo).map((r) => r.nombre));
  }

  useEffect(() => {
    load().catch((e) => setErr(e.message));
  }, []);

  async function crear(e) {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      await api.post('/especialidades', { nombre, codigo });
      setNombre('');
      setCodigo('');
      setMsg('Especialidad creada');
      await load();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function guardar(row) {
    setErr('');
    setMsg('');
    try {
      await api.put(`/especialidades/${row.id}`, {
        nombre: editNombre,
        codigo: editCodigo,
        activo: row.activo ? 1 : 0
      });
      setEditId(null);
      setMsg('Especialidad actualizada');
      await load();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function toggle(row) {
    setErr('');
    setMsg('');
    try {
      await api.put(`/especialidades/${row.id}`, { nombre: row.nombre, activo: row.activo ? 0 : 1 });
      setMsg(row.activo ? 'Especialidad oculta en los listados' : 'Especialidad visible en los listados');
      await load();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  const ventana = useBuilderWindow(rows.length, 56, 440);

  return (
    <div className="card no-print" style={{ marginTop: 16 }}>
      <h3>Especialidades destino</h3>
      <p className="muted" style={{ marginTop: 0 }}>
        Se usan en la referencia, la contra-referencia, la agenda y los consentimientos.
      </p>
      {err && <div className="alert">{err}</div>}
      {msg && <div className="alert alert-ok">{msg}</div>}
      <form className="form-grid" onSubmit={crear}>
        <div className="field">
          <label>Nueva especialidad</label>
          <input
            required
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Nombre de la especialidad"
          />
        </div>
        <div className="field">
          <label>Código</label>
          <input
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            placeholder="343"
            maxLength={16}
          />
        </div>
        <div className="actions">
          <button className="btn btn-primary" type="submit">Crear</button>
        </div>
      </form>
      <div className="table-wrap builder-viewport" style={{ marginTop: 12, maxHeight: ventana.viewport }} onScroll={ventana.onScroll}>
        <table>
          <thead>
            <tr>
              <th>Especialidad</th>
              <th>Código</th>
              <th>Estado</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <BuilderPad height={ventana.padBefore} colSpan={4} />
            {rows.slice(ventana.start, ventana.end).map((r) => (
              <tr key={r.id}>
                <td>
                  {editId === r.id ? (
                    <input value={editNombre} onChange={(e) => setEditNombre(e.target.value)} />
                  ) : (
                    r.nombre
                  )}
                </td>
                <td>
                  {editId === r.id ? (
                    <input
                      value={editCodigo}
                      onChange={(e) => setEditCodigo(e.target.value)}
                      placeholder="343"
                      maxLength={16}
                      style={{ width: 90 }}
                    />
                  ) : (
                    r.codigo || '—'
                  )}
                </td>
                <td>{r.activo ? 'Visible' : 'Oculta'}</td>
                <td>
                  <div className="actions">
                    {editId === r.id ? (
                      <>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => guardar(r)}>
                          Guardar
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditId(null)}>
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          setEditId(r.id);
                          setEditNombre(r.nombre);
                          setEditCodigo(r.codigo || '');
                        }}
                      >
                        Editar
                      </button>
                    )}
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => toggle(r)}>
                      {r.activo ? 'Ocultar' : 'Mostrar'}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            <BuilderPad height={ventana.padAfter} colSpan={4} />
            {!rows.length && (
              <tr>
                <td colSpan={4} className="muted">Sin especialidades</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
