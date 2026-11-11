/**
 * Misma unidad de 10 minutos que el cliente.
 * El servidor es la fuente de verdad para solapes y hora de fin.
 */
export const SLOT_MINUTES = 10;

export const PROCEDIMIENTOS = {
  evaluacion: { bloques: 1 },
  cirugia: { bloques: 6 },
  tratamiento: { bloques: 3 },
  emergencia: { bloques: 1 },
  colchon: { bloques: 1 }
};

export function normalizeHora(hora) {
  const raw = String(hora || '').slice(0, 5);
  if (!/^\d{2}:\d{2}$/.test(raw)) return '08:00';
  return raw;
}

export function timeToMinutes(hora) {
  const [hh, mm] = normalizeHora(hora).split(':').map(Number);
  return (hh || 0) * 60 + (mm || 0);
}

export function minutesToTime(total) {
  const wrapped = ((total % (24 * 60)) + 24 * 60) % (24 * 60);
  const hh = Math.floor(wrapped / 60);
  const mm = wrapped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function snapToGrid(hora) {
  const snapped = Math.round(timeToMinutes(hora) / SLOT_MINUTES) * SLOT_MINUTES;
  return minutesToTime(snapped);
}

export function addMinutes(hora, minutos) {
  return minutesToTime(timeToMinutes(hora) + Number(minutos || 0));
}

export function duracionPorTipo(tipo, duracionExplicit) {
  if (duracionExplicit != null && duracionExplicit !== '') {
    const n = Number(duracionExplicit);
    if (Number.isFinite(n) && n > 0) {
      return Math.max(SLOT_MINUTES, Math.round(n / SLOT_MINUTES) * SLOT_MINUTES);
    }
  }
  const def = PROCEDIMIENTOS[tipo] || PROCEDIMIENTOS.evaluacion;
  return def.bloques * SLOT_MINUTES;
}

export function resolveDuracion(cita) {
  if (!cita) return SLOT_MINUTES;
  if (cita.duracion_minutos != null && Number(cita.duracion_minutos) > 0) {
    return duracionPorTipo(cita.tipo_procedimiento, cita.duracion_minutos);
  }
  return duracionPorTipo(cita.tipo_procedimiento || 'evaluacion');
}

export function intervalosSolapan(horaA, durA, horaB, durB) {
  const a0 = timeToMinutes(horaA);
  const a1 = a0 + Number(durA);
  const b0 = timeToMinutes(horaB);
  const b1 = b0 + Number(durB);
  return a0 < b1 && b0 < a1;
}

export function cruzaAlmuerzo(hora, duracionMinutos) {
  const s = timeToMinutes(hora);
  const e = s + Number(duracionMinutos);
  return s < 14 * 60 && e > 12 * 60;
}

export function resolverProcedimiento(body, actual = {}) {
  const tipo = body.tipo_procedimiento || actual.tipo_procedimiento || 'evaluacion';
  if (!PROCEDIMIENTOS[tipo]) {
    const err = new Error('TIPO_PROCEDIMIENTO_INVALIDO');
    throw err;
  }
  const duracion = duracionPorTipo(tipo, body.duracion_minutos ?? actual.duracion_minutos);
  const hora = snapToGrid(body.hora || actual.hora);
  return {
    tipo_procedimiento: tipo,
    duracion_minutos: duracion,
    hora,
    hora_fin: addMinutes(hora, duracion)
  };
}
