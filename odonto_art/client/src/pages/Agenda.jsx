import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import ComboBox from '../components/ComboBox';
import PacienteEnlaceMenu from '../components/PacienteEnlaceMenu';
import AlertaContagio from '../components/AlertaContagio';
import { alertaDesdeHistorias } from '../data/anamnesisContagio';
import {
  buildSlotsFromPlantilla,
  haySolapeEnSlots,
  PLANTILLAS_AGENDA,
  TIPOS_ATENCION,
  tiposAtencionConConfig,
  ESTADOS_CITA,
  ESTADOS_CITA_ORDEN,
  tipoAtencionStyle,
  estadoCitaStyle,
  slotDisplay,
  calcHoraFin,
  tipoAtencionByCodigo,
  slotsOverlap,
  horaToMinutes,
  minutesToHora
} from '../data/agenda';
import {
  buildCitaReminderMessage,
  openWhatsAppReminder,
  normalizePhoneCO
} from '../utils/whatsapp';

function reminderDefault(fecha) {
  if (!fecha) return '';
  const d = new Date(`${fecha}T12:00:00`);
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

function AgendaLeyenda({ tipos = TIPOS_ATENCION }) {
  return (
    <div className="agenda-leyenda">
      {tipos.map((t) => (
        <span key={t.codigo} className="agenda-leyenda-item">
          <span
            className="agenda-leyenda-swatch"
            style={{ background: t.color, borderColor: t.border }}
          />
          {t.nombre} ({t.duracion_min} min)
        </span>
      ))}
    </div>
  );
}

function BadgeEstado({ estado }) {
  const st = estadoCitaStyle(estado);
  const label = ESTADOS_CITA[estado]?.label || estado;
  return (
    <span className="badge-estado-cita" style={st}>
      {label}
    </span>
  );
}

function applyTipoAtencion(form, codigo, tipos = TIPOS_ATENCION) {
  const tipo = tipos.find((t) => t.codigo === tipoAtencionByCodigo(codigo).codigo) || tipos[0];
  return { ...form, tipo_atencion: tipo.codigo, duracion_min: tipo.duracion_min };
}

/** Campos comunes al agendar: tipo, duración y recordatorio WhatsApp */
function CitaFormCampos({ citaForm, setCitaForm, showFechaHora = false, tipos = TIPOS_ATENCION }) {
  const tipo = tipoAtencionByCodigo(citaForm.tipo_atencion);
  return (
    <>
      <div className="field full">
        <label>Tipo de atención</label>
        <ComboBox
          required
          value={citaForm.tipo_atencion}
          onChange={(e) => setCitaForm((f) => applyTipoAtencion(f, e.target.value, tipos))}
        >
          {tipos.map((t) => (
            <option key={t.codigo} value={t.codigo}>
              {t.nombre} — {t.duracion_min} min
            </option>
          ))}
        </ComboBox>
      </div>
      <div className="field">
        <label>Duración estimada</label>
        <input readOnly value={`${citaForm.duracion_min || tipo.duracion_min} minutos`} />
      </div>
      {showFechaHora && (
        <>
          <div className="field">
            <label>Fecha cita</label>
            <input
              type="date"
              required
              value={citaForm.fecha}
              onChange={(e) => {
                const fecha = e.target.value;
                setCitaForm((f) => ({
                  ...f,
                  fecha,
                  fecha_recordatorio: f.fecha_recordatorio || reminderDefault(fecha)
                }));
              }}
            />
          </div>
          <div className="field">
            <label>Hora cita</label>
            <input
              type="time"
              required
              value={citaForm.hora}
              onChange={(e) => setCitaForm({ ...citaForm, hora: e.target.value })}
            />
          </div>
        </>
      )}
      <div className="field full">
        <label>Fecha recordatorio WhatsApp</label>
        <input
          type="date"
          required
          value={citaForm.fecha_recordatorio}
          onChange={(e) => setCitaForm({ ...citaForm, fecha_recordatorio: e.target.value })}
        />
        <small className="muted" style={{ display: 'block', marginTop: 4 }}>
          Día en que se enviará el recordatorio al paciente por WhatsApp (sugerido: un día antes de la cita)
        </small>
      </div>
    </>
  );
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function pacienteFueAtendido(cita) {
  return ['completada', 'cumplida', 'en_consultorio'].includes(cita?.estado);
}

function horasLibresDelDia(citasDia, paso) {
  const step = Math.max(10, Number(paso) || 30);
  const ventanas = [
    [8 * 60, 12 * 60],
    [14 * 60, 18 * 60]
  ];
  const ocupados = (citasDia || [])
    .filter((c) => c.estado !== 'cancelada')
    .map((c) => {
      const ini = horaToMinutes(String(c.hora).slice(0, 5));
      const dur = Number(c.duracion_min) > 0 ? Number(c.duracion_min) : 30;
      return [ini, ini + dur];
    })
    .sort((a, b) => a[0] - b[0]);
  const starts = [];
  for (const [w0, w1] of ventanas) {
    let cursor = w0;
    for (const [a, b] of ocupados) {
      if (b <= w0 || a >= w1) continue;
      const ini = Math.max(a, w0);
      if (cursor < ini) {
        for (let t = cursor; t + step <= ini; t += step) starts.push(minutesToHora(t));
      }
      cursor = Math.max(cursor, Math.min(b, w1));
    }
    if (cursor < w1) {
      for (let t = cursor; t + step <= w1; t += step) starts.push(minutesToHora(t));
    }
  }
  return starts;
}

function esActivo(esp) {
  return Number(esp?.activo) === 1;
}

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
  const [alertaContagio, setAlertaContagio] = useState(null);

  const [filtroEsp, setFiltroEsp] = useState('');
  const [filtroEspecialidad, setFiltroEspecialidad] = useState('');
  const [filtroModoFecha, setFiltroModoFecha] = useState('dia');
  const [filtroFecha, setFiltroFecha] = useState(todayISO());
  const [filtroDesde, setFiltroDesde] = useState(todayISO());
  const [filtroHasta, setFiltroHasta] = useState(todayISO());
  const [vistaVer, setVistaVer] = useState('citas');
  const [franjasCita, setFranjasCita] = useState([]);

  const [catalogos, setCatalogos] = useState(null);
  const [agendaForm, setAgendaForm] = useState({
    especialista_id: '',
    anio: now.getFullYear(),
    mes: now.getMonth() + 1,
    plantilla: 'mixta'
  });
  const [slotForm, setSlotForm] = useState({
    fecha: '',
    hora: '',
    tipo_atencion: 'valoracion',
    duracion_min: 30
  });
  const [citaForm, setCitaForm] = useState({
    paciente_id: '',
    especialista_id: '',
    slot_id: '',
    fecha: '',
    hora: '',
    motivo: '',
    tipo_atencion: 'valoracion',
    duracion_min: 30,
    fecha_recordatorio: ''
  });

  async function loadCitas() {
    const params = new URLSearchParams();
    if (filtroEsp) params.set('especialista_id', filtroEsp);
    if (filtroEspecialidad) params.set('especialidad', filtroEspecialidad);
    if (filtroModoFecha === 'dia' && filtroFecha) params.set('fecha', filtroFecha);
    if (filtroModoFecha === 'rango') {
      if (filtroDesde) params.set('desde', filtroDesde);
      if (filtroHasta) params.set('hasta', filtroHasta);
    }
    const q = params.toString();
    return api.get(`/citas${q ? `?${q}` : ''}`);
  }

  async function loadAgendas() {
    const params = new URLSearchParams();
    if (filtroEsp) params.set('especialista_id', filtroEsp);
    if (filtroEspecialidad) params.set('especialidad', filtroEspecialidad);
    const q = params.toString();
    return api.get(`/agendas${q ? `?${q}` : ''}`);
  }

  async function refresh() {
    const [eAll, p, a, c, cfg, cat] = await Promise.all([
      api.get('/especialistas?todos=1'),
      api.get('/pacientes'),
      loadAgendas(),
      loadCitas(),
      api.get('/config'),
      api.get('/catalogos')
    ]);
    const lista = Array.isArray(eAll) ? eAll : [];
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

  useEffect(() => {
    loadCitas()
      .then(setCitas)
      .catch((e) => setErr(e.message));
  }, [filtroEsp, filtroEspecialidad, filtroModoFecha, filtroFecha, filtroDesde, filtroHasta]);

  useEffect(() => {
    loadAgendas()
      .then(setAgendas)
      .catch((e) => setErr(e.message));
  }, [filtroEsp, filtroEspecialidad]);

  const slotsDisponibles = useMemo(() => {
    const libres = (detalle?.slots || []).filter((s) => s.disponible);
    if (!detalle) return libres;
    const delEsp = citas.filter(
      (c) => String(c.especialista_id) === String(detalle.especialista_id) && c.estado !== 'cancelada'
    );
    return libres.filter((s) => {
      const finS = s.hora_fin || calcHoraFin(s.hora, s.duracion_min || 30);
      return !delEsp.some((c) => {
        if (String(c.fecha).slice(0, 10) !== String(s.fecha).slice(0, 10)) return false;
        const finC = calcHoraFin(c.hora, Number(c.duracion_min) > 0 ? c.duracion_min : 30);
        return slotsOverlap(s.hora, finS, c.hora, finC);
      });
    });
  }, [detalle, citas]);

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
    return [...citas].sort((a, b) => `${a.fecha}${a.hora}`.localeCompare(`${b.fecha}${b.hora}`));
  }, [citas]);

  const recordatoriosPendientes = useMemo(() => {
    const hoy = todayISO();
    return citas
      .filter(
        (c) =>
          ['programada', 'confirmada', 'reprogramada'].includes(c.estado) &&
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
      if (!['programada', 'confirmada', 'reprogramada'].includes(c.estado)) continue;
      if (Number(c.recordatorio_enviado)) continue;
      const key = String(c.fecha_recordatorio).slice(0, 10);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(c);
    }
    return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [citas]);

  const agendasFiltradas = useMemo(() => {
    let list = agendas;
    if (filtroEsp) list = list.filter((a) => String(a.especialista_id) === String(filtroEsp));
    if (filtroEspecialidad) list = list.filter((a) => a.especialidad === filtroEspecialidad);
    return list;
  }, [agendas, filtroEsp, filtroEspecialidad]);

  const citasAgrupadasPorFecha = useMemo(() => {
    const groups = new Map();
    for (const c of citasPorEspecialista) {
      if (!groups.has(c.fecha)) groups.set(c.fecha, []);
      groups.get(c.fecha).push(c);
    }
    return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [citasPorEspecialista]);

  async function abrirAgenda(e) {
    e.preventDefault();
    setErr('');
    try {
      const slots = buildSlotsFromPlantilla(
        Number(agendaForm.anio),
        Number(agendaForm.mes),
        agendaForm.plantilla,
        config
      );
      if (agendaForm.plantilla !== 'manual' && haySolapeEnSlots(slots)) {
        setErr(
          'La plantilla generó franjas que se solapan con los tiempos actuales. Revise los minutos en Configuración.'
        );
        return;
      }
      const created = await api.post('/agendas', { ...agendaForm, slots });
      setDetalle(created);
      setFiltroEsp(String(created.especialista_id));
      const plantillaNombre =
        PLANTILLAS_AGENDA.find((p) => p.codigo === agendaForm.plantilla)?.nombre || 'personalizada';
      setMsg(
        slots.length
          ? `Agenda abierta (${plantillaNombre}) con ${slots.length} franjas`
          : 'Agenda vacía creada — agregue franjas en Detalle agenda'
      );
      await refresh();
      await verAgenda(created.id);
    } catch (ex) {
      setErr(ex.message);
    }
  }

  async function agregarFranja(e) {
    e.preventDefault();
    if (!detalle?.id) return;
    setErr('');
    try {
      const tipo = tipoAtencionByCodigo(slotForm.tipo_atencion);
      const payload = {
        ...slotForm,
        duracion_min: Number(slotForm.duracion_min) || tipo.duracion_min
      };
      await api.post(`/agendas/${detalle.id}/slots`, { slots: [payload] });
      setMsg(`Franja agregada: ${slotDisplay({ ...payload, hora_fin: calcHoraFin(payload.hora, payload.duracion_min) })}`);
      setSlotForm((f) => ({ ...f, hora: '' }));
      await verAgenda(detalle.id);
      await refresh();
    } catch (ex) {
      setErr(ex.message);
    }
  }

  function onTipoAtencionChange(codigo) {
    setSlotForm((f) => applyTipoAtencion(f, codigo, tiposAtencion));
  }

  async function gestionarReprogramar(cita) {
    setErr('');
    const [anio, mes] = String(cita.fecha).split('-').map(Number);
    const agenda = agendas.find(
      (a) =>
        String(a.especialista_id) === String(cita.especialista_id) &&
        Number(a.anio) === anio &&
        Number(a.mes) === mes
    );
    if (!agenda) {
      setErr('No hay agenda abierta para ese mes. Abra la agenda del especialista en «Abrir agenda».');
      setTab('abrir');
      return;
    }
    await verAgenda(agenda.id);
    reprogramarCita(cita);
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
    if (reprogramando && citaSeleccionada?.tipo === 'cita') {
      setCitaForm((f) => ({
        ...f,
        slot_id: String(slot.id),
        fecha: slot.fecha,
        hora: slot.hora,
        ...applyTipoAtencion(f, slot.tipo_atencion || f.tipo_atencion || 'valoracion', tiposAtencion),
        fecha_recordatorio: f.fecha_recordatorio || reminderDefault(slot.fecha)
      }));
      setMsg(
        `Nueva fecha/hora para reprogramar: ${slot.fecha} · ${slot.hora}. Confirme abajo.`
      );
      return;
    }
    setReprogramando(false);
    setCitaSeleccionada({
      tipo: 'franja',
      fecha: slot.fecha,
      hora: slot.hora,
      slot_id: slot.id,
      disponible: !!slot.disponible
    });
    setCitaForm((f) => ({
      ...f,
      slot_id: String(slot.id),
      fecha: slot.fecha,
      hora: slot.hora,
      ...applyTipoAtencion(f, slot.tipo_atencion || 'valoracion', tiposAtencion),
      fecha_recordatorio: f.fecha_recordatorio || reminderDefault(slot.fecha),
      especialista_id: String(detalle?.especialista_id || f.especialista_id)
    }));
    setMsg(`Franja elegida: ${slotDisplay(slot)}`);
  }

  function elegirFranjaCita(slot) {
    const fecha = String(slot.fecha || citaForm.fecha).slice(0, 10);
    const hora = String(slot.hora).slice(0, 5);
    setCitaForm((f) => ({
      ...f,
      slot_id: slot.libre ? '' : String(slot.id),
      fecha,
      hora,
      ...(slot.libre
        ? {}
        : applyTipoAtencion(f, slot.tipo_atencion || f.tipo_atencion || 'valoracion', tiposAtencion)),
      fecha_recordatorio: f.fecha_recordatorio || reminderDefault(fecha)
    }));
    setMsg(`Franja elegida: ${fecha} · ${hora}`);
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
      ...applyTipoAtencion(f, cita.tipo_atencion || 'valoracion', tiposAtencion),
      fecha_recordatorio: cita.fecha_recordatorio || reminderDefault(cita.fecha)
    }));
    setFiltroFecha(cita.fecha);
    setMsg(`Cita elegida: ${cita.fecha} · ${cita.hora} — ${cita.paciente_nombre}`);
    if (cita.paciente_id) {
      api
        .get(`/historias?paciente_id=${cita.paciente_id}`)
        .then((rows) => {
          const alerta = alertaDesdeHistorias(rows);
          if (alerta.riesgo) {
            setAlertaContagio({
              ...alerta,
              pacienteNombre: cita.paciente_nombre
            });
          }
        })
        .catch(() => {});
    }
  }

  function reprogramarCita(cita) {
    if (['cancelada', 'completada', 'cumplida'].includes(cita.estado)) {
      setErr('No se puede reprogramar una cita cancelada o completada');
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
      ...applyTipoAtencion(f, cita.tipo_atencion || 'valoracion', tiposAtencion),
      fecha_recordatorio: cita.fecha_recordatorio || reminderDefault(cita.fecha)
    }));
    setReprogramando(true);
    setMsg(
      `Reprogramar cita del ${cita.fecha} · ${cita.hora}. Elija una franja libre.`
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
    if (!citaForm.fecha_recordatorio) {
      setErr('Indique la fecha de recordatorio por WhatsApp');
      return;
    }
    setErr('');
    try {
      await api.put(`/citas/${citaSeleccionada.id}`, {
        fecha: citaForm.fecha,
        hora: citaForm.hora,
        slot_id: citaForm.slot_id ? Number(citaForm.slot_id) : null,
        motivo: citaForm.motivo || citaSeleccionada.motivo,
        tipo_atencion: citaForm.tipo_atencion,
        duracion_min: citaForm.duracion_min,
        fecha_recordatorio: citaForm.fecha_recordatorio
      });
      setMsg(
        `Cita reprogramada: ${citaSeleccionada.fecha} ${citaSeleccionada.hora} → ${citaForm.fecha} ${citaForm.hora}`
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

  function elegirHoraLibre(especialistaId, hora) {
    setErr('');
    setReprogramando(false);
    setCitaSeleccionada(null);
    setCitaForm((f) => ({
      ...f,
      especialista_id: especialistaId,
      fecha: filtroFecha,
      hora,
      slot_id: '',
      fecha_recordatorio: f.fecha_recordatorio || reminderDefault(filtroFecha)
    }));
    setTab('agendar');
    setMsg(`Horario libre: ${filtroFecha} · ${hora}. Complete el paciente y el motivo.`);
  }

  async function eliminarCita(cita) {
    if (!cita?.id) return;
    if (pacienteFueAtendido(cita)) {
      setErr('No se puede eliminar una cita de un paciente que ya fue atendido');
      return;
    }
    if (!window.confirm('¿Eliminar esta cita? El horario quedará libre para agendar otra.')) return;
    setErr('');
    try {
      await api.delete(`/citas/${cita.id}`);
      setMsg('Cita eliminada. El horario quedó libre.');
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
    if (!id) return false;
    if (!window.confirm('¿Cancelar esta cita? Se liberará el horario en la agenda.')) return false;
    setErr('');
    try {
      await api.post(`/citas/${id}/cancelar`, {});
      setMsg('Cita cancelada');
      setReprogramando(false);
      setCitaSeleccionada(null);
      const agendaId = detalle?.id;
      await refresh();
      if (agendaId) await verAgenda(agendaId);
      return true;
    } catch (ex) {
      setErr(ex.message);
      return false;
    }
  }

  async function marcarEstadoCita(cita, estado) {
    if (!cita?.id || !estado || estado === cita.estado) return;
    if (estado === 'cancelada') {
      if (!window.confirm('¿Cancelar esta cita? Se liberará el horario en la agenda.')) {
        setCitas((rows) => [...rows]);
        return;
      }
    }
    const etiqueta = ESTADOS_CITA[estado]?.label || estado;
    setErr('');
    try {
      if (estado === 'cancelada') {
        await api.post(`/citas/${cita.id}/cancelar`, {});
      } else {
        await api.patch(`/citas/${cita.id}/estado`, { estado });
      }
      setMsg(`Cita marcada: ${etiqueta}`);
      await refresh();
      if (detalle?.id) {
        const d = await api.get(`/agendas/${detalle.id}`);
        setDetalle(d);
      }
    } catch (ex) {
      setErr(ex.message);
      setCitas((rows) => [...rows]);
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
    if (!citaForm.fecha_recordatorio) {
      setErr('Indique la fecha de recordatorio por WhatsApp');
      return;
    }
    try {
      await api.post('/citas', {
        ...citaForm,
        paciente_id: Number(citaForm.paciente_id),
        especialista_id: Number(citaForm.especialista_id),
        slot_id: citaForm.slot_id ? Number(citaForm.slot_id) : null,
        tipo_atencion: citaForm.tipo_atencion,
        duracion_min: Number(citaForm.duracion_min),
        fecha_recordatorio: citaForm.fecha_recordatorio
      });
      setMsg(
        `Cita agendada: ${citaForm.fecha} · ${citaForm.hora} (${tipoAtencionByCodigo(citaForm.tipo_atencion).nombre})`
      );
      const agendaId = detalle?.id;
      setCitaForm({
        paciente_id: '',
        especialista_id: citaForm.especialista_id,
        slot_id: '',
        fecha: '',
        hora: '',
        motivo: '',
        tipo_atencion: 'valoracion',
        duracion_min: 30,
        fecha_recordatorio: ''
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

  const espNombre = especialistas.find((x) => String(x.id) === String(filtroEsp));
  const espCita = especialistas.find((x) => String(x.id) === String(citaForm.especialista_id));

  const tiposAtencion = useMemo(() => tiposAtencionConConfig(config), [config]);

  const horasLibresFecha = useMemo(() => {
    if (filtroModoFecha !== 'dia' || !filtroFecha || !filtroEsp) return [];
    const paso = Math.min(...tiposAtencion.map((t) => Number(t.duracion_min) || 30));
    return horasLibresDelDia(citasPorEspecialista, paso);
  }, [filtroModoFecha, filtroFecha, filtroEsp, tiposAtencion, citasPorEspecialista]);

  useEffect(() => {
    const esp = citaForm.especialista_id;
    const fecha = citaForm.fecha;
    if (tab !== 'agendar' || !esp || !fecha) {
      setFranjasCita([]);
      return;
    }
    const [anio, mes] = fecha.split('-');
    let vivo = true;
    (async () => {
      const [lista, citasDia] = await Promise.all([
        api.get(`/agendas?especialista_id=${esp}&anio=${Number(anio)}&mes=${Number(mes)}`),
        api.get(`/citas?especialista_id=${esp}&fecha=${fecha}`)
      ]);
      const ocupadas = (Array.isArray(citasDia) ? citasDia : []).filter((c) => c.estado !== 'cancelada');
      const agenda = Array.isArray(lista) ? lista[0] : null;
      let libres = [];
      if (agenda?.id) {
        const det = await api.get(`/agendas/${agenda.id}/disponibles`);
        const delDia = (Array.isArray(det) ? det : []).filter(
          (s) => String(s.fecha).slice(0, 10) === fecha
        );
        libres = delDia.filter((s) => {
          const finS = s.hora_fin || calcHoraFin(s.hora, s.duracion_min || 30);
          return !ocupadas.some((c) => {
            const finC = calcHoraFin(c.hora, Number(c.duracion_min) > 0 ? c.duracion_min : 30);
            return slotsOverlap(String(s.hora).slice(0, 5), finS, String(c.hora).slice(0, 5), finC);
          });
        });
      }
      if (!libres.length) {
        const duraciones = tiposAtencion.map((t) => Number(t.duracion_min) || 30);
        const paso = duraciones.length ? Math.min(...duraciones) : 30;
        libres = horasLibresDelDia(ocupadas, paso).map((hora) => ({
          id: `libre-${hora}`,
          fecha,
          hora,
          hora_fin: calcHoraFin(hora, paso),
          duracion_min: paso,
          tipo_atencion: citaForm.tipo_atencion || 'valoracion',
          libre: true
        }));
      }
      if (vivo) setFranjasCita(libres);
    })().catch((e) => {
      if (vivo) setErr(e.message);
    });
    return () => {
      vivo = false;
    };
  }, [tab, citaForm.especialista_id, citaForm.fecha, citaForm.tipo_atencion, tiposAtencion]);

  return (
    <div>
      <AlertaContagio alerta={alertaContagio} onCerrar={() => setAlertaContagio(null)} />
      <div className="page-head no-print">
        <div>
          <h1>Agenda y citas</h1>
          <p>Vista por especialista, agendamiento y recordatorios por WhatsApp</p>
        </div>
        <div className="actions" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div className="field" style={{ margin: 0, minWidth: 200 }}>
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
          <div className="field" style={{ margin: 0, minWidth: 200 }}>
            <label>Especialidad</label>
            <ComboBox value={filtroEspecialidad} onChange={(e) => setFiltroEspecialidad(e.target.value)}>
              <option value="">Todas</option>
              {(catalogos?.especialidades || []).map((esp) => (
                <option key={esp} value={esp}>
                  {esp}
                </option>
              ))}
            </ComboBox>
          </div>
          <div className="field" style={{ margin: 0, minWidth: 160 }}>
            <label>Consulta por fecha</label>
            <ComboBox value={filtroModoFecha} onChange={(e) => setFiltroModoFecha(e.target.value)}>
              <option value="dia">Fecha específica</option>
              <option value="rango">Rango de fechas</option>
              <option value="todas">Todas las fechas</option>
            </ComboBox>
          </div>
          {filtroModoFecha === 'dia' && (
            <div className="field" style={{ margin: 0 }}>
              <label>Fecha</label>
              <input type="date" value={filtroFecha} onChange={(e) => setFiltroFecha(e.target.value)} />
            </div>
          )}
          {filtroModoFecha === 'rango' && (
            <>
              <div className="field" style={{ margin: 0 }}>
                <label>Desde</label>
                <input type="date" value={filtroDesde} onChange={(e) => setFiltroDesde(e.target.value)} />
              </div>
              <div className="field" style={{ margin: 0 }}>
                <label>Hasta</label>
                <input type="date" value={filtroHasta} onChange={(e) => setFiltroHasta(e.target.value)} />
              </div>
            </>
          )}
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
                <AgendaLeyenda tipos={tiposAtencion} />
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
                    Paciente:{' '}
                    <PacienteEnlaceMenu
                      pacienteId={citaSeleccionada.paciente_id}
                      nombre={citaSeleccionada.paciente_nombre}
                    />
                    {citaSeleccionada.motivo ? ` — ${citaSeleccionada.motivo}` : ''}
                    {citaSeleccionada.estado ? (
                      <>
                        {' '}
                        <BadgeEstado estado={citaSeleccionada.estado} />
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
                    !['cancelada', 'completada', 'cumplida'].includes(citaSeleccionada.estado) && (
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
                        {!pacienteFueAtendido(citaSeleccionada) && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => eliminarCita(citaSeleccionada)}
                          >
                            Eliminar cita
                          </button>
                        )}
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
                      <th>Hora / tipo</th>
                      <th>Paciente</th>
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
                      const editable = !['cancelada', 'completada', 'cumplida'].includes(c.estado);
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
                            <strong>{c.hora}</strong>
                            {c.duracion_min ? (
                              <div className="muted" style={{ fontSize: '0.78rem' }}>
                                {c.hora}–{calcHoraFin(c.hora, c.duracion_min)}
                                {c.tipo_atencion ? ` · ${tipoAtencionByCodigo(c.tipo_atencion).nombre}` : ''}
                              </div>
                            ) : null}
                          </td>
                          <td onClick={(e) => e.stopPropagation()}>
                            <PacienteEnlaceMenu
                              pacienteId={c.paciente_id}
                              nombre={c.paciente_nombre}
                            />
                          </td>
                          <td>{c.motivo}</td>
                          <td>
                            <BadgeEstado estado={c.estado} />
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
                                {!pacienteFueAtendido(c) && (
                                  <button
                                    type="button"
                                    className="btn btn-danger btn-sm"
                                    onClick={() => eliminarCita(c)}
                                  >
                                    Eliminar
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {!citasDeAgenda.length && (
                      <tr>
                        <td colSpan={6} style={{ color: 'var(--ink-soft)' }}>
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
              <div className="agenda-franjas-grid">
                {slotsDisponibles.slice(0, 120).map((s) => {
                  const activa =
                    String(citaForm.slot_id) === String(s.id) ||
                    (citaSeleccionada?.tipo === 'franja' &&
                      String(citaSeleccionada.slot_id) === String(s.id));
                  const st = tipoAtencionStyle(s.tipo_atencion);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      className={`agenda-franja-chip ${activa ? 'active' : ''}`}
                      style={st}
                      onClick={() => pickSlot(s)}
                      title={slotDisplay(s)}
                    >
                      <strong>{s.fecha}</strong>
                      <span>{slotDisplay(s)}</span>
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
                    {' '}
                    ({tipoAtencionByCodigo(citaForm.tipo_atencion).nombre})
                  </p>
                  <div className="form-grid" style={{ marginTop: 8 }}>
                    <CitaFormCampos citaForm={citaForm} setCitaForm={setCitaForm} tipos={tiposAtencion} />
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={confirmarReprogramacion}
                    style={{ marginTop: 8 }}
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
                    <CitaFormCampos citaForm={citaForm} setCitaForm={setCitaForm} tipos={tiposAtencion} />
                  </div>
                  <button className="btn btn-primary" type="submit" style={{ marginTop: 8 }}>
                    Confirmar cita {citaForm.fecha} {citaForm.hora}
                  </button>
                </form>
              )}
            </div>
          </div>

          <div className="card" style={{ marginTop: '1rem' }}>
            <h3>Agregar franja irregular</h3>
            <p style={{ color: 'var(--ink-soft)', fontSize: '0.9rem' }}>
              Defina fecha, hora de inicio, tipo de atención y duración en minutos.
            </p>
            <form onSubmit={agregarFranja} className="form-grid" style={{ marginTop: 12 }}>
              <div className="field">
                <label>Fecha</label>
                <input
                  type="date"
                  required
                  value={slotForm.fecha}
                  onChange={(e) => setSlotForm({ ...slotForm, fecha: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Hora inicio</label>
                <input
                  type="time"
                  required
                  value={slotForm.hora}
                  onChange={(e) => setSlotForm({ ...slotForm, hora: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Tipo de atención</label>
                <ComboBox
                  value={slotForm.tipo_atencion}
                  onChange={(e) => onTipoAtencionChange(e.target.value)}
                >
                  {tiposAtencion.map((t) => (
                    <option key={t.codigo} value={t.codigo}>
                      {t.nombre} ({t.duracion_min} min)
                    </option>
                  ))}
                </ComboBox>
              </div>
              <div className="field">
                <label>Duración (min)</label>
                <input
                  type="number"
                  min="5"
                  step="5"
                  required
                  value={slotForm.duracion_min}
                  onChange={(e) =>
                    setSlotForm({ ...slotForm, duracion_min: Number(e.target.value) })
                  }
                />
              </div>
              <div className="field" style={{ alignSelf: 'end' }}>
                <button type="submit" className="btn btn-primary">
                  Agregar franja
                </button>
              </div>
            </form>
            {slotsOcupados.length > 0 && (
              <div style={{ marginTop: '1rem' }}>
                <h4 style={{ fontSize: '0.95rem' }}>Franjas ocupadas ({slotsOcupados.length})</h4>
                <div className="agenda-franjas-grid">
                  {slotsOcupados.slice(0, 40).map((s) => (
                    <span
                      key={s.id}
                      className="agenda-franja-chip"
                      style={{ ...tipoAtencionStyle(s.tipo_atencion), opacity: 0.75, cursor: 'default' }}
                    >
                      {s.fecha} · {slotDisplay(s)}
                    </span>
                  ))}
                </div>
              </div>
            )}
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
          <div className="tabs no-print">
            <button
              type="button"
              className={`tab ${vistaVer === 'citas' ? 'active' : ''}`}
              onClick={() => setVistaVer('citas')}
            >
              Citas
            </button>
            <button
              type="button"
              className={`tab ${vistaVer === 'dia' ? 'active' : ''}`}
              onClick={() => setVistaVer('dia')}
            >
              Vista por día
            </button>
          </div>
          {vistaVer === 'citas' && (
        <div className="grid-2">
          <div className="card">
            <div className="page-head" style={{ marginBottom: 8 }}>
              <div>
                <h3>
                  Agenda
                  {espNombre
                    ? ` — ${espNombre.nombres} ${espNombre.apellidos}`
                    : ' — todos los especialistas'}
                </h3>
                <p style={{ margin: 0, color: 'var(--ink-soft)' }}>
                  Marque si el paciente asiste, no asiste o cancela. Use Mover para cambiar fecha u hora.
                </p>
                <AgendaLeyenda tipos={tiposAtencion} />
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Hora</th>
                    <th>Paciente</th>
                    {!filtroEsp && <th>Especialista</th>}
                    <th>Motivo</th>
                    <th>Estado</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {citasPorEspecialista.map((c) => (
                    <tr key={c.id}>
                      <td>
                        {c.hora}
                        {c.tipo_atencion ? (
                          <div className="muted" style={{ fontSize: '0.78rem' }}>
                            {tipoAtencionByCodigo(c.tipo_atencion).nombre}
                            {c.duracion_min ? ` · ${c.duracion_min} min` : ''}
                          </div>
                        ) : null}
                      </td>
                      <td>
                        <span
                          className="paciente-estado"
                          style={{
                            color: estadoCitaStyle(c.estado).color,
                            background: estadoCitaStyle(c.estado).background
                          }}
                        >
                          <PacienteEnlaceMenu
                            pacienteId={c.paciente_id}
                            nombre={c.paciente_nombre}
                          />
                        </span>
                        <br />
                        <small>{c.numero_identificacion}</small>
                      </td>
                      {!filtroEsp && <td>{c.especialista_nombre}</td>}
                      <td>{c.motivo}</td>
                      <td>
                        <select
                          className="agenda-estado-select"
                          aria-label="Marcar estado de la cita"
                          value={ESTADOS_CITA[c.estado] ? c.estado : 'programada'}
                          style={{
                            color: estadoCitaStyle(c.estado).color,
                            background: estadoCitaStyle(c.estado).background,
                            fontWeight: 700
                          }}
                          onChange={(e) => marcarEstadoCita(c, e.target.value)}
                        >
                          {ESTADOS_CITA_ORDEN.map((codigo) => (
                            <option key={codigo} value={codigo}>
                              {ESTADOS_CITA[codigo].label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <div className="actions">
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
                          {!['cancelada', 'completada', 'cumplida'].includes(c.estado) && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => gestionarReprogramar(c)}
                            >
                              Mover
                            </button>
                          )}
                          {!pacienteFueAtendido(c) && (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => eliminarCita(c)}
                            >
                              Eliminar
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!citasPorEspecialista.length && (
                    <tr>
                      <td colSpan={filtroEsp ? 5 : 6} style={{ color: 'var(--ink-soft)' }}>
                        No hay citas para este filtro
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <h3>Agendas{filtroEspecialidad ? ` — ${filtroEspecialidad}` : ''}</h3>
            {filtroModoFecha === 'dia' ? (
              <div style={{ margin: '0.75rem 0 1rem' }}>
                <h4 style={{ margin: '0 0 0.35rem' }}>
                  Horas libres{espNombre ? ` · ${espNombre.nombres} ${espNombre.apellidos}` : ''} · {filtroFecha}
                </h4>
                <p className="muted" style={{ margin: '0 0 0.6rem', fontSize: '0.88rem' }}>
                  Elija una hora para agendar. No se ofrece un horario que caiga dentro de una cita ya puesta.
                </p>
                {!filtroEsp && (
                  <p className="muted">Seleccione un especialista para ver las horas libres.</p>
                )}
                {filtroEsp && !horasLibresFecha.length && (
                  <p className="muted">Este especialista no tiene horas libres en esta fecha.</p>
                )}
                {filtroEsp && horasLibresFecha.length > 0 && (
                  <div className="agenda-franjas-grid">
                    {horasLibresFecha.map((hora) => (
                      <button
                        key={hora}
                        type="button"
                        className="agenda-franja-chip"
                        onClick={() => elegirHoraLibre(filtroEsp, hora)}
                      >
                        <strong>{hora}</strong>
                        <span>Libre</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="muted">Para ver las horas libres, consulte por fecha específica.</p>
            )}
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
          )}
          {vistaVer === 'dia' && (
            <div className="card">
              <h3>Vista por día</h3>
              <p className="muted" style={{ marginTop: 0 }}>
                Citas agrupadas por fecha, según el especialista y las fechas elegidas arriba.
              </p>
              {citasAgrupadasPorFecha.map(([fecha, lista]) => (
                <div key={fecha} className="agenda-dia-grupo">
                  <h4>{fecha}</h4>
                  {lista.map((c) => {
                    const st = tipoAtencionStyle(c.tipo_atencion || 'consulta');
                    return (
                      <div key={c.id} className="agenda-cita-chip" style={st} title={c.motivo}>
                        <strong>
                          {c.hora}
                          {c.duracion_min ? `–${calcHoraFin(c.hora, c.duracion_min)}` : ''}
                        </strong>
                        <span
                          className="paciente-estado"
                          style={{
                            color: estadoCitaStyle(c.estado).color,
                            background: estadoCitaStyle(c.estado).background
                          }}
                        >
                          <PacienteEnlaceMenu pacienteId={c.paciente_id} nombre={c.paciente_nombre} />
                        </span>
                        <span className="muted">{c.especialista_nombre}</span>
                        <BadgeEstado estado={c.estado} />
                      </div>
                    );
                  })}
                </div>
              ))}
              {!citasAgrupadasPorFecha.length && (
                <p className="muted">No hay citas para este filtro.</p>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'recordatorios' && (
        <div className="card">
          <h3>Próximas citas — recordatorio WhatsApp</h3>
          <p style={{ color: 'var(--ink-soft)' }}>
            Se abre WhatsApp Web/App con el mensaje listo para enviar al celular del paciente.
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Hora</th>
                  <th>Paciente</th>
                  <th>Teléfono</th>
                  <th>Especialista</th>
                  <th>Motivo</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {citasProximas.map((c) => (
                  <tr key={c.id}>
                    <td>{c.fecha}</td>
                    <td>{c.hora}</td>
                    <td>
                      <PacienteEnlaceMenu pacienteId={c.paciente_id} nombre={c.paciente_nombre} />
                    </td>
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
                {!citasProximas.length && (
                  <tr>
                    <td colSpan={7} style={{ color: 'var(--ink-soft)' }}>
                      No hay citas próximas
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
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
              <div className="field full">
                <label>Plantilla de franjas</label>
                <ComboBox
                  value={agendaForm.plantilla}
                  onChange={(e) => setAgendaForm({ ...agendaForm, plantilla: e.target.value })}
                >
                  {PLANTILLAS_AGENDA.map((p) => (
                    <option key={p.codigo} value={p.codigo}>
                      {p.nombre}
                    </option>
                  ))}
                </ComboBox>
              </div>
            </div>
            <p style={{ color: 'var(--ink-soft)', fontSize: '0.9rem' }}>
              {agendaForm.plantilla === 'mixta'
                ? 'Genera franjas lun–vie con horarios distintos según el día (valoración, control, procedimiento, urgencia, cirugía). La duración sale de Configuración; si dos franjas se pisan, la siguiente se recorre al terminar la anterior. El servidor no guarda la plantilla, solo las franjas, y rechaza solapes.'
                : agendaForm.plantilla === 'consultas'
                  ? `Genera valoraciones lun–vie en la mañana (inicios 8:00–11:00) y la tarde (14:00–16:00), cada ${tiposAtencion.find((t) => t.codigo === 'valoracion')?.duracion_min || 30} min según Configuración, sin solaparse.`
                  : 'Crea la agenda sin franjas; luego agréguelas en Detalle agenda.'}
            </p>
            <AgendaLeyenda tipos={tiposAtencion} />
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
            <AgendaLeyenda tipos={tiposAtencion} />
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
                  onChange={(e) =>
                    setCitaForm({ ...citaForm, especialista_id: e.target.value, slot_id: '' })
                  }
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
                <label>Fecha cita</label>
                <input
                  type="date"
                  required
                  value={citaForm.fecha}
                  onChange={(e) => {
                    const fecha = e.target.value;
                    setCitaForm((f) => ({
                      ...f,
                      fecha,
                      slot_id: '',
                      fecha_recordatorio: f.fecha_recordatorio || reminderDefault(fecha)
                    }));
                  }}
                />
              </div>
              <div className="field">
                <label>Hora cita</label>
                <input
                  type="time"
                  required
                  value={citaForm.hora}
                  onChange={(e) => setCitaForm({ ...citaForm, hora: e.target.value })}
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
              <CitaFormCampos citaForm={citaForm} setCitaForm={setCitaForm} tipos={tiposAtencion} />
            </div>
            <p style={{ color: 'var(--ink-soft)', fontSize: '0.88rem', marginTop: 8 }}>
              Las citas agendadas pueden reprogramarse o cancelarse desde «Detalle agenda» o «Todas las citas».
            </p>
            <button className="btn btn-primary" type="submit">
              Agendar
            </button>
          </form>

          <div className="card">
            <h3>
              Franjas disponibles
              {espCita ? ` (${espCita.nombres} ${espCita.apellidos})` : ''}
              {citaForm.fecha ? ` · ${citaForm.fecha}` : ''}
            </h3>
            {(!citaForm.especialista_id || !citaForm.fecha) && (
              <p style={{ color: 'var(--ink-soft)' }}>
                Seleccione el especialista y la fecha para ver las franjas disponibles.
              </p>
            )}
            {citaForm.especialista_id && citaForm.fecha && !franjasCita.length && (
              <p style={{ color: 'var(--ink-soft)' }}>No hay franjas disponibles en esta fecha.</p>
            )}
            <div className="agenda-franjas-grid" style={{ maxHeight: 420 }}>
              {franjasCita.map((s) => {
                const st = tipoAtencionStyle(s.tipo_atencion);
                const hora = String(s.hora).slice(0, 5);
                const activa = s.libre
                  ? citaForm.hora === hora && !citaForm.slot_id
                  : String(citaForm.slot_id) === String(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    className={`agenda-franja-chip ${activa ? 'active' : ''}`}
                    style={st}
                    onClick={() => elegirFranjaCita(s)}
                  >
                    {s.libre ? hora : slotDisplay(s)}
                  </button>
                );
              })}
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
                <th>Recordatorio</th>
                <th>Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {citas
                .filter((c) => !filtroEsp || String(c.especialista_id) === String(filtroEsp))
                .map((c) => {
                  const editable = !['cancelada', 'completada', 'cumplida'].includes(c.estado);
                  return (
                  <tr key={c.id}>
                    <td>{c.fecha}</td>
                    <td>{c.hora}</td>
                    <td>{tipoAtencionByCodigo(c.tipo_atencion || 'valoracion').nombre}</td>
                    <td>
                      <PacienteEnlaceMenu pacienteId={c.paciente_id} nombre={c.paciente_nombre} />
                    </td>
                    <td>{c.especialista_nombre}</td>
                    <td>{c.motivo}</td>
                    <td>{c.fecha_recordatorio || '—'}</td>
                    <td>
                      <BadgeEstado estado={c.estado} />
                    </td>
                    <td>
                      <div className="actions">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={!normalizePhoneCO(c.telefono_movil)}
                          onClick={() => enviarWhatsApp(c)}
                        >
                          WhatsApp
                        </button>
                        {editable && (
                          <>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => gestionarReprogramar(c)}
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
                            {!pacienteFueAtendido(c) && (
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => eliminarCita(c)}
                              >
                                Eliminar
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
