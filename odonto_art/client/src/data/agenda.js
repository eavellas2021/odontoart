/** Alias históricos → código canónico */
export const ALIAS_TIPOS_ATENCION = {
  consulta: 'valoracion'
};

export const TIPOS_ATENCION = [
  { codigo: 'valoracion', nombre: 'Valoración', duracion_min: 30, color: '#dce9f8', border: '#5b8fc9', text: '#1a4a7a' },
  { codigo: 'control', nombre: 'Control', duracion_min: 20, color: '#dff5ea', border: '#0d7a7a', text: '#0a4d4d' },
  { codigo: 'procedimiento', nombre: 'Procedimiento', duracion_min: 60, color: '#fff0c9', border: '#c9a227', text: '#6b5200' },
  { codigo: 'urgencia', nombre: 'Urgencia', duracion_min: 45, color: '#ffd0d0', border: '#c44', text: '#8a2828' },
  { codigo: 'cirugia', nombre: 'Cirugía', duracion_min: 90, color: '#f3e0ff', border: '#8b5cf6', text: '#5b21b6' }
];

export const ESTADOS_CITA = {
  programada: { bg: '#f4f1ea', color: '#5c5346', label: 'Programada' },
  confirmada: { bg: '#d8f5df', color: '#0b7a32', label: 'Confirmada' },
  sala_espera: { bg: '#ffe4c4', color: '#d35400', label: 'Sala de espera' },
  en_consultorio: { bg: '#f3e0ff', color: '#6b21a8', label: 'En consultorio' },
  completada: { bg: '#d6e6ff', color: '#1d4f91', label: 'Completada' },
  cancelada: { bg: '#fadbd8', color: '#c0392b', label: 'Cancelada' },
  reprogramada: { bg: '#efe4d6', color: '#6F4E37', label: 'Reprogramada' },
  no_asistio: { bg: '#ffd0d0', color: '#8b0000', label: 'No asistió' },
  cumplida: { bg: '#d6e6ff', color: '#1d4f91', label: 'Completada' }
};

export const ESTADOS_CITA_ORDEN = [
  'programada',
  'confirmada',
  'sala_espera',
  'en_consultorio',
  'completada',
  'cancelada',
  'reprogramada',
  'no_asistio'
];

export const PLANTILLAS_AGENDA = [
  { codigo: 'mixta', nombre: 'Mixta (tiempos irregulares por tipo)' },
  { codigo: 'consultas', nombre: 'Solo valoraciones (30 min)' },
  { codigo: 'manual', nombre: 'Vacía (agregar franjas manualmente)' }
];

function daysInMonth(anio, mes) {
  return new Date(anio, mes, 0).getDate();
}

export function horaToMinutes(hora) {
  const [h, m] = String(hora).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function minutesToHora(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function calcHoraFin(hora, duracionMin) {
  return minutesToHora(horaToMinutes(hora) + (Number(duracionMin) || 30));
}

export function slotsOverlap(aInicio, aFin, bInicio, bFin) {
  const a0 = horaToMinutes(aInicio);
  const a1 = horaToMinutes(aFin);
  const b0 = horaToMinutes(bInicio);
  const b1 = horaToMinutes(bFin);
  return a0 < b1 && b0 < a1;
}

export function haySolapeEnSlots(slots) {
  const byFecha = new Map();
  for (const s of slots || []) {
    if (!s?.fecha || !s?.hora) continue;
    if (!byFecha.has(s.fecha)) byFecha.set(s.fecha, []);
    byFecha.get(s.fecha).push(s);
  }
  for (const day of byFecha.values()) {
    const norm = day.map((s) => ({
      hora: s.hora,
      fin: s.hora_fin || calcHoraFin(s.hora, s.duracion_min || 30)
    }));
    for (let i = 0; i < norm.length; i++) {
      for (let j = i + 1; j < norm.length; j++) {
        if (slotsOverlap(norm[i].hora, norm[i].fin, norm[j].hora, norm[j].fin)) return true;
      }
    }
  }
  return false;
}

/** Si una franja pisa la anterior del mismo día, la recorre al minuto en que termina la previa. */
export function ajustarSlotsSinSolape(slots) {
  const byFecha = new Map();
  for (const s of slots || []) {
    if (!byFecha.has(s.fecha)) byFecha.set(s.fecha, []);
    byFecha.get(s.fecha).push({ ...s });
  }
  const out = [];
  for (const day of byFecha.values()) {
    day.sort((a, b) => horaToMinutes(a.hora) - horaToMinutes(b.hora));
    let cursor = null;
    for (const s of day) {
      const dur = Number(s.duracion_min) > 0 ? Number(s.duracion_min) : 30;
      let start = horaToMinutes(s.hora);
      if (cursor != null && start < cursor) start = cursor;
      const hora = minutesToHora(start);
      out.push({
        ...s,
        hora,
        duracion_min: dur,
        hora_fin: calcHoraFin(hora, dur)
      });
      cursor = start + dur;
    }
  }
  return out;
}

export function normalizeTipoCodigo(codigo) {
  return ALIAS_TIPOS_ATENCION[codigo] || codigo || 'valoracion';
}

export function tipoAtencionByCodigo(codigo) {
  const key = normalizeTipoCodigo(codigo);
  return TIPOS_ATENCION.find((t) => t.codigo === key) || TIPOS_ATENCION[0];
}

/** Claves en tabla configuracion para duración (minutos) por tipo */
export const AGENDA_DURACION_KEYS = {
  valoracion: 'agenda_duracion_valoracion',
  control: 'agenda_duracion_control',
  procedimiento: 'agenda_duracion_procedimiento',
  urgencia: 'agenda_duracion_urgencia',
  cirugia: 'agenda_duracion_cirugia'
};

export function duracionFromConfig(codigo, config = {}) {
  const key = AGENDA_DURACION_KEYS[normalizeTipoCodigo(codigo)];
  const n = Number(config?.[key]);
  if (key && n > 0) return n;
  return tipoAtencionByCodigo(codigo).duracion_min;
}

export function tiposAtencionConConfig(config = {}) {
  return TIPOS_ATENCION.map((t) => ({
    ...t,
    duracion_min: duracionFromConfig(t.codigo, config)
  }));
}

export function tipoAtencionStyle(tipo) {
  const t = typeof tipo === 'string' ? tipoAtencionByCodigo(tipo) : tipo;
  return {
    background: t.color,
    borderColor: t.border,
    color: t.text
  };
}

export function estadoCitaStyle(estado) {
  const e = ESTADOS_CITA[estado] || ESTADOS_CITA.programada;
  return { background: e.bg, color: e.color };
}

export function slotDisplay(s) {
  const tipo = tipoAtencionByCodigo(s.tipo_atencion);
  const fin = s.hora_fin || calcHoraFin(s.hora, s.duracion_min || tipo.duracion_min);
  return `${s.hora}–${fin} · ${tipo.nombre}`;
}

/** Franjas de valoración lun–vie: mañana 8:00–11:00 y tarde 14:00–16:00, sin solaparse. */
export function buildConsultaSlots(anio, mes, config = {}) {
  const slots = [];
  const dur = Math.max(5, duracionFromConfig('valoracion', config));
  const ventanas = [
    { inicio: 8 * 60, ultimoInicio: 11 * 60 },
    { inicio: 14 * 60, ultimoInicio: 16 * 60 }
  ];
  const total = daysInMonth(anio, mes);
  for (let d = 1; d <= total; d++) {
    const date = new Date(anio, mes - 1, d);
    if (date.getDay() === 0 || date.getDay() === 6) continue;
    const fecha = `${anio}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    for (const v of ventanas) {
      for (let t = v.inicio; t <= v.ultimoInicio; t += dur) {
        slots.push(mkSlot(fecha, minutesToHora(t), 'valoracion', config));
      }
    }
  }
  return slots;
}

function mkSlot(fecha, hora, tipo, config) {
  const duracion_min = duracionFromConfig(tipo, config);
  return {
    fecha,
    hora,
    tipo_atencion: tipo,
    duracion_min,
    hora_fin: calcHoraFin(hora, duracion_min)
  };
}

/** Plantilla mixta: horarios irregulares según día y tipo de atención */
export function buildMixtaSlots(anio, mes, config = {}) {
  const slots = [];
  const total = daysInMonth(anio, mes);
  for (let d = 1; d <= total; d++) {
    const date = new Date(anio, mes - 1, d);
    const dow = date.getDay();
    if (dow === 0 || dow === 6) continue;
    const fecha = `${anio}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

    if (dow === 1 || dow === 3) {
      slots.push(
        mkSlot(fecha, '08:00', 'valoracion', config),
        mkSlot(fecha, '08:45', 'control', config),
        mkSlot(fecha, '09:15', 'valoracion', config),
        mkSlot(fecha, '10:00', 'procedimiento', config),
        mkSlot(fecha, '14:00', 'valoracion', config),
        mkSlot(fecha, '14:50', 'urgencia', config)
      );
    } else if (dow === 2 || dow === 4) {
      slots.push(
        mkSlot(fecha, '08:30', 'procedimiento', config),
        mkSlot(fecha, '10:00', 'valoracion', config),
        mkSlot(fecha, '10:45', 'control', config),
        mkSlot(fecha, '14:15', 'cirugia', config),
        mkSlot(fecha, '16:00', 'valoracion', config)
      );
    } else {
      slots.push(
        mkSlot(fecha, '08:00', 'urgencia', config),
        mkSlot(fecha, '09:00', 'valoracion', config),
        mkSlot(fecha, '09:40', 'valoracion', config),
        mkSlot(fecha, '10:30', 'procedimiento', config),
        mkSlot(fecha, '14:00', 'control', config),
        mkSlot(fecha, '14:30', 'valoracion', config)
      );
    }
  }
  return slots;
}

export function buildSlotsFromPlantilla(anio, mes, plantilla, config = {}) {
  if (plantilla === 'manual') return [];
  const raw =
    plantilla === 'consultas' ? buildConsultaSlots(anio, mes, config) : buildMixtaSlots(anio, mes, config);
  return ajustarSlotsSinSolape(raw);
}
