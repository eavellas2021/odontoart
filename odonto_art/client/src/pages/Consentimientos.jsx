import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import ComboBox from '../components/ComboBox';
import { BuilderPad, useBuilderWindow } from '../components/BuilderList';

function firmarUrl(token, lanBase) {
  const origin = (lanBase || window.location.origin || '').replace(/\/$/, '');
  return `${origin}/firmar/${token}`;
}

export default function Consentimientos() {
  const [list, setList] = useState([]);
  const [pacientes, setPacientes] = useState([]);
  const [especialistas, setEspecialistas] = useState([]);
  const [config, setConfig] = useState({});
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('');
  const [catalogos, setCatalogos] = useState(null);
  const [plantillas, setPlantillas] = useState({ nativas: [], personalizadas: [], sinPlantilla: [] });
  const [lan, setLan] = useState({ urls: [], preferred: '' });
  const [form, setForm] = useState({
    paciente_id: '',
    especialista_id: '',
    especialidad: '',
    procedimiento: '',
    procedimientosMultiples: '',
    titulo: 'Consentimiento informado odontológico',
    contenido: '',
    plantilla_clave: ''
  });
  const [customEsp, setCustomEsp] = useState('');
  const [customTitulo, setCustomTitulo] = useState('');
  const [customTexto, setCustomTexto] = useState('');
  const [linksCreados, setLinksCreados] = useState([]);

  async function refresh() {
    const q = filtroEstado ? `?estado=${encodeURIComponent(filtroEstado)}` : '';
    const [c, p, e, cfg, cat, pl, red] = await Promise.all([
      api.get(`/consentimientos${q}`),
      api.get('/pacientes'),
      api.get('/especialistas'),
      api.get('/config'),
      api.get('/catalogos'),
      api.get('/config/plantilla-consentimiento').catch(() => ({
        nativas: [],
        personalizadas: [],
        sinPlantilla: []
      })),
      api.get('/firma-lan').catch(() => ({ urls: [], preferred: window.location.origin }))
    ]);
    setList(c);
    setPacientes(p);
    setEspecialistas(e);
    setConfig(cfg);
    setCatalogos(cat);
    setPlantillas(pl);
    setLan(red);
  }

  useEffect(() => {
    refresh().catch((ex) => setErr(ex.message));
  }, [filtroEstado]);

  const espConFirma = useMemo(
    () => especialistas.filter((x) => x.firma_digital),
    [especialistas]
  );

  async function crear(e) {
    e.preventDefault();
    setErr('');
    setMsg('');
    setLinksCreados([]);
    try {
      const espSel = especialistas.find((x) => String(x.id) === String(form.especialista_id));
      const especialidad = form.especialidad || espSel?.especialidad || '';
      const multiples = (form.procedimientosMultiples || '')
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const procedimientoUnico = multiples[0] || form.procedimiento?.trim();
      if (!procedimientoUnico && !multiples.length) {
        setErr('Indique al menos un procedimiento');
        return;
      }

      if (multiples.length > 1) {
        const created = await api.post('/consentimientos/lote', {
          paciente_id: Number(form.paciente_id),
          especialista_id: Number(form.especialista_id),
          especialidad,
          titulo: form.titulo,
          contenido: form.contenido || undefined,
          items: multiples.map((procedimiento) => ({ procedimiento, especialidad })),
          plantilla_clave: form.plantilla_clave || undefined
        });
        setMsg(`${created.length} consentimientos creados. Use el enlace LAN en el celular (Wi‑Fi), no localhost.`);
        setLinksCreados(created.map((c) => firmarUrl(c.token, lan.preferred)));
      } else {
        const procedimiento = multiples[0] || form.procedimiento;
        const created = await api.post('/consentimientos', {
          ...form,
          procedimiento,
          especialidad,
          paciente_id: Number(form.paciente_id),
          especialista_id: Number(form.especialista_id),
          contenido: form.contenido || undefined,
          plantilla_clave: form.plantilla_clave || undefined
        });
        setMsg('Consentimiento creado. Abra el enlace LAN en la tablet o celular (misma Wi‑Fi).');
        setLinksCreados([firmarUrl(created.token, lan.preferred)]);
      }
      setForm((f) => ({
        ...f,
        procedimiento: '',
        procedimientosMultiples: '',
        contenido: ''
      }));
      await refresh();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function anular(id) {
    if (!window.confirm('¿Anular este consentimiento?')) return;
    try {
      await api.post(`/consentimientos/${id}/anular`);
      setMsg('Consentimiento anulado');
      await refresh();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function descargarPdf(id, doc) {
    try {
      await api.download(
        `/consentimientos/${id}/pdf`,
        `consentimiento_${doc.numero_identificacion || id}.pdf`
      );
    } catch (ex) {
      setErr(ex.message);
    }
  }

  function copiar(texto) {
    navigator.clipboard?.writeText(texto).then(
      () => setMsg('Enlace copiado. Ábralo en la tablet o celular de la Wi‑Fi (no use localhost).'),
      () => setErr('No se pudo copiar el enlace')
    );
  }

  const todasPlantillas = useMemo(
    () => [...(plantillas.nativas || []), ...(plantillas.personalizadas || [])],
    [plantillas]
  );

  function aplicarPlantilla(clave, especialidadHint) {
    const p = todasPlantillas.find((x) => x.clave === clave)
      || todasPlantillas.find((x) => x.especialidad === especialidadHint);
    if (!p) {
      setForm((f) => ({
        ...f,
        plantilla_clave: clave || '',
        especialidad: especialidadHint || f.especialidad,
        contenido: '',
        titulo: f.titulo
      }));
      return;
    }
    setForm((f) => ({
      ...f,
      plantilla_clave: p.clave,
      especialidad: especialidadHint || p.especialidad || f.especialidad,
      titulo: p.titulo || f.titulo,
      contenido: p.contenido || ''
    }));
  }

  async function guardarPlantillaPersonalizada(e) {
    e.preventDefault();
    setErr('');
    try {
      const pl = await api.post('/config/plantilla-consentimiento', {
        especialidad: customEsp,
        titulo: customTitulo,
        contenido: customTexto
      });
      setPlantillas(pl);
      setMsg(`Plantilla personalizada guardada para ${customEsp}`);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function borrarPlantillaPersonalizada(especialidad) {
    if (!window.confirm(`¿Quitar la plantilla personalizada de ${especialidad}?`)) return;
    try {
      const pl = await api.post('/config/plantilla-consentimiento/borrar', {
        especialidad
      });
      setPlantillas(pl);
      setMsg('Plantilla personalizada eliminada');
    } catch (ex) {
      setErr(ex.message);
    }
  }

  function onArchivoPlantilla(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCustomTexto(String(reader.result || ''));
    reader.readAsText(file);
  }

  const ventana = useBuilderWindow(list.length, 72, 440);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Consentimiento informado</h1>
          <p>
            Plantillas por especialidad, enlace LAN para firmar en el celular (Wi‑Fi) y PDF.
            El paciente solo ve su documento y la firma.
          </p>
        </div>
      </div>

      {err && <div className="alert">{err}</div>}
      {msg && <div className="alert alert-ok">{msg}</div>}

      {linksCreados.length > 0 && (
        <div className="card" style={{ marginBottom: '1rem', borderColor: 'var(--teal)' }}>
          <h3>Enlace(s) para firmar en tablet / celular (Wi‑Fi del consultorio)</h3>
          <p className="muted" style={{ margin: '0.4rem 0 0.8rem' }}>
            El PC del servidor está en cable; el paciente usa Wi‑Fi. Abra en el celular la IP LAN
            {lan.preferred ? ` (${lan.preferred})` : ''}, no localhost ni el puerto de Flutter.
            Ruta: /firmar/… (consentimiento) o /firmar-hc/… (historia).
          </p>
          {(lan.urls || []).length > 1 && (
            <p className="muted" style={{ fontSize: '0.85rem' }}>
              Otras IPs de esta máquina: {lan.urls.join(' · ')}
            </p>
          )}
          {linksCreados.map((link, i) => (
            <div key={link} style={{ marginBottom: 10 }}>
              {linksCreados.length > 1 && <strong>Consentimiento {i + 1}</strong>}
              <code className="consent-link">{link}</code>
              <div className="actions" style={{ marginTop: 8 }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => copiar(link)}>
                  Copiar
                </button>
                <a className="btn btn-ghost btn-sm" href={link} target="_blank" rel="noreferrer">
                  Abrir
                </a>
              </div>
            </div>
          ))}
        </div>
      )}

      <form className="card" onSubmit={crear} style={{ marginBottom: '1rem' }}>
        <h3>Nuevo consentimiento</h3>
        {!espConFirma.length && (
          <div className="alert" style={{ marginTop: 10 }}>
            Ningún odontólogo tiene firma digital. Cárguela en Parámetros → Especialistas.
          </div>
        )}
        <div className="form-grid" style={{ marginTop: 12 }}>
          <div className="field">
            <label>Paciente</label>
            <ComboBox
              required
              value={form.paciente_id}
              onChange={(e) => setForm({ ...form, paciente_id: e.target.value })}
            >
              <option value="">Seleccione…</option>
              {pacientes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.apellidos} {p.nombres} — {p.numero_identificacion}
                </option>
              ))}
            </ComboBox>
          </div>
          <div className="field">
            <label>Odontólogo (con firma)</label>
            <ComboBox
              required
              value={form.especialista_id}
              onChange={(e) => setForm({ ...form, especialista_id: e.target.value })}
            >
              <option value="">Seleccione…</option>
              {espConFirma.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.apellidos} {x.nombres} — {x.especialidad}
                </option>
              ))}
            </ComboBox>
          </div>
          <div className="field">
            <label>Especialidad</label>
            <ComboBox
              value={form.especialidad}
              onChange={(e) => {
                const especialidad = e.target.value;
                const match = todasPlantillas.find((p) => p.especialidad === especialidad);
                aplicarPlantilla(match?.clave || '', especialidad);
              }}
            >
              <option value="">Del odontólogo seleccionado</option>
              {(catalogos?.especialidades || []).map((esp) => (
                <option key={esp} value={esp}>
                  {esp}
                </option>
              ))}
            </ComboBox>
          </div>
          <div className="field full">
            <label>Plantilla de consentimiento</label>
            <ComboBox
              value={form.plantilla_clave}
              onChange={(e) => aplicarPlantilla(e.target.value, form.especialidad)}
            >
              <option value="">Según especialidad / texto general</option>
              {(plantillas.nativas || []).map((p) => (
                <option key={p.clave} value={p.clave}>
                  Nativa — {p.especialidad}
                </option>
              ))}
              {(plantillas.personalizadas || []).map((p) => (
                <option key={p.clave} value={p.clave}>
                  Personalizada — {p.especialidad}
                </option>
              ))}
            </ComboBox>
            {(plantillas.sinPlantilla || []).length > 0 && (
              <p className="muted" style={{ margin: '0.4rem 0 0', fontSize: '0.85rem' }}>
                Sin formato nativo (use personalizado abajo): {plantillas.sinPlantilla.join(', ')}
              </p>
            )}
          </div>
          <div className="field full">
            <label>Procedimiento único</label>
            <input
              value={form.procedimiento}
              onChange={(e) => setForm({ ...form, procedimiento: e.target.value })}
              placeholder="Ej. Exodoncia diente 16"
            />
          </div>
          <div className="field full">
            <label>Varios procedimientos (uno por línea — genera un consentimiento por cada uno)</label>
            <textarea
              rows={4}
              value={form.procedimientosMultiples}
              onChange={(e) => setForm({ ...form, procedimientosMultiples: e.target.value })}
              placeholder={'Endodoncia 16\nCorona 26\nExtracción 38'}
            />
          </div>
          <div className="field full">
            <label>Título del documento</label>
            <input
              value={form.titulo}
              onChange={(e) => setForm({ ...form, titulo: e.target.value })}
            />
          </div>
          <div className="field full">
            <label>Texto del consentimiento (se rellena con la plantilla; puede editarlo)</label>
            <textarea
              rows={8}
              value={form.contenido}
              onChange={(e) => setForm({ ...form, contenido: e.target.value })}
              placeholder={config.consentimiento_plantilla || ''}
            />
          </div>
        </div>
        <button className="btn btn-primary" type="submit" disabled={!espConFirma.length}>
          Crear y obtener enlace de firma
        </button>
      </form>

      <form className="card" onSubmit={guardarPlantillaPersonalizada} style={{ marginBottom: '1rem' }}>
        <h3>Consentimiento personalizado (especialidades sin formato nativo)</h3>
        <p className="muted">
          El administrador o el odontólogo puede crear o cargar un texto propio. Se guarda en
          configuración de la IPS, no cambia otras tablas clínicas.
        </p>
        <div className="form-grid" style={{ marginTop: 12 }}>
          <div className="field">
            <label>Especialidad</label>
            <ComboBox required value={customEsp} onChange={(e) => setCustomEsp(e.target.value)}>
              <option value="">Seleccione…</option>
              {(catalogos?.especialidades || []).map((esp) => (
                <option key={esp} value={esp}>
                  {esp}
                </option>
              ))}
            </ComboBox>
          </div>
          <div className="field">
            <label>Título</label>
            <input
              value={customTitulo}
              onChange={(e) => setCustomTitulo(e.target.value)}
              placeholder="Consentimiento informado — …"
            />
          </div>
          <div className="field full">
            <label>Cargar archivo de texto (.txt)</label>
            <input
              type="file"
              accept=".txt,text/plain"
              onChange={(e) => onArchivoPlantilla(e.target.files?.[0])}
            />
          </div>
          <div className="field full">
            <label>Texto</label>
            <textarea
              required
              rows={8}
              value={customTexto}
              onChange={(e) => setCustomTexto(e.target.value)}
            />
          </div>
        </div>
        <button className="btn btn-primary" type="submit">
          Guardar plantilla personalizada
        </button>
        {(plantillas.personalizadas || []).length > 0 && (
          <ul style={{ marginTop: 12 }}>
            {plantillas.personalizadas.map((p) => (
              <li key={p.clave}>
                {p.especialidad}{' '}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => borrarPlantillaPersonalizada(p.especialidad)}
                >
                  Quitar
                </button>
              </li>
            ))}
          </ul>
        )}
      </form>

      <div className="card">
        <div className="page-head" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Documentos</h3>
          <ComboBox value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)}>
            <option value="">Todos</option>
            <option value="pendiente">Pendientes</option>
            <option value="firmado">Firmados</option>
            <option value="anulado">Anulados</option>
          </ComboBox>
        </div>
        <div className="table-wrap builder-viewport" style={{ maxHeight: ventana.viewport }} onScroll={ventana.onScroll}>
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Paciente</th>
                <th>Procedimiento</th>
                <th>Especialidad</th>
                <th>Odontólogo</th>
                <th>Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <BuilderPad height={ventana.padBefore} colSpan={7} />
              {list.slice(ventana.start, ventana.end).map((c) => (
                <tr key={c.id}>
                  <td>{c.fecha_firma || c.fecha_creacion}</td>
                  <td>
                    {c.paciente_nombre}
                    <div className="muted">{c.numero_identificacion}</div>
                  </td>
                  <td>{c.procedimiento}</td>
                  <td>{c.especialidad || '—'}</td>
                  <td>{c.especialista_nombre}</td>
                  <td>
                    <span className={`badge badge-${c.estado}`}>{c.estado}</span>
                  </td>
                  <td>
                    <div className="actions" style={{ flexWrap: 'wrap' }}>
                      {c.estado === 'pendiente' && (
                        <>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => {
                              const u = firmarUrl(c.token, lan.preferred);
                              setLinksCreados([u]);
                              copiar(u);
                            }}
                          >
                            Enlace firma
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => anular(c.id)}
                          >
                            Anular
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => descargarPdf(c.id, c)}
                      >
                        PDF
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              <BuilderPad height={ventana.padAfter} colSpan={7} />
              {!list.length && (
                <tr>
                  <td colSpan={7} className="muted">
                    No hay consentimientos aún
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
