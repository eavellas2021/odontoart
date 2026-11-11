/** Tipos de atención en agenda — duración y colores (paleta OdontoArt) */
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

export function normalizeTipoCodigo(codigo) {
  return ALIAS_TIPOS_ATENCION[codigo] || codigo || 'valoracion';
}

export function tipoAtencionByCodigo(codigo) {
  const key = normalizeTipoCodigo(codigo);
  return TIPOS_ATENCION.find((t) => t.codigo === key) || TIPOS_ATENCION[0];
}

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
export function horaToMinutes(hora) {
  if (!hora) return 0;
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

export function normalizeSlotInput(raw, config = {}) {
  const tipo = tipoAtencionByCodigo(raw.tipo_atencion || 'valoracion');
  const duracion_min =
    Number(raw.duracion_min) > 0 ? Number(raw.duracion_min) : duracionFromConfig(tipo.codigo, config);
  const hora_fin = raw.hora_fin || calcHoraFin(raw.hora, duracion_min);
  return {
    fecha: raw.fecha,
    hora: raw.hora,
    hora_fin,
    tipo_atencion: tipo.codigo,
    duracion_min
  };
}

export async function assertNoSlotOverlap(db, agendaId, fecha, hora, horaFin, excludeId = null) {
  const rows = await db
    .prepare('SELECT id, hora, hora_fin, duracion_min FROM agenda_slots WHERE agenda_id = ? AND fecha = ?')
    .all(agendaId, fecha);
  for (const row of rows) {
    if (excludeId && Number(row.id) === Number(excludeId)) continue;
    const fin = row.hora_fin || calcHoraFin(row.hora, row.duracion_min || 30);
    if (slotsOverlap(hora, horaFin, row.hora, fin)) {
      throw new Error('SLOT_OVERLAP');
    }
  }
}
