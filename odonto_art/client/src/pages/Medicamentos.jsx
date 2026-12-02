import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth/AuthContext';
import { BuilderPad, useBuilderWindow } from '../components/BuilderList';

const VACIO = {
  codigo: '',
  nombre: '',
  presentacion: '',
  posologia_sugerida: '',
  cantidad_sugerida: '',
  activo: true
};

export default function Medicamentos({ embedded = false }) {
  const { isAdmin } = useAuth();
  const [lista, setLista] = useState([]);
  const [form, setForm] = useState(VACIO);
  const [editando, setEditando] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [guardando, setGuardando] = useState(false);

  async function cargar() {
    const rows = await api.get('/medicamentos?todos=1');
    setLista(rows);
  }

  useEffect(() => {
    cargar().catch((e) => setErr(e.message));
  }, []);

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return lista;
    return lista.filter((m) =>
      [m.codigo, m.nombre, m.presentacion, m.posologia_sugerida]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [lista, busqueda]);
  const ventana = useBuilderWindow(visibles.length, 52, 440);

  function setCampo(campo, valor) {
    setForm((f) => ({ ...f, [campo]: valor }));
  }

  function limpiar() {
    setForm(VACIO);
    setEditando(false);
    setErr('');
  }

  function editar(m) {
    setErr('');
    setMsg('');
    setEditando(true);
    setForm({
      codigo: m.codigo || '',
      nombre: m.nombre || '',
      presentacion: m.presentacion || '',
      posologia_sugerida: m.posologia_sugerida || '',
      cantidad_sugerida: m.cantidad_sugerida ?? '',
      activo: Number(m.activo) === 1
    });
  }

  async function guardar(e) {
    e.preventDefault();
    setErr('');
    setMsg('');
    const codigo = form.codigo.trim();
    const payload = {
      codigo,
      nombre: form.nombre.trim(),
      presentacion: form.presentacion.trim(),
      posologia_sugerida: form.posologia_sugerida.trim(),
      cantidad_sugerida: form.cantidad_sugerida === '' ? null : Number(form.cantidad_sugerida),
      activo: form.activo ? 1 : 0
    };
    if (!editando && lista.some((m) => String(m.codigo).toLowerCase() === codigo.toLowerCase())) {
      setErr('Ya existe un medicamento con ese código. Use Editar.');
      return;
    }
    setGuardando(true);
    try {
      if (editando) {
        await api.put(`/medicamentos/${encodeURIComponent(codigo)}`, payload);
        setMsg('Medicamento actualizado');
      } else {
        await api.post('/medicamentos', payload);
        setMsg('Medicamento guardado');
      }
      limpiar();
      await cargar();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setGuardando(false);
    }
  }

  async function sincronizarMedicamentos() {
    setErr('');
    setMsg('');
    try {
      const r = await api.post('/catalogos/sincronizar-medicamentos');
      setMsg(`Catálogo IPS actualizado (${r.synced} medicamentos)`);
      await cargar();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function importarMedicamentos() {
    setErr('');
    setMsg('');
    try {
      const r = await api.post('/catalogos/importar-medicamentos');
      setMsg(`Medicamentos importados (${r.imported} registros)`);
      await cargar();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  return (
    <div>
      {!embedded && (
        <div className="page-head">
          <div>
            <h1>Medicamentos</h1>
            <p>Catálogo usado en la fórmula de la historia clínica</p>
          </div>
        </div>
      )}
      {err && <div className="alert">{err}</div>}
      {msg && <div className="alert alert-ok">{msg}</div>}
      {!isAdmin && (
        <div className="alert">Solo el administrador puede agregar o editar medicamentos.</div>
      )}
      {isAdmin && (
        <div className="actions" style={{ marginBottom: 16 }}>
          <button type="button" className="btn btn-ghost" onClick={sincronizarMedicamentos}>
            Sincronizar catálogo IPS (receta)
          </button>
          <button type="button" className="btn btn-ghost" onClick={importarMedicamentos}>
            Importar medicamentos.xlsx
          </button>
        </div>
      )}

      <form className="card" onSubmit={guardar} style={{ marginBottom: '1rem' }}>
        <h3 style={{ marginTop: 0 }}>{editando ? 'Editar medicamento' : 'Nuevo medicamento'}</h3>
        <div className="form-grid">
          <div className="field">
            <label>Código</label>
            <input
              required
              value={form.codigo}
              readOnly={editando}
              onChange={(e) => setCampo('codigo', e.target.value)}
              placeholder="MED-021"
            />
          </div>
          <div className="field">
            <label>Nombre</label>
            <input required value={form.nombre} onChange={(e) => setCampo('nombre', e.target.value)} />
          </div>
          <div className="field">
            <label>Presentación</label>
            <input
              required
              value={form.presentacion}
              onChange={(e) => setCampo('presentacion', e.target.value)}
              placeholder="500 mg — Tableta"
            />
          </div>
          <div className="field">
            <label>Posología sugerida</label>
            <input
              value={form.posologia_sugerida}
              onChange={(e) => setCampo('posologia_sugerida', e.target.value)}
              placeholder="Tomar 1 cada 8 horas por 5 días"
            />
          </div>
          <div className="field">
            <label>Cantidad sugerida</label>
            <input
              type="number"
              min="1"
              value={form.cantidad_sugerida}
              onChange={(e) => setCampo('cantidad_sugerida', e.target.value)}
              placeholder="15"
            />
          </div>
          {editando && (
            <div className="field">
              <label>Estado</label>
              <label className="firmar-check" style={{ marginTop: 8 }}>
                <input
                  type="checkbox"
                  checked={form.activo}
                  onChange={(e) => setCampo('activo', e.target.checked)}
                />
                Activo en el catálogo de la fórmula
              </label>
            </div>
          )}
        </div>
        <div className="actions" style={{ marginTop: 12 }}>
          <button className="btn btn-primary" type="submit" disabled={!isAdmin || guardando}>
            {guardando ? 'Guardando…' : editando ? 'Guardar cambios' : 'Agregar medicamento'}
          </button>
          {editando && (
            <button className="btn btn-ghost" type="button" onClick={limpiar}>
              Cancelar
            </button>
          )}
        </div>
      </form>

      <div className="card">
        <div className="field" style={{ maxWidth: 360, marginBottom: 12 }}>
          <label>Buscar</label>
          <input
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Código, nombre o presentación"
          />
        </div>
        <div className="table-wrap builder-viewport" style={{ maxHeight: ventana.viewport }} onScroll={ventana.onScroll}>
          <table>
            <thead>
              <tr>
                <th>Código</th>
                <th>Medicamento</th>
                <th>Presentación</th>
                <th>Posología sugerida</th>
                <th>Cant.</th>
                <th>Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <BuilderPad height={ventana.padBefore} colSpan={7} />
              {visibles.slice(ventana.start, ventana.end).map((m) => (
                <tr key={m.codigo}>
                  <td><code>{m.codigo}</code></td>
                  <td>{m.nombre}</td>
                  <td>{m.presentacion}</td>
                  <td>{m.posologia_sugerida || '—'}</td>
                  <td>{m.cantidad_sugerida ?? '—'}</td>
                  <td>{Number(m.activo) === 1 ? 'Activo' : 'Inactivo'}</td>
                  <td>
                    {isAdmin && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => editar(m)}>
                        Editar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              <BuilderPad height={ventana.padAfter} colSpan={7} />
              {!visibles.length && (
                <tr>
                  <td colSpan={7} className="muted">
                    {lista.length ? 'Ningún medicamento coincide con la búsqueda' : 'Sin medicamentos en el catálogo'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
