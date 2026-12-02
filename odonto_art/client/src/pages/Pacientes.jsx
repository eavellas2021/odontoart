import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api';
import ComboBox from '../components/ComboBox';
import { CameraCapture } from '../components/CameraCapture';
import { exportPacientesExcel } from '../utils/excel';
import { BuilderPad, useBuilderWindow } from '../components/BuilderList';

const empty = {
  tipo_identificacion: 'CC',
  numero_identificacion: '',
  fecha_nacimiento: '',
  nombres: '',
  apellidos: '',
  rh: '',
  foto: '',
  ciudad: '',
  departamento: '',
  codigo_municipio: '',
  zona: '01',
  telefono_movil: '',
  correo: '',
  ocupacion: '',
  sexo: 'M',
  estado_civil: '',
  eps_codigo: '',
  eps_nombre: '',
  tipo_afiliado: '02',
  numero_autorizacion: ''
};

export default function Pacientes() {
  const [searchParams] = useSearchParams();
  const [catalogos, setCatalogos] = useState(null);
  const [config, setConfig] = useState({});
  const [lista, setLista] = useState([]);
  const [q, setQ] = useState('');
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const municipios = useMemo(() => {
    const dep = catalogos?.departamentos?.find((d) => d.nombre === form.departamento);
    return dep?.municipios || [];
  }, [catalogos, form.departamento]);

  const edad = useMemo(() => {
    if (!form.fecha_nacimiento) return null;
    const nac = new Date(form.fecha_nacimiento + 'T00:00:00');
    const hoy = new Date();
    let e = hoy.getFullYear() - nac.getFullYear();
    const m = hoy.getMonth() - nac.getMonth();
    if (m < 0 || (m === 0 && hoy.getDate() < nac.getDate())) e--;
    return e;
  }, [form.fecha_nacimiento]);

  async function load(search = '') {
    const data = await api.get(`/pacientes${search ? `?q=${encodeURIComponent(search)}` : ''}`);
    setLista(data);
  }

  useEffect(() => {
    Promise.all([api.get('/catalogos'), api.get('/config'), load()]).then(([cat, cfg]) => {
      setCatalogos(cat);
      setConfig(cfg);
    });
  }, []);

  useEffect(() => {
    const id = searchParams.get('id') || searchParams.get('paciente_id');
    if (!id) return;
    api
      .get(`/pacientes/${id}`)
      .then((p) => {
        setEditingId(p.id);
        setForm({ ...empty, ...p, foto: p.foto || '' });
        setLista((prev) => (prev.some((x) => String(x.id) === String(p.id)) ? prev : [p, ...prev]));
        window.scrollTo({ top: 0, behavior: 'smooth' });
      })
      .catch(() => {});
  }, [searchParams]);

  function setField(k, v) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  function onEps(codigo) {
    const eps = catalogos.eps.find((e) => e.codigo === codigo);
    setForm((f) => ({ ...f, eps_codigo: codigo, eps_nombre: eps?.nombre || '' }));
  }

  function onDepartamento(nombre) {
    setForm((f) => ({ ...f, departamento: nombre, ciudad: '', codigo_municipio: '' }));
  }

  function onMunicipio(codigo) {
    const m = municipios.find((x) => x.codigo === codigo);
    setForm((f) => ({ ...f, codigo_municipio: codigo, ciudad: m?.nombre || '' }));
  }

  const [confirmOpen, setConfirmOpen] = useState(false);

  async function savePatient() {
    setErr('');
    setMsg('');
    try {
      if (editingId) {
        await api.put(`/pacientes/${editingId}`, form);
        setMsg('Paciente actualizado');
      } else {
        await api.post('/pacientes', form);
        setMsg('Paciente creado');
      }
      setForm(empty);
      setEditingId(null);
      setConfirmOpen(false);
      await load(q);
    } catch (ex) {
      setErr(ex.message);
      setConfirmOpen(false);
    }
  }

  async function submit(e) {
    e.preventDefault();
    setErr('');
    setMsg('');
    if (!editingId) {
      setConfirmOpen(true);
      return;
    }
    await savePatient();
  }

  async function edit(p) {
    setErr('');
    try {
      const full = await api.get(`/pacientes/${p.id}`);
      setEditingId(full.id);
      setForm({ ...empty, ...full, foto: full.foto || '' });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (ex) {
      setErr(ex.message);
    }
  }

  const ventana = useBuilderWindow(lista.length, 52, 440);

  const fotoObligatoria = config.foto_obligatoria === 'true';

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Pacientes</h1>
          <p>Historia clínica indexada por número de identificación</p>
        </div>
        <div className="actions no-print">
          <input
            placeholder="Buscar por ID o nombre"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load(q)}
          />
          <button className="btn btn-ghost" onClick={() => load(q)}>Buscar</button>
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => {
              try {
                exportPacientesExcel(lista);
                setMsg(`Exportados ${lista.length} pacientes a Excel`);
              } catch (ex) {
                setErr(ex.message || 'No se pudo exportar');
              }
            }}
          >
            Exportar Excel
          </button>
        </div>
      </div>

      {err && <div className="alert">{err}</div>}
      {msg && <div className="alert alert-ok">{msg}</div>}

      <form className="card" onSubmit={submit} style={{ marginBottom: '1rem' }}>
        <h2>{editingId ? 'Editar paciente' : 'Nuevo paciente'}</h2>
        <div className="form-grid" style={{ marginTop: '0.8rem' }}>
          <div className="field">
            <label>Tipo de identificación *</label>
            <ComboBox value={form.tipo_identificacion} onChange={(e) => setField('tipo_identificacion', e.target.value)} required>
              {(catalogos?.tiposIdentificacion || []).map((t) => (
                <option key={t.codigo} value={t.codigo}>{t.codigo} — {t.nombre}</option>
              ))}
            </ComboBox>
          </div>
          <div className="field">
            <label>Número de identificación *</label>
            <input value={form.numero_identificacion} onChange={(e) => setField('numero_identificacion', e.target.value)} required />
          </div>
          <div className="field">
            <label>Fecha de nacimiento *</label>
            <input type="date" value={form.fecha_nacimiento} onChange={(e) => setField('fecha_nacimiento', e.target.value)} required />
          </div>
          <div className="field">
            <label>Edad (calculada)</label>
            <input value={edad ?? ''} readOnly placeholder="—" />
          </div>
          <div className="field">
            <label>Nombres *</label>
            <input value={form.nombres} onChange={(e) => setField('nombres', e.target.value)} required />
          </div>
          <div className="field">
            <label>Apellidos *</label>
            <input value={form.apellidos} onChange={(e) => setField('apellidos', e.target.value)} required />
          </div>
          <div className="field">
            <label>RH</label>
            <ComboBox value={form.rh} onChange={(e) => setField('rh', e.target.value)}>
              <option value="">—</option>
              {(catalogos?.rh || []).map((r) => <option key={r} value={r}>{r}</option>)}
            </ComboBox>
          </div>
          <div className="field">
            <label>Sexo</label>
            <ComboBox value={form.sexo} onChange={(e) => setField('sexo', e.target.value)}>
              <option value="M">Masculino</option>
              <option value="F">Femenino</option>
              <option value="I">Indeterminado</option>
            </ComboBox>
          </div>
          <div className="field">
            <label>Estado civil</label>
            <ComboBox value={form.estado_civil} onChange={(e) => setField('estado_civil', e.target.value)}>
              <option value="">—</option>
              {(catalogos?.estadosCiviles || []).map((x) => <option key={x} value={x}>{x}</option>)}
            </ComboBox>
          </div>
          <div className="field">
            <label>Departamento</label>
            <ComboBox value={form.departamento} onChange={(e) => onDepartamento(e.target.value)}>
              <option value="">—</option>
              {(catalogos?.departamentos || []).map((d) => <option key={d.codigo} value={d.nombre}>{d.nombre}</option>)}
            </ComboBox>
          </div>
          <div className="field">
            <label>Ciudad / municipio</label>
            <ComboBox value={form.codigo_municipio} onChange={(e) => onMunicipio(e.target.value)}>
              <option value="">—</option>
              {municipios.map((m) => <option key={m.codigo} value={m.codigo}>{m.nombre}</option>)}
            </ComboBox>
          </div>
          <div className="field">
            <label>Zona</label>
            <ComboBox value={form.zona} onChange={(e) => setField('zona', e.target.value)}>
              <option value="01">Urbana</option>
              <option value="02">Rural</option>
            </ComboBox>
          </div>
          <div className="field">
            <label>Teléfono móvil</label>
            <input value={form.telefono_movil} onChange={(e) => setField('telefono_movil', e.target.value)} />
          </div>
          <div className="field">
            <label>Correo</label>
            <input type="email" value={form.correo} onChange={(e) => setField('correo', e.target.value)} />
          </div>
          <div className="field">
            <label>Ocupación</label>
            <input value={form.ocupacion} onChange={(e) => setField('ocupacion', e.target.value)} />
          </div>
          <div className="field">
            <label>EPS (código Supersalud)</label>
            <ComboBox value={form.eps_codigo} onChange={(e) => onEps(e.target.value)}>
              <option value="">—</option>
              {(catalogos?.eps || []).map((e) => (
                <option key={e.codigo} value={e.codigo}>{e.codigo} — {e.nombre}</option>
              ))}
            </ComboBox>
          </div>
          <div className="field">
            <label>Tipo de afiliado</label>
            <ComboBox value={form.tipo_afiliado} onChange={(e) => setField('tipo_afiliado', e.target.value)}>
              {(catalogos?.tiposAfiliado || []).map((t) => (
                <option key={t.codigo} value={t.codigo}>{t.nombre}</option>
              ))}
            </ComboBox>
          </div>
          <div className="field">
            <label>Número de autorización</label>
            <input value={form.numero_autorizacion} onChange={(e) => setField('numero_autorizacion', e.target.value)} />
          </div>
          <div className="field full">
            <CameraCapture
              value={form.foto}
              onChange={(v) => setField('foto', v)}
              required={fotoObligatoria}
            />
          </div>
        </div>
        <div className="actions" style={{ marginTop: '1rem' }}>
          <button className="btn btn-primary" type="submit">{editingId ? 'Guardar cambios' : 'Crear paciente'}</button>
          {editingId && (
            <button type="button" className="btn btn-ghost" onClick={() => { setEditingId(null); setForm(empty); }}>
              Cancelar
            </button>
          )}
        </div>
      </form>

      <div className="card table-wrap builder-viewport" style={{ maxHeight: ventana.viewport }} onScroll={ventana.onScroll}>
        <table>
          <thead>
            <tr>
              <th>Identificación</th>
              <th>Nombre</th>
              <th>Edad</th>
              <th>EPS</th>
              <th>Autorización</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <BuilderPad height={ventana.padBefore} colSpan={6} />
            {lista.slice(ventana.start, ventana.end).map((p) => (
              <tr key={p.id}>
                <td>{p.tipo_identificacion} {p.numero_identificacion}</td>
                <td>{p.nombres} {p.apellidos}</td>
                <td>{p.edad ?? '—'}</td>
                <td>{p.eps_nombre || '—'}</td>
                <td>{p.numero_autorizacion || '—'}</td>
                <td><button className="btn btn-ghost btn-sm" onClick={() => edit(p)}>Editar</button></td>
              </tr>
            ))}
            <BuilderPad height={ventana.padAfter} colSpan={6} />
          </tbody>
        </table>
      </div>

      {confirmOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card modal-confirm">
            <h2>Confirme los datos del paciente</h2>
            <p style={{ margin: '0.5rem 0 1rem', color: 'var(--ink-soft)' }}>
              Verifique cuidadosamente la información antes de crear el registro. Errores en nombre o
              identificación pueden generar duplicados o historias clínicas incorrectas.
            </p>
            <div className="confirm-highlight">
              <div>
                <span className="muted">Nombre completo</span>
                <strong>{form.nombres} {form.apellidos}</strong>
              </div>
              <div>
                <span className="muted">Identificación</span>
                <strong>{form.tipo_identificacion} {form.numero_identificacion}</strong>
              </div>
            </div>
            <div className="actions" style={{ marginTop: '1.2rem' }}>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmOpen(false)}>
                Revisar datos
              </button>
              <button type="button" className="btn btn-primary" onClick={savePatient}>
                Confirmar y guardar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
