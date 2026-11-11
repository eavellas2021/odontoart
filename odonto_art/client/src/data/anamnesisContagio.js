/** Enfermedades de posible contagio que recepción marca en la anamnesis. */
export const ENFERMEDADES_CONTAGIOSAS = [
  { id: 'hepatitis_b', nombre: 'Hepatitis B' },
  { id: 'hepatitis_c', nombre: 'Hepatitis C' },
  { id: 'vih', nombre: 'VIH / SIDA' },
  { id: 'tuberculosis', nombre: 'Tuberculosis' },
  { id: 'covid', nombre: 'COVID-19' },
  { id: 'herpes', nombre: 'Herpes labial / HSV' },
  { id: 'sifilis', nombre: 'Sífilis' },
  { id: 'varicela', nombre: 'Varicela / herpes zóster' },
  { id: 'sarampion', nombre: 'Sarampión' },
  { id: 'influenza', nombre: 'Influenza' },
  { id: 'otra', nombre: 'Otra enfermedad transmisible' }
];

const POR_NOMBRE = Object.fromEntries(ENFERMEDADES_CONTAGIOSAS.map((e) => [e.nombre, e.nombre]));

const PATRONES = [
  { re: /hepatitis\s*b|\bvhb\b|\bhbv\b/i, nombre: 'Hepatitis B' },
  { re: /hepatitis\s*c|\bvhc\b|\bhcv\b/i, nombre: 'Hepatitis C' },
  { re: /\bvih\b|\bhiv\b|\bsida\b/i, nombre: 'VIH / SIDA' },
  { re: /tuberculosis|\btbc\b|\btb\b/i, nombre: 'Tuberculosis' },
  { re: /covid|sars[\s-]?cov|coronavirus/i, nombre: 'COVID-19' },
  { re: /herpes/i, nombre: 'Herpes labial / HSV' },
  { re: /s[ií]filis/i, nombre: 'Sífilis' },
  { re: /varicela|z[oó]ster/i, nombre: 'Varicela / herpes zóster' },
  { re: /sarampi[oó]n/i, nombre: 'Sarampión' },
  { re: /influenza/i, nombre: 'Influenza' }
];

export function parseAnamnesis(valor) {
  if (!valor) return { texto: '', enfermedades_contagiosas: [], riesgo_contagioso: false };
  if (typeof valor === 'string') {
    try {
      return parseAnamnesis(JSON.parse(valor));
    } catch {
      return { texto: valor, enfermedades_contagiosas: [], riesgo_contagioso: false };
    }
  }
  if (typeof valor === 'object') {
    const list = Array.isArray(valor.enfermedades_contagiosas)
      ? valor.enfermedades_contagiosas.map(String).filter(Boolean)
      : [];
    return {
      texto: String(valor.texto ?? ''),
      enfermedades_contagiosas: list,
      riesgo_contagioso: Boolean(valor.riesgo_contagioso) || list.length > 0
    };
  }
  return { texto: '', enfermedades_contagiosas: [], riesgo_contagioso: false };
}

export function serializarAnamnesis(texto, enfermedades = []) {
  const list = [...new Set((enfermedades || []).map(String).filter(Boolean))];
  return {
    texto: texto || '',
    riesgo_contagioso: list.length > 0,
    enfermedades_contagiosas: list
  };
}

function detectarPorTexto(texto) {
  const t = String(texto || '');
  if (!t.trim()) return [];
  const hits = [];
  for (const p of PATRONES) {
    if (p.re.test(t)) hits.push(p.nombre);
  }
  return hits;
}

export function evaluarRiesgoContagio(fuente = {}) {
  const parsed = parseAnamnesis(fuente.anamnesis);
  const extra = [parsed.texto, fuente.enfermedad_actual, fuente.antecedentes]
    .filter(Boolean)
    .join('\n');
  const enfermedades = [
    ...new Set([
      ...parsed.enfermedades_contagiosas,
      ...detectarPorTexto(extra),
      ...detectarPorTexto(parsed.enfermedades_contagiosas.join(' '))
    ])
  ].map((n) => POR_NOMBRE[n] || n);
  return {
    riesgo: parsed.riesgo_contagioso || enfermedades.length > 0,
    enfermedades
  };
}

export function alertaDesdeHistorias(rows) {
  const enfermedades = [];
  let riesgo = false;
  for (const h of rows || []) {
    const a = evaluarRiesgoContagio(h);
    if (a.riesgo) riesgo = true;
    enfermedades.push(...a.enfermedades);
  }
  return { riesgo, enfermedades: [...new Set(enfermedades)] };
}
