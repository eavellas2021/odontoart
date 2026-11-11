import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import ComboBox from '../components/ComboBox';
import AgendaDayGrid from '../components/AgendaDayGrid';
import CitaTipoFields from '../components/CitaTipoFields';
import { fileToFirmaDataUrl } from '../utils/firma';
import {
  buildCitaReminderMessage,
  openWhatsAppReminder,
  normalizePhoneCO
} from '../utils/whatsapp';
import {
  buildHorasGrid,
  cruzaAlmuerzo,
  duracionPorTipo,
  encontrarSolape,
  horaFinDe,
  PROCEDIMIENTOS,
  resolveDuracion,
  SLOT_MINUTES,
  snapToGrid
} from '../agenda/timeGrid';

function reminderDefault(fecha) {
  if (!fecha) return '';
  const d = new Date(`${fecha}T12:00:00`);
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

function daysInMonth(anio, mes) {
  return new Date(anio, mes, 0).getDate();
}

function buildDefaultSlots(anio, mes) {
  const slots = [];
  const horas = buildHorasGrid();
  const total = daysInMonth(anio, mes);
  for (let d = 1; d <= total; d++) {
    const date = new Date(anio, mes - 1, d);
    const dow = date.getDay();
    if (dow === 0 || dow === 6) continue;
    const fecha = `${anio}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    for (const hora of horas) slots.push({ fecha, hora });
  }
  return slots;
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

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

export default function Agenda() {
  const now = new Date();
  const [especialistas, setEspecialistas] = useState([]);
  const [pacientes, setPacientes] = useState([]);
  const [agendas, setAgendas] = useState([]);
  const [citas, setCitas] = useState([]);
  const [detalle, setDetalle] = useState(null);
  const [citaSeleccionada, setCitaSeleccionada] = useState(null);
  const [reprogramando, setReprogramando] = useState(false);
  const [config, setConfig] = useState({});
  const [tab, setTab] = useState('ver');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const [filtroEsp, setFiltroEsp] = useState('');
  const [filtroFecha, setFiltroFecha] = useState(todayISO());

  const [espForm, setEspForm] = useState(emptyEspForm);
  const [editingEspId, setEditingEspId] = useState(null);
  const [especialistasTodos, setEspecialistasTodos] = useState([]);
  const [catalogos, setCatalogos] = useState(null);
  const [agendaForm, setAgendaForm] = useState({
    especialista_id: '',
    anio: now.getFullYear(),
    mes: now.getMonth() + 1
  });
  const [citaForm, setCitaForm] = useState({
    paciente_id: '',
    especialista_id: '',
    slot_id: '',
    fecha: '',
    hora: '',
    motivo: '',
    fecha_recordatorio: '',
    tipo_procedimiento: 'evaluacion',
    duracion_minutos: 10
  });

  async function refresh() {
    const [eAll, p, a, c, cfg, cat] = await Promise.all([
      api.get('/especialistas?todos=1'),
      api.get('/pacientes'),
      api.get('/agendas'),
      api.get('/citas'),
      api.get('/config'),
      api.get('/catalogos')
    ]);
    const lista = Array.isArray(eAll) ? eAll : [];
    setEspecialistasTodos(lista);
    setEspecialistas(lista.filter(esActivo));
    setPacientes(p);
    setAgendas(a);
    setCitas(c);
    setConfig(cfg);
    setCatalogos(cat);
  }

  useEffect(() => {
    refresh().catch((e) => setErr(e.message));
  }, []);

  const slotsDisponibles = useMemo(
    () => (detalle?.slots || []).filter((s) => s.disponible),
    [detalle]
  );

  const slotsOcupados = useMemo(
    () => (detalle?.slots || []).filter((s) => !s.disponible),
    [detalle]
  );

  /** Citas del especialista en el mes de la agenda abierta */
  const citasDeAgenda = useMemo(() => {
    if (!detalle) return [];
    const pref = `${detalle.anio}-${String(detalle.mes).padStart(2, '0')}`;
    return citas
      .filter(
        (c) =>
          String(c.especialista_id) === String(detalle.especialista_id) &&
          String(c.fecha).startsWith(pref)
      )
      .sort((a, b) => `${a.fecha}${a.hora}`.localeCompare(`${b.fecha}${b.hora}`));
  }, [citas, detalle]);

  const citasPorEspecialista = useMemo(() => {
    let list = [...citas];
    if (filtroEsp) list = list.filter((c) => String(c.especialista_id) === String(filtroEsp));
    if (filtroFecha) list = list.filter((c) => c.fecha === filtroFecha);
    return list.sort((a, b) => `${a.fecha}${a.hora}`.localeCompare(`${b.fecha}${b.hora}`));
  }, [citas, filtroEsp, filtroFecha]);

  const recordatoriosPendientes = useMemo(() => {
    const hoy = todayISO();
    return citas
      .filter(
        (c) =>
          ['programada', 'confirmada'].includes(c.estado) &&
          c.fecha_recordatorio &&
          !Number(c.recordatorio_enviado) &&
          String(c.fecha_recordatorio).slice(0, 10) <= hoy
      )
      .sort((a, b) =>
        `${a.fecha_recordatorio}${a.hora}`.localeCompare(`${b.fecha_recordatorio}${b.hora}`)
      );
  }, [citas]);

  const recordatoriosPorFecha = useMemo(() => {
    const groups = new Map();
    for (const c of citas) {
      if (!c.fecha_recordatorio) continue;
      if (!['programada', 'confirmada'].includes(c.estado)) continue;
      if (Number(c.recordatorio_enviado)) continue;
      const key = String(c.fecha_recordatorio).slice(0, 10);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(c);
    }
    return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [citas]);

  const agendasFiltradas = useMemo(() => {
    if (!filtroEsp) return agendas;
    return agendas.filter((a) => String(a.especialista_id) === String(filtroEsp));
  }, [agendas, filtroEsp]);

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
      await refresh();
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
    setTab('esp');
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
      await refresh();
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
      await refresh();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function activarEspecialista(x) {
    setErr('');
    try {
      await api.post(`/especialistas/${x.id}/activar`);
      setMsg('Especialista reactivado');
      await refresh();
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
      await refresh();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function quitarFirmaEspecialista(id) {
    if (!window.confirm('¿Quitar la firma digital de este odontólogo?')) return;
    try {
      await api.put(`/especialistas/${id}/firma`, { firma_digital: null });
      setMsg('Firma eliminada');
      await refresh();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function abrirAgenda(e) {
    e.preventDefault();
    setErr('');
    try {
      const slots = buildDefaultSlots(Number(agendaForm.anio), Number(agendaForm.mes));
      const created = await api.post('/agendas', { ...agendaForm, slots });
      setDetalle(created);
      setFiltroEsp(String(created.especialista_id));
      setMsg(`Agenda abierta con ${slots.length} franjas (lun–vie)`);
      await refresh();
      await verAgenda(created.id);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function verAgenda(id) {
    setErr('');
    setCitaSeleccionada(null);
    setReprogramando(false);
    const d = await api.get(`/agendas/${id}`);
    setDetalle(d);
    setFiltroEsp(String(d.especialista_id));
    setCitaForm((f) => ({
      ...f,
      especialista_id: String(d.especialista_id),
      slot_id: '',
      fecha: '',
      hora: '',
      paciente_id: '',
      motivo: ''
    }));
    setTab('detalle');
    setMsg(
      `Agenda de ${d.especialista_nombre} — ${String(d.mes).padStart(2, '0')}/${d.anio}. Elija una cita o franja.`
    );
  }

  function pickSlot(slot) {
    const hora = snapToGrid(slot.hora);
    const duracion = duracionPorTipo(citaForm.tipo_procedimiento, citaForm.duracion_minutos);
    const especialistaId = detalle?.especialista_id || citaForm.especialista_id;
    const errorHueco = validarHueco({
      fecha: slot.fecha,
      hora,
      duracionMinutos: duracion,
      especialistaId,
      excludeId: reprogramando ? citaSeleccionada?.id : null
    });
    if (errorHueco) {
      setErr(errorHueco);
      return;
    }
    setErr('');
    if (reprogramando && citaSeleccionada?.tipo === 'cita') {
      setCitaForm((f) => ({
        ...f,
        slot_id: String(slot.id),
        fecha: slot.fecha,
        hora,
        fecha_recordatorio: reminderDefault(slot.fecha)
      }));
      setMsg(
        `Nueva fecha/hora para reprogramar: ${slot.fecha} · ${hora}–${horaFinDe({ hora, duracion_minutos: duracion, tipo_procedimiento: citaForm.tipo_procedimiento })}. Confirme abajo.`
      );
      return;
    }
    setReprogramando(false);
    setCitaSeleccionada({
      tipo: 'franja',
      fecha: slot.fecha,
      hora,
      slot_id: slot.id,
      disponible: !!slot.disponible
    });
    setCitaForm((f) => ({
      ...f,
      slot_id: String(slot.id),
      fecha: slot.fecha,
      hora,
      fecha_recordatorio: f.fecha_recordatorio || reminderDefault(slot.fecha),
      especialista_id: String(detalle?.especialista_id || f.especialista_id)
    }));
    setMsg(`Franja elegida: ${slot.fecha} · ${hora} (${duracion} min, hasta ${horaFinDe({ hora, duracion_minutos: duracion, tipo_procedimiento: citaForm.tipo_procedimiento })})`);
  }

  function validarHueco({ fecha, hora, duracionMinutos, excludeId, especialistaId }) {
    const h = snapToGrid(hora);
    if (cruzaAlmuerzo(h, duracionMinutos)) {
      return 'La cita cruzaría el almuerzo (12:00–14:00). Ajuste hora o duración.';
    }
    const choque = encontrarSolape(citas, {
      fecha,
      hora: h,
      duracionMinutos,
      especialistaId,
      excludeId
    });
    if (choque) {
      return `No se puede agendar: se encimaría con ${choque.paciente_nombre || 'otra cita'} (${choque.hora}–${horaFinDe(choque)}).`;
    }
    return null;
  }

  function slotIdPara(fecha, hora) {
    const h = snapToGrid(hora);
    const s = (detalle?.slots || []).find(
      (x) => String(x.fecha).slice(0, 10) === String(fecha).slice(0, 10) && String(x.hora).slice(0, 5) === h
    );
    return s?.id ? String(s.id) : '';
  }

  function pickCita(cita) {
    setReprogramando(false);
    setCitaSeleccionada({
      tipo: 'cita',
      fecha: cita.fecha,
      hora: cita.hora,
      paciente_nombre: cita.paciente_nombre,
      motivo: cita.motivo,
      estado: cita.estado,
      id: cita.id,
      telefono_movil: cita.telefono_movil,
      paciente_id: cita.paciente_id,
      especialista_id: cita.especialista_id
    });
    setCitaForm((f) => ({
      ...f,
      fecha: '',
      hora: '',
      slot_id: '',
      motivo: cita.motivo || '',
      tipo_procedimiento: cita.tipo_procedimiento || 'evaluacion',
      duracion_minutos: resolveDuracion(cita)
    }));
    setFiltroFecha(String(cita.fecha).slice(0, 10));
    setMsg(`Cita elegida: ${cita.fecha} · ${cita.hora}–${horaFinDe(cita)} — ${cita.paciente_nombre}`);
  }

  function reprogramarCita(cita) {
    if (['cancelada', 'cumplida'].includes(cita.estado)) {
      setErr('No se puede reprogramar una cita cancelada o cumplida');
      return;
    }
    setErr('');
    setCitaSeleccionada({
      tipo: 'cita',
      fecha: cita.fecha,
      hora: cita.hora,
      paciente_nombre: cita.paciente_nombre,
      motivo: cita.motivo,
      estado: cita.estado,
      id: cita.id,
      telefono_movil: cita.telefono_movil,
      paciente_id: cita.paciente_id,
      especialista_id: cita.especialista_id
    });
    setCitaForm((f) => ({
      ...f,
      fecha: '',
      hora: '',
      slot_id: '',
      motivo: cita.motivo || '',
      tipo_procedimiento: cita.tipo_procedimiento || 'evaluacion',
      duracion_minutos: resolveDuracion(cita)
    }));
    setReprogramando(true);
    setMsg(
      `Reprogramar cita del ${cita.fecha} · ${cita.hora}. Elija una franja libre de ${SLOT_MINUTES} min.`
    );
  }

  function iniciarReprogramacion() {
    if (!citaSeleccionada || citaSeleccionada.tipo !== 'cita') return;
    reprogramarCita(citaSeleccionada);
  }

  async function confirmarReprogramacion() {
    if (!citaSeleccionada?.id || !citaForm.fecha || !citaForm.hora) {
      setErr('Elija la nueva franja (fecha y hora)');
      return;
    }
    const hora = snapToGrid(citaForm.hora);
    const duracion = duracionPorTipo(citaForm.tipo_procedimiento, citaForm.duracion_minutos);
    const errorHueco = validarHueco({
      fecha: citaForm.fecha,
      hora,
      duracionMinutos: duracion,
      excludeId: citaSeleccionada.id,
      especialistaId: citaSeleccionada.especialista_id || detalle?.especialista_id
    });
    if (errorHueco) {
      setErr(errorHueco);
      return;
    }
    setErr('');
    try {
      await api.put(`/citas/${citaSeleccionada.id}`, {
        fecha: citaForm.fecha,
        hora,
        slot_id: citaForm.slot_id ? Number(citaForm.slot_id) : null,
        motivo: citaForm.motivo || citaSeleccionada.motivo,
        tipo_procedimiento: citaForm.tipo_procedimiento,
        duracion_minutos: duracion
      });
      setMsg(
        `Cita reprogramada: ${citaSeleccionada.fecha} ${citaSeleccionada.hora} → ${citaForm.fecha} ${hora}–${horaFinDe({ hora, duracion_minutos: duracion, tipo_procedimiento: citaForm.tipo_procedimiento })}`
      );
      setReprogramando(false);
      setCitaSeleccionada(null);
      const agendaId = detalle?.id;
      await refresh();
      if (agendaId) await verAgenda(agendaId);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function cancelarCita(citaId) {
    const id = citaId || citaSeleccionada?.id;
    if (!id) return;
    if (!window.confirm('¿Cancelar esta cita? Se liberará el horario en la agenda.')) return;
    setErr('');
    try {
      await api.post(`/citas/${id}/cancelar`, {});
      setMsg('Cita cancelada');
      setReprogramando(false);
      setCitaSeleccionada(null);
      const agendaId = detalle?.id;
      await refresh();
      if (agendaId) await verAgenda(agendaId);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function agendar(e) {
    e.preventDefault();
    setErr('');
    if (reprogramando) {
      await confirmarReprogramacion();
      return;
    }
    if (!citaForm.fecha || !citaForm.hora) {
      setErr('Seleccione una franja (fecha y hora) en la agenda');
      return;
    }
    const hora = snapToGrid(citaForm.hora);
    const duracion = duracionPorTipo(citaForm.tipo_procedimiento, citaForm.duracion_minutos);
    const errorHueco = validarHueco({
      fecha: citaForm.fecha,
      hora,
      duracionMinutos: duracion,
      especialistaId: citaForm.especialista_id
    });
    if (errorHueco) {
      setErr(errorHueco);
      return;
    }
    try {
      await api.post('/citas', {
        ...citaForm,
        hora,
        duracion_minutos: duracion,
        paciente_id: Number(citaForm.paciente_id),
        especialista_id: Number(citaForm.especialista_id),
        slot_id: citaForm.slot_id ? Number(citaForm.slot_id) : null
      });
      setMsg(`Cita agendada: ${citaForm.fecha} · ${hora}–${horaFinDe({ hora, duracion_minutos: duracion, tipo_procedimiento: citaForm.tipo_procedimiento })}`);
      const agendaId = detalle?.id;
      setCitaForm({
        paciente_id: '',
        especialista_id: citaForm.especialista_id,
        slot_id: '',
        fecha: '',
        hora: '',
        motivo: '',
        fecha_recordatorio: '',
        tipo_procedimiento: 'evaluacion',
        duracion_minutos: 10
      });
      setCitaSeleccionada(null);
      await refresh();
      if (agendaId) await verAgenda(agendaId);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function enviarWhatsApp(cita) {
    setErr('');
    try {
      const message = buildCitaReminderMessage({
        pacienteNombre: cita.paciente_nombre,
        fecha: cita.fecha,
        hora: cita.hora,
        horaFin: horaFinDe(cita),
        especialistaNombre: cita.especialista_nombre,
        motivo: cita.motivo,
        prestadorNombre: config.prestador_nombre || 'IPS OdontoArt'
      });
      openWhatsAppReminder(cita.telefono_movil, message);
      if (cita.id) {
        await api.patch(`/citas/${cita.id}/recordatorio`, { enviado: true });
        await refresh();
      }
      setMsg(`WhatsApp abierto para ${cita.paciente_nombre}`);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function moverCita(cita, horaDestino) {
    const hora = snapToGrid(horaDestino);
    if (hora === snapToGrid(cita.hora)) return;
    const duracion = resolveDuracion(cita);
    const fecha = String(cita.fecha).slice(0, 10);
    const errorHueco = validarHueco({
      fecha,
      hora,
      duracionMinutos: duracion,
      excludeId: cita.id,
      especialistaId: cita.especialista_id
    });
    if (errorHueco) {
      setErr(errorHueco);
      return;
    }
    setErr('');
    try {
      const sid = slotIdPara(fecha, hora);
      await api.put(`/citas/${cita.id}`, {
        fecha,
        hora,
        slot_id: sid ? Number(sid) : null,
        tipo_procedimiento: cita.tipo_procedimiento || 'evaluacion',
        duracion_minutos: duracion
      });
      setMsg(`Cita movida a ${hora}–${horaFinDe({ hora, duracion_minutos: duracion, tipo_procedimiento: cita.tipo_procedimiento })} (cuadrícula de ${SLOT_MINUTES} min)`);
      const agendaId = detalle?.id;
      await refresh();
      if (agendaId) await verAgenda(agendaId);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  function onPickHoraGrid(hora, cita) {
    if (cita) {
      pickCita(cita);
      return;
    }
    const h = snapToGrid(hora);
    const fecha = filtroFecha || todayISO();
    const sid = slotIdPara(fecha, h);
    if (sid) {
      const slot = (detalle?.slots || []).find((s) => String(s.id) === String(sid));
      if (slot) {
        pickSlot(slot);
        return;
      }
    }
    setCitaForm((f) => ({
      ...f,
      fecha,
      hora: h,
      slot_id: sid,
      fecha_recordatorio: f.fecha_recordatorio || reminderDefault(fecha),
      especialista_id: String(filtroEsp || f.especialista_id)
    }));
    setMsg(`Bloque ${fecha} · ${h} (fin estimado ${horaFinDe({ hora: h, duracion_minutos: duracionPorTipo(citaForm.tipo_procedimiento, citaForm.duracion_minutos), tipo_procedimiento: citaForm.tipo_procedimiento })})`);
  }

  const espNombre = especialistas.find((x) => String(x.id) === String(filtroEsp));

  return (
    <div>
      <div className="page-head no-print">
        <div>
          <h1>Agenda y citas</h1>
          <p>Cuadrícula de {SLOT_MINUTES} min · evaluaciones (1 bloque) a cirugías (6 bloques)</p>
        </div>
        <div className="actions">
          <div className="field" style={{ margin: 0, minWidth: 220 }}>
            <label>Especialista</label>
            <ComboBox value={filtroEsp} onChange={(e) => setFiltroEsp(e.target.value)}>
              <option value="">Todos</option>
              {especialistas.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nombres} {x.apellidos}
                </option>
              ))}
            </ComboBox>
          </div>
        </div>
      </div>

      {err && <div className="alert no-print">{err}</div>}
      {msg && <div className="alert alert-ok no-print">{msg}</div>}

      <div className="tabs no-print">
        <button className={`tab ${tab === 'ver' ? 'active' : ''}`} onClick={() => setTab('ver')}>
          Ver agenda
        </button>
        <button
          className={`tab ${tab === 'detalle' ? 'active' : ''}`}
          onClick={() => setTab('detalle')}
          disabled={!detalle}
        >
          Detalle agenda
        </button>
        <button className={`tab ${tab === 'recordatorios' ? 'active' : ''}`} onClick={() => setTab('recordatorios')}>
          Recordatorios WhatsApp
        </button>
        <button className={`tab ${tab === 'abrir' ? 'active' : ''}`} onClick={() => setTab('abrir')}>
          Abrir agenda
        </button>
        <button className={`tab ${tab === 'agendar' ? 'active' : ''}`} onClick={() => setTab('agendar')}>
          Agendar cita
        </button>
        <button className={`tab ${tab === 'lista' ? 'active' : ''}`} onClick={() => setTab('lista')}>
          Todas las citas
        </button>
        <button className={`tab ${tab === 'esp' ? 'active' : ''}`} onClick={() => setTab('esp')}>
          Especialistas
        </button>
      </div>

      {tab === 'detalle' && detalle && (
        <div>
          <div className="card" style={{ marginBottom: '1rem' }}>
            <div className="page-head" style={{ marginBottom: 0 }}>
              <div>
                <h3>
                  {detalle.especialista_nombre} — {String(detalle.mes).padStart(2, '0')}/{detalle.anio}
                </h3>
                <p style={{ margin: 0, color: 'var(--ink-soft)' }}>
                  {detalle.especialidad} · Elija una cita agendada o una franja libre
                </p>
              </div>
            </div>

            {(citaSeleccionada || (citaForm.fecha && citaForm.hora)) && (
              <div className="cita-elegida">
                <strong>
                  {reprogramando ? 'Reprogramando cita' : 'Selección actual'}
                </strong>
                <div className="cita-elegida-hora">
                  {citaSeleccionada?.tipo === 'cita' && !reprogramando
                    ? `${citaSeleccionada.fecha} · ${citaSeleccionada.hora}`
                    : reprogramando && citaForm.fecha && citaForm.hora
                      ? `${citaSeleccionada.fecha} ${citaSeleccionada.hora} → ${citaForm.fecha} ${citaForm.hora}`
                      : `${citaSeleccionada?.fecha || citaForm.fecha} · ${citaSeleccionada?.hora || citaForm.hora}`}
                </div>
                {citaSeleccionada?.tipo === 'cita' && (
                  <div style={{ marginTop: 6 }}>
                    Paciente: <strong>{citaSeleccionada.paciente_nombre}</strong>
                    {citaSeleccionada.motivo ? ` — ${citaSeleccionada.motivo}` : ''}
                    {citaSeleccionada.estado ? (
                      <>
                        {' '}
                        <span className="badge">{citaSeleccionada.estado}</span>
                      </>
                    ) : null}
                  </div>
                )}
                {citaSeleccionada?.tipo === 'franja' && !reprogramando && (
                  <div style={{ marginTop: 6, color: 'var(--ink-soft)' }}>
                    Franja libre lista para agendar (complete el formulario abajo)
                  </div>
                )}
                {reprogramando && (
                  <div style={{ marginTop: 6, color: 'var(--ink-soft)' }}>
                    Elija una franja libre a la derecha y pulse Confirmar reprogramación
                  </div>
                )}
                <div className="actions" style={{ marginTop: 10 }}>
                  {citaSeleccionada?.tipo === 'cita' &&
                    !['cancelada', 'cumplida'].includes(citaSeleccionada.estado) && (
                      <>
                        {!reprogramando ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={iniciarReprogramacion}
                          >
                            Reprogramar
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={!citaForm.fecha || !citaForm.hora}
                              onClick={confirmarReprogramacion}
                            >
                              Confirmar reprogramación
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => {
                                setReprogramando(false);
                                setCitaForm((f) => ({
                                  ...f,
                                  fecha: '',
                                  hora: '',
                                  slot_id: ''
                                }));
                                setMsg('Reprogramación cancelada');
                              }}
                            >
                              Cancelar reprogramación
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => cancelarCita(citaSeleccionada.id)}
                        >
                          Cancelar cita
                        </button>
                      </>
                    )}
                  {citaSeleccionada?.tipo === 'cita' &&
                    normalizePhoneCO(citaSeleccionada.telefono_movil) && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() =>
                          enviarWhatsApp({
                            ...citaSeleccionada,
                            especialista_nombre: detalle.especialista_nombre
                          })
                        }
                      >
                        Recordatorio WhatsApp
                      </button>
                    )}
                </div>
              </div>
            )}
          </div>

          <div className="card" style={{ marginBottom: '1rem' }}>
            <div className="page-head" style={{ marginBottom: 8 }}>
              <div>
                <h3>Calendario del día</h3>
                <p style={{ margin: 0, color: 'var(--ink-soft)' }}>
                  Arrastre las tarjetas; una cirugía de 60 min ocupa 6 bloques consecutivos
                </p>
              </div>
              <div className="field" style={{ margin: 0 }}>
                <label>Día</label>
                <input
                  type="date"
                  value={filtroFecha}
                  onChange={(e) => setFiltroFecha(e.target.value)}
                />
              </div>
            </div>
            <AgendaDayGrid
              fecha={filtroFecha}
              citas={citasDeAgenda.filter((c) => String(c.fecha).slice(0, 10) === filtroFecha)}
              horaSeleccionada={citaForm.hora}
              citaSeleccionadaId={citaSeleccionada?.tipo === 'cita' ? citaSeleccionada.id : null}
              onPickHora={onPickHoraGrid}
              onMoveCita={moverCita}
              allowDrag
            />
          </div>

          <div className="grid-2">
            <div className="card">
              <h3>Citas agendadas ({citasDeAgenda.length})</h3>
              <p style={{ color: 'var(--ink-soft)', fontSize: '0.9rem' }}>
                Seleccione una cita para reprogramar o cancelar
              </p>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Hora</th>
                      <th>Paciente</th>
                      <th>Tipo</th>
                      <th>Motivo</th>
                      <th>Estado</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {citasDeAgenda.map((c) => {
                      const activa =
                        citaSeleccionada?.tipo === 'cita' &&
                        citaSeleccionada.id === c.id;
                      const editable = !['cancelada', 'cumplida'].includes(c.estado);
                      return (
                        <tr
                          key={c.id}
                          className={activa ? 'row-selected' : ''}
                          style={{ cursor: 'pointer' }}
                          onClick={() => pickCita(c)}
                        >
                          <td>
                            <strong>{c.fecha}</strong>
                          </td>
                          <td>
                            <strong>{c.hora}–{horaFinDe(c)}</strong>
                            <br />
                            <small>{resolveDuracion(c)} min</small>
                          </td>
                          <td>{c.paciente_nombre}</td>
                          <td>{(PROCEDIMIENTOS[c.tipo_procedimiento] || PROCEDIMIENTOS.evaluacion).label}</td>
                          <td>{c.motivo}</td>
                          <td>
                            <span
                              className="badge"
                              style={
                                c.estado === 'cancelada'
                                  ? { background: '#f8d4cb', color: '#8a3a28' }
                                  : undefined
                              }
                            >
                              {c.estado}
                            </span>
                          </td>
                          <td onClick={(e) => e.stopPropagation()}>
                            {editable && (
                              <div className="actions">
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => reprogramarCita(c)}
                                >
                                  Reprogramar
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  onClick={() => cancelarCita(c.id)}
                                >
                                  Cancelar
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {!citasDeAgenda.length && (
                      <tr>
                        <td colSpan={7} style={{ color: 'var(--ink-soft)' }}>
                          Aún no hay citas en esta agenda
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {slotsOcupados.length > 0 && !citasDeAgenda.length && (
                <p style={{ color: 'var(--ink-soft)', fontSize: '0.85rem' }}>
                  Hay {slotsOcupados.length} franjas marcadas como no disponibles.
                </p>
              )}
            </div>

            <div className="card">
              <h3>
                {reprogramando
                  ? `Elija nueva franja (${slotsDisponibles.length} libres)`
                  : `Franjas libres (${slotsDisponibles.length})`}
              </h3>
              <p style={{ color: 'var(--ink-soft)', fontSize: '0.9rem' }}>
                {reprogramando
                  ? 'Seleccione fecha y hora nueva para la cita'
                  : 'Al elegir una franja se cargan fecha y hora para agendar'}
              </p>
              <div className="list-pick" style={{ maxHeight: 360 }}>
                {slotsDisponibles.slice(0, 120).map((s) => {
                  const activa =
                    String(citaForm.slot_id) === String(s.id) ||
                    (citaSeleccionada?.tipo === 'franja' &&
                      String(citaSeleccionada.slot_id) === String(s.id));
                  return (
                    <button
                      key={s.id}
                      type="button"
                      className={activa ? 'active' : ''}
                      onClick={() => pickSlot(s)}
                    >
                      <strong>{s.fecha}</strong> · {s.hora}
                    </button>
                  );
                })}
                {!slotsDisponibles.length && (
                  <p style={{ color: 'var(--ink-soft)' }}>No quedan franjas libres</p>
                )}
              </div>

              {reprogramando && citaForm.fecha && citaForm.hora && (
                <div style={{ marginTop: 16, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
                  <p>
                    Nueva cita: <strong>{citaForm.fecha} · {citaForm.hora}</strong>
                  </p>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={confirmarReprogramacion}
                  >
                    Confirmar reprogramación
                  </button>
                </div>
              )}

              {!reprogramando && citaForm.fecha && citaForm.hora && citaSeleccionada?.tipo === 'franja' && (
                <form onSubmit={agendar} style={{ marginTop: 16, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
                  <h3 style={{ fontSize: '1rem' }}>
                    Agendar en {citaForm.fecha} · {citaForm.hora}
                  </h3>
                  <div className="form-grid" style={{ marginTop: 8 }}>
                    <div className="field full">
                      <label>Paciente</label>
                      <ComboBox
                        required
                        value={citaForm.paciente_id}
                        onChange={(e) => setCitaForm({ ...citaForm, paciente_id: e.target.value })}
                      >
                        <option value="">—</option>
                        {pacientes.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.numero_identificacion} — {p.nombres} {p.apellidos}
                          </option>
                        ))}
                      </ComboBox>
                    </div>
                    <div className="field full">
                      <label>Motivo</label>
                      <textarea
                        required
                        value={citaForm.motivo}
                        onChange={(e) => setCitaForm({ ...citaForm, motivo: e.target.value })}
                      />
                    </div>
                    <CitaTipoFields
                      showHora={false}
                      value={citaForm}
                      onChange={setCitaForm}
                    />
                    <div className="field">
                      <label>Recordar al paciente el</label>
                      <input
                        type="date"
                        value={citaForm.fecha_recordatorio || ''}
                        max={citaForm.fecha || undefined}
                        onChange={(e) =>
                          setCitaForm({ ...citaForm, fecha_recordatorio: e.target.value })
                        }
                      />
                    </div>
                  </div>
                  <button className="btn btn-primary" type="submit" style={{ marginTop: 8 }}>
                    Confirmar cita {citaForm.fecha} {citaForm.hora}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'detalle' && !detalle && (
        <div className="card">
          <p style={{ color: 'var(--ink-soft)' }}>
            Seleccione <strong>Ver</strong> en una agenda existente para ver sus citas y franjas.
          </p>
        </div>
      )}

      {tab === 'ver' && (
        <div>
          <div className="card" style={{ marginBottom: '1rem' }}>
            <div className="page-head" style={{ marginBottom: 8 }}>
              <div>
                <h3>
                  Agenda del día
                  {espNombre
                    ? ` — ${espNombre.nombres} ${espNombre.apellidos}`
                    : ' — todos los especialistas'}
                </h3>
                <p style={{ margin: 0, color: 'var(--ink-soft)' }}>
                  Verde: evaluación 10 min · Azul: tratamiento 30–40 min · Rojo: cirugía 60 min · Gris: emergencia/colchón
                </p>
              </div>
              <div className="field" style={{ margin: 0 }}>
                <label>Fecha</label>
                <input
                  type="date"
                  value={filtroFecha}
                  onChange={(e) => setFiltroFecha(e.target.value)}
                />
              </div>
            </div>
            <AgendaDayGrid
              fecha={filtroFecha}
              citas={citasPorEspecialista}
              horaSeleccionada={citaForm.hora}
              citaSeleccionadaId={citaSeleccionada?.tipo === 'cita' ? citaSeleccionada.id : null}
              onPickHora={onPickHoraGrid}
              onMoveCita={filtroEsp ? moverCita : undefined}
              allowDrag={!!filtroEsp}
            />
            {!filtroEsp && (
              <p style={{ color: 'var(--ink-soft)', fontSize: '0.85rem' }}>
                Seleccione un especialista arriba para arrastrar citas sin mezclar agendas.
              </p>
            )}
          </div>

          <div className="grid-2">
          <div className="card">
            <h3>Listado del día</h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Hora</th>
                    <th>Paciente</th>
                    {!filtroEsp && <th>Especialista</th>}
                    <th>Tipo</th>
                    <th>Motivo</th>
                    <th>Estado</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {citasPorEspecialista.map((c) => (
                    <tr key={c.id}>
                      <td>{c.hora}–{horaFinDe(c)}</td>
                      <td>
                        {c.paciente_nombre}
                        <br />
                        <small>{c.numero_identificacion}</small>
                      </td>
                      {!filtroEsp && <td>{c.especialista_nombre}</td>}
                      <td>{(PROCEDIMIENTOS[c.tipo_procedimiento] || PROCEDIMIENTOS.evaluacion).label}</td>
                      <td>{c.motivo}</td>
                      <td>
                        <span className="badge">{c.estado}</span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={!normalizePhoneCO(c.telefono_movil)}
                          title={
                            normalizePhoneCO(c.telefono_movil)
                              ? 'Enviar recordatorio por WhatsApp'
                              : 'Sin teléfono válido'
                          }
                          onClick={() => enviarWhatsApp(c)}
                        >
                          WhatsApp
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!citasPorEspecialista.length && (
                    <tr>
                      <td colSpan={filtroEsp ? 6 : 7} style={{ color: 'var(--ink-soft)' }}>
                        No hay citas para este filtro
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <h3>Agendas del especialista</h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Especialista</th>
                    <th>Periodo</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {agendasFiltradas.map((a) => (
                    <tr key={a.id}>
                      <td>
                        {a.especialista_nombre}
                        <br />
                        <small>{a.especialidad}</small>
                      </td>
                      <td>
                        {String(a.mes).padStart(2, '0')}/{a.anio}
                      </td>
                      <td>
                        <button className="btn btn-primary btn-sm" onClick={() => verAgenda(a.id)}>
                          Ver
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!agendasFiltradas.length && (
                    <tr>
                      <td colSpan={3} style={{ color: 'var(--ink-soft)' }}>
                        Sin agendas abiertas
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        </div>
      )}

      {tab === 'recordatorios' && (
        <div className="card">
          <h3>Recordatorios pendientes por fecha</h3>
          <p style={{ color: 'var(--ink-soft)' }}>
            Citas cuya fecha de recordatorio ya llegó o es hoy, aún no enviadas.
          </p>
          {recordatoriosPorFecha.map(([fechaRec, rows]) => (
            <div key={fechaRec} style={{ marginTop: 16 }}>
              <h4 style={{ margin: '0 0 8px' }}>Recordar el {fechaRec}</h4>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Cita</th>
                      <th>Hora</th>
                      <th>Paciente</th>
                      <th>Teléfono</th>
                      <th>Especialista</th>
                      <th>Motivo</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((c) => (
                      <tr key={c.id}>
                        <td>{c.fecha}</td>
                        <td>{c.hora}</td>
                        <td>{c.paciente_nombre}</td>
                        <td>{c.telefono_movil || '—'}</td>
                        <td>{c.especialista_nombre}</td>
                        <td>{c.motivo}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={!normalizePhoneCO(c.telefono_movil)}
                            onClick={() => enviarWhatsApp(c)}
                          >
                            Abrir WhatsApp
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
          {!recordatoriosPendientes.length && !recordatoriosPorFecha.length && (
            <p style={{ color: 'var(--ink-soft)' }}>No hay recordatorios pendientes.</p>
          )}
        </div>
      )}

      {tab === 'abrir' && (
        <div className="grid-2">
          <form className="card" onSubmit={abrirAgenda}>
            <h3>Abrir agenda del mes</h3>
            <div className="form-grid" style={{ marginTop: 12 }}>
              <div className="field full">
                <label>Especialista</label>
                <ComboBox
                  required
                  value={agendaForm.especialista_id}
                  onChange={(e) => setAgendaForm({ ...agendaForm, especialista_id: e.target.value })}
                >
                  <option value="">—</option>
                  {especialistas.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.nombres} {x.apellidos} — {x.especialidad}
                    </option>
                  ))}
                </ComboBox>
              </div>
              <div className="field">
                <label>Año</label>
                <input
                  type="number"
                  value={agendaForm.anio}
                  onChange={(e) => setAgendaForm({ ...agendaForm, anio: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label>Mes</label>
                <input
                  type="number"
                  min="1"
                  max="12"
                  value={agendaForm.mes}
                  onChange={(e) => setAgendaForm({ ...agendaForm, mes: Number(e.target.value) })}
                />
              </div>
            </div>
            <p style={{ color: 'var(--ink-soft)', fontSize: '0.9rem' }}>
              Se generan bloques de {SLOT_MINUTES} minutos de lunes a viernes (8:00–12:00 y 14:00–18:00).
            </p>
            <button className="btn btn-primary" type="submit">
              Abrir agenda
            </button>
          </form>

          <div className="card">
            <h3>Agendas existentes</h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Especialista</th>
                    <th>Periodo</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {agendas.map((a) => (
                    <tr key={a.id}>
                      <td>
                        {a.especialista_nombre}
                        <br />
                        <small>{a.especialidad}</small>
                      </td>
                      <td>
                        {String(a.mes).padStart(2, '0')}/{a.anio}
                      </td>
                      <td>
                        <button className="btn btn-primary btn-sm" onClick={() => verAgenda(a.id)}>
                          Ver
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'agendar' && (
        <div className="grid-2">
          <form className="card" onSubmit={agendar}>
            <h3>Agendar cita odontológica</h3>
            <div className="form-grid" style={{ marginTop: 12 }}>
              <div className="field full">
                <label>Paciente</label>
                <ComboBox
                  required
                  value={citaForm.paciente_id}
                  onChange={(e) => setCitaForm({ ...citaForm, paciente_id: e.target.value })}
                >
                  <option value="">—</option>
                  {pacientes.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.numero_identificacion} — {p.nombres} {p.apellidos}
                    </option>
                  ))}
                </ComboBox>
              </div>
              <div className="field full">
                <label>Especialista</label>
                <ComboBox
                  required
                  value={citaForm.especialista_id}
                  onChange={(e) => setCitaForm({ ...citaForm, especialista_id: e.target.value })}
                >
                  <option value="">—</option>
                  {especialistas.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.nombres} {x.apellidos}
                    </option>
                  ))}
                </ComboBox>
              </div>
              <div className="field">
                <label>Fecha</label>
                <input
                  type="date"
                  required
                  value={citaForm.fecha}
                  onChange={(e) =>
                    setCitaForm({
                      ...citaForm,
                      fecha: e.target.value,
                      fecha_recordatorio: reminderDefault(e.target.value)
                    })
                  }
                />
              </div>
              <CitaTipoFields value={citaForm} onChange={setCitaForm} />
              <div className="field">
                <label>Recordar al paciente el</label>
                <input
                  type="date"
                  value={citaForm.fecha_recordatorio || ''}
                  max={citaForm.fecha || undefined}
                  onChange={(e) =>
                    setCitaForm({ ...citaForm, fecha_recordatorio: e.target.value })
                  }
                />
              </div>
              <div className="field full">
                <label>Motivo de la consulta</label>
                <textarea
                  required
                  value={citaForm.motivo}
                  onChange={(e) => setCitaForm({ ...citaForm, motivo: e.target.value })}
                />
              </div>
            </div>
            <button className="btn btn-primary" type="submit">
              Agendar
            </button>
          </form>

          <div className="card">
            <h3>Franjas disponibles {detalle ? `(${detalle.especialista_nombre})` : ''}</h3>
            {!detalle && (
              <p style={{ color: 'var(--ink-soft)' }}>
                Seleccione una agenda en Abrir agenda o Ver agenda.
              </p>
            )}
            <div className="list-pick" style={{ maxHeight: 420 }}>
              {slotsDisponibles.slice(0, 80).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={citaForm.slot_id === String(s.id) ? 'active' : ''}
                  onClick={() => pickSlot(s)}
                >
                  {s.fecha} · {s.hora}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'lista' && (
        <div className="card table-wrap">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Hora</th>
                <th>Tipo</th>
                <th>Paciente</th>
                <th>Especialista</th>
                <th>Motivo</th>
                <th>Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {citas
                .filter((c) => !filtroEsp || String(c.especialista_id) === String(filtroEsp))
                .map((c) => (
                  <tr key={c.id}>
                    <td>{c.fecha}</td>
                    <td>{c.hora}–{horaFinDe(c)}</td>
                    <td>{(PROCEDIMIENTOS[c.tipo_procedimiento] || PROCEDIMIENTOS.evaluacion).label}</td>
                    <td>{c.paciente_nombre}</td>
                    <td>{c.especialista_nombre}</td>
                    <td>{c.motivo}</td>
                    <td>
                      <span className="badge">{c.estado}</span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={!normalizePhoneCO(c.telefono_movil)}
                        onClick={() => enviarWhatsApp(c)}
                      >
                        WhatsApp
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'esp' && (
        <div style={{ display: 'grid', gap: '1rem', maxWidth: 960 }}>
          <div className="card">
            <h3>Especialistas y firma digital</h3>
            <p className="muted" style={{ margin: '0.4rem 0 1rem' }}>
              Edite datos, inactive a quien ya no atiende y cargue la firma para el consentimiento informado.
            </p>
            <div className="table-wrap">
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
                  {especialistasTodos.map((x) => (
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
                  {!especialistasTodos.length && (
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
      )}
    </div>
  );
}
