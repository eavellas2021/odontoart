/**
 * Unidad básica de la agenda clínica: 10 minutos.
 * Toda hora de inicio/fin se alinea a múltiplos de esta unidad.
 */
export const SLOT_MINUTES = 10;

/** Jornada en dos bloques (mañana / tarde) para no cruzar el almuerzo. */
export const HORARIO_CLINICA = [
  { desde: '08:00', hasta: '12:00' },
  { desde: '14:00', hasta: '18:00' }
];

/**
 * Catálogo de procedimientos: bloques × 10 min = duración.
 * Evaluación = 1 bloque; cirugía = 6; tratamientos intermedios = 3–4.
 */
export const PROCEDIMIENTOS = {
  evaluacion: {
    label: 'Evaluación / Revisión',
    bloques: 1,
    categoria: 'evaluacion'
  },
  cirugia: {
    label: 'Cirugía',
    bloques: 6,
    categoria: 'cirugia'
  },
  tratamiento: {
    label: 'Tratamiento intermedio',
    bloques: 3,
    bloquesOpcionales: [3, 4],
    categoria: 'tratamiento'
  },
  emergencia: {
    label: 'Emergencia',
    bloques: 1,
    categoria: 'emergencia'
  },
  colchon: {
    label: 'Colchón / buffer',
    bloques: 1,
    categoria: 'emergencia'
  }
};

export const COLORES_PROCEDIMIENTO = {
  evaluacion: { bg: '#E2F0D9', fg: '#375623' },
  cirugia: { bg: '#FCE4D6', fg: '#833C0C' },
  tratamiento: { bg: '#DDEBF7', fg: '#1F4E79' },
  emergencia: { bg: '#F2F2F2', fg: '#595959' }
};

export function timeToMinutes(hora) {
  const h = normalizeHora(hora);
  const [hh, mm] = h.split(':').map(Number);
  return (hh || 0) * 60 + (mm || 0);
}

export function minutesToTime(total) {
  const wrapped = ((total % (24 * 60)) + 24 * 60) % (24 * 60);
  const hh = Math.floor(wrapped / 60);
  const mm = wrapped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function normalizeHora(hora) {
  const raw = String(hora || '').slice(0, 5);
  if (!/^\d{2}:\d{2}$/.test(raw)) return '08:00';
  return raw;
}

/** Encaja la hora en la cuadrícula de 10 minutos (redondeo al bloque más cercano). */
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

export function bloquesDe(duracionMinutos) {
  return Math.max(1, Math.round(Number(duracionMinutos || SLOT_MINUTES) / SLOT_MINUTES));
}

export function resolveDuracion(cita) {
  if (!cita) return SLOT_MINUTES;
  return duracionPorTipo(cita.tipo_procedimiento || 'evaluacion', cita.duracion_minutos);
}

export function horaFinDe(citaOrHora, duracion) {
  if (citaOrHora && typeof citaOrHora === 'object') {
    if (citaOrHora.hora_fin) return normalizeHora(citaOrHora.hora_fin);
    return addMinutes(citaOrHora.hora, resolveDuracion(citaOrHora));
  }
  return addMinutes(citaOrHora, duracion);
}

export function categoriaDe(tipo) {
  return (PROCEDIMIENTOS[tipo] || PROCEDIMIENTOS.evaluacion).categoria;
}

export function colorDeCita(cita) {
  return COLORES_PROCEDIMIENTO[categoriaDe(cita?.tipo_procedimiento)] || COLORES_PROCEDIMIENTO.evaluacion;
}

/** Intervalos [inicio, fin) se solapan si cada uno empieza antes de que el otro termine. */
export function intervalosSolapan(horaA, durA, horaB, durB) {
  const a0 = timeToMinutes(horaA);
  const a1 = a0 + Number(durA);
  const b0 = timeToMinutes(horaB);
  const b1 = b0 + Number(durB);
  return a0 < b1 && b0 < a1;
}

export function citaOcupaHora(cita, hora) {
  if (!cita || ['cancelada', 'no_asistio'].includes(cita.estado)) return false;
  const start = normalizeHora(cita.hora);
  const end = horaFinDe(cita);
  const h = normalizeHora(hora);
  return h >= start && h < end;
}

/**
 * Detecta si [hora, hora+duración) invade 12:00–14:00.
 * Una cita que termina exactamente a las 12:00 es válida.
 */
export function cruzaAlmuerzo(hora, duracionMinutos) {
  const s = timeToMinutes(hora);
  const e = s + Number(duracionMinutos);
  const lunchS = 12 * 60;
  const lunchE = 14 * 60;
  return s < lunchE && e > lunchS;
}

export function buildHorasGrid() {
  const horas = [];
  for (const bloque of HORARIO_CLINICA) {
    let t = timeToMinutes(bloque.desde);
    const fin = timeToMinutes(bloque.hasta);
    while (t < fin) {
      horas.push(minutesToTime(t));
      t += SLOT_MINUTES;
    }
  }
  return horas;
}

export function encontrarSolape(citas, { fecha, hora, duracionMinutos, especialistaId, excludeId }) {
  const activas = (citas || []).filter((c) => {
    if (excludeId && String(c.id) === String(excludeId)) return false;
    if (['cancelada', 'no_asistio'].includes(c.estado)) return false;
    if (fecha && String(c.fecha).slice(0, 10) !== String(fecha).slice(0, 10)) return false;
    if (especialistaId && String(c.especialista_id) !== String(especialistaId)) return false;
    return true;
  });
  return activas.find((c) =>
    intervalosSolapan(hora, duracionMinutos, c.hora, resolveDuracion(c))
  ) || null;
}
