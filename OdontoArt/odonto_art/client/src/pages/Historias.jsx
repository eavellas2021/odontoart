import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import ComboBox from '../components/ComboBox';
import Odontograma from '../components/Odontograma';
import Periodontograma from '../components/Periodontograma';
import {
  PrintHistoria,
  PrintFormula,
  PrintIncapacidad,
  PrintOrden,
  PrintCuentaCobro,
  PrintRemision
} from '../components/PrintDocuments';
import { EXAMENES_LABORATORIO, EXAMENES_IMAGEN } from '../data/examenes';
import { useAuth } from '../auth/AuthContext';

const emptyAnamnesis = {
  alergias: '',
  medicamentos_actuales: '',
  enfermedades_sistemicas: '',
  antecedentes_personales: '',
  antecedentes_familiares: '',
  habitos: '',
  revision_sistemas: ''
};

const emptyHistoria = {
  fecha: new Date().toISOString().slice(0, 10),
  motivo_consulta: '',
  enfermedad_actual: '',
  antecedentes: '',
  examen_estomatologico: '',
  plan_tratamiento: '',
  observaciones: '',
  tipo_odontograma: 'adulto',
  especialista_id: '',
  anamnesis: { ...emptyAnamnesis }
};

function parseAnamnesis(raw) {
  if (!raw) return { ...emptyAnamnesis };
  if (typeof raw === 'object') return { ...emptyAnamnesis, ...raw };
  try {
    return { ...emptyAnamnesis, ...JSON.parse(raw) };
  } catch {
    return { ...emptyAnamnesis, antecedentes_personales: String(raw) };
  }
}

function historiaConEspecialista(historia, form, especialistas) {
  if (!historia) return historia;
  const id = form?.especialista_id || historia.especialista_id;
  const esp = (especialistas || []).find((x) => String(x.id) === String(id));
  const nombre =
    historia.especialista_nombre ||
    (esp ? `${esp.nombres} ${esp.apellidos}`.trim() : '');
  return {
    ...historia,
    especialista_id: id || historia.especialista_id,
    especialista_nombre: nombre,
    especialista_especialidad:
      historia.especialista_especialidad || esp?.especialidad || '',
    especialista_registro: historia.especialista_registro || esp?.registro_medico || '',
    especialista_documento:
      historia.especialista_documento || esp?.documento_identificacion || '',
    especialista_firma: historia.especialista_firma || esp?.firma_digital || ''
  };
}

export default function Historias() {
  const { user } = useAuth();
  const [catalogos, setCatalogos] = useState(null);
  const [config, setConfig] = useState({});
  const [pacientes, setPacientes] = useState([]);
  const [especialistas, setEspecialistas] = useState([]);
  const [pacienteId, setPacienteId] = useState('');
  const [lista, setLista] = useState([]);
  const [historia, setHistoria] = useState(null);
  const [form, setForm] = useState(emptyHistoria);
  const [dientes, setDientes] = useState([]);
  const [periodonto, setPeriodonto] = useState([]);
  const [sesionItems, setSesionItems] = useState([]);
  const [paquetes, setPaquetes] = useState([]);
  const [tab, setTab] = useState('datos');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [printKind, setPrintKind] = useState(null);
  const [printPayload, setPrintPayload] = useState(null);

  const [formula, setFormula] = useState({ medicamento: '', dosis: '', cantidad: '1', indicaciones: '' });
  const [orden, setOrden] = useState({
    tipo: 'laboratorio',
    examenes: '',
    indicaciones: '',
    diagnostico: '',
    diagnostico_cie: '',
    prioridad: 'Rutina',
    seleccion: []
  });
  const [incap, setIncap] = useState({ fecha_inicio: '', fecha_fin: '', dias: 1, diagnostico: '', diagnostico_cie: '', observaciones: '' });
  const [endo, setEndo] = useState({
    diente: '',
    diagnostico: '',
    plan_tratamiento: '',
    preparacion_biomecanica: '',
    longitud_trabajo: '',
    instrumental: '',
    irrigacion: '',
    obturacion: ''
  });
  const [remision, setRemision] = useState({
    fecha: new Date().toISOString().slice(0, 10),
    especialidad_destino: '',
    motivo: '',
    diagnostico: '',
    diagnostico_cie: '',
    hallazgos: '',
    urgencia: 'Rutina'
  });
  const [procForm, setProcForm] = useState({ cups_codigo: '', diente: '', cantidad: '1' });
  const [ripsFactura, setRipsFactura] = useState('');
  const [lecturas, setLecturas] = useState({});

  useEffect(() => {
    Promise.all([
      api.get('/catalogos'),
      api.get('/pacientes'),
      api.get('/especialistas'),
      api.get('/config'),
      api.get('/paquetes')
    ]).then(([c, p, e, cfg, pq]) => {
      setCatalogos(c);
      setPacientes(p);
      setEspecialistas(e);
      setConfig(cfg);
      setPaquetes(pq || []);
    });
  }, []);

  useEffect(() => {
    setForm((f) => {
      if (f.especialista_id || !especialistas.length) return f;
      const fromUser = user?.especialista_id
        ? especialistas.find((x) => String(x.id) === String(user.especialista_id))
        : null;
      const pick = fromUser || especialistas[0];
      if (!pick) return f;
      return { ...f, especialista_id: String(pick.id) };
    });
  }, [especialistas, user, historia?.id, pacienteId]);

  useEffect(() => {
    if (!printKind) return undefined;
    const timer = setTimeout(() => {
      window.print();
      setTimeout(() => {
        setPrintKind(null);
        setPrintPayload(null);
      }, 250);
    }, 150);
    return () => clearTimeout(timer);
  }, [printKind, printPayload]);

  function imprimir(kind, payload = null) {
    setPrintPayload(payload);
    setPrintKind(kind);
  }

  async function loadHistorias(pid) {
    if (!pid) {
      setLista([]);
      return;
    }
    const rows = await api.get(`/historias?paciente_id=${pid}`);
    setLista(rows);
  }

  function syncLecturas(h) {
    const map = {};
    for (const o of h?.ordenes || []) {
      if (o.tipo !== 'imagen') continue;
      map[o.id] = {
        lectura: o.lectura || '',
        impresion_diagnostica: o.impresion_diagnostica || ''
      };
    }
    setLecturas(map);
  }

  function anamnesisIncompleta(an) {
    const a = parseAnamnesis(an);
    const faltan = [];
    if (!a.alergias.trim()) faltan.push('alergias');
    if (!a.medicamentos_actuales.trim()) faltan.push('medicamentos actuales');
    if (!a.antecedentes_personales.trim()) faltan.push('antecedentes personales');
    if (!a.habitos.trim()) faltan.push('hábitos');
    return faltan;
  }

  async function selectPaciente(id) {
    setPacienteId(id);
    setHistoria(null);
    setDientes([]);
    setPeriodonto([]);
    setSesionItems([]);
    setForm({ ...emptyHistoria, anamnesis: { ...emptyAnamnesis } });
    setLecturas({});
    await loadHistorias(id);
    const p = pacientes.find((x) => String(x.id) === String(id));
    if (p?.edad != null) {
      setForm((f) => ({ ...f, tipo_odontograma: p.edad < 12 ? 'nino' : 'adulto' }));
    }
  }

  async function openHistoria(id) {
    const h = await api.get(`/historias/${id}`);
    setHistoria(h);
    setForm({
      fecha: h.fecha,
      motivo_consulta: h.motivo_consulta || '',
      enfermedad_actual: h.enfermedad_actual || '',
      antecedentes: h.antecedentes || '',
      examen_estomatologico: h.examen_estomatologico || '',
      plan_tratamiento: h.plan_tratamiento || '',
      observaciones: h.observaciones || '',
      tipo_odontograma: h.tipo_odontograma || 'adulto',
      especialista_id: h.especialista_id || '',
      anamnesis: parseAnamnesis(h.anamnesis)
    });
    setDientes(h.dientes || []);
    setPeriodonto(h.periodontograma || []);
    setSesionItems(h.sesion_procedimientos || []);
    syncLecturas(h);
    setTab('datos');
  }

  async function crearHistoria() {
    setErr('');
    const faltan = anamnesisIncompleta(form.anamnesis);
    if (faltan.length) {
      setErr(`Complete la anamnesis del paciente: ${faltan.join(', ')}.`);
      return;
    }
    try {
      const h = await api.post('/historias', {
        paciente_id: Number(pacienteId),
        ...form,
        anamnesis: form.anamnesis,
        especialista_id: form.especialista_id ? Number(form.especialista_id) : null
      });
      setMsg('Historia clínica creada');
      await loadHistorias(pacienteId);
      await openHistoria(h.id);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function guardarDatos() {
    if (!historia) return;
    setErr('');
    const faltan = anamnesisIncompleta(form.anamnesis);
    if (faltan.length) {
      setErr(`Complete la anamnesis del paciente: ${faltan.join(', ')}.`);
      setTab('anamnesis');
      return;
    }
    try {
      const h = await api.put(`/historias/${historia.id}`, {
        ...form,
        anamnesis: form.anamnesis,
        especialista_id: form.especialista_id ? Number(form.especialista_id) : null
      });
      await api.put(`/historias/${historia.id}/odontograma`, { dientes });
      setHistoria(await api.get(`/historias/${h.id}`));
      setMsg('Historia y odontograma guardados');
      await loadHistorias(pacienteId);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function guardarOdontograma() {
    if (!historia) return;
    await api.put(`/historias/${historia.id}/odontograma`, { dientes });
    setHistoria(await api.get(`/historias/${historia.id}`));
    setMsg('Odontograma / diagnósticos por diente guardados');
  }

  async function guardarPeriodonto() {
    if (!historia) return;
    await api.put(`/historias/${historia.id}/periodontograma`, { dientes: periodonto });
    const h = await api.get(`/historias/${historia.id}`);
    setHistoria(h);
    setPeriodonto(h.periodontograma || []);
    setMsg('Periodontograma guardado');
  }

  async function addRemision(e) {
    e.preventDefault();
    setErr('');
    try {
      const creada = await api.post(`/historias/${historia.id}/remisiones`, remision);
      setRemision({
        fecha: new Date().toISOString().slice(0, 10),
        especialidad_destino: '',
        motivo: '',
        diagnostico: '',
        diagnostico_cie: '',
        hallazgos: '',
        urgencia: 'Rutina'
      });
      setHistoria(await api.get(`/historias/${historia.id}`));
      setMsg('Remisión guardada');
      imprimir('remision', creada);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function guardarSesion() {
    if (!historia) return;
    setErr('');
    try {
      const h = await api.put(`/historias/${historia.id}/sesion-procedimientos`, {
        items: sesionItems.map((it, idx) => ({
          cups_codigo: it.cups_codigo,
          descripcion: it.descripcion,
          diente: it.diente || null,
          cantidad: Number(it.cantidad) || 1,
          paquete_id: it.paquete_id || null,
          valor_unitario: it.valor_unitario,
          orden: idx
        }))
      });
      setHistoria(h);
      setSesionItems(h.sesion_procedimientos || []);
      setMsg('Procedimientos de la sesión guardados');
    } catch (ex) {
      setErr(ex.message);
    }
  }

  function addProcToSesion(e) {
    e.preventDefault();
    const cups = (catalogos?.cups || []).find((c) => c.codigo === procForm.cups_codigo);
    if (!cups) {
      setErr('Seleccione un código CUPS');
      return;
    }
    setSesionItems((prev) => [
      ...prev,
      {
        cups_codigo: cups.codigo,
        descripcion: cups.nombre,
        diente: procForm.diente || null,
        cantidad: Number(procForm.cantidad) || 1,
        valor_unitario: cups.valor,
        paquete_id: null
      }
    ]);
    setProcForm({ cups_codigo: '', diente: '', cantidad: '1' });
    setErr('');
  }

  async function aplicarPaquete(paqueteId) {
    if (!historia || !paqueteId) return;
    setErr('');
    try {
      const h = await api.post(`/historias/${historia.id}/sesion-procedimientos/paquete/${paqueteId}`);
      setHistoria(h);
      setSesionItems(h.sesion_procedimientos || []);
      setMsg('Paquete de servicios agregado a la sesión');
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function addFormula(e) {
    e.preventDefault();
    const medicamentos = [
      { nombre: formula.medicamento, dosis: formula.dosis, cantidad: Number(formula.cantidad) || 1, indicaciones: formula.indicaciones }
    ];
    await api.post(`/historias/${historia.id}/formulas`, {
      medicamentos,
      indicaciones: formula.indicaciones
    });
    setFormula({ medicamento: '', dosis: '', cantidad: '1', indicaciones: '' });
    setHistoria(await api.get(`/historias/${historia.id}`));
    setMsg('Fórmula médica guardada');
  }

  async function addOrden(e) {
    e.preventDefault();
    setErr('');
    try {
      const seleccion = orden.seleccion || [];
      const extras = (orden.examenes || '')
        .split(/\n/)
        .map((x) => x.trim())
        .filter(Boolean);
      const listaExamenes = [...new Set([...seleccion, ...extras])];
      if (!listaExamenes.length) {
        setErr('Seleccione o escriba al menos un examen');
        return;
      }
      const creada = await api.post(`/historias/${historia.id}/ordenes`, {
        tipo: orden.tipo,
        examenes: listaExamenes.join('\n'),
        indicaciones: orden.indicaciones,
        diagnostico: orden.diagnostico,
        diagnostico_cie: orden.diagnostico_cie,
        prioridad: orden.prioridad
      });
      setOrden({
        tipo: orden.tipo,
        examenes: '',
        indicaciones: '',
        diagnostico: '',
        diagnostico_cie: '',
        prioridad: 'Rutina',
        seleccion: []
      });
      const h = await api.get(`/historias/${historia.id}`);
      setHistoria(h);
      syncLecturas(h);
      setMsg('Orden de laboratorio / imagen guardada');
      imprimir('orden', creada);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  function toggleExamen(nombre) {
    setOrden((o) => {
      const set = new Set(o.seleccion || []);
      if (set.has(nombre)) set.delete(nombre);
      else set.add(nombre);
      return { ...o, seleccion: [...set] };
    });
  }

  async function guardarLecturaImagen(ordenId) {
    if (!historia) return;
    setErr('');
    try {
      const data = lecturas[ordenId] || { lectura: '', impresion_diagnostica: '' };
      if (!String(data.lectura || '').trim() || !String(data.impresion_diagnostica || '').trim()) {
        setErr('Indique la lectura y el diagnóstico de la imagen.');
        return;
      }
      await api.patch(`/historias/${historia.id}/ordenes/${ordenId}`, data);
      const h = await api.get(`/historias/${historia.id}`);
      setHistoria(h);
      syncLecturas(h);
      setMsg('Lectura y diagnóstico de imagen guardados');
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function addIncap(e) {
    e.preventDefault();
    await api.post(`/historias/${historia.id}/incapacidades`, {
      ...incap,
      dias: Number(incap.dias)
    });
    setHistoria(await api.get(`/historias/${historia.id}`));
    setMsg('Certificado de incapacidad guardado');
  }

  async function addEndo(e) {
    e.preventDefault();
    await api.post(`/historias/${historia.id}/endodoncias`, {
      ...endo,
      longitud_trabajo: endo.longitud_trabajo ? Number(endo.longitud_trabajo) : null
    });
    setEndo({
      diente: '',
      diagnostico: '',
      plan_tratamiento: '',
      preparacion_biomecanica: '',
      longitud_trabajo: '',
      instrumental: '',
      irrigacion: '',
      obturacion: ''
    });
    setHistoria(await api.get(`/historias/${historia.id}`));
    setMsg('Control de endodoncia guardado');
  }

  async function generarFactura() {
    if (!historia) return;
    try {
      const f = await api.post(`/facturas/desde-historia/${historia.id}`, {});
      setMsg(`Factura ${f.numero} emitida por $${Number(f.total).toLocaleString('es-CO')}`);
      return f;
    } catch (ex) {
      setErr(ex.message);
      return null;
    }
  }

  async function imprimirCuentaCobro() {
    if (!historia) return;
    const paciente = pacientes.find((p) => p.id === historia.paciente_id);
    const tipo = paciente?.tipo_afiliado || historia.tipo_afiliado;
    if (tipo !== '04' && String(tipo || '').toLowerCase() !== 'particular') {
      setErr('La cuenta de cobro es para pacientes particulares (tipo afiliado Particular / 04).');
      return;
    }
    setErr('');
    try {
      let factura = null;
      const existentes = await api.get(`/facturas?historia_id=${historia.id}`);
      if (existentes.length) {
        factura = await api.get(`/facturas/${existentes[0].id}`);
      } else {
        const creada = await generarFactura();
        if (!creada) return;
        factura = await api.get(`/facturas/${creada.id}`);
      }
      imprimir('cuenta_cobro', factura);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function generarRips() {
    if (!historia) return;
    try {
      let facturaId = null;
      const existentes = await api.get(`/facturas?historia_id=${historia.id}`);
      if (existentes.length) {
        facturaId = existentes[0].id;
      } else {
        const f = await generarFactura();
        if (f) facturaId = f.id;
      }
      const res = await api.post('/rips/generar', {
        historia_ids: [historia.id],
        numFactura: ripsFactura || null,
        factura_id: facturaId
      });
      const blob = new Blob([JSON.stringify(res.rips, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `RIPS_${historia.numero_identificacion}_${historia.fecha}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setMsg('RIPS JSON generado con valores CUPS (Res. 948/2026)');
    } catch (ex) {
      setErr(ex.message);
    }
  }

  const dientesCatalogo = useMemo(() => {
    if (!catalogos) return [];
    return form.tipo_odontograma === 'nino' ? catalogos.dientesNino : catalogos.dientesAdulto;
  }, [catalogos, form.tipo_odontograma]);

  return (
    <div>
      <div className="screen-only">
      <div className="page-head no-print">
        <div>
          <h1>Historia clínica</h1>
          <p>Consulte por fecha, diligencie odontograma, fórmulas, labs, endodoncia e imprima</p>
        </div>
        {historia && (
          <div className="actions">
            <button className="btn btn-ghost" onClick={() => imprimir('hc')}>Imprimir HC</button>
            <button className="btn btn-ghost" onClick={generarFactura}>Emitir factura CUPS</button>
            <button className="btn btn-ghost" onClick={imprimirCuentaCobro}>Cuenta de cobro</button>
            <input
              placeholder="N° factura RIPS (opcional)"
              value={ripsFactura}
              onChange={(e) => setRipsFactura(e.target.value)}
              style={{ width: 180 }}
            />
            <button className="btn btn-primary" onClick={generarRips}>Exportar RIPS JSON</button>
          </div>
        )}
      </div>

      {err && <div className="alert no-print">{err}</div>}
      {msg && <div className="alert alert-ok no-print">{msg}</div>}

      <div className="panel-split no-print">
        <div className="card">
          <div className="field">
            <label>Paciente (por identificación)</label>
            <ComboBox value={pacienteId} onChange={(e) => selectPaciente(e.target.value)}>
              <option value="">— Seleccione —</option>
              {pacientes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.tipo_identificacion} {p.numero_identificacion} — {p.nombres} {p.apellidos}
                </option>
              ))}
            </ComboBox>
          </div>

          {pacienteId && (
            <>
              <div className="actions" style={{ margin: '0.8rem 0' }}>
                <button className="btn btn-primary btn-sm" onClick={crearHistoria}>Nueva atención</button>
              </div>
              <h3 style={{ fontSize: '1rem' }}>Atenciones por fecha</h3>
              <div className="list-pick">
                {lista.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    className={historia?.id === h.id ? 'active' : ''}
                    onClick={() => openHistoria(h.id)}
                  >
                    <strong>{h.fecha}</strong>
                    <div style={{ fontSize: '0.82rem', color: 'var(--ink-soft)' }}>
                      {h.motivo_consulta || 'Sin motivo'} · {h.especialista_nombre || 'Sin especialista'}
                    </div>
                  </button>
                ))}
                {!lista.length && <p style={{ color: 'var(--ink-soft)' }}>Sin historias aún</p>}
              </div>
            </>
          )}
        </div>

        <div>
          {!historia ? (
            <div className="card">
              {!pacienteId ? (
                <p style={{ color: 'var(--ink-soft)' }}>
                  Seleccione un paciente y cree o abra una historia clínica por fecha.
                </p>
              ) : (
                <>
                  <h2>Nueva atención</h2>
                  <p className="muted">
                    Antes de crear la historia debe diligenciar la anamnesis del paciente.
                  </p>
                  <AnamnesisFields
                    value={form.anamnesis}
                    onChange={(anamnesis) => setForm({ ...form, anamnesis })}
                  />
                  <div className="form-grid" style={{ marginTop: 12 }}>
                    <div className="field">
                      <label>Fecha</label>
                      <input
                        type="date"
                        value={form.fecha}
                        onChange={(e) => setForm({ ...form, fecha: e.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label>Especialista</label>
                      <ComboBox
                        value={form.especialista_id}
                        onChange={(e) => setForm({ ...form, especialista_id: e.target.value })}
                      >
                        <option value="">—</option>
                        {especialistas.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.nombres} {x.apellidos}
                          </option>
                        ))}
                      </ComboBox>
                    </div>
                    <div className="field full">
                      <label>Motivo de consulta</label>
                      <textarea
                        value={form.motivo_consulta}
                        onChange={(e) => setForm({ ...form, motivo_consulta: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="actions" style={{ marginTop: 12 }}>
                    <button className="btn btn-primary" type="button" onClick={crearHistoria}>
                      Crear historia clínica
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <>
              <div className="tabs no-print">
                {[
                  ['datos', 'Datos clínicos'],
                  ['anamnesis', 'Anamnesis'],
                  ['odonto', 'Odontograma'],
                  ['perio', 'Periodoncia'],
                  ['sesion', 'Sesión / CUPS'],
                  ['formula', 'Fórmula'],
                  ['ordenes', 'Labs / Imágenes'],
                  ['remision', 'Remisiones'],
                  ['incap', 'Incapacidad'],
                  ['endo', 'Endodoncia']
                ].map(([k, label]) => (
                  <button key={k} className={`tab ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>
                    {label}
                  </button>
                ))}
              </div>

              <div className="card" id="print-area">
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, marginBottom: 12 }}>
                  <div>
                    <h2>Historia clínica odontológica</h2>
                    <p style={{ margin: 0, color: 'var(--ink-soft)' }}>
                      {historia.paciente_nombre} · {historia.tipo_identificacion} {historia.numero_identificacion}
                      {' · '}Edad {historia.edad} · Fecha {historia.fecha}
                    </p>
                    <p style={{ margin: '0.2rem 0 0', color: 'var(--ink-soft)' }}>
                      EPS: {historia.eps_nombre || '—'} · Autorización: {historia.numero_autorizacion || '—'}
                    </p>
                  </div>
                  {historia.foto && <img src={historia.foto} alt="" className="photo-preview" />}
                </div>

                {tab === 'datos' && (
                  <div>
                    <div className="form-grid no-print">
                      <div className="field">
                        <label>Fecha</label>
                        <input type="date" value={form.fecha} onChange={(e) => setForm({ ...form, fecha: e.target.value })} />
                      </div>
                      <div className="field">
                        <label>Especialista</label>
                        <ComboBox value={form.especialista_id} onChange={(e) => setForm({ ...form, especialista_id: e.target.value })}>
                          <option value="">—</option>
                          {especialistas.map((x) => (
                            <option key={x.id} value={x.id}>{x.nombres} {x.apellidos}</option>
                          ))}
                        </ComboBox>
                      </div>
                      <div className="field">
                        <label>Tipo odontograma</label>
                        <ComboBox value={form.tipo_odontograma} onChange={(e) => setForm({ ...form, tipo_odontograma: e.target.value })}>
                          <option value="adulto">Adulto</option>
                          <option value="nino">Niño</option>
                        </ComboBox>
                      </div>
                      <div className="field full">
                        <label>Motivo de consulta</label>
                        <textarea value={form.motivo_consulta} onChange={(e) => setForm({ ...form, motivo_consulta: e.target.value })} />
                      </div>
                      <div className="field full">
                        <label>Enfermedad actual</label>
                        <textarea value={form.enfermedad_actual} onChange={(e) => setForm({ ...form, enfermedad_actual: e.target.value })} />
                      </div>
                      <div className="field full">
                        <label>Antecedentes</label>
                        <textarea value={form.antecedentes} onChange={(e) => setForm({ ...form, antecedentes: e.target.value })} />
                      </div>
                      <div className="field full">
                        <label>Examen estomatológico</label>
                        <textarea value={form.examen_estomatologico} onChange={(e) => setForm({ ...form, examen_estomatologico: e.target.value })} />
                      </div>
                      <div className="field full">
                        <label>Plan de tratamiento</label>
                        <textarea value={form.plan_tratamiento} onChange={(e) => setForm({ ...form, plan_tratamiento: e.target.value })} />
                      </div>
                      <div className="field full">
                        <label>Evolución</label>
                        <textarea value={form.observaciones} onChange={(e) => setForm({ ...form, observaciones: e.target.value })} />
                      </div>
                    </div>
                    <div className="actions no-print" style={{ marginTop: 12 }}>
                      <button className="btn btn-primary" onClick={guardarDatos}>Guardar historia</button>
                      <button className="btn btn-ghost" onClick={() => imprimir('hc')}>Imprimir HC</button>
                    </div>
                  </div>
                )}

                {tab === 'anamnesis' && (
                  <div>
                    <p className="muted" style={{ marginTop: 0 }}>
                      Obligatorio: alergias, medicamentos actuales, antecedentes personales y hábitos.
                      Si el paciente niega, escriba «Niega».
                    </p>
                    <AnamnesisFields
                      value={form.anamnesis}
                      onChange={(anamnesis) => setForm({ ...form, anamnesis })}
                    />
                    <div className="actions no-print" style={{ marginTop: 12 }}>
                      <button className="btn btn-primary" onClick={guardarDatos}>
                        Guardar anamnesis
                      </button>
                      <button className="btn btn-ghost" onClick={() => imprimir('hc')}>
                        Imprimir HC
                      </button>
                    </div>
                  </div>
                )}

                {tab === 'odonto' && (
                  <div>
                    <Odontograma
                      tipo={form.tipo_odontograma}
                      dientesCatalogo={dientesCatalogo}
                      condiciones={catalogos?.condicionesDiente || []}
                      value={dientes}
                      onChange={setDientes}
                    />
                    <div className="actions no-print" style={{ marginTop: 12 }}>
                      <button className="btn btn-primary" onClick={guardarOdontograma}>Guardar odontograma</button>
                      <button className="btn btn-ghost" onClick={() => imprimir('hc')}>Imprimir HC con odontograma</button>
                    </div>
                    {dientes.length > 0 && (
                      <div className="table-wrap" style={{ marginTop: 16 }}>
                        <table>
                          <thead>
                            <tr><th>Diente</th><th>Condición</th><th>Diagnóstico</th><th>CIE</th><th>Tratamiento</th></tr>
                          </thead>
                          <tbody>
                            {dientes.map((d) => (
                              <tr key={d.numero_diente}>
                                <td>{d.numero_diente}</td>
                                <td>{d.condicion}</td>
                                <td>{d.diagnostico}</td>
                                <td>{d.diagnostico_cie}</td>
                                <td>{d.tratamiento}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {tab === 'perio' && (
                  <div>
                    <Periodontograma
                      dientesCatalogo={dientesCatalogo}
                      value={periodonto}
                      onChange={setPeriodonto}
                    />
                    <div className="actions no-print" style={{ marginTop: 12 }}>
                      <button className="btn btn-primary" onClick={guardarPeriodonto}>
                        Guardar periodontograma
                      </button>
                      <button className="btn btn-ghost" onClick={() => imprimir('hc')}>
                        Imprimir en HC
                      </button>
                    </div>
                  </div>
                )}

                {tab === 'sesion' && (
                  <div>
                    <p className="muted" style={{ marginTop: 0 }}>
                      Vincule varios procedimientos CUPS en esta misma atención, o cargue un paquete de servicios.
                      Al emitir factura se usarán estos ítems.
                    </p>
                    <form className="form-grid no-print" onSubmit={addProcToSesion}>
                      <div className="field">
                        <label>Procedimiento CUPS</label>
                        <ComboBox
                          required
                          value={procForm.cups_codigo}
                          onChange={(e) => setProcForm({ ...procForm, cups_codigo: e.target.value })}
                        >
                          <option value="">— Seleccione —</option>
                          {(catalogos?.cups || []).map((c) => (
                            <option key={c.codigo} value={c.codigo}>
                              {c.codigo} — {c.nombre}
                            </option>
                          ))}
                        </ComboBox>
                      </div>
                      <div className="field">
                        <label>Diente (opcional)</label>
                        <input
                          value={procForm.diente}
                          onChange={(e) => setProcForm({ ...procForm, diente: e.target.value })}
                          placeholder="16"
                        />
                      </div>
                      <div className="field">
                        <label>Cantidad</label>
                        <input
                          type="number"
                          min="1"
                          value={procForm.cantidad}
                          onChange={(e) => setProcForm({ ...procForm, cantidad: e.target.value })}
                        />
                      </div>
                      <div className="actions">
                        <button className="btn btn-primary" type="submit">
                          Agregar a la sesión
                        </button>
                      </div>
                    </form>

                    <div className="field no-print" style={{ marginTop: 12, maxWidth: 420 }}>
                      <label>Agregar paquete de servicios</label>
                      <ComboBox
                        defaultValue=""
                        onChange={(e) => {
                          const id = e.target.value;
                          e.target.value = '';
                          if (id) aplicarPaquete(id);
                        }}
                      >
                        <option value="">— Seleccione paquete —</option>
                        {paquetes.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.codigo} — {p.nombre} ({(p.items || []).length} CUPS)
                          </option>
                        ))}
                      </ComboBox>
                      {!paquetes.length && (
                        <p className="muted">Cree paquetes en Facturación / CUPS.</p>
                      )}
                    </div>

                    <div className="table-wrap" style={{ marginTop: 14 }}>
                      <table>
                        <thead>
                          <tr>
                            <th>CUPS</th>
                            <th>Descripción</th>
                            <th>Diente</th>
                            <th>Cant.</th>
                            <th></th>
                          </tr>
                        </thead>
                        <tbody>
                          {sesionItems.map((it, idx) => (
                            <tr key={`${it.cups_codigo}-${idx}`}>
                              <td><code>{it.cups_codigo}</code></td>
                              <td>{it.descripcion}</td>
                              <td>{it.diente || '—'}</td>
                              <td>{it.cantidad}</td>
                              <td>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() =>
                                    setSesionItems((prev) => prev.filter((_, i) => i !== idx))
                                  }
                                >
                                  Quitar
                                </button>
                              </td>
                            </tr>
                          ))}
                          {!sesionItems.length && (
                            <tr>
                              <td colSpan={5} className="muted">
                                Sin procedimientos en la sesión
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                    <div className="actions no-print" style={{ marginTop: 12 }}>
                      <button className="btn btn-primary" onClick={guardarSesion}>
                        Guardar sesión clínica
                      </button>
                    </div>
                  </div>
                )}

                {tab === 'formula' && (
                  <div>
                    <form className="form-grid no-print" onSubmit={addFormula}>
                      <div className="field"><label>Medicamento</label><input required value={formula.medicamento} onChange={(e) => setFormula({ ...formula, medicamento: e.target.value })} /></div>
                      <div className="field"><label>Dosis</label><input value={formula.dosis} onChange={(e) => setFormula({ ...formula, dosis: e.target.value })} /></div>
                      <div className="field"><label>Cantidad</label><input value={formula.cantidad} onChange={(e) => setFormula({ ...formula, cantidad: e.target.value })} /></div>
                      <div className="field full"><label>Indicaciones</label><textarea value={formula.indicaciones} onChange={(e) => setFormula({ ...formula, indicaciones: e.target.value })} /></div>
                      <div className="actions"><button className="btn btn-primary" type="submit">Expedir y guardar</button></div>
                    </form>
                    <FormulaList
                      formulas={historia.formulas || []}
                      onPrint={(f) => imprimir('formula', f)}
                    />
                  </div>
                )}

                {tab === 'ordenes' && (
                  <div>
                    <form className="form-grid no-print" onSubmit={addOrden}>
                      <div className="field">
                        <label>Tipo de orden</label>
                        <ComboBox
                          value={orden.tipo}
                          onChange={(e) =>
                            setOrden({ ...orden, tipo: e.target.value, seleccion: [] })
                          }
                        >
                          <option value="laboratorio">Laboratorio clínico</option>
                          <option value="imagen">Imagen diagnóstica</option>
                        </ComboBox>
                      </div>
                      <div className="field">
                        <label>Prioridad</label>
                        <ComboBox
                          value={orden.prioridad}
                          onChange={(e) => setOrden({ ...orden, prioridad: e.target.value })}
                        >
                          <option value="Rutina">Rutina</option>
                          <option value="Urgente">Urgente</option>
                        </ComboBox>
                      </div>
                      <div className="field">
                        <label>Diagnóstico (justificación)</label>
                        <input
                          value={orden.diagnostico}
                          onChange={(e) => setOrden({ ...orden, diagnostico: e.target.value })}
                          placeholder="Ej. Cirugía oral programada"
                        />
                      </div>
                      <div className="field">
                        <label>CIE</label>
                        <input
                          value={orden.diagnostico_cie}
                          onChange={(e) => setOrden({ ...orden, diagnostico_cie: e.target.value })}
                          placeholder="K02.1"
                        />
                      </div>
                      <div className="field full">
                        <label>
                          {orden.tipo === 'imagen'
                            ? 'Seleccione imágenes diagnósticas'
                            : 'Seleccione exámenes de laboratorio'}
                        </label>
                        <div className="exam-check-grid">
                          {(orden.tipo === 'imagen' ? EXAMENES_IMAGEN : EXAMENES_LABORATORIO).map(
                            (nombre) => (
                              <label key={nombre} className="exam-check">
                                <input
                                  type="checkbox"
                                  checked={(orden.seleccion || []).includes(nombre)}
                                  onChange={() => toggleExamen(nombre)}
                                />
                                <span>{nombre}</span>
                              </label>
                            )
                          )}
                        </div>
                      </div>
                      <div className="field full">
                        <label>Otros exámenes (uno por línea)</label>
                        <textarea
                          value={orden.examenes}
                          onChange={(e) => setOrden({ ...orden, examenes: e.target.value })}
                          placeholder="Examen adicional..."
                        />
                      </div>
                      <div className="field full">
                        <label>Indicaciones / preparación</label>
                        <textarea
                          value={orden.indicaciones}
                          onChange={(e) => setOrden({ ...orden, indicaciones: e.target.value })}
                          placeholder="Ayuno de 8 horas, llevar radiografías previas..."
                        />
                      </div>
                      <div className="actions">
                        <button className="btn btn-primary" type="submit">
                          Guardar e imprimir orden
                        </button>
                      </div>
                    </form>
                    <div className="table-wrap" style={{ marginTop: 12 }}>
                      <table>
                        <thead>
                          <tr>
                            <th>Fecha</th>
                            <th>Tipo</th>
                            <th>Prioridad</th>
                            <th>Exámenes</th>
                            <th></th>
                          </tr>
                        </thead>
                        <tbody>
                          {(historia.ordenes || []).map((o) => (
                            <tr key={o.id}>
                              <td>{o.fecha}</td>
                              <td>{o.tipo === 'imagen' ? 'Imagen' : 'Laboratorio'}</td>
                              <td>{o.prioridad || 'Rutina'}</td>
                              <td style={{ whiteSpace: 'pre-wrap' }}>{o.examenes}</td>
                              <td>
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => imprimir('orden', o)}
                                >
                                  Imprimir orden
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {((historia.ordenes || []).filter((o) => o.tipo === 'imagen')).length > 0 && (
                      <div style={{ marginTop: 24 }}>
                        <h3>Lectura y diagnóstico de imágenes</h3>
                        <p className="muted">
                          Registre la lectura radiográfica y la impresión diagnóstica de cada imagen formulada.
                        </p>
                        {(historia.ordenes || [])
                          .filter((o) => o.tipo === 'imagen')
                          .map((o) => (
                            <div
                              key={o.id}
                              className="card"
                              style={{ marginTop: 12, boxShadow: 'none' }}
                            >
                              <strong>
                                {o.fecha} — {(o.examenes || '').replace(/\n/g, ', ')}
                              </strong>
                              <div className="form-grid anamnesis-grid" style={{ marginTop: 8 }}>
                                <div className="field full">
                                  <label>Lectura</label>
                                  <textarea
                                    value={lecturas[o.id]?.lectura || ''}
                                    onChange={(e) =>
                                      setLecturas((prev) => ({
                                        ...prev,
                                        [o.id]: {
                                          lectura: e.target.value,
                                          impresion_diagnostica:
                                            prev[o.id]?.impresion_diagnostica || ''
                                        }
                                      }))
                                    }
                                    placeholder="Descripción de hallazgos en la imagen"
                                  />
                                </div>
                                <div className="field full">
                                  <label>Diagnóstico / impresión diagnóstica</label>
                                  <textarea
                                    value={lecturas[o.id]?.impresion_diagnostica || ''}
                                    onChange={(e) =>
                                      setLecturas((prev) => ({
                                        ...prev,
                                        [o.id]: {
                                          lectura: prev[o.id]?.lectura || '',
                                          impresion_diagnostica: e.target.value
                                        }
                                      }))
                                    }
                                    placeholder="Diagnóstico a partir de la imagen"
                                  />
                                </div>
                              </div>
                              <div className="actions" style={{ marginTop: 8 }}>
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => guardarLecturaImagen(o.id)}
                                >
                                  Guardar lectura y diagnóstico
                                </button>
                              </div>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                )}

                {tab === 'remision' && (
                  <div>
                    <form className="form-grid no-print" onSubmit={addRemision}>
                      <div className="field">
                        <label>Fecha</label>
                        <input
                          type="date"
                          required
                          value={remision.fecha}
                          onChange={(e) => setRemision({ ...remision, fecha: e.target.value })}
                        />
                      </div>
                      <div className="field">
                        <label>Urgencia</label>
                        <ComboBox
                          value={remision.urgencia}
                          onChange={(e) => setRemision({ ...remision, urgencia: e.target.value })}
                        >
                          <option value="Rutina">Rutina</option>
                          <option value="Prioritaria">Prioritaria</option>
                          <option value="Urgente">Urgente</option>
                        </ComboBox>
                      </div>
                      <div className="field full">
                        <label>Especialidad destino</label>
                        <ComboBox
                          required
                          value={remision.especialidad_destino}
                          onChange={(e) =>
                            setRemision({ ...remision, especialidad_destino: e.target.value })
                          }
                        >
                          <option value="">— Seleccione —</option>
                          {(catalogos?.especialidades || []).map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </ComboBox>
                      </div>
                      <div className="field full">
                        <label>Motivo de remisión</label>
                        <textarea
                          required
                          value={remision.motivo}
                          onChange={(e) => setRemision({ ...remision, motivo: e.target.value })}
                        />
                      </div>
                      <div className="field">
                        <label>Diagnóstico</label>
                        <input
                          value={remision.diagnostico}
                          onChange={(e) => setRemision({ ...remision, diagnostico: e.target.value })}
                        />
                      </div>
                      <div className="field">
                        <label>CIE</label>
                        <input
                          value={remision.diagnostico_cie}
                          onChange={(e) =>
                            setRemision({ ...remision, diagnostico_cie: e.target.value })
                          }
                        />
                      </div>
                      <div className="field full">
                        <label>Hallazgos / resumen clínico</label>
                        <textarea
                          value={remision.hallazgos}
                          onChange={(e) => setRemision({ ...remision, hallazgos: e.target.value })}
                        />
                      </div>
                      <div className="actions">
                        <button className="btn btn-primary" type="submit">
                          Guardar e imprimir remisión
                        </button>
                      </div>
                    </form>
                    <div className="table-wrap" style={{ marginTop: 14 }}>
                      <table>
                        <thead>
                          <tr>
                            <th>Fecha</th>
                            <th>Especialidad</th>
                            <th>Urgencia</th>
                            <th>Motivo</th>
                            <th></th>
                          </tr>
                        </thead>
                        <tbody>
                          {(historia.remisiones || []).map((r) => (
                            <tr key={r.id}>
                              <td>{r.fecha}</td>
                              <td>{r.especialidad_destino}</td>
                              <td>{r.urgencia}</td>
                              <td>{r.motivo}</td>
                              <td>
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => imprimir('remision', r)}
                                >
                                  Imprimir
                                </button>
                              </td>
                            </tr>
                          ))}
                          {!(historia.remisiones || []).length && (
                            <tr>
                              <td colSpan={5} className="muted">
                                Sin remisiones
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {tab === 'incap' && (
                  <div>
                    <form className="form-grid no-print" onSubmit={addIncap}>
                      <div className="field"><label>Inicio</label><input type="date" required value={incap.fecha_inicio} onChange={(e) => setIncap({ ...incap, fecha_inicio: e.target.value })} /></div>
                      <div className="field"><label>Fin</label><input type="date" required value={incap.fecha_fin} onChange={(e) => setIncap({ ...incap, fecha_fin: e.target.value })} /></div>
                      <div className="field"><label>Días</label><input type="number" min="1" required value={incap.dias} onChange={(e) => setIncap({ ...incap, dias: e.target.value })} /></div>
                      <div className="field"><label>Diagnóstico</label><input value={incap.diagnostico} onChange={(e) => setIncap({ ...incap, diagnostico: e.target.value })} /></div>
                      <div className="field"><label>CIE</label><input value={incap.diagnostico_cie} onChange={(e) => setIncap({ ...incap, diagnostico_cie: e.target.value })} /></div>
                      <div className="field full"><label>Observaciones</label><textarea value={incap.observaciones} onChange={(e) => setIncap({ ...incap, observaciones: e.target.value })} /></div>
                      <div className="actions"><button className="btn btn-primary" type="submit">Expedir incapacidad</button></div>
                    </form>
                    {(historia.incapacidades || []).map((i) => (
                      <div key={i.id} style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
                        <strong>Incapacidad {i.fecha_inicio} → {i.fecha_fin}</strong> ({i.dias} días)
                        <div>{i.diagnostico} {i.diagnostico_cie && `· ${i.diagnostico_cie}`}</div>
                        <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 8 }} onClick={() => imprimir('incapacidad', i)}>
                          Imprimir certificado
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {tab === 'endo' && (
                  <div>
                    <form className="form-grid no-print" onSubmit={addEndo}>
                      <div className="field"><label>Diente</label><input required value={endo.diente} onChange={(e) => setEndo({ ...endo, diente: e.target.value })} /></div>
                      <div className="field"><label>Longitud de trabajo (mm)</label><input value={endo.longitud_trabajo} onChange={(e) => setEndo({ ...endo, longitud_trabajo: e.target.value })} /></div>
                      <div className="field full"><label>Diagnóstico</label><textarea value={endo.diagnostico} onChange={(e) => setEndo({ ...endo, diagnostico: e.target.value })} /></div>
                      <div className="field full"><label>Plan de tratamiento</label><textarea value={endo.plan_tratamiento} onChange={(e) => setEndo({ ...endo, plan_tratamiento: e.target.value })} /></div>
                      <div className="field full"><label>Preparación biomecánica</label><textarea value={endo.preparacion_biomecanica} onChange={(e) => setEndo({ ...endo, preparacion_biomecanica: e.target.value })} /></div>
                      <div className="field"><label>Instrumental</label><input value={endo.instrumental} onChange={(e) => setEndo({ ...endo, instrumental: e.target.value })} /></div>
                      <div className="field"><label>Irrigación</label><input value={endo.irrigacion} onChange={(e) => setEndo({ ...endo, irrigacion: e.target.value })} /></div>
                      <div className="field full"><label>Obturación</label><input value={endo.obturacion} onChange={(e) => setEndo({ ...endo, obturacion: e.target.value })} /></div>
                      <div className="actions">
                        <button className="btn btn-primary" type="submit">Guardar control endodoncia</button>
                        <button type="button" className="btn btn-ghost" onClick={() => imprimir('hc')}>Imprimir en HC</button>
                      </div>
                    </form>
                    {(historia.endodoncias || []).map((en) => (
                      <div key={en.id} style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
                        <strong>Diente {en.diente}</strong>
                        <div><em>Dx:</em> {en.diagnostico}</div>
                        <div><em>Plan:</em> {en.plan_tratamiento}</div>
                        <div><em>Prep. biomecánica:</em> {en.preparacion_biomecanica}</div>
                        {en.longitud_trabajo && <div>LT: {en.longitud_trabajo} mm</div>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      </div>

      {/* Documentos de impresión (solo visibles al imprimir) */}
      <div className="print-root" aria-hidden={!printKind}>
        {printKind === 'hc' && historia && (
          <PrintHistoria
            config={config}
            historia={historiaConEspecialista(
              {
                ...historia,
                periodontograma: periodonto,
                sesion_procedimientos: sesionItems
              },
              form,
              especialistas
            )}
            form={form}
            dientes={dientes}
            dientesCatalogo={dientesCatalogo}
          />
        )}
        {printKind === 'formula' && historia && printPayload && (
          <PrintFormula
            config={config}
            historia={historiaConEspecialista(historia, form, especialistas)}
            formula={printPayload}
          />
        )}
        {printKind === 'incapacidad' && historia && printPayload && (
          <PrintIncapacidad
            config={config}
            historia={historiaConEspecialista(historia, form, especialistas)}
            incapacidad={printPayload}
          />
        )}
        {printKind === 'orden' && historia && printPayload && (
          <PrintOrden
            config={config}
            historia={historiaConEspecialista(historia, form, especialistas)}
            orden={printPayload}
          />
        )}
        {printKind === 'remision' && historia && printPayload && (
          <PrintRemision
            config={config}
            historia={historiaConEspecialista(historia, form, especialistas)}
            remision={printPayload}
          />
        )}
        {printKind === 'cuenta_cobro' && printPayload && (
          <PrintCuentaCobro
            config={config}
            paciente={printPayload}
            factura={printPayload}
            items={printPayload.items}
            historia={historiaConEspecialista(historia, form, especialistas)}
          />
        )}
      </div>
    </div>
  );
}

function AnamnesisFields({ value, onChange }) {
  const a = parseAnamnesis(value);
  function set(key, val) {
    onChange({ ...a, [key]: val });
  }
  return (
    <div className="form-grid anamnesis-grid">
      <div className="field full">
        <label>Alergias *</label>
        <textarea
          required
          value={a.alergias}
          onChange={(e) => set('alergias', e.target.value)}
          placeholder="Medicamentos, látex, anestésicos… Si no hay, escriba Niega"
        />
      </div>
      <div className="field full">
        <label>Medicamentos actuales *</label>
        <textarea
          required
          value={a.medicamentos_actuales}
          onChange={(e) => set('medicamentos_actuales', e.target.value)}
          placeholder="Nombre, dosis y frecuencia. Si no toma, escriba Niega"
        />
      </div>
      <div className="field full">
        <label>Enfermedades sistémicas</label>
        <textarea
          value={a.enfermedades_sistemicas}
          onChange={(e) => set('enfermedades_sistemicas', e.target.value)}
          placeholder="HTA, diabetes, cardiopatía, coagulación, etc."
        />
      </div>
      <div className="field full">
        <label>Antecedentes personales *</label>
        <textarea
          required
          value={a.antecedentes_personales}
          onChange={(e) => set('antecedentes_personales', e.target.value)}
          placeholder="Cirugías, hospitalizaciones, tratamientos odontológicos previos"
        />
      </div>
      <div className="field full">
        <label>Antecedentes familiares</label>
        <textarea
          value={a.antecedentes_familiares}
          onChange={(e) => set('antecedentes_familiares', e.target.value)}
        />
      </div>
      <div className="field full">
        <label>Hábitos *</label>
        <textarea
          required
          value={a.habitos}
          onChange={(e) => set('habitos', e.target.value)}
          placeholder="Tabaco, alcohol, bruxismo, onicofagia, higiene oral"
        />
      </div>
      <div className="field full">
        <label>Revisión por sistemas</label>
        <textarea
          value={a.revision_sistemas}
          onChange={(e) => set('revision_sistemas', e.target.value)}
          placeholder="Cardiovascular, respiratorio, gastrointestinal, etc."
        />
      </div>
    </div>
  );
}

function FormulaList({ formulas, onPrint }) {
  return (
    <div style={{ marginTop: 12 }}>
      {formulas.map((f) => {
        let meds = [];
        try {
          meds = typeof f.medicamentos === 'string' ? JSON.parse(f.medicamentos) : f.medicamentos;
        } catch {
          meds = [{ nombre: f.medicamentos }];
        }
        return (
          <div key={f.id} style={{ marginBottom: 10, paddingBottom: 10, borderBottom: '1px solid var(--line)' }}>
            <strong>Fórmula {f.fecha}</strong>
            <ul>
              {(meds || []).map((m, i) => (
                <li key={i}>{m.nombre} {m.dosis && `— ${m.dosis}`} {m.cantidad && `(x${m.cantidad})`}</li>
              ))}
            </ul>
            {f.indicaciones && <div>Indicaciones: {f.indicaciones}</div>}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onPrint?.(f)}>
              Imprimir fórmula
            </button>
          </div>
        );
      })}
    </div>
  );
}
