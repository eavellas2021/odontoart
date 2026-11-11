import { useEffect, useState } from 'react';
import { api } from '../api';
import ComboBox from '../components/ComboBox';
import { fileToLogoDataUrl } from '../utils/logo';

export default function Configuracion() {
  const [cfg, setCfg] = useState({});
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [rips, setRips] = useState([]);
  const [usuarios, setUsuarios] = useState([]);
  const [userForm, setUserForm] = useState({
    usuario: '',
    password: '',
    nombres: '',
    apellidos: '',
    rol: 'odontologo'
  });

  async function refresh() {
    const [c, r, u] = await Promise.all([
      api.get('/config'),
      api.get('/rips'),
      api.get('/usuarios')
    ]);
    setCfg(c);
    setRips(r);
    setUsuarios(u);
  }

  useEffect(() => {
    refresh().catch((e) => setErr(e.message));
  }, []);

  async function save(e) {
    e.preventDefault();
    setErr('');
    try {
      await api.put('/config', cfg);
      setMsg('Configuración guardada (incluye logo de impresión)');
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function onLogo(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await fileToLogoDataUrl(file);
      setCfg((c) => ({ ...c, prestador_logo: dataUrl }));
      setMsg('Logo cargado. Pulse Guardar para aplicarlo a los formatos.');
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function createUser(e) {
    e.preventDefault();
    setErr('');
    try {
      await api.post('/usuarios', userForm);
      setUserForm({ usuario: '', password: '', nombres: '', apellidos: '', rol: 'odontologo' });
      setMsg('Usuario creado');
      await refresh();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function importarCups() {
    setErr('');
    try {
      const r = await api.post('/catalogos/importar-cups');
      setMsg(`CUPS importados desde Excel (${r.imported} registros, fuente: ${r.source})`);
      await refresh();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Configuración</h1>
          <p>IPS, logo de impresión, foto, usuarios y RIPS (solo admin)</p>
        </div>
      </div>
      {err && <div className="alert">{err}</div>}
      {msg && <div className="alert alert-ok">{msg}</div>}

      <form className="card" onSubmit={save} style={{ maxWidth: 720, marginBottom: '1rem' }}>
        <div className="form-grid">
          <div className="field full">
            <label>Nombre del prestador</label>
            <input value={cfg.prestador_nombre || ''} onChange={(e) => setCfg({ ...cfg, prestador_nombre: e.target.value })} />
          </div>
          <div className="field">
            <label>NIT prestador (RIPS)</label>
            <input value={cfg.prestador_nit || ''} onChange={(e) => setCfg({ ...cfg, prestador_nit: e.target.value })} />
          </div>
          <div className="field">
            <label>Código habilitación</label>
            <input value={cfg.prestador_codigo || ''} onChange={(e) => setCfg({ ...cfg, prestador_codigo: e.target.value })} />
          </div>
          <div className="field full">
            <label>Dirección (impresos)</label>
            <input value={cfg.prestador_direccion || ''} onChange={(e) => setCfg({ ...cfg, prestador_direccion: e.target.value })} />
          </div>
          <div className="field">
            <label>Teléfono (impresos)</label>
            <input value={cfg.prestador_telefono || ''} onChange={(e) => setCfg({ ...cfg, prestador_telefono: e.target.value })} />
          </div>
          <div className="field">
            <label>Prefijo factura</label>
            <input value={cfg.factura_prefijo || 'FEV'} onChange={(e) => setCfg({ ...cfg, factura_prefijo: e.target.value })} />
          </div>
          <div className="field">
            <label>Consecutivo factura</label>
            <input value={cfg.factura_consecutivo || '1'} onChange={(e) => setCfg({ ...cfg, factura_consecutivo: e.target.value })} />
          </div>
          <div className="field full">
            <label>Logo de la empresa (HC, fórmula, incapacidad, órdenes)</label>
            <div className="actions" style={{ alignItems: 'flex-start' }}>
              {cfg.prestador_logo ? (
                <img src={cfg.prestador_logo} alt="Logo" className="logo-config-preview" />
              ) : (
                <div className="logo-config-preview" style={{ display: 'grid', placeItems: 'center', color: 'var(--ink-soft)' }}>
                  Sin logo
                </div>
              )}
              <div>
                <input type="file" accept="image/*" onChange={onLogo} />
                {cfg.prestador_logo && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ marginTop: 8 }}
                    onClick={() => setCfg({ ...cfg, prestador_logo: '' })}
                  >
                    Quitar logo
                  </button>
                )}
              </div>
            </div>
          </div>
          <div className="field full">
            <label>Foto del paciente</label>
            <ComboBox
              value={cfg.foto_obligatoria || 'false'}
              onChange={(e) => setCfg({ ...cfg, foto_obligatoria: e.target.value })}
            >
              <option value="false">Opcional</option>
              <option value="true">Obligatoria</option>
            </ComboBox>
          </div>
          <div className="field full">
            <label>Plantilla general (si la especialidad no tiene formato nativo ni personalizado)</label>
            <textarea
              rows={10}
              value={cfg.consentimiento_plantilla || ''}
              onChange={(e) => setCfg({ ...cfg, consentimiento_plantilla: e.target.value })}
            />
          </div>
          <div className="field full">
            <label>Versión RIPS</label>
            <input value={cfg.rips_version || ''} readOnly />
          </div>
          <div className="field full">
            <label>Tiempos de atención en agenda (minutos)</label>
            <p className="muted" style={{ margin: '0.25rem 0 0.75rem' }}>
              Duración por tipo al abrir franjas y agendar citas. Los cambios aplican a nuevas franjas y citas.
            </p>
          </div>
          <div className="field">
            <label>Valoración</label>
            <input
              type="number"
              min="5"
              step="5"
              value={cfg.agenda_duracion_valoracion ?? '30'}
              onChange={(e) => setCfg({ ...cfg, agenda_duracion_valoracion: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Control</label>
            <input
              type="number"
              min="5"
              step="5"
              value={cfg.agenda_duracion_control ?? '20'}
              onChange={(e) => setCfg({ ...cfg, agenda_duracion_control: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Procedimiento</label>
            <input
              type="number"
              min="5"
              step="5"
              value={cfg.agenda_duracion_procedimiento ?? '60'}
              onChange={(e) => setCfg({ ...cfg, agenda_duracion_procedimiento: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Urgencia</label>
            <input
              type="number"
              min="5"
              step="5"
              value={cfg.agenda_duracion_urgencia ?? '45'}
              onChange={(e) => setCfg({ ...cfg, agenda_duracion_urgencia: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Cirugía</label>
            <input
              type="number"
              min="5"
              step="5"
              value={cfg.agenda_duracion_cirugia ?? '90'}
              onChange={(e) => setCfg({ ...cfg, agenda_duracion_cirugia: e.target.value })}
            />
          </div>
        </div>
        <button className="btn btn-primary" type="submit" style={{ marginTop: 12 }}>Guardar</button>
      </form>

      <form className="card" onSubmit={createUser} style={{ maxWidth: 720, marginBottom: '1rem' }}>
        <h3>Nuevo usuario</h3>
        <div className="form-grid" style={{ marginTop: 12 }}>
          <div className="field"><label>Usuario</label><input required value={userForm.usuario} onChange={(e) => setUserForm({ ...userForm, usuario: e.target.value })} /></div>
          <div className="field"><label>Contraseña</label><input type="password" required value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} /></div>
          <div className="field"><label>Nombres</label><input required value={userForm.nombres} onChange={(e) => setUserForm({ ...userForm, nombres: e.target.value })} /></div>
          <div className="field"><label>Apellidos</label><input required value={userForm.apellidos} onChange={(e) => setUserForm({ ...userForm, apellidos: e.target.value })} /></div>
          <div className="field">
            <label>Rol</label>
            <ComboBox value={userForm.rol} onChange={(e) => setUserForm({ ...userForm, rol: e.target.value })}>
              <option value="odontologo">Odontólogo</option>
              <option value="admin">Administrador</option>
            </ComboBox>
          </div>
        </div>
        <button className="btn btn-primary" type="submit" style={{ marginTop: 12 }}>Crear usuario</button>

        <div className="table-wrap" style={{ marginTop: 16 }}>
          <table>
            <thead><tr><th>Usuario</th><th>Nombre</th><th>Rol</th><th>Estado</th></tr></thead>
            <tbody>
              {usuarios.map((u) => (
                <tr key={u.id}>
                  <td>{u.usuario}</td>
                  <td>{u.nombres} {u.apellidos}</td>
                  <td><span className="badge">{u.rol}</span></td>
                  <td>{u.activo ? 'Activo' : 'Inactivo'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </form>

      <div className="card" style={{ marginBottom: '1rem' }}>
        <h3>Catálogo CUPS</h3>
        <p className="muted" style={{ marginTop: 0 }}>
          Los servicios CUPS se cargan desde <code>server/data/cups_servicios.xlsx</code>.
        </p>
        <div className="actions">
          <button type="button" className="btn btn-ghost" onClick={importarCups}>
            Reimportar CUPS desde Excel
          </button>
        </div>
      </div>

      <div className="card">
        <h3>Exportaciones RIPS recientes</h3>
        <div className="table-wrap">
          <table>
            <thead><tr><th>ID</th><th>Factura</th><th>Fecha</th><th>Historias</th></tr></thead>
            <tbody>
              {rips.map((r) => (
                <tr key={r.id}>
                  <td>{r.id}</td>
                  <td>{r.num_factura || '—'}</td>
                  <td>{r.fecha_generacion}</td>
                  <td>{r.historia_ids}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
