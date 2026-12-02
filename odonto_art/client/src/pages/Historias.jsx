import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth/AuthContext';
import ComboBox from '../components/ComboBox';
import Cie10Field from '../components/Cie10Field';
import Odontograma from '../components/Odontograma';
import Periodontograma from '../components/Periodontograma';
import {
  PrintHistoria,
  PrintFormula,
  PrintIncapacidad,
  PrintOrden,
  PrintCuentaCobro,
  PrintRemision,
  PrintContrareferencia
} from '../components/PrintDocuments';
import { EXAMENES_LABORATORIO, EXAMENES_IMAGEN } from '../data/examenes';
import AlertaContagio from '../components/AlertaContagio';
import { useBuilderWindow } from '../components/BuilderList';
import {
  ENFERMEDADES_CONTAGIOSAS,
  parseAnamnesis,
  serializarAnamnesis,
  evaluarRiesgoContagio,
  alertaDesdeHistorias
} from '../data/anamnesisContagio';

const emptyHistoria = {
  fecha: new Date().toISOString().slice(0, 10),
  motivo_consulta: '',
  enfermedad_actual: '',
  anamnesis: '',
  enfermedades_contagiosas: [],
  antecedentes: '',
  examen_estomatologico: '',
  plan_tratamiento: '',
  diagnostico: '',
  diagnostico_cie: '',
  numero_autorizacion: '',
  observaciones: '',
  tipo_odontograma: 'adulto',
  especialista_id: ''
};

function payloadAnamnesis(form) {
  return serializarAnamnesis(form.anamnesis || '', form.enfermedades_contagiosas || []);
}

function nombrePacienteSel(pacientes, pacienteId, historia) {
  if (historia?.paciente_nombre) return historia.paciente_nombre;
  const p = pacientes.find((x) => String(x.id) === String(pacienteId));
  return p ? `${p.nombres} ${p.apellidos}`.trim() : '';
}

export default function Historias() {
  const { isAdmin } = useAuth();
  const [searchParams] = useSearchParams();
  const [catalogos, setCatalogos] = useState(null);
  const [config, setConfig] = useState({});
  const [pacientes, setPacientes] = useState([]);
  const [especialistas, setEspecialistas] = useState([]);
  const [qPaciente, setQPaciente] = useState('');
  const [buscandoPaciente, setBuscandoPaciente] = useState(false);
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

  const [formula, setFormula] = useState({
    medicamento_codigo: '',
    medicamento: '',
    presentacion: '',
    dosis: '',
    cantidad: '1',
    indicaciones: ''
  });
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
  const [editRemisionId, setEditRemisionId] = useState(null);
  const [contrareferencia, setContrareferencia] = useState({
    fecha: new Date().toISOString().slice(0, 10),
    referencia_id: '',
    especialidad_origen: '',
    resumen_atencion: '',
    diagnostico: '',
    diagnostico_cie: '',
    tratamiento_realizado: '',
    recomendaciones: ''
  });
  const [linkFirmaHc, setLinkFirmaHc] = useState('');
  const [alertaContagio, setAlertaContagio] = useState(null);
  const [procForm, setProcForm] = useState({
    cups_codigo: '',
    diente: '',
    cantidad: '1',
    numero_autorizacion: ''
  });
  const [ripsFactura, setRipsFactura] = useState('');

  useEffect(() => {
    Promise.all([
      api.get('/catalogos'),
      api.get('/especialistas'),
      api.get('/config'),
      api.get('/paquetes')
    ]).then(([c, e, cfg, pq]) => {
      setCatalogos(c);
      setEspecialistas(e);
      setConfig(cfg);
      setPaquetes(pq || []);
    });
  }, []);

  useEffect(() => {
    const q = qPaciente.trim();
    const t = setTimeout(() => {
      setBuscandoPaciente(true);
      api
        .get(`/pacientes${q ? `?q=${encodeURIComponent(q)}` : ''}`)
        .then((rows) => {
          setPacientes((prev) => {
            const sel = prev.find((p) => String(p.id) === String(pacienteId));
            if (sel && !rows.some((p) => String(p.id) === String(sel.id))) {
              return [sel, ...rows];
            }
            return rows;
          });
        })
        .catch(() => {})
        .finally(() => setBuscandoPaciente(false));
    }, q ? 280 : 0);
    return () => clearTimeout(t);
  }, [qPaciente]);

  useEffect(() => {
    const pid = searchParams.get('paciente_id') || searchParams.get('id');
    if (!pid) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const p = await api.get(`/pacientes/${pid}`);
        if (cancelled) return;
        setPacientes((prev) =>
          prev.some((x) => String(x.id) === String(p.id)) ? prev : [p, ...prev]
        );
        setPacienteId(String(p.id));
        setHistoria(null);
        setDientes([]);
        setPeriodonto([]);
        setSesionItems([]);
        setForm((f) => {
          const tipo =
            p.edad != null ? (p.edad < 12 ? 'nino' : p.edad < 18 ? 'adolescente' : 'adulto') : f.tipo_odontograma;
          return { ...emptyHistoria, tipo_odontograma: tipo };
        });
        const rows = await api.get(`/historias?paciente_id=${p.id}`);
        if (!cancelled) setLista(rows);
      } catch {
        /* paciente no encontrado */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [searchParams]);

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
    const etiquetas = {
      hc: 'la historia clínica',
      formula: 'la fórmula',
      incapacidad: 'la incapacidad',
      orden: 'la orden',
      remision: 'la referencia',
      contrareferencia: 'la contrarreferencia',
      cuenta_cobro: 'la cuenta de cobro'
    };
    if (etiquetas[kind] && !exigirFirmaMedico(etiquetas[kind])) return;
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

  async function selectPaciente(id) {
    setPacienteId(id);
    setHistoria(null);
    setDientes([]);
    setPeriodonto([]);
    setSesionItems([]);
    setForm(emptyHistoria);
    setAlertaContagio(null);
    await loadHistorias(id);
    const p = pacientes.find((x) => String(x.id) === String(id));
    if (p?.edad != null) {
      const tipo = p.edad < 12 ? 'nino' : p.edad < 18 ? 'adolescente' : 'adulto';
      setForm((f) => ({ ...f, tipo_odontograma: tipo }));
    }
  }

  async function openHistoria(id) {
    const h = await api.get(`/historias/${id}`);
    const anam = parseAnamnesis(h.anamnesis);
    setHistoria(h);
    setForm({
      fecha: h.fecha,
      motivo_consulta: h.motivo_consulta || '',
      enfermedad_actual: h.enfermedad_actual || '',
      anamnesis: anam.texto,
      enfermedades_contagiosas: anam.enfermedades_contagiosas,
      antecedentes: h.antecedentes || '',
      examen_estomatologico: h.examen_estomatologico || '',
      plan_tratamiento: h.plan_tratamiento || '',
      diagnostico: h.diagnostico || '',
      diagnostico_cie: h.diagnostico_cie || '',
      numero_autorizacion: h.numero_autorizacion || '',
      observaciones: h.observaciones || '',
      tipo_odontograma: h.tipo_odontograma || 'adulto',
      especialista_id: h.especialista_id || ''
    });
    setDientes(h.dientes || []);
    setPeriodonto(h.periodontograma || []);
    setSesionItems(
      (h.sesion_procedimientos || []).map((it) => ({
        ...it,
        numero_autorizacion: it.numero_autorizacion || h.numero_autorizacion || ''
      }))
    );
    setProcForm({
      cups_codigo: '',
      diente: '',
      cantidad: '1',
      numero_autorizacion: h.numero_autorizacion || ''
    });
    setLinkFirmaHc('');
    setTab('datos');
    const alerta = evaluarRiesgoContagio({
      anamnesis: h.anamnesis,
      enfermedad_actual: h.enfermedad_actual,
      antecedentes: h.antecedentes
    });
    const previa = alertaDesdeHistorias(lista);
    if (alerta.riesgo || previa.riesgo) {
      setAlertaContagio({
        riesgo: true,
        enfermedades: [...new Set([...(alerta.enfermedades || []), ...(previa.enfermedades || [])])],
        pacienteNombre: h.paciente_nombre || nombrePacienteSel(pacientes, pacienteId, h)
      });
    } else {
      setAlertaContagio(null);
    }
  }

  async function cerrarHistoria() {
    if (!historia || !window.confirm('¿Cerrar esta historia clínica? Quedará en solo lectura.')) return;
    setErr('');
    try {
      const h = await api.post(`/historias/${historia.id}/cerrar`);
      setHistoria(h);
      setMsg('Historia clínica cerrada');
      await loadHistorias(pacienteId);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function reabrirHistoria() {
    if (!historia || !window.confirm('¿Reabrir esta historia clínica para edición?')) return;
    setErr('');
    try {
      const h = await api.post(`/historias/${historia.id}/reabrir`);
      setHistoria(h);
      setMsg('Historia clínica reabierta');
      await loadHistorias(pacienteId);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function generarEnlaceFirmaHc() {
    if (!historia) return;
    setErr('');
    try {
      const { path } = await api.post(`/historias/${historia.id}/firma-paciente/enlace`);
      const red = await api.get('/firma-lan').catch(() => ({ preferred: window.location.origin }));
      const base = (red.preferred || window.location.origin).replace(/\/$/, '');
      const url = `${base}${path}`;
      setLinkFirmaHc(url);
      setMsg('Enlace de firma (IP LAN). Ábralo en el celular Wi‑Fi, no en localhost.');
      navigator.clipboard?.writeText(url);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function crearHistoria() {
    setErr('');
    try {
      const previa = alertaDesdeHistorias(lista);
      const h = await api.post('/historias', {
        paciente_id: Number(pacienteId),
        ...form,
        anamnesis: payloadAnamnesis(form),
        especialista_id: form.especialista_id ? Number(form.especialista_id) : null
      });
      setMsg('Historia clínica creada');
      await loadHistorias(pacienteId);
      await openHistoria(h.id);
      if (previa.riesgo) {
        setAlertaContagio({
          ...previa,
          pacienteNombre: nombrePacienteSel(pacientes, pacienteId, null)
        });
      }
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function guardarDatos() {
    if (!historia) return;
    setErr('');
    if (!String(form.numero_autorizacion || '').trim()) {
      setErr('Ingrese el número de autorización de esta consulta');
      return;
    }
    try {
      const h = await api.put(`/historias/${historia.id}`, {
        ...form,
        anamnesis: payloadAnamnesis(form),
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

  function remisionVacia() {
    return {
      fecha: new Date().toISOString().slice(0, 10),
      especialidad_destino: '',
      motivo: '',
      diagnostico: '',
      diagnostico_cie: '',
      hallazgos: '',
      urgencia: 'Rutina'
    };
  }

  function firmaMedicoActual() {
    return (
      historia?.especialista_firma ||
      especialistas.find((x) => String(x.id) === String(historia?.especialista_id))?.firma_digital ||
      ''
    );
  }

  function exigirFirmaMedico(documento = 'la fórmula') {
    if (!historia?.especialista_id) {
      setErr(`Asigne el especialista en la historia clínica para que ${documento} lleve su firma.`);
      return false;
    }
    if (!firmaMedicoActual()) {
      setErr(`El especialista no tiene firma digital. Cárguela en Parámetros → Especialistas antes de expedir o imprimir ${documento}.`);
      return false;
    }
    return true;
  }

  function iniciarEdicionRemision(r) {
    setErr('');
    setEditRemisionId(r.id);
    setRemision({
      fecha: fechaDia(r.fecha) || new Date().toISOString().slice(0, 10),
      especialidad_destino: r.especialidad_destino || '',
      motivo: r.motivo || '',
      diagnostico: r.diagnostico || '',
      diagnostico_cie: r.diagnostico_cie || '',
      hallazgos: r.hallazgos || '',
      urgencia: r.urgencia || 'Rutina'
    });
  }

  function cancelarEdicionRemision() {
    setEditRemisionId(null);
    setRemision(remisionVacia());
  }

  async function addRemision(e) {
    e.preventDefault();
    setErr('');
    try {
      if (editRemisionId) {
        await api.put(`/historias/${historia.id}/remisiones/${editRemisionId}`, remision);
        setEditRemisionId(null);
        setRemision(remisionVacia());
        setHistoria(await api.get(`/historias/${historia.id}`));
        setMsg('Referencia actualizada');
        return;
      }
      const creada = await api.post(`/historias/${historia.id}/remisiones`, remision);
      setRemision(remisionVacia());
      const h = await api.get(`/historias/${historia.id}`);
      setHistoria(h);
      if (!exigirFirmaMedico('la referencia')) return;
      setMsg('Referencia guardada');
      const fecha = fechaDia(creada.fecha || remision.fecha);
      const items = (h.remisiones || [])
        .filter((r) => fechaDia(r.fecha) === fecha)
        .sort((a, b) => Number(a.id) - Number(b.id));
      imprimir('remision', { fecha, items: items.length ? items : [creada] });
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function guardarSesion() {
    if (!historia) return;
    setErr('');
    if (sesionItems.some((it) => !String(it.numero_autorizacion || '').trim())) {
      setErr('Cada procedimiento de la sesión debe tener número de autorización');
      return;
    }
    try {
      const h = await api.put(`/historias/${historia.id}/sesion-procedimientos`, {
        items: sesionItems.map((it, idx) => ({
          cups_codigo: it.cups_codigo,
          descripcion: it.descripcion,
          diente: it.diente || null,
          cantidad: Number(it.cantidad) || 1,
          paquete_id: it.paquete_id || null,
          valor_unitario: it.valor_unitario,
          numero_autorizacion: String(it.numero_autorizacion || '').trim(),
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
    const autorizacion = String(procForm.numero_autorizacion || form.numero_autorizacion || '').trim();
    if (!cups) {
      setErr('Seleccione un código CUPS');
      return;
    }
    if (!autorizacion) {
      setErr('Ingrese el número de autorización de este procedimiento');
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
        numero_autorizacion: autorizacion,
        paquete_id: null
      }
    ]);
    setProcForm({
      cups_codigo: '',
      diente: '',
      cantidad: '1',
      numero_autorizacion: form.numero_autorizacion || ''
    });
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

  async function addContrareferencia(e) {
    e.preventDefault();
    setErr('');
    try {
      const creada = await api.post(`/historias/${historia.id}/contrareferencias`, {
        ...contrareferencia,
        referencia_id: contrareferencia.referencia_id ? Number(contrareferencia.referencia_id) : null
      });
      setContrareferencia({
        fecha: new Date().toISOString().slice(0, 10),
        referencia_id: '',
        especialidad_origen: '',
        resumen_atencion: '',
        diagnostico: '',
        diagnostico_cie: '',
        tratamiento_realizado: '',
        recomendaciones: ''
      });
      setHistoria(await api.get(`/historias/${historia.id}`));
      if (!exigirFirmaMedico('la contrarreferencia')) return;
      setMsg('Contra-referencia guardada');
      imprimir('contrareferencia', creada);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function addFormula(e) {
    e.preventDefault();
    setErr('');
    if (!formula.medicamento_codigo && !formula.medicamento) {
      setErr('Seleccione un medicamento del catálogo');
      return;
    }
    if (!exigirFirmaMedico()) return;
    const medicamentos = [
      {
        codigo: formula.medicamento_codigo || null,
        nombre: formula.medicamento,
        presentacion: formula.presentacion || null,
        dosis: formula.dosis,
        cantidad: Number(formula.cantidad) || 1
      }
    ];
    await api.post(`/historias/${historia.id}/formulas`, {
      medicamentos,
      indicaciones: formula.indicaciones
    });
    setFormula({
      medicamento_codigo: '',
      medicamento: '',
      presentacion: '',
      dosis: '',
      cantidad: '1',
      indicaciones: ''
    });
    setHistoria(await api.get(`/historias/${historia.id}`));
    setMsg('Fórmula médica guardada');
  }

  function onSelectMedicamento(codigo) {
    const med = (catalogos?.medicamentos || []).find((m) => m.codigo === codigo);
    if (!med) {
      setFormula((f) => ({ ...f, medicamento_codigo: codigo, medicamento: '', presentacion: '' }));
      return;
    }
    setFormula((f) => ({
      ...f,
      medicamento_codigo: med.codigo,
      medicamento: med.nombre,
      presentacion: med.presentacion,
      dosis: med.posologia_sugerida || f.dosis,
      cantidad: med.cantidad_sugerida != null ? String(med.cantidad_sugerida) : f.cantidad
    }));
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
      setHistoria(await api.get(`/historias/${historia.id}`));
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
      if (existentes.length) facturaId = existentes[0].id;
      const res = await api.post('/rips/generar', {
        historia_ids: [historia.id],
        numFactura: ripsFactura || null,
        factura_id: facturaId
      });
      const blob = new Blob([JSON.stringify(res.rips, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = nombreArchivoFe(res.rips?.numFactura);
      a.click();
      URL.revokeObjectURL(url);
      setMsg('RIPS JSON generado con valores CUPS (Res. 948/2026)');
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function generarFacturaCupsJson() {
    if (!historia) return;
    setErr('');
    try {
      const res = await api.post('/rips/factura-cups', {
        historia_ids: [historia.id],
        numFactura: ripsFactura || null
      });
      const blob = new Blob([JSON.stringify(res.rips, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = nombreArchivoFe(res.rips?.numFactura);
      a.click();
      URL.revokeObjectURL(url);
      setMsg(`Factura CUPS ${res.rips.numFactura} generada`);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  const dientesCatalogo = useMemo(() => {
    if (!catalogos) return [];
    if (form.tipo_odontograma === 'nino') return catalogos.dientesNino;
    if (form.tipo_odontograma === 'adolescente') return catalogos.dientesAdolescente || catalogos.dientesAdulto;
    return catalogos.dientesAdulto;
  }, [catalogos, form.tipo_odontograma]);

  const hcReadOnly = historia?.estado === 'cerrada';
  const firmaEsp = firmaMedicoActual();

  const ventanaHistorias = useBuilderWindow(lista.length, 68, 420);
  const ventanaPacientes = useBuilderWindow(pacientes.length, 64, 220);

  const alertaFormulario = evaluarRiesgoContagio({
    anamnesis: payloadAnamnesis(form),
    enfermedad_actual: form.enfermedad_actual,
    antecedentes: form.antecedentes
  });

  return (
    <div>
      <AlertaContagio alerta={alertaContagio} onCerrar={() => setAlertaContagio(null)} />
      <div className="screen-only">
      <div className="page-head no-print">
        <div>
          <h1>Historia clínica</h1>
          <p>Valoración, Tratamientos</p>
        </div>
        {historia && (
          <div className="actions">
            <button className="btn btn-ghost" onClick={() => imprimir('hc')}>Imprimir HC</button>
            {!hcReadOnly && (
              <button type="button" className="btn btn-ghost" onClick={generarEnlaceFirmaHc}>
                Firma paciente (celular)
              </button>
            )}
            {!hcReadOnly && (
              <button type="button" className="btn btn-primary" style={{ background: 'var(--coral, #c44)' }} onClick={cerrarHistoria}>
                Cerrar historia clínica
              </button>
            )}
            {hcReadOnly && isAdmin && (
              <button type="button" className="btn btn-primary" onClick={reabrirHistoria}>
                Reabrir (admin)
              </button>
            )}
            <button className="btn btn-ghost" onClick={generarFactura}>Emitir factura CUPS</button>
            <button className="btn btn-ghost" onClick={imprimirCuentaCobro}>Cuenta de cobro</button>
            <input
              placeholder="N° factura RIPS (opcional)"
              value={ripsFactura}
              onChange={(e) => setRipsFactura(e.target.value)}
              style={{ width: 180 }}
            />
            <button className="btn btn-primary" onClick={generarRips}>Exportar RIPS JSON</button>
            <button className="btn btn-ghost" onClick={generarFacturaCupsJson}>Factura CUPS JSON</button>
          </div>
        )}
      </div>

      {err && <div className="alert no-print">{err}</div>}
      {msg && <div className="alert alert-ok no-print">{msg}</div>}
      {linkFirmaHc && (
        <div className="card no-print" style={{ marginBottom: '1rem', borderColor: 'var(--teal)' }}>
          <h3>Enlace para firma del paciente</h3>
          <code className="consent-link">{linkFirmaHc}</code>
        </div>
      )}

      <div className="panel-split no-print">
        <div className="card">
          <div className="field">
            <label>Buscar paciente</label>
            <input
              type="search"
              value={qPaciente}
              onChange={(e) => setQPaciente(e.target.value)}
              placeholder="Nombre o número de identificación"
              autoComplete="off"
            />
            <p className="muted" style={{ margin: '0.35rem 0 0' }}>
              {buscandoPaciente
                ? 'Buscando…'
                : qPaciente.trim()
                  ? `${pacientes.length} coincidencia${pacientes.length === 1 ? '' : 's'}`
                  : 'Escriba el nombre (una o más palabras) o el documento'}
            </p>
          </div>
          {qPaciente.trim() && !buscandoPaciente && (
            <div className="list-pick builder-viewport" style={{ marginBottom: '0.8rem', maxHeight: ventanaPacientes.viewport }} onScroll={ventanaPacientes.onScroll}>
              {ventanaPacientes.padBefore > 0 ? <div style={{ height: ventanaPacientes.padBefore }} /> : null}
              {pacientes.slice(ventanaPacientes.start, ventanaPacientes.end).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={String(pacienteId) === String(p.id) ? 'active' : ''}
                  onClick={() => selectPaciente(String(p.id))}
                >
                  <strong>
                    {p.nombres} {p.apellidos}
                  </strong>
                  <div style={{ fontSize: '0.82rem', color: 'var(--ink-soft)' }}>
                    {p.tipo_identificacion} {p.numero_identificacion}
                  </div>
                </button>
              ))}
              {ventanaPacientes.padAfter > 0 ? <div style={{ height: ventanaPacientes.padAfter }} /> : null}
              {!pacientes.length && (
                <p style={{ color: 'var(--ink-soft)' }}>No hay pacientes con ese nombre o documento.</p>
              )}
            </div>
          )}
          <div className="field">
            <label>Paciente</label>
            <ComboBox searchable value={pacienteId} onChange={(e) => selectPaciente(e.target.value)}>
              <option value="">— Seleccione —</option>
              {pacientes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombres} {p.apellidos} — {p.tipo_identificacion} {p.numero_identificacion}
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
              <div className="list-pick builder-viewport" style={{ maxHeight: ventanaHistorias.viewport }} onScroll={ventanaHistorias.onScroll}>
                {ventanaHistorias.padBefore > 0 ? <div style={{ height: ventanaHistorias.padBefore }} /> : null}
                {lista.slice(ventanaHistorias.start, ventanaHistorias.end).map((h) => (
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
                {ventanaHistorias.padAfter > 0 ? <div style={{ height: ventanaHistorias.padAfter }} /> : null}
                {!lista.length && <p style={{ color: 'var(--ink-soft)' }}>Sin historias aún</p>}
              </div>
            </>
          )}
        </div>

        <div>
          {!historia ? (
            <div className="card">
              <p style={{ color: 'var(--ink-soft)' }}>
                Seleccione un paciente y cree o abra una historia clínica por fecha.
              </p>
            </div>
          ) : (
            <>
              <div className="tabs no-print">
                {[
                  ['datos', 'Datos clínicos'],
                  ['odonto', 'Odontograma'],
                  ['perio', 'Periodoncia'],
                  ['sesion', 'Sesión / CUPS'],
                  ['formula', 'Fórmula'],
                  ['ordenes', 'Labs / Imágenes'],
                  ['remision', 'Referencia'],
                  ['contrareferencia', 'Contra-referencia'],
                  ['incap', 'Incapacidad'],
                  ['endo', 'Endodoncia']
                ].map(([k, label]) => (
                  <button key={k} className={`tab ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>
                    {label}
                  </button>
                ))}
              </div>

              <div className="card" id="print-area">
                {hcReadOnly && (
                  <div className="hc-cerrada-banner no-print">
                    Historia clínica <strong>cerrada</strong> — solo lectura.
                    {historia.firma_paciente_hc && ' Firma del paciente registrada.'}
                  </div>
                )}
                {alertaFormulario.riesgo && (
                  <div className="alerta-contagio-banner no-print">
                    <strong>Bioseguridad:</strong> posible contagio
                    {alertaFormulario.enfermedades.length
                      ? ` (${alertaFormulario.enfermedades.join(', ')})`
                      : ''}
                    . Tome precauciones adicionales al atender.
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, marginBottom: 12 }}>
                  <div>
                    <h2>Historia clínica odontológica</h2>
                    <p style={{ margin: 0, color: 'var(--ink-soft)' }}>
                      {historia.paciente_nombre} · {historia.tipo_identificacion} {historia.numero_identificacion}
                      {' · '}Edad {historia.edad} · Fecha {historia.fecha}
                    </p>
                    <p style={{ margin: '0.2rem 0 0', color: 'var(--ink-soft)' }}>
                      EPS: {historia.eps_nombre || '—'} · Autorización: {form.numero_autorizacion || '—'}
                    </p>
                  </div>
                  {historia.foto && <img src={historia.foto} alt="" className="photo-preview" />}
                </div>

                {tab === 'datos' && (
                  <div>
                    <div className="form-grid no-print" style={{ marginTop: 12 }}>
                      <fieldset disabled={hcReadOnly} style={{ border: 'none', padding: 0, margin: 0 }}>
                      <div className="field">
                        <label>Fecha</label>
                        <input type="date" value={form.fecha} onChange={(e) => setForm({ ...form, fecha: e.target.value })} />
                      </div>
                      <div className="field">
                        <label>Número de autorización</label>
                        <input
                          required
                          value={form.numero_autorizacion}
                          onChange={(e) => {
                            const numero = e.target.value;
                            setForm({ ...form, numero_autorizacion: numero });
                            setProcForm((f) =>
                              !f.numero_autorizacion || f.numero_autorizacion === form.numero_autorizacion
                                ? { ...f, numero_autorizacion: numero }
                                : f
                            );
                          }}
                          placeholder="Obligatorio en cada consulta"
                        />
                      </div>
                      <div className="field">
                        <label>Especialista</label>
                        <select value={form.especialista_id} onChange={(e) => setForm({ ...form, especialista_id: e.target.value })}>
                          <option value="">—</option>
                          {especialistas.map((x) => (
                            <option key={x.id} value={x.id}>{x.nombres} {x.apellidos}</option>
                          ))}
                        </select>
                      </div>
                      <div className="field">
                        <label>Tipo odontograma</label>
                        <select value={form.tipo_odontograma} onChange={(e) => setForm({ ...form, tipo_odontograma: e.target.value })} disabled={hcReadOnly}>
                          <option value="adulto">Adulto</option>
                          <option value="adolescente">Adolescente</option>
                          <option value="nino">Niño</option>
                        </select>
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
                        <label>Anamnesis</label>
                        <textarea
                          value={form.anamnesis}
                          onChange={(e) => setForm({ ...form, anamnesis: e.target.value })}
                          placeholder="Antecedentes personales, familiares, hábitos, alergias y demás datos de la entrevista clínica"
                          rows={5}
                        />
                      </div>
                      <div className="field full">
                        <label>Enfermedades de posible contagio (recepción)</label>
                        <div className="exam-check-grid anamnesis-contagio-grid">
                          {ENFERMEDADES_CONTAGIOSAS.map((e) => (
                            <label key={e.id} className="exam-check">
                              <input
                                type="checkbox"
                                checked={(form.enfermedades_contagiosas || []).includes(e.nombre)}
                                onChange={() => {
                                  const actual = form.enfermedades_contagiosas || [];
                                  const next = actual.includes(e.nombre)
                                    ? actual.filter((n) => n !== e.nombre)
                                    : [...actual, e.nombre];
                                  setForm({ ...form, enfermedades_contagiosas: next });
                                }}
                              />
                              <span>{e.nombre}</span>
                            </label>
                          ))}
                        </div>
                        <p className="muted" style={{ margin: '0.35rem 0 0' }}>
                          Si marca alguna, al atender en consultorio se mostrará un aviso de precaución.
                        </p>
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
                      <Cie10Field
                        className="field full"
                        label="Diagnóstico CIE-10"
                        value={form.diagnostico_cie}
                        catalogo={catalogos?.cie10 || []}
                        disabled={hcReadOnly}
                        onChange={(v, match) =>
                          setForm({
                            ...form,
                            diagnostico_cie: v,
                            diagnostico: match?.nombre || ''
                          })
                        }
                      />
                      <div className="field full">
                        <label>Evolución</label>
                        <textarea value={form.observaciones} onChange={(e) => setForm({ ...form, observaciones: e.target.value })} />
                      </div>
                      </fieldset>
                    </div>
                    <div className="actions no-print" style={{ marginTop: 12 }}>
                      {!hcReadOnly && (
                        <button className="btn btn-primary" onClick={guardarDatos}>Guardar historia</button>
                      )}
                      <button className="btn btn-ghost" onClick={() => imprimir('hc')}>Imprimir HC</button>
                    </div>
                  </div>
                )}

                {tab === 'odonto' && (
                  <fieldset disabled={hcReadOnly} style={{ border: 'none', padding: 0, margin: 0 }}>
                  <div>
                    <Odontograma
                      tipo={form.tipo_odontograma}
                      dientesCatalogo={dientesCatalogo}
                      condiciones={catalogos?.condicionesDiente || []}
                      cie10={catalogos?.cie10 || []}
                      value={dientes}
                      onChange={setDientes}
                    />
                    <div className="actions no-print" style={{ marginTop: 12 }}>
                      {!hcReadOnly && (
                        <button className="btn btn-primary" onClick={guardarOdontograma}>Guardar odontograma</button>
                      )}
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
                  </fieldset>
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
                    <h3 style={{ fontSize: '1rem', margin: '0 0 0.5rem' }}>CUPS asignados</h3>
                    <div className="table-wrap" style={{ marginBottom: 16 }}>
                      <table>
                        <thead>
                          <tr>
                            <th>Fecha</th>
                            <th>CUPS</th>
                            <th>Descripción</th>
                            <th>Diente</th>
                            <th>Cant.</th>
                            <th>Origen</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(historia.cups_asignados || []).map((it, idx) => (
                            <tr key={`${it.origen}-${it.cups_codigo}-${it.fecha}-${idx}`}>
                              <td>{String(it.fecha || '').slice(0, 10)}</td>
                              <td><code>{it.cups_codigo}</code></td>
                              <td>{it.descripcion}</td>
                              <td>{it.diente || '—'}</td>
                              <td>{it.cantidad}</td>
                              <td>{it.factura_numero ? `${it.origen} ${it.factura_numero}` : it.origen}</td>
                            </tr>
                          ))}
                          {!(historia.cups_asignados || []).length && (
                            <tr>
                              <td colSpan={6} className="muted">Esta consulta no tiene CUPS asignados.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                    <p className="muted" style={{ marginTop: 0 }}>
                      Vincule varios procedimientos CUPS en esta misma atención, o cargue un paquete de servicios.
                      Al emitir factura se usarán estos ítems.
                    </p>
                    <form className="form-grid no-print" onSubmit={addProcToSesion}>
                      <div className="field">
                        <label>Procedimiento CUPS</label>
                        <select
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
                        </select>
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
                      <div className="field">
                        <label>Número de autorización</label>
                        <input
                          required
                          value={procForm.numero_autorizacion}
                          onChange={(e) => setProcForm({ ...procForm, numero_autorizacion: e.target.value })}
                          placeholder={form.numero_autorizacion || 'Autorización de este procedimiento'}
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
                      <select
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
                      </select>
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
                            <th>Autorización</th>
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
                                <input
                                  value={it.numero_autorizacion || ''}
                                  onChange={(e) => {
                                    const numero = e.target.value;
                                    setSesionItems((prev) =>
                                      prev.map((row, i) =>
                                        i === idx ? { ...row, numero_autorizacion: numero } : row
                                      )
                                    );
                                  }}
                                  aria-label="Número de autorización del procedimiento"
                                />
                              </td>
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
                              <td colSpan={6} className="muted">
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
                  <fieldset disabled={hcReadOnly} style={{ border: 'none', padding: 0, margin: 0 }}>
                  <div>
                    <form className="form-grid no-print" onSubmit={addFormula}>
                      <div className="field full">
                        <label>Medicamento (catálogo)</label>
                        <ComboBox
                          searchable
                          required
                          value={formula.medicamento_codigo}
                          onChange={(e) => onSelectMedicamento(e.target.value)}
                        >
                          <option value="">Seleccione medicamento…</option>
                          {(catalogos?.medicamentos || []).map((m) => (
                            <option key={m.codigo} value={m.codigo}>
                              {m.codigo} — {m.nombre} ({m.presentacion})
                            </option>
                          ))}
                        </ComboBox>
                      </div>
                      <div className="field">
                        <label>Código</label>
                        <input readOnly value={formula.medicamento_codigo} placeholder="—" />
                      </div>
                      <div className="field">
                        <label>Nombre</label>
                        <input readOnly value={formula.medicamento} placeholder="—" />
                      </div>
                      <div className="field full">
                        <label>Presentación</label>
                        <input readOnly value={formula.presentacion} placeholder="—" />
                      </div>
                      <div className="field"><label>Dosis / posología</label><input value={formula.dosis} onChange={(e) => setFormula({ ...formula, dosis: e.target.value })} placeholder="Ej. 1 tableta cada 8 h" /></div>
                      <div className="field"><label>Cantidad</label><input value={formula.cantidad} onChange={(e) => setFormula({ ...formula, cantidad: e.target.value })} /></div>
                      <div className="field full"><label>Indicaciones generales</label><textarea value={formula.indicaciones} onChange={(e) => setFormula({ ...formula, indicaciones: e.target.value })} /></div>
                      <div className="actions"><button className="btn btn-primary" type="submit">Expedir y guardar</button></div>
                    </form>
                    <FormulaList
                      formulas={historia.formulas || []}
                      onPrint={(f) => {
                        if (!exigirFirmaMedico()) return;
                        imprimir('formula', f);
                      }}
                    />
                  </div>
                  </fieldset>
                )}

                {tab === 'ordenes' && (
                  <div>
                    <form className="form-grid no-print" onSubmit={addOrden}>
                      <div className="field">
                        <label>Tipo de orden</label>
                        <select
                          value={orden.tipo}
                          onChange={(e) =>
                            setOrden({ ...orden, tipo: e.target.value, seleccion: [] })
                          }
                        >
                          <option value="laboratorio">Laboratorio clínico</option>
                          <option value="imagen">Imagen diagnóstica</option>
                        </select>
                      </div>
                      <div className="field">
                        <label>Prioridad</label>
                        <select
                          value={orden.prioridad}
                          onChange={(e) => setOrden({ ...orden, prioridad: e.target.value })}
                        >
                          <option value="Rutina">Rutina</option>
                          <option value="Urgente">Urgente</option>
                        </select>
                      </div>
                      <Cie10Field
                        value={orden.diagnostico_cie}
                        catalogo={catalogos?.cie10 || []}
                        onChange={(v, match) =>
                          setOrden({
                            ...orden,
                            diagnostico_cie: v,
                            ...(match ? { diagnostico: match.nombre } : {})
                          })
                        }
                      />
                      <div className="field">
                        <label>Diagnóstico (justificación)</label>
                        <input
                          value={orden.diagnostico}
                          onChange={(e) => setOrden({ ...orden, diagnostico: e.target.value })}
                          placeholder="Se completa al digitar el CIE-10"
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
                  </div>
                )}

                {tab === 'remision' && (
                  <div>
                    <fieldset disabled={hcReadOnly} style={{ border: 'none', padding: 0, margin: 0 }}>
                    <form className="form-grid no-print" onSubmit={addRemision}>
                      {editRemisionId && (
                        <div className="field full">
                          <p className="muted" style={{ margin: 0 }}>
                            Editando la referencia. Corrija los datos y pulse Guardar cambios.
                          </p>
                        </div>
                      )}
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
                        <select
                          value={remision.urgencia}
                          onChange={(e) => setRemision({ ...remision, urgencia: e.target.value })}
                        >
                          <option value="Rutina">Rutina</option>
                          <option value="Prioritaria">Prioritaria</option>
                          <option value="Urgente">Urgente</option>
                        </select>
                      </div>
                      <div className="field full">
                        <label>Especialidad destino</label>
                        <select
                          required
                          value={remision.especialidad_destino}
                          onChange={(e) =>
                            setRemision({ ...remision, especialidad_destino: e.target.value })
                          }
                        >
                          <option value="">— Seleccione —</option>
                          {[
                            ...(remision.especialidad_destino &&
                            !(catalogos?.especialidades || []).includes(remision.especialidad_destino)
                              ? [remision.especialidad_destino]
                              : []),
                            ...(catalogos?.especialidades || [])
                          ].map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="field full">
                        <label>Motivo de referencia</label>
                        <textarea
                          required
                          value={remision.motivo}
                          onChange={(e) => setRemision({ ...remision, motivo: e.target.value })}
                        />
                      </div>
                      <Cie10Field
                        value={remision.diagnostico_cie}
                        catalogo={catalogos?.cie10 || []}
                        onChange={(v, match) =>
                          setRemision({
                            ...remision,
                            diagnostico_cie: v,
                            ...(match ? { diagnostico: match.nombre } : {})
                          })
                        }
                      />
                      <div className="field">
                        <label>Diagnóstico</label>
                        <input
                          value={remision.diagnostico}
                          onChange={(e) => setRemision({ ...remision, diagnostico: e.target.value })}
                          placeholder="Se completa al digitar el CIE-10"
                        />
                      </div>
                      <div className="actions">
                        <button className="btn btn-primary" type="submit">
                          {editRemisionId ? 'Guardar cambios' : 'Guardar e imprimir referencia'}
                        </button>
                        {editRemisionId && (
                          <button type="button" className="btn btn-ghost" onClick={cancelarEdicionRemision}>
                            Cancelar
                          </button>
                        )}
                      </div>
                    </form>
                    </fieldset>
                    <div className="table-wrap" style={{ marginTop: 14 }}>
                      <table>
                        <thead>
                          <tr>
                            <th>Fecha</th>
                            <th>Especialidad</th>
                            <th>Urgencia</th>
                            <th>Motivo</th>
                            <th></th>
                            <th></th>
                          </tr>
                        </thead>
                        <tbody>
                          {gruposRemisionPorFecha(historia.remisiones).map((g) =>
                            g.items.map((r, i) => (
                              <tr key={r.id}>
                                {i === 0 && <td rowSpan={g.items.length}>{g.fecha || '—'}</td>}
                                <td>{r.especialidad_destino}</td>
                                <td>{r.urgencia}</td>
                                <td>{r.motivo}</td>
                                <td>
                                  {!hcReadOnly && (
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-sm"
                                      onClick={() => iniciarEdicionRemision(r)}
                                    >
                                      Editar
                                    </button>
                                  )}
                                </td>
                                {i === 0 && (
                                  <td rowSpan={g.items.length}>
                                    <button
                                      type="button"
                                      className="btn btn-primary btn-sm"
                                      onClick={() => {
                                        if (!exigirFirmaMedico('la referencia')) return;
                                        imprimir('remision', { fecha: g.fecha, items: g.items });
                                      }}
                                    >
                                      Imprimir
                                    </button>
                                  </td>
                                )}
                              </tr>
                            ))
                          )}
                          {!(historia.remisiones || []).length && (
                            <tr>
                              <td colSpan={6} className="muted">
                                Sin referencias
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {tab === 'contrareferencia' && (
                  <div>
                    <fieldset disabled={hcReadOnly} style={{ border: 'none', padding: 0, margin: 0 }}>
                    <form className="form-grid no-print" onSubmit={addContrareferencia}>
                      <div className="field">
                        <label>Fecha</label>
                        <input
                          type="date"
                          required
                          value={contrareferencia.fecha}
                          onChange={(e) => setContrareferencia({ ...contrareferencia, fecha: e.target.value })}
                        />
                      </div>
                      <div className="field">
                        <label>Referencia vinculada (opcional)</label>
                        <select
                          value={contrareferencia.referencia_id}
                          onChange={(e) =>
                            setContrareferencia({ ...contrareferencia, referencia_id: e.target.value })
                          }
                        >
                          <option value="">— Ninguna —</option>
                          {(historia.remisiones || []).map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.fecha} — {r.especialidad_destino}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="field full">
                        <label>Especialidad origen</label>
                        <select
                          required
                          value={contrareferencia.especialidad_origen}
                          onChange={(e) =>
                            setContrareferencia({ ...contrareferencia, especialidad_origen: e.target.value })
                          }
                        >
                          <option value="">— Seleccione —</option>
                          {[
                            ...(contrareferencia.especialidad_origen &&
                            !(catalogos?.especialidades || []).includes(contrareferencia.especialidad_origen)
                              ? [contrareferencia.especialidad_origen]
                              : []),
                            ...(catalogos?.especialidades || [])
                          ].map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>
                      <Cie10Field
                        value={contrareferencia.diagnostico_cie}
                        catalogo={catalogos?.cie10 || []}
                        onChange={(v, match) =>
                          setContrareferencia({
                            ...contrareferencia,
                            diagnostico_cie: v,
                            ...(match ? { diagnostico: match.nombre } : {})
                          })
                        }
                      />
                      <div className="field">
                        <label>Diagnóstico</label>
                        <input
                          value={contrareferencia.diagnostico}
                          onChange={(e) =>
                            setContrareferencia({ ...contrareferencia, diagnostico: e.target.value })
                          }
                          placeholder="Se completa al digitar el CIE-10"
                        />
                      </div>
                      <div className="field full">
                        <label>Tratamiento realizado</label>
                        <textarea
                          value={contrareferencia.tratamiento_realizado}
                          onChange={(e) =>
                            setContrareferencia({ ...contrareferencia, tratamiento_realizado: e.target.value })
                          }
                        />
                      </div>
                      <div className="field full">
                        <label>Recomendaciones</label>
                        <textarea
                          value={contrareferencia.recomendaciones}
                          onChange={(e) =>
                            setContrareferencia({ ...contrareferencia, recomendaciones: e.target.value })
                          }
                        />
                      </div>
                      <div className="actions">
                        <button className="btn btn-primary" type="submit">
                          Guardar e imprimir contra-referencia
                        </button>
                      </div>
                    </form>
                    </fieldset>
                    <div className="table-wrap" style={{ marginTop: 14 }}>
                      <table>
                        <thead>
                          <tr>
                            <th>Fecha</th>
                            <th>Especialidad origen</th>
                            <th></th>
                          </tr>
                        </thead>
                        <tbody>
                          {(historia.contrareferencias || []).map((c) => (
                            <tr key={c.id}>
                              <td>{c.fecha}</td>
                              <td>{c.especialidad_origen}</td>
                              <td>
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => {
                                    if (!exigirFirmaMedico('la contrarreferencia')) return;
                                    imprimir('contrareferencia', c);
                                  }}
                                >
                                  Imprimir
                                </button>
                              </td>
                            </tr>
                          ))}
                          {!(historia.contrareferencias || []).length && (
                            <tr>
                              <td colSpan={3} className="muted">
                                Sin contra-referencias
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
                      <Cie10Field
                        value={incap.diagnostico_cie}
                        catalogo={catalogos?.cie10 || []}
                        onChange={(v, match) =>
                          setIncap({
                            ...incap,
                            diagnostico_cie: v,
                            ...(match ? { diagnostico: match.nombre } : {})
                          })
                        }
                      />
                      <div className="field">
                        <label>Diagnóstico</label>
                        <input
                          value={incap.diagnostico}
                          onChange={(e) => setIncap({ ...incap, diagnostico: e.target.value })}
                          placeholder="Se completa al digitar el CIE-10"
                        />
                      </div>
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
            historia={{
              ...historia,
              periodontograma: periodonto,
              sesion_procedimientos: sesionItems
            }}
            form={form}
            dientes={dientes}
            dientesCatalogo={dientesCatalogo}
            firma={firmaEsp}
          />
        )}
        {printKind === 'formula' && historia && printPayload && (
          <PrintFormula
            config={config}
            historia={historia}
            formula={printPayload}
            firma={firmaEsp}
          />
        )}
        {printKind === 'incapacidad' && historia && printPayload && (
          <PrintIncapacidad config={config} historia={historia} incapacidad={printPayload} firma={firmaEsp} />
        )}
        {printKind === 'orden' && historia && printPayload && (
          <PrintOrden config={config} historia={historia} orden={printPayload} firma={firmaEsp} />
        )}
        {printKind === 'remision' && historia && printPayload && (
          <PrintRemision
            config={config}
            historia={historia}
            remision={printPayload}
            firma={firmaEsp}
          />
        )}
        {printKind === 'contrareferencia' && historia && printPayload && (
          <PrintContrareferencia
            config={config}
            historia={historia}
            contrareferencia={printPayload}
            firma={firmaEsp}
          />
        )}
        {printKind === 'cuenta_cobro' && printPayload && (
          <PrintCuentaCobro
            config={config}
            paciente={printPayload}
            factura={printPayload}
            items={printPayload.items}
            firma={firmaEsp}
            especialista={historia?.especialista_nombre}
            registro={historia?.especialista_registro}
            documento={historia?.especialista_documento}
          />
        )}
      </div>
    </div>
  );
}

function nombreArchivoFe(numFactura) {
  const numero = String(numFactura || '').replace(/\D/g, '');
  return `FE${numero}.json`;
}

function fechaDia(v) {
  if (v == null || v === '') return '';
  return String(v).slice(0, 10);
}

function gruposRemisionPorFecha(remisiones) {
  const order = [];
  const map = new Map();
  const sorted = [...(remisiones || [])].sort((a, b) => Number(b.id) - Number(a.id));
  for (const r of sorted) {
    const fecha = fechaDia(r.fecha);
    if (!map.has(fecha)) {
      map.set(fecha, []);
      order.push(fecha);
    }
    map.get(fecha).push(r);
  }
  return order.map((fecha) => ({
    fecha,
    items: map.get(fecha).slice().sort((a, b) => Number(a.id) - Number(b.id))
  }));
}

function parseFormulaMeds(raw) {
  try {
    const meds = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (Array.isArray(meds)) return meds;
    if (meds && typeof meds === 'object') return [meds];
    if (meds) return [{ nombre: String(meds) }];
    return [];
  } catch {
    return raw ? [{ nombre: String(raw) }] : [];
  }
}

function fechaFormula(f) {
  if (f?.fecha == null || f.fecha === '') return '';
  return String(f.fecha).slice(0, 10);
}

function gruposFormulaPorFecha(formulas) {
  const order = [];
  const map = new Map();
  for (const f of formulas || []) {
    const fecha = fechaFormula(f);
    if (!map.has(fecha)) {
      map.set(fecha, []);
      order.push(fecha);
    }
    map.get(fecha).push(f);
  }
  return order.map((fecha) => {
    const grupo = map.get(fecha);
    const medicamentos = grupo.flatMap((f) => parseFormulaMeds(f.medicamentos));
    const indicaciones = [];
    for (const f of grupo) {
      const texto = String(f.indicaciones || '').trim();
      if (texto && !indicaciones.includes(texto)) indicaciones.push(texto);
    }
    return {
      fecha,
      medicamentos,
      indicaciones: indicaciones.join('\n')
    };
  });
}

function FormulaList({ formulas, onPrint }) {
  const grupos = gruposFormulaPorFecha(formulas);
  return (
    <div style={{ marginTop: 12 }}>
      {grupos.map((g) => (
        <div key={g.fecha || 'sin-fecha'} style={{ marginBottom: 10, paddingBottom: 10, borderBottom: '1px solid var(--line)' }}>
          <strong>Fórmula {g.fecha || '—'}</strong>
          <ul>
            {g.medicamentos.map((m, i) => (
              <li key={i}>
                {m.codigo && <code>{m.codigo}</code>} {m.nombre}
                {m.presentacion && ` · ${m.presentacion}`}
                {m.dosis && ` — ${m.dosis}`}
                {m.cantidad && ` (x${m.cantidad})`}
              </li>
            ))}
          </ul>
          {g.indicaciones && <div style={{ whiteSpace: 'pre-wrap' }}>Indicaciones: {g.indicaciones}</div>}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onPrint?.({ fecha: g.fecha, medicamentos: g.medicamentos, indicaciones: g.indicaciones })}
          >
            Imprimir fórmula
          </button>
        </div>
      ))}
    </div>
  );
}
