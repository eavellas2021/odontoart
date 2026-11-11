import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import ComboBox from '../components/ComboBox';

function firmarUrl(token) {
  return `${window.location.origin}/firmar/${token}`;
}

export default function Consentimientos() {
  const [list, setList] = useState([]);
  const [pacientes, setPacientes] = useState([]);
  const [especialistas, setEspecialistas] = useState([]);
  const [config, setConfig] = useState({});
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('');
  const [form, setForm] = useState({
    paciente_id: '',
    especialista_id: '',
    procedimiento: '',
    titulo: 'Consentimiento informado odontológico',
    contenido: ''
  });
  const [linkCreado, setLinkCreado] = useState(null);

  async function refresh() {
    const q = filtroEstado ? `?estado=${encodeURIComponent(filtroEstado)}` : '';
    const [c, p, e, cfg] = await Promise.all([
      api.get(`/consentimientos${q}`),
      api.get('/pacientes'),
      api.get('/especialistas'),
      api.get('/config')
    ]);
    setList(c);
    setPacientes(p);
    setEspecialistas(e);
    setConfig(cfg);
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
    setLinkCreado(null);
    try {
      const created = await api.post('/consentimientos', {
        ...form,
        paciente_id: Number(form.paciente_id),
        especialista_id: Number(form.especialista_id),
        contenido: form.contenido || undefined
      });
      setMsg('Consentimiento creado. Abra el enlace en la tablet o celular de la IPS para que el paciente firme.');
      setLinkCreado(firmarUrl(created.token));
      setForm((f) => ({
        ...f,
        procedimiento: '',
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
      () => setMsg('Enlace copiado. Ábralo en la tablet o celular.'),
      () => setErr('No se pudo copiar el enlace')
    );
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Consentimiento informado</h1>
          <p>Genere el documento, firme el paciente en tablet/celular y descargue el PDF</p>
        </div>
      </div>

      {err && <div className="alert">{err}</div>}
      {msg && <div className="alert alert-ok">{msg}</div>}

      {linkCreado && (
        <div className="card" style={{ marginBottom: '1rem', borderColor: 'var(--teal)' }}>
          <h3>Enlace para firmar en tablet / celular</h3>
          <p className="muted" style={{ margin: '0.4rem 0 0.8rem' }}>
            En la misma red Wi‑Fi de la IPS, abra este enlace (sin iniciar sesión):
          </p>
          <code className="consent-link">{linkCreado}</code>
          <div className="actions" style={{ marginTop: 12 }}>
            <button type="button" className="btn btn-primary" onClick={() => copiar(linkCreado)}>
              Copiar enlace
            </button>
            <a className="btn btn-ghost" href={linkCreado} target="_blank" rel="noreferrer">
              Abrir en esta pantalla
            </a>
          </div>
        </div>
      )}

      <form className="card" onSubmit={crear} style={{ marginBottom: '1rem' }}>
        <h3>Nuevo consentimiento</h3>
        {!espConFirma.length && (
          <div className="alert" style={{ marginTop: 10 }}>
            Ningún odontólogo tiene firma digital. Cárguela en Agenda → Especialistas.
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
          <div className="field full">
            <label>Procedimiento / acto a autorizar</label>
            <input
              required
              value={form.procedimiento}
              onChange={(e) => setForm({ ...form, procedimiento: e.target.value })}
              placeholder="Ej. Exodoncia diente 16, endodoncia, etc."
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
            <label>Texto del consentimiento (opcional — usa plantilla de configuración si queda vacío)</label>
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
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Paciente</th>
                <th>Procedimiento</th>
                <th>Odontólogo</th>
                <th>Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id}>
                  <td>{c.fecha_firma || c.fecha_creacion}</td>
                  <td>
                    {c.paciente_nombre}
                    <div className="muted">{c.numero_identificacion}</div>
                  </td>
                  <td>{c.procedimiento}</td>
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
                              const u = firmarUrl(c.token);
                              setLinkCreado(u);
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
              {!list.length && (
                <tr>
                  <td colSpan={6} className="muted">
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
