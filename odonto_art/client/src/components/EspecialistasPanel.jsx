import { useEffect, useState } from 'react';
import { api } from '../api';
import ComboBox from './ComboBox';
import { fileToFirmaDataUrl } from '../utils/firma';
import { BuilderPad, useBuilderWindow } from './BuilderList';

function esActivo(esp) {
  return Number(esp?.activo) === 1;
}

const emptyEspForm = {
  nombres: '',
  apellidos: '',
  especialidad: 'Odontología general',
  registro_medico: '',
  documento_identificacion: ''
};

export default function EspecialistasPanel() {
  const [lista, setLista] = useState([]);
  const [catalogos, setCatalogos] = useState(null);
  const [espForm, setEspForm] = useState(emptyEspForm);
  const [editingEspId, setEditingEspId] = useState(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  async function cargar() {
    const [eAll, cat] = await Promise.all([
      api.get('/especialistas?todos=1'),
      api.get('/catalogos')
    ]);
    setLista(Array.isArray(eAll) ? eAll : []);
    setCatalogos(cat);
  }

  useEffect(() => {
    cargar().catch((e) => setErr(e.message));
  }, []);

  async function crearEspecialista(e) {
    e.preventDefault();
    setErr('');
    try {
      if (editingEspId) {
        await api.put(`/especialistas/${editingEspId}`, espForm);
        setMsg('Especialista actualizado');
      } else {
        await api.post('/especialistas', espForm);
        setMsg('Especialista creado');
      }
      setEspForm(emptyEspForm);
      setEditingEspId(null);
      await cargar();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  function editarEspecialista(x) {
    setEditingEspId(x.id);
    setEspForm({
      nombres: x.nombres || '',
      apellidos: x.apellidos || '',
      especialidad: x.especialidad || 'Odontología general',
      registro_medico: x.registro_medico || '',
      documento_identificacion: x.documento_identificacion || ''
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function cancelarEdicionEsp() {
    setEditingEspId(null);
    setEspForm(emptyEspForm);
  }

  async function actualizarEspecialista(id, patch) {
    try {
      await api.put(`/especialistas/${id}`, patch);
      setMsg('Especialista actualizado');
      await cargar();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function inactivarEspecialista(x) {
    if (!window.confirm(`¿Inactivar a ${x.nombres} ${x.apellidos}? No aparecerá en agenda ni en citas nuevas.`)) {
      return;
    }
    setErr('');
    try {
      await api.post(`/especialistas/${x.id}/inactivar`);
      if (editingEspId === x.id) cancelarEdicionEsp();
      setMsg('Especialista inactivado');
      await cargar();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function activarEspecialista(x) {
    setErr('');
    try {
      await api.post(`/especialistas/${x.id}/activar`);
      setMsg('Especialista reactivado');
      await cargar();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function onFirmaEspecialista(id, file) {
    if (!file) return;
    setErr('');
    try {
      const firma_digital = await fileToFirmaDataUrl(file);
      await api.put(`/especialistas/${id}/firma`, { firma_digital });
      setMsg('Firma digital del odontólogo guardada');
      await cargar();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function quitarFirmaEspecialista(id) {
    if (!window.confirm('¿Quitar la firma digital de este odontólogo?')) return;
    try {
      await api.put(`/especialistas/${id}/firma`, { firma_digital: null });
      setMsg('Firma eliminada');
      await cargar();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  const ventana = useBuilderWindow(lista.length, 108, 480);

  return (
    <div style={{ display: 'grid', gap: '1rem', maxWidth: 960 }}>
      {err && <div className="alert">{err}</div>}
      {msg && <div className="alert alert-ok">{msg}</div>}
      <div className="card">
        <h3>Especialistas y firma digital</h3>
        <p className="muted" style={{ margin: '0.4rem 0 1rem' }}>
          Edite datos, inactive a quien ya no atiende y cargue la firma para el consentimiento informado.
        </p>
        <div className="table-wrap builder-viewport" style={{ maxHeight: ventana.viewport }} onScroll={ventana.onScroll}>
          <table>
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Especialidad</th>
                <th>Estado</th>
                <th>Firma</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <BuilderPad height={ventana.padBefore} colSpan={5} />
              {lista.slice(ventana.start, ventana.end).map((x) => (
                <tr key={x.id} style={esActivo(x) ? undefined : { opacity: 0.72 }}>
                  <td>
                    {x.apellidos} {x.nombres}
                    {x.registro_medico && (
                      <div className="muted">Reg. {x.registro_medico}</div>
                    )}
                    {x.documento_identificacion && (
                      <div className="muted">Doc. {x.documento_identificacion}</div>
                    )}
                  </td>
                  <td>
                    {esActivo(x) ? (
                      <ComboBox
                        value={x.especialidad}
                        onChange={(e) =>
                          actualizarEspecialista(x.id, { especialidad: e.target.value })
                        }
                      >
                        {(catalogos?.especialidades || [x.especialidad]).map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </ComboBox>
                    ) : (
                      x.especialidad
                    )}
                  </td>
                  <td>
                    <span className={`badge ${esActivo(x) ? 'badge-firmado' : 'badge-anulado'}`}>
                      {esActivo(x) ? 'Activo' : 'Inactivo'}
                    </span>
                  </td>
                  <td>
                    {x.firma_digital ? (
                      <img src={x.firma_digital} alt="Firma" className="firma-preview" />
                    ) : (
                      <span className="muted">Sin firma</span>
                    )}
                  </td>
                  <td>
                    <div className="actions" style={{ flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => editarEspecialista(x)}
                      >
                        Editar
                      </button>
                      {esActivo(x) ? (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => inactivarEspecialista(x)}
                        >
                          Inactivar
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => activarEspecialista(x)}
                        >
                          Activar
                        </button>
                      )}
                      {esActivo(x) && (
                        <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer' }}>
                          {x.firma_digital ? 'Cambiar firma' : 'Cargar firma'}
                          <input
                            type="file"
                            accept="image/*"
                            hidden
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = '';
                              onFirmaEspecialista(x.id, f);
                            }}
                          />
                        </label>
                      )}
                      {esActivo(x) && x.firma_digital && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => quitarFirmaEspecialista(x.id)}
                        >
                          Quitar
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              <BuilderPad height={ventana.padAfter} colSpan={5} />
              {!lista.length && (
                <tr>
                  <td colSpan={5} className="muted">
                    No hay especialistas
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <form className="card" onSubmit={crearEspecialista}>
        <h3>{editingEspId ? 'Editar especialista' : 'Nuevo especialista'}</h3>
        <div className="form-grid" style={{ marginTop: 12 }}>
          <div className="field">
            <label>Nombres</label>
            <input
              required
              value={espForm.nombres}
              onChange={(e) => setEspForm({ ...espForm, nombres: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Apellidos</label>
            <input
              required
              value={espForm.apellidos}
              onChange={(e) => setEspForm({ ...espForm, apellidos: e.target.value })}
            />
          </div>
          <div className="field full">
            <label>Especialidad</label>
            <ComboBox
              required
              value={espForm.especialidad}
              onChange={(e) => setEspForm({ ...espForm, especialidad: e.target.value })}
            >
              {(catalogos?.especialidades || ['Odontología general']).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </ComboBox>
          </div>
          <div className="field">
            <label>Registro profesional</label>
            <input
              value={espForm.registro_medico}
              onChange={(e) => setEspForm({ ...espForm, registro_medico: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Identificación (CC / documento)</label>
            <input
              value={espForm.documento_identificacion}
              onChange={(e) =>
                setEspForm({ ...espForm, documento_identificacion: e.target.value })
              }
              placeholder="Número de cédula"
            />
          </div>
        </div>
        <div className="actions" style={{ marginTop: 12 }}>
          <button className="btn btn-primary" type="submit">
            {editingEspId ? 'Guardar cambios' : 'Crear especialista'}
          </button>
          {editingEspId && (
            <button type="button" className="btn btn-ghost" onClick={cancelarEdicionEsp}>
              Cancelar
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
